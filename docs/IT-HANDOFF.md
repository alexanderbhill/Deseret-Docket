# Deseret Docket: what IT needs to set up

- **For:** the Office of the Attorney General's IT team
- **About:** Deseret Docket ("DD"), the office's tracker for bills in the Utah Legislature, and its Fiscal Hive, the
  office's fiscal note workflow
- **Today:** a working prototype. It runs on Cloudflare Pages with a Cloudflare D1 database, and its code is on GitHub
(`alexanderbhill/Deseret-Docket`). The plan is to move it to the office's own servers and the Microsoft intranet.


Everything below is written for someone who has never seen DD. Each section says **what it's for**, **who does it**,
**what access it needs**, and **how to check it works**. Items marked **Decision** need a call from IT or leadership.

---

## Contents

1. What DD is made of
2. Hosting and sign-in (move to office servers, Microsoft single sign-on)
3. The Microsoft app registration (one app for everything below)
4. Email through Outlook / Exchange Online
5. FiNS email intake: building the fiscal note queue from FiNS emails
6. The shared Excel bill tracker workbook (two-way)
7. Settings and secrets (a full list)
8. Scheduled jobs
9. The database
10. Security notes
11. How to check everything works
12. Decisions needed

---

## 1. What DD is made of

| Part | What it does | Where it lives today |
| --- | --- | --- |
| Website | Everything people click (`site/`). Plain HTML, CSS and JavaScript, no build step. | Cloudflare Pages |
| API | Sign-in, the office's information on each bill, the Fiscal Hive, email (`functions/`, `lib/`). JavaScript in the Cloudflare Workers runtime. | Cloudflare Pages Functions |
| Database | Accounts, the office's positions and notes, Fiscal Hive cards and answers, the email outbox. SQLite. | Cloudflare D1 (bound as `DB`) |
| Data update | Downloads bills, hearings, fiscal notes and the budget from the Legislature's API four times each weekday (`update_docket.py`). Writes JSON files into `site/data/`. | GitHub Actions |
| Email job | Every 15 minutes: sends due email alerts, Fiscal Hive reminders and batched requests, and checks the FiNS mailbox. | GitHub Actions calling the API |
| Workbook sync | Writes DD's bill list into the office's shared Excel tracker after each data update (`sync_tracker.py`). | GitHub Actions + Microsoft Graph |

Nothing in DD calls an AI service. The "AI assessment" wording on cards comes from data prepared during the update or
from keyword rules in the browser.

---

## 2. Hosting and sign-in

**What it's for:** DD holds attorney work product, so it must not be on the public internet, and staff should sign in
with their office Microsoft accounts instead of separate DD passwords.

**Who:** IT (servers, network, Entra ID), with Alexander Hill for app changes.

### 2a. Moving off Cloudflare (Decision: where it runs)

DD's server code is written for the Cloudflare Workers runtime. There are two reasonable paths:

