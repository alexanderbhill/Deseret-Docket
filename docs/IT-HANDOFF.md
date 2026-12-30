# Deseret Docket: IT setup guide

Deseret Docket is the office's tracker for bills in the Utah Legislature. It also runs the **Hive**, where the office
asks its divisions how each bill would affect them, and **Waggle**, where the lead intern plans the interns' days.

Today it is a working prototype on Cloudflare, with its code on GitHub. This guide lists what IT needs to do so it can
run on the office's own systems, with staff signing in using their **office Microsoft accounts**.

---

## The short version

| # | Job | Who | Needed for |
| --- | --- | --- | --- |
| 1 | Create one Microsoft app registration for Deseret Docket | Entra admin | Everything below |
| 2 | Let staff sign in with their office Microsoft account | Entra admin | Sign-in |
| 3 | Make a shared mailbox the site sends email from | Exchange admin | All email |
| 4 | Make a shared mailbox for FiNS emails | Exchange admin + the office's FiNS contact | New bills arriving from FiNS |
| 5 | Let the site update the shared Excel bill tracker | SharePoint admin | The workbook |
| 6 | Host the site, run its scheduled jobs, back it up | Server / platform team | Running it in-house |
| 7 | Turn on Apis, the aide-de-camp's workspace | Entra, Exchange and SharePoint admins; web team | Its Outlook email, calendars, mileage log and public forms |

All seven can be done while the site is still on Cloudflare, so each one can be tested before the move. Each section
below ends with **Done when**, so you know it worked.

The settings each job produces are collected in **Appendix A**. Decisions IT or leadership need to make are in
**Appendix D**.

---

## 1. Create the Microsoft app registration

One app registration covers sign-in, email, the FiNS mailbox and the workbook.

1. Go to the Entra admin center → **App registrations** → **New registration**. Name it **Deseret Docket**, and choose
   **this organization only**.
2. Under **Certificates & secrets**, create a client secret (or upload a certificate). Write down when it expires and
   put a reminder on the calendar to replace it before then. When it expires, email stops.
3. Under **API permissions** → **Microsoft Graph**, add:

   | Type | Permission | Why |
   | --- | --- | --- |
   | Delegated | `openid`, `profile`, `email`, `User.Read` | Staff sign in with their office account (job 2) |
   | Application | `Mail.Send` | Send email from the site's mailbox (job 3) |
   | Application | `Mail.Read` | Read the FiNS mailbox (job 4) |
   | Application | `Sites.Selected` | Edit the one SharePoint site with the bill tracker (job 5) |

4. Press **Grant admin consent**.
5. **Limit the mail permissions to the site's two mailboxes.** Without this step, `Mail.Send` and `Mail.Read` would
   reach every mailbox in the office. In Exchange Online PowerShell:

   ```powershell
   New-DistributionGroup -Name "Deseret Docket Mailboxes" -Type Security -Members docket@agutah.gov, fins@agutah.gov
   New-ApplicationAccessPolicy -AppId <client ID> -PolicyScopeGroupId "Deseret Docket Mailboxes" -AccessRight RestrictAccess -Description "Deseret Docket uses only its own mailboxes"
   ```

   (Exchange's newer **RBAC for Applications** does the same job if you prefer it.)

**Done when:** these two commands say *Granted* and *Denied*:

```powershell
Test-ApplicationAccessPolicy -Identity docket@agutah.gov -AppId <client ID>
Test-ApplicationAccessPolicy -Identity someone.else@agutah.gov -AppId <client ID>
```

**Gives you:** the tenant ID, the client ID and the client secret (Appendix A).

---

## 2. Let staff sign in with their office Microsoft account

Today the site has its own usernames and passwords. The plan is for staff to sign in with their office Microsoft
account instead, so there are no separate passwords to manage and access ends when someone leaves the office.

This is already built. It only needs turning on.

1. In the app registration, add a **Web** platform with the redirect address `https://<site address>/auth/callback`.
   (While the site is on Cloudflare, that's `https://deseret-docket.pages.dev/auth/callback`; add the office address
   too after the move.)
2. Create a security group, for example **Deseret Docket Users**, and add the people who should use the site.
3. In **Enterprise applications** → **Deseret Docket** → **Properties**, set **Assignment required** to **Yes**, then
   assign the group. Only people in the group can sign in.
4. In the site's settings (Appendix A), add `MS_SIGNIN` = `on`. The sign-in page then shows **Sign in with your office
   Microsoft account**.

**What happens when someone signs in.** The first time, the site makes their account from Microsoft: name, work email,
job title, phone, and their section (matched from their job title or department). It starts with that section's usual
permissions. A site admin can then change anything on the Admin tab: what they can see and change, which parts of the
Hive and Waggle they use, or turn the account off. Each later sign-in refreshes only their name, email and title; what
the admin set is kept. The top leadership sections (which can do everything) are never given automatically.

**Done when:** someone in the group signs in with their office account and lands on the site with their name and title
filled in, and someone outside the group can't sign in.

---

## 3. Set up the mailbox the site sends from

The site sends: Hive requests to divisions (with the bill PDF attached), reminders every 24 hours to the same To and CC
people, an email to everyone in Finance when a division says a bill affects the state's finances, draft-review requests, intern assignments, and the
bill alerts people sign up for. About 20–150 emails a day during the session.

1. Create a shared mailbox, for example **Deseret Docket** `docket@agutah.gov`. A shared mailbox needs no license.
2. Add it to the **Deseret Docket Mailboxes** group from job 1, step 5.
3. Give the site's administrator **Full Access**, so they can see Sent Items.
4. Decide who reads replies sent to this mailbox (Appendix D). When someone presses Send in the site, replies go to
   that person instead.

**Test it before it's live.** Until the mailbox is added to the site's settings, every email is saved to the site's
**Outbox** (Hive → Settings → Outbox) instead of being sent. Anyone can open an email there and click its links to
see exactly what a division would get.

**Email is off until an admin turns it on.** Even with the mailbox connected, nothing is sent until an admin sets
**Admin → Email → Send emails** to On. That card also holds the allowed domains (default `agutah.gov`; an address on any
other domain is skipped and the skip is recorded in the Outbox) and the most recipients one email can have (25).

**Done when:** after `MAIL_MAILBOX` and the three Microsoft settings are added (Appendix A) and an admin turns Send
emails on, a test request to an IT mailbox arrives from `docket@agutah.gov` with the bill PDF attached, and the Outbox shows it as **Sent**.

---

## 4. Set up the FiNS mailbox

**What this is for.** The Legislature's fiscal note system (**FiNS**) emails the office when a bill gets a number and
its fiscal note is ready for the office's input. If the site can read those emails, each bill shows up in the Hive
within about 15 minutes instead of waiting for the site's next update from the Legislature (four times a day).

**The only email the site uses** looks like this. Anything else in the mailbox is left alone:

```text
From:    Fiscal Notes System <FiNS@le.utah.gov>
Subject: FiNS | FN: S.B. 28 Unnumbered Fiscal Note is Now Public
Body:    S.B. 28, Road Jurisdiction Amendments by Harper, Wayne A. has been numbered … To view the bill, click here: …
```

1. Create a shared mailbox, for example **AG FiNS Notices** `fins@agutah.gov`.
2. Add it to the **Deseret Docket Mailboxes** group from job 1, step 5.
3. Make sure email from `FiNS@le.utah.gov` isn't sent to quarantine or junk.
4. Ask whoever manages the office's account in FiNS to send the office's FiNS notifications to this mailbox (or to add
   the mailbox as a FiNS user for the Attorney General). Decide whether a person also gets a copy (Appendix D).
5. Add `FINS_MAILBOX` to the site's settings (Appendix A).
6. A site admin turns it on: **Hive → Settings → FiNS email intake → Turn on**.

The site only reads this mailbox. It never moves, deletes or marks mail, and it remembers each email so nothing is
added twice. **Hive → Settings → FiNS email intake** lists every email it read and what it did with it.

**Done when:** a "Fiscal Note is Now Public" email lands in the mailbox, an admin presses **Check the mailbox now**,
and the bill appears in the Hive Inbox marked **From FiNS email**.

---

## 5. Let the site update the shared Excel bill tracker

After each update from the Legislature, the site writes its bill list into one sheet (named **Deseret Docket**) of the
office's shared Excel tracker in SharePoint. It doesn't touch any other sheet. (Admins can also upload the tracker under
**Bills → Settings → Import bill tracker** to copy the office's existing work into the site. That needs nothing
from IT.)

1. Keep the workbook on a SharePoint team site (not a personal OneDrive).
2. Give the app **write** access to that one site:

   ```http
   POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
   { "roles": ["write"], "grantedToIdentities": [{ "application": { "id": "<client ID>", "displayName": "Deseret Docket" } }] }
   ```

3. Make sure the job that updates the site from the Legislature has the three Microsoft settings (Appendix A).

The site rewrites its own sheet each time, so tell staff not to type in that sheet.

**Done when:** after the next update, the **Deseret Docket** sheet has today's bills and the site's Updates page shows
when it last synced.

---

## 6. Host it, schedule it, back it up

### What the site is made of

| Part | What it does | Today |
| --- | --- | --- |
| Website (`site/`) | The pages people use. Plain HTML, CSS and JavaScript. | Cloudflare Pages |
| Server code (`functions/`, `lib/`) | Sign-in, the office's data, the Hive, Waggle, email | Cloudflare Pages Functions |
| Database | Accounts, the office's positions and notes, Hive requests and answers, the email Outbox | Cloudflare D1 (SQLite) |
| Legislature update (`update_docket.py` and friends) | Downloads bills, hearings and fiscal notes; writes `site/data/`; updates the workbook | GitHub Actions |
| Email job | Every 15 minutes: alerts, Hive reminders and queued requests, and the FiNS mailbox check | GitHub Actions |

### Hosting (Decision: see Appendix D)

The server code is written for Cloudflare's Workers runtime. Two options:

- **Run it as-is** with `workerd` (Cloudflare's open-source runtime), with a local SQLite file for the database. Least
  change.
- **Move it to Node.js** (for example on an office server or Azure App Service), with `better-sqlite3` for the
  database. A modest rewrite of the request handling; the logic stays the same.

Either way: serve `site/` as static files, send `/api/*`, `/respond/*` and `/review/*` to the server code, give it an
office address (for example `docket.agutah.gov`), and keep it on the office network.

**One exception to "office network only":** `/respond/` and `/review/` are the pages division staff open from email
links. If staff will answer from phones or from home, these two need to be reachable from outside. They're protected
by one-time links (Appendix C).

### Scheduled jobs

| Job | When | What runs | Needs |
| --- | --- | --- | --- |
| Legislature update | Weekdays about 6:40 am, 12:40 pm, 5:25 pm and 7:40 pm | `update_docket.py`, `intel_update.py`, `build_interim.py`, `sync_tracker.py` | `LEG_TOKEN`, the Microsoft settings, Python 3.12, internet access to le.utah.gov and graph.microsoft.com |
| Email job | Every 15 minutes | `send_alerts.py`, then `POST /api/cron/hive-tick` with the `X-Cron-Key` header | `CRON_KEY`, `SITE_URL` |
| Media availabilities | Every 30 minutes, 10 am–6 pm weekdays, January–March | `media_avail.py` | as above |

Today these are in `.github/workflows/`. In-house, use Task Scheduler, cron or Azure Functions timers to run the same
commands. The Legislature update should write straight into the folder the website is served from.

### Backups

The database is small (tens of megabytes). Back up the SQLite file every night with the office's normal backups and
keep at least 30 days. On Cloudflare today, D1's Time Travel keeps 7 days (30 on a paid plan). Restore a copy once a
session to make sure the backup works.

### Hive routing starts filled in

The Hive's routing (which divisions each title of the Utah Code goes to, and the Send and CC people for every division) is
in the code, in `lib/hive-seed.js`. The first time the site runs against a **new, empty** database, it copies that in,
so an in-house install starts with the same routing as the current site; nobody needs to upload a spreadsheet. It only
fills in parts that are empty and only runs once per database (the `hive_seeded` setting records it), so it never
overwrites what staff have entered. After that, staff change it one row or one division at a time in
**Hive → Settings** (Routing Table, Sections and their emails). If you move the existing database over instead
of starting fresh, its own routing carries over and the starting data isn't used.

**Done when:** the site loads at its office address from inside the network, the email job's history shows a run every
15 minutes, and last night's backup restores.

---

## 7. Turn on Apis

Apis is the workspace for the Attorney General's aide-de-camp. It's part of this site, at `/apis/`, and uses the same server,
database and sign-in, so there's nothing separate to host. It works without this job; these steps connect it to Outlook, the
mileage workbook, Google Maps and the public.

1. Send `/apis/*` to the server code, like `/api/*`.
2. On the app registration from job 1, add the application permissions `Mail.Read`, `Mail.Send` and `Calendars.ReadWrite`, and
   add the aide-de-camp's mailbox to the group that limits which mailboxes the app can use. Then set `APIS_OUTLOOK` to `on`.
   No access to the Attorney General's mailbox is needed: his calendar is shared with the aide in Outlook, and Apis reads it
   from there. Check that the app can read a calendar shared with the aide.
3. Give the app write access to the SharePoint site with the mileage workbook, the same way as job 5.
4. Create a Google Maps key limited to the Routes API and save it as `GOOGLE_MAPS_KEY`.
5. Let people outside the office open `/apis/apply`, `/apis/permission` and `/apis/request` without signing in, along with
   `/apis/css/*`, `/apis/js/*`, `/apis/brand/*`, `/apis/forms/*` and `/apis/api/*`. The server still refuses anything private.

**Done when:** the aide-de-camp's tab says **Microsoft 365 connected** and shows this week's events, a test trip lands in the
workbook, and each form can be sent from a phone off the office network.

---

## Appendix A. Settings

On Cloudflare these are under **Pages → deseret-docket → Settings → Variables and secrets** (type Secret). In-house,
use environment variables or the office's secrets store. Never put them in the code.

| Setting | From job | What it is |
| --- | --- | --- |
| `MS_TENANT_ID` | 1 | The office's Entra tenant ID |
| `MS_CLIENT_ID` | 1 | The Deseret Docket app's client ID |
| `MS_CLIENT_SECRET` | 1 | The app's client secret (replace it before it expires) |
| `MAIL_MAILBOX` | 3 | The mailbox the site sends from, e.g. `docket@agutah.gov`. Leave it empty and emails wait in the Outbox. |
| `FINS_MAILBOX` | 4 | The FiNS mailbox, e.g. `fins@agutah.gov` |
| `OUTLOOK_DRAFTS` | — | Optional. `on` lets **Send an email** in Outreach save the draft, with the bill's PDF, in the signed-in person's own Drafts folder. Add the application permission `Mail.ReadWrite` to the app from job 1 first, and add the people who use Outreach to the group that limits which mailboxes the app can use. Without it, people get a draft file or a filled-in message instead. |
| `SESSION_SECRET` | 6 | A long random string that protects sign-ins. Changing it signs everyone out. |
| `CRON_KEY` | 6 | 30+ random characters; the scheduled jobs send it to prove who they are |
| `SITE_URL` | 6 | The site's address, used in links in emails |
| `LEG_TOKEN` | 6 | The Utah Legislature API token (the site may only call it four times a weekday) |
| `MS_SIGNIN` | 2 | `on` to show **Sign in with your office Microsoft account** |
| `DOCKET_USERS` | — | Emergency admin logins with a username and password (from `python3 make_password.py`). Keep one in case Microsoft sign-in is down. |
| `APIS_OUTLOOK` | 7 | `on` once Apis has its Outlook permissions |
| `GOOGLE_MAPS_KEY` | 7 | Driving miles for the mileage log |
| `APPLY_OPENS`, `APPLY_CLOSES` | 7 | The council application's dates, as `YYYY-MM-DD` |
| `APIS_PUBLIC` | — | The public forms' address, only if it isn't this site's `/apis/` |
| `RESEND_API_KEY`, `MAIL_FROM` | — | An outside email service, used only if Outlook isn't connected |

**Updating the office's copy.** When you merge a new version, keep your own `hiveSections` in `site/config.json`: saved bills and
accounts point to the ids in it. Everything else in that file can take the new version. The database updates itself the first time
the site runs.

**Apis.** The aide-de-camp, and only the aide-de-camp, gets the Apis tab. It follows the person's section: **Admin → Accounts → Edit →
Section → Aide-de-camp**. Giving it to a new aide takes it off the last one, and what's saved in Apis stays for the new one.

## Appendix B. Checklist to confirm everything works

1. Sign in with an office account (job 2).
2. In the Hive, send a test bill to a division whose contact is an IT mailbox. The email arrives with the bill PDF
   attached and the CC people copied (job 3).
3. Open the email's **Probable impact** link and fill in the form. Answer yes to State fiscal impact, add a position at
   150% of an FTE: it should refuse. Change it to 50%, add an expense, review, and confirm. Finance gets an email and the
   bill shows on Hive → Finance review.
4. Press **Remind** on a waiting bill. The reminder arrives.
5. A FiNS "Now Public" email becomes a Hive card (job 4).
6. The workbook's **Deseret Docket** sheet updates after the next Legislature update (job 5).
7. The scheduled jobs show regular runs, and a backup restores (job 6).

## Appendix C. Security

- Every page and email is marked "Attorney Work Product / Attorney-Client Communication."
- Staff sign in with their office Microsoft account; only members of the Deseret Docket Users group can. Guests see
  only public bill information. Signed-in staff see what an admin allows. The Executive Team gets the Hive
  automatically; interns see only the parts an admin turns on and can't change anything. Only admins, and people an
  admin allows, can download the bill list, and the file is marked Draft and Attorney Work Product.
- Email answer links work without signing in. Each one is a random 160-bit code for one division and one bill, works
  only for that request, and expires after 45 days. Those pages are hidden from search engines and can't be embedded
  in other sites.
- The app can use only the site's two mailboxes (job 1, step 5), the aide-de-camp's (job 7), and the SharePoint sites it's given (jobs 5 and 7).
- Apis holds students' records, and they're minors. Only the aide-de-camp can open them, not other admins.
- Every Hive action (sent, reminded, answered, rerouted, entered in FiNS) is logged with who and when, every email is
  kept in the Outbox, and every FiNS email the site reads is logged.
- The site doesn't send office information to any AI service.
- When someone uploads a spreadsheet, the page loads the SheetJS library from `cdn.sheetjs.com`. If the intranet
  blocks outside sites, host that file locally.

## Appendix D. Decisions needed

| # | Decision | Who |
| --- | --- | --- |
| 1 | Run the code as-is on `workerd`, or move it to Node.js / Azure App Service | IT |
| 2 | Whether the email answer pages must work off the office network (phones, home) | IT and leadership |
| 3 | Who reads replies to the site's mailbox | IT and the Hive point of contact |
| 4 | Whether FiNS emails go only to the FiNS mailbox, or a person also gets a copy | The Hive point of contact |
| 5 | Client secret or certificate, and who replaces it before it expires | IT |
| 6 | Who belongs to the Deseret Docket Users group | Leadership |
| 7 | How long to keep the database and the Outbox | Records officer |