- **Keep the code as it is and run it on-premises with `workerd`** (Cloudflare's open-source Workers runtime) or
  **Wrangler** behind the office's reverse proxy, with a local SQLite file in place of D1. Least change to the code.
- **Port the API to Node.js** (an Express or Fastify wrapper around the same handlers, with `better-sqlite3` for the
  database) and host it on an office Windows or Linux server or Azure App Service inside the office network.

Either way:

1. Serve the `site/` folder as static files and route `/api/*`, `/respond/*` and `/review/*` to the server code.
2. Put it behind the office VPN or intranet only. **Exception:** the `/respond/*` and `/review/*` pages are opened
   from emails by division staff. If every division is on the office network, keep these internal too; if not
   (phones, home), they need to be reachable but are protected by single-use, expiring tokens (section 10).
3. Give it an office hostname (for example `docket.agutah.gov`) with a certificate from the office's CA or public CA.
4. Set the `SITE_URL` setting (section 7) to that address so links in emails point to it.

**Check it works:** open the site from inside the network (it loads and you can sign in) and from outside without the
VPN (it doesn't load, except `/respond/` links if you chose to allow them).

### 2b. Microsoft single sign-on (Entra ID)

Today DD has its own usernames and passwords (admins in the `DOCKET_USERS` setting, everyone else in the database).
To switch to office sign-in:

1. In the app registration (section 3), add a **Web** platform with the redirect URI
   `https://<DD address>/auth/callback` and enable **ID tokens**.
2. Give it the delegated permissions `openid`, `profile`, `email` (and `User.Read`).
3. Optionally create an Entra security group, for example **Deseret Docket users**, and assign the app to that group
   only (Enterprise applications → Deseret Docket → Properties → Assignment required = Yes).
4. Send Alexander the **tenant ID**, **client ID** and the group's object ID. The app change is to replace the
   password check in `functions/_middleware.js` with the OpenID Connect sign-in and match people to accounts by
   their email address. Permissions inside DD (who sees the Fiscal Hive, interns, admins) stay in DD.

**Check it works:** sign in with an office account; someone outside the group is refused.

---

## 3. The Microsoft app registration

One Entra app registration covers email, the FiNS mailbox and the workbook. DD already uses one for the workbook
(`MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`); reuse it if it exists.

1. Entra admin center → App registrations → **New registration**, name **Deseret Docket**, single tenant.
2. **Certificates & secrets:** create a client secret (or, better, upload a certificate). Record the expiry date and
   put a reminder on the calendar to rotate it before then. DD stops sending email when it expires.
3. **API permissions → Microsoft Graph → Application permissions:**

   | Permission | Why | Scope it down with |
   | --- | --- | --- |
   | `Mail.Send` | Send Fiscal Hive, alert and intern emails from the DD shared mailbox | Application access policy (below) |
   | `Mail.Read` | Read the FiNS intake mailbox | Application access policy (below) |
   | `Sites.Selected` | Read and write the shared Excel tracker | A site permission grant for the one SharePoint site |

   Avoid `Files.ReadWrite.All` and unrestricted mail permissions.
4. **Grant admin consent** for those permissions.
5. **Lock mail access to just DD's mailboxes.** Without this, `Mail.Send`/`Mail.Read` apply to every mailbox in the
   tenant. In Exchange Online PowerShell:

   ```powershell
   # A mail-enabled security group containing only DD's mailboxes
   New-DistributionGroup -Name "Deseret Docket Mailboxes" -Type Security -Members docket@agutah.gov, fins@agutah.gov
   New-ApplicationAccessPolicy -AppId <client ID> -PolicyScopeGroupId "Deseret Docket Mailboxes" `
     -AccessRight RestrictAccess -Description "Deseret Docket may only use its own mailboxes"
   Test-ApplicationAccessPolicy -Identity docket@agutah.gov -AppId <client ID>    # should say Granted
   Test-ApplicationAccessPolicy -Identity someone@agutah.gov -AppId <client ID>   # should say Denied
   ```

   (Microsoft's newer **RBAC for Applications** in Exchange does the same job; either is fine.)
6. **Grant the one SharePoint site** for the workbook (with `Sites.Selected`):

   ```http
   POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
   { "roles": ["write"], "grantedToIdentities": [{ "application": { "id": "<client ID>", "displayName": "Deseret Docket" } }] }
   ```

**Check it works:** in Graph Explorer or PowerShell, get a token with the app's credentials and confirm it can read
the FiNS mailbox and the tracker's site, and is denied on any other mailbox.

---

## 4. Email through Outlook / Exchange Online

**What it's for:** DD sends a lot of email: fiscal note requests to divisions (with the bill PDF attached), reminders
every 24 hours, copies to division directors, an email to Finance whenever a division says a bill needs new FTEs,
draft-review requests, intern assignments, and people's opt-in bill alerts. The office will use **Outlook /
Exchange Online** for all of it. (DD can also use Resend, an outside email service, but only as a fallback.)

**Who:** Exchange admin.

1. **Create a shared mailbox** for sending, for example **Deseret Docket** `docket@agutah.gov`. No license is needed
   for a shared mailbox. (It can be the same mailbox as the FiNS intake in section 5, but two mailboxes keep the
   FiNS inbox clean.)
2. Add it to the application access policy group (section 3, step 5).
3. Give Alexander (and whoever runs the Fiscal Hive) **Full Access** to the mailbox so they can see the Sent Items.
4. Replies: DD sets **Reply-To** to the person who pressed Send when there is one (draft reviews, intern
   assignments); otherwise replies go to the shared mailbox. **Decision:** who watches replies to the shared mailbox.
5. Set these in DD's settings (section 7): `MAIL_MAILBOX` = the shared mailbox address, plus the three `MS_*` values.

**How DD sends:** `POST /users/{MAIL_MAILBOX}/sendMail` through Microsoft Graph (`lib/graph.js`), saving a copy to
Sent Items. Every email is also written to DD's own **Outbox** (Fiscal Hive → Settings → Outbox) with whether it
went out and any error.

**Expected volume:** during the session, roughly 20–150 emails a day (fiscal note requests are batched: one email per
division per sitting). Well inside Exchange Online's sending limits (10,000 recipients a day per mailbox).

**Before going live:** with `MAIL_MAILBOX` unset, DD writes every email to the Outbox instead of sending. Open
Outbox entries to see exactly what would go out and test the answer links. Then set `MAIL_MAILBOX` and send one test
request to an IT mailbox.

**Check it works:** route a test bill in the Fiscal Hive to a test division whose contact is an IT mailbox, press
**Send now**, and confirm the email arrives from the shared mailbox with the bill PDF attached, the division director
on CC, and the Outbox entry marked **Sent**.

---

## 5. FiNS email intake (new): building the fiscal note queue from FiNS emails

**What it's for:** The Legislature's fiscal note system (**FiNS**) emails the office when a bill's fiscal note needs
the office's input. DD normally learns about new bills from the Legislature's API, which it can only call four times
each weekday. Reading FiNS's emails lets a bill land in the Fiscal Hive within about 15 minutes, so the office can
route it to divisions before the next API update.

**Which emails:** only one kind is used. Everything else in the mailbox is logged and skipped.

```text
From:    Fiscal Notes System <FiNS@le.utah.gov>
Subject: FiNS | FN: S.B. 28 Unnumbered Fiscal Note is Now Public
Body:    S.B. 28, Road Jurisdiction Amendments by Harper, Wayne A. has been numbered and modified from its
         unnumbered status. Analyst assigned: … Attorney Assigned: Williams, R.
         To view the bill, click here: https://le.utah.gov/~2027/bills/static/SB0028.html
```

From each one DD reads the bill number, short title, sponsor, analyst, drafting attorney and the bill link (unwrapping
Outlook Safe Links). It creates a Fiscal Hive card right away, marked **From FiNS email**; the next data update fills in
the rest of the bill's details without making a duplicate.

**Who:** Exchange admin, plus whoever manages the office's FiNS access (today Lily Fowler sends the FiNS invitations).

1. **Create a shared mailbox** for FiNS, for example **AG FiNS Notices** `fins@agutah.gov`.
2. **Point FiNS at it.** Whoever manages the AG's Office in FiNS changes the office's notification address (or adds
   the mailbox as a FiNS user for the Attorney General agency) so FiNS emails go to this mailbox. **Decision:** whether
   FiNS emails go *only* here or are also copied to a person (an Outlook rule can forward a copy).
3. **Mail flow:** make sure `FiNS@le.utah.gov` isn't quarantined or junked (add it to the allowed senders if needed),
   and that Safe Links rewriting is fine (DD unwraps it).
4. Add the mailbox to the application access policy group (section 3, step 5) and grant `Mail.Read` (section 3).
5. Set `FINS_MAILBOX` = the mailbox address in DD's settings (section 7).
6. An admin turns it on in DD: **Admin → FiNS email intake → Turn on**. **Check the mailbox now** runs it on demand,
   and **Try it with a pasted email** shows what DD reads from any FiNS email without touching the mailbox.

**How it reads mail:** every 15 minutes the email job calls `POST /api/cron/fn-tick`, which asks Graph for messages
received since the last check (`GET /users/{FINS_MAILBOX}/messages?$filter=receivedDateTime ge …`). It only reads;
it never moves, deletes or marks mail. Each message's ID is stored so nothing is processed twice. The Admin tab lists
every email read and what happened to it.

**Optional, later:** Graph change notifications (webhooks) would make it near-instant instead of every 15 minutes, but
need a public HTTPS endpoint and a subscription that's renewed every few days. Polling is simpler and fast enough.

**Check it works:** forward any old "Fiscal Note is Now Public" email from FiNS into the mailbox as an attachment-free
copy (or wait for a real one), press **Check the mailbox now**, and confirm the bill appears in Fiscal Hive → Inbox
under **From FiNS** and in the Admin log as **New card**.

---

## 6. The shared Excel bill tracker workbook

**What it's for:** two things.

- **DD → workbook (already built):** after each data update, `sync_tracker.py` writes DD's bill list and the office's
  positions into one sheet (default **Deseret Docket**) of the office's shared Excel tracker in SharePoint. No other
  sheet is touched. An admin sets the workbook link and sheet under **Admin → Bill tracker workbook**.
- **Workbook → DD (new):** an admin can upload the tracker under **Admin → Import bill tracker** to move the office's
  existing positions, divisions, assignments and notes into DD, with a preview, conflict choices and undo. This is a
  file upload and needs nothing from IT.

**Who:** SharePoint admin.

1. Grant the app `Sites.Selected` **write** on the one SharePoint site that holds the workbook (section 3, step 6).
2. Set `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` where the data update runs (GitHub Actions secrets today; the
   scheduler on the office server later).
3. **Conflicts:** DD only writes its own sheet and rewrites it in full each time, so edits people make there are
   replaced at the next sync. Tell staff to work in the other sheets. If someone has the workbook open, Excel's
   co-authoring merges the change; if Graph returns a lock error the sync tries again at the next update and shows the
   error on the Updates page. **Decision:** whether DD should also read changes back from the workbook automatically
   (today that's the manual import).

**Check it works:** run the data update by hand (GitHub → Actions → Update docket → Run workflow); the **Deseret
Docket** sheet updates and the Updates page shows the last sync time.

---

## 7. Settings and secrets

On Cloudflare these are **Pages → deseret-docket → Settings → Variables and secrets** (type **Secret**); on office
servers they become environment variables or a secrets store (Azure Key Vault, etc.). Never commit them to the code.

| Name | Needed for | What it is |
| --- | --- | --- |
| `SESSION_SECRET` | Sign-in | Long random string; signs sign-in cookies. Changing it signs everyone out. |
| `DOCKET_USERS` | Sign-in (until SSO) | Admin login lines from `python3 make_password.py`. |
| `MS_TENANT_ID` | Email, FiNS, workbook, SSO | The office's Entra tenant ID. |
| `MS_CLIENT_ID` | Email, FiNS, workbook, SSO | The Deseret Docket app registration's client ID. |
| `MS_CLIENT_SECRET` | Email, FiNS, workbook | The app's client secret (or switch to a certificate). Rotate before it expires. |
| `MAIL_MAILBOX` | Email | Shared mailbox DD sends from, e.g. `docket@agutah.gov`. Unset = emails wait in the Outbox. |
| `FINS_MAILBOX` | FiNS intake | Shared mailbox FiNS emails go to, e.g. `fins@agutah.gov`. |
| `CRON_KEY` | Scheduled jobs | 30+ random characters. The scheduler sends it as `X-Cron-Key`; must match on both sides. |
| `SITE_URL` | Links in emails | DD's address, e.g. `https://docket.agutah.gov`. |
| `LEG_TOKEN` | Data update | The Utah Legislature API token. Limited use: four updates each weekday. |
| `RESEND_API_KEY`, `MAIL_FROM` | Fallback email only | Not needed once Outlook is connected. |

The token-signing for the no-sign-in email links uses random 160-bit tokens stored in the database; there's no
separate key to manage.

---

## 8. Scheduled jobs

| Job | When | What it runs | Needs |
| --- | --- | --- | --- |
| Data update | Weekdays ≈ 6:40 a.m., 12:40 p.m., 5:25 p.m., 7:40 p.m. Mountain | `update_docket.py`, then `intel_update.py`, `build_interim.py`, `sync_tracker.py`; commits `site/data/` | `LEG_TOKEN`, `MS_*`, `CRON_KEY`, Python 3.12, outbound HTTPS to le.utah.gov and graph.microsoft.com |
| Email job | Every 15 minutes | `send_alerts.py`, then `POST /api/cron/fn-tick` (FiNS mailbox check, batched requests, 24-hour reminders, Finance and implementation emails) | `CRON_KEY`, `SITE_URL` |
| Media availabilities | Every 30 min, 10 a.m.–6 p.m. weekdays, Jan–Mar | `media_avail.py` | as above |

Today these are GitHub Actions workflows in `.github/workflows/`. On office servers, replace them with Windows Task
Scheduler, cron, or Azure Functions timers that run the same commands. The data update writes files into `site/data/`;
on-premises it should write straight into the served folder instead of committing to GitHub.

Fiscal Hive reminders: a division that hasn't answered gets a reminder every 24 hours (weekends count), up to 7, with
the division director copied. Executive users can also press **Remind**, choosing whether it replaces the next
automatic reminder or goes in addition.

---

## 9. The database

**What's in it:** accounts and permissions; the office's positions, departments, divisions, assignments and notes on
each bill; Fiscal Hive cards, requests, answers (including FTE details) and the audit log; the email Outbox; FiNS
emails read; Outreach and Draft review records; settings (including Finance's FY rates spreadsheet). About tens of MB.

**Backups:** Cloudflare D1 keeps point-in-time recovery (**Time Travel**: 7 days on the free plan, 30 on paid;
`wrangler d1 time-travel restore DB --timestamp=…`). On office servers, back up the SQLite file nightly with the
office's normal backup system and keep at least 30 days. **Decision:** retention for records (they're work product;
check the office's records schedule).

**Restore test:** restore last night's backup to a copy and open DD against it once a session.

---

## 10. Security notes

- **Work product:** every page and email carries "Attorney Work Product / Attorney-Client Communication."
- **Who sees what:** guests see public bill information only. Signed-in accounts see what an admin allows. The
  Executive Team (every Executive section except Intern and Lead Intern) gets the Fiscal Hive automatically; interns
  see only the Fiscal Hive panels an admin turns on and can't change anything; admins see everything.
- **Email answer links** (`/respond/…`, `/review/…`) work without signing in. Each link holds a random 160-bit token
  tied to one division and one bill, works only for that request, and expires after 45 days. Pages are `noindex`,
  `no-referrer` and can't be framed.
- **Mail permissions** are limited to DD's two mailboxes by the application access policy (section 3).
- **Logs:** every Fiscal Hive action (routed, emailed, reminded, answered, rerouted, entered in FiNS) is in the audit
  log with who and when; every email is in the Outbox; every FiNS email read is in the intake log.
- **Dependencies:** the website loads SheetJS (for reading Excel uploads) from a CDN only when someone uploads a file;
  host it locally on the intranet if outside CDNs are blocked.

---

## 11. How to check everything works

1. **Sign-in:** an office account signs in; an account outside the allowed group can't.
2. **Outbox first:** with `MAIL_MAILBOX` unset, route a test bill → **Send now** → the email appears in Fiscal Hive →
   Settings → Outbox, with the bill PDF listed as attached and the director on CC.
3. **Answer link:** open the Outbox email's **Probable fiscal impact** link, fill in the form (try mismatched State
   Revenue and State Expenditure amounts: it must refuse), mark one FTE, review, **Confirm and send**. The card shows
   the answer, and a Finance email is in the Outbox.
4. **Real email:** set `MAIL_MAILBOX`, repeat step 2 with an IT mailbox as the division contact; it arrives from the
   shared mailbox and the Outbox says **Sent**.
5. **Reminders:** press **Remind** on a waiting card; the email arrives and the card shows who sent it.
6. **FiNS intake:** set `FINS_MAILBOX`, turn it on, put a "Fiscal Note is Now Public" email in the mailbox, **Check
   the mailbox now**; the bill appears in the Inbox under **From FiNS**.
7. **Workbook:** run the data update; the **Deseret Docket** sheet updates and the Updates page shows the sync time.
8. **Scheduler:** the email job's run history shows it running every 15 minutes without errors.
9. **Backups:** a restore to a copy opens.

---

## 12. Decisions needed

| # | Decision | Who |
| --- | --- | --- |
| 1 | Run DD on `workerd`/Wrangler as-is, or port the API to Node.js / Azure App Service | IT |
| 2 | Whether `/respond/` links must work off the office network (phones, home) | IT + leadership |
| 3 | Shared mailbox names and who watches replies to the sending mailbox | IT + Fiscal Hive POC |
| 4 | FiNS notifications: go only to the intake mailbox, or also copied to a person | Fiscal Hive POC + FiNS admin |
| 5 | Client secret vs. certificate, and who rotates it (and when it expires) | IT |
| 6 | Whether DD should read changes back from the Excel tracker automatically | Leadership + IT |
| 7 | Record retention for DD's database and the Outbox | Records officer |
| 8 | Entra group that's allowed to sign in to DD | IT + leadership |
