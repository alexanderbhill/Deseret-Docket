# Deseret Docket

A Utah legislative bill tracker for the office: every numbered bill and unnumbered bill file, hearings,
sponsors, fiscal notes, the state budget, meeting transcripts, and the office's own departments,
divisions, designations, priorities, assignments and notes.

Live site: https://deseret-docket.pages.dev (Cloudflare Pages, connected to this repository)

## Who sees what

- **New visitors** land on the sign-in page, which also has **Create account** and a tour of the features.
  Account requests (name, email, section, chosen username and password) wait on the Admin tab until an
  admin approves them and picks their permissions.
- **Guests** ("Browse as a guest") see public information only: bills, bill files, hearings, legislators,
  the budget, transcripts, Daily Updates and Learn. No office positions, notes, assignments, committee
  positions, Hive, Watching list or email alerts. Nothing a guest changes is saved.
- **Admins** are the logins in the `DOCKET_USERS` secret. They see and change everything and manage the
  other accounts on the **Admin** tab.
- **Invitations:** on the Admin tab, **Invite someone** sets a person's permissions first and opens an email draft
  (Outlook or Outlook on the web) with a one-time sign-up link that works for 14 days. They choose their own username and
  password and are signed in right away, with no approval step.
- **Members** are accounts an admin makes on the Admin tab. For each one the admin picks what they can
  change, whether they see the office priority and notes, and which bills they see (all, certain
  departments, only bills assigned to them, or a list), and whether they can open the **Hive**.
  New accounts can't see priorities.

## Signing in with Microsoft

When `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` are set and `MS_SIGNIN` is `on`, the sign-in page offers
**Sign in with your office Microsoft account** (`lib/msauth.js`). The first sign-in makes an account from Microsoft:
name, work email, job title, phone, and a section matched from the job title or department, with that section's usual
permissions. Admins change anything afterward on the Admin tab; later sign-ins refresh only the name, email and title.
Disabled accounts can't sign in. Leadership sections are never given automatically.

## Where the settings live

- **Admin:** account requests, accounts and permissions (including which parts of the Hive an intern can see, and who
  can download the bill list), invitations, and **Office divisions** (add a division to a department or take one off the
  lists; settings key `org_divs`, applied by `lib/orgdivs.js` on the server and `applyOrgDivs` in `site/app.js`).
- **Bills → View settings (everyone signed in):** the gear button picks which view the Bills page opens to (saved as the
  `billView` pref; every bill and bill file by default, which guests always get).
- **Bills → Settings (admins):** the shared bill tracker workbook, importing the office's Excel tracker, association
  positions, and the Session wrap-up switch.
- **Budget → Settings (admins):** the office budget request.
- **Hive → Settings** (every tile but the first starts folded up): the **Routing Table**, the Outbox, automatic summaries, the suggestion accuracy meter (hide it or
  start it over), the **Hive workbook** (a SharePoint Share link and the columns to fill in; `sync_tracker.py` writes it
  four times a day), **Sections and their emails**, and (admins) the FiNS email intake.
- **Waggle → Settings:** who gets the interns' reports, where interns watch floor time, and (admins) the Legislature's intern list.
  Floor times change daily, so each day's plan has its own; interns always go to floor time.

## What's in this repository

- `site/index.html`, `site/app.js`, `site/style.css` – the website. Each newer feature has its own file:
  `hive.js` (Hive), `hiveadmin.js` (the Bills page's office fiscal note column and the Admin tab's Hive cards: intern access, FiNS email intake, bill tracker import), `office.js` (association-position and budget uploads), `intel.js` (floor watch,
  collisions, run-before, media, follow the money), `legis.js` (legislator profiles), `learn.js`
  (Learn the Legislature: games, Capitol quirks, the sponsor ranking under “Members and their bills”, a
  leaderboard stored in the `lgboard` setting, and “Who said it?” quotes people add, stored in `wsquotes`), `wrap.js` (session wrap-up and prep packets), `tour.js` (tour and Help menu), `map.js` (Learn → District map game and the reference map), `guides.js` (Learn → How a bill becomes law, including the budget), `agguide.js` (Learn → the AG's Office, explained, including the org chart's photo-and-bio cards, stored in the `agpeople` setting), `aggame.js` (Learn → AG Office Showdown, a timed quiz on the office), `tracker.js` (the shared Excel bill tracker card and its Admin settings), `hearshare.js` (the Share button on hearing tiles), `outreach.js` (the Outreach tab), `review.js` (Outreach → Draft review), `activity.js` (the activity log, Outreach → Legislators and Quick log), `interim.js` (the Interim tab and rumor bills), `meetgame.js` (Learn → Meet the Legislature and the Birthday hunt), `waggle.js` (Waggle: the lead intern's daily intern assignments and the interns' reports), `tables.js` (frozen columns and the top scroll bar on wide tables), `changes.js` (Help → About: what's new and usage stats), `staff.js` (staff hover cards and contact lists), `internguide.js` (the Legislative Intern Guide), `hover.js` (hover cards for committees, divisions and legislators, and pie-slice labels), `demo.js` (walk-through demos of Hive, the email alerts and Draft review with Outlook connected)
- `site/overview.js` – the overview with pictures, shared by the sign-in page and Help → Features
- `site/fnagency.js` – which agencies a fiscal note puts a cost on (the OAG, HHS, DEQ … tiles in the Bills page's Fiscal impact column) and
  how that column sorts. Add an agency or change an acronym in `FNA_LIST`
- `site/config.json` – departments, divisions (with the keywords used to suggest a division),
  designations and priorities. Edit and commit to change the lists.
- `site/data/` – bill, budget and legislator data; rewritten by the weekday update, don't edit by hand
- `site/geo/` – district shapes (`districts.json`) and the cities or counties each district covers (`where.json`), from Utah's UGRC. Districts are fixed through 2032; rebuild with `python3 tools/build_districts.py` after redistricting
- `functions/_middleware.js` – sign-in; lets guests through and tells the API who is signed in
- `functions/api/[[route]].js` – office information, accounts, each person's Watching list and email sign-ups,
  stored in the Cloudflare D1 database bound to the Pages project as `DB`
- `functions/respond/` – the no-sign-in pages division staff open from Hive emails (the impact form: regulatory impact, state fiscal impact with personnel and other expenses, confirm page)
- `docs/IT-HANDOFF.md` (and `.docx`) – everything IT needs to set up
- `functions/review/` – the no-sign-in pages divisions open from Draft review emails
- `lib/` – shared sign-in code, Microsoft Graph for Outlook email (`graph.js`), the FiNS email intake (`fins.js`), the activity log (`activity.js`), the landing page, Hive email logic, Outreach storage and follow-up reminders (`outreach.js`), Draft review emails and reminders (`review.js`) and the honeybee logo
- `intel_update.py` – newspaper mentions and sentiment, plus `data/ag.json` (the AG's office in the news, its press releases and AG Brown's op-eds); runs after each data update
- `media_avail.py` – transcribes and summarizes House/Senate media availabilities (`.github/workflows/media.yml`)
- `update_docket.py` – downloads bills, bill files, fiscal notes, text changes, transcripts, COBI budget
  data and appropriations meetings. Legislators, committees, votes, earlier sessions and the budget each run with a time
  limit (`phase`): one that hangs or fails keeps the last update's file, so the bill data always publishes. Bill text
  links point at the Legislature's PDFs, not the XML the site reads.
- `send_alerts.py` – writes the email alerts
- `.github/workflows/update.yml` – the weekday data update
- `.github/workflows/email.yml` – sends due emails every 15 minutes

## Settings

Cloudflare Pages → deseret-docket → Settings → Variables and secrets (type **Secret**):

| Name | What it is |
| --- | --- |
| `DOCKET_USERS` | Admin login lines from `python3 make_password.py`, one per line |
| `SESSION_SECRET` | Long random string. Changing it signs everyone out |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | The office's Microsoft app registration (from IT). Used for Outlook email and the FiNS mailbox |
| `MAIL_MAILBOX` | The Exchange shared mailbox Deseret Docket sends email from (Microsoft Graph `Mail.Send`). Unset = emails wait in the Outbox |
| `FINS_MAILBOX` | The Exchange shared mailbox FiNS notifications go to (Microsoft Graph `Mail.Read`); see **FiNS email intake** below |
| `RESEND_API_KEY`, `MAIL_FROM` | Fallback only, if Outlook isn't connected: Resend's API key and a sender on a domain verified in Resend |
| `CRON_KEY` | Any long random string (30+ characters). Must match the GitHub secret below |

GitHub → Settings → Secrets and variables → Actions:

| Name | Kind | What it is |
| --- | --- | --- |
| `LEG_TOKEN` | Secret | Your Utah Legislature API token |
| `CRON_KEY` | Secret | Same value as in Cloudflare |
| `SITE_URL` | Variable (optional) | Only if the site moves off https://deseret-docket.pages.dev |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | Secrets (optional) | A Microsoft 365 app registration (from IT) with Microsoft Graph permission to edit the shared bill tracker workbook. Without them the sync only builds the Updates-page preview |

After changing Cloudflare settings, redeploy (Deployments → latest → Manage deployment → Retry deployment).

Everything IT has to do (hosting, Microsoft single sign-on, the app registration, the two mailboxes, the workbook,
scheduled jobs, backups) is in **`docs/IT-HANDOFF.md`** (also `docs/IT-HANDOFF.docx`).

## Other settings in `site/config.json`

- `sessions`: start and sine die (11:59 p.m. on the last night) for the countdown bar, plus key deadlines.
- `pronouns`: she/he for legislator cards, by legislator id. Anyone not listed is guessed from their first name.
- `newsFeeds`: the newspaper RSS feeds used for each bill's News tab.
  A story is tied to a bill by its number, or by its title only when the story is also about legislation (`about_bill` in `intel_update.py`).
- `legNews`: the Utah signals and exclusions for Updates → Legislature in the news.

The Session wrap-up tab turns on by itself in the last week of a session; an admin can switch it on early
on the Admin page.

## The Apis tab

Apis is the aide-de-camp's workspace: the Student Advisory Council, the vehicle and mileage log, event briefing cards, photos,
thank-you notes and birthdays. It belongs to one person: whoever's section is **Executive → Aide-de-camp** (Admin → Accounts →
Edit → Section; admins set in `DOCKET_USERS` pick it under Your account → Your profile). It's automatic, nobody else gets it (admins
included), only an admin can set it, and giving it to someone takes it off whoever had it. The tab, to the left of Updates, opens `/apis/`.

- `site/apis/` – its pages: `index.html` (the workspace), three public forms (`apply.html`, `permission.html`, `request.html`), and
  `js/` with a file per tab. Its look is its own (`css/apis.css`). Apiary → Maintaining says which file controls what.
- `functions/apis/[[path]].js` – who may open what, checked on every request. The forms, and the files they load, need no sign-in.
- `lib/apis.js`, `lib/apis-graph.js` – its server code. It saves in this site's database, in tables that start with `apis_`, which
  no other part of the site reads: they hold students' records.
- Emails from Apis go out from the aide's own mailbox when they press Send. They aren't part of the Outbox or the
  **Send emails** switch.
- Settings (all optional): `APIS_OUTLOOK` (`on` once IT has added the permissions in docs/IT-HANDOFF.md, job 7; until then emails
  open as Outlook drafts), `GOOGLE_MAPS_KEY` (driving miles), `APPLY_OPENS` and `APPLY_CLOSES` (the council application's dates,
  `YYYY-MM-DD`), `APIS_PUBLIC` (the forms' address, if it isn't this site's `/apis/`), and `MS_MILEAGE_DRIVE_ID` and
  `MS_MILEAGE_ITEM_ID` (only if the workbook's Share link can't be used).

## Hive in short

1. An admin turns on **Can open the Hive** for the point of contact (Admin → Edit).
2. The Hive sends only to the sections listed under **Sections and their emails**, in one A-to-Z list; it doesn't use the
   office's departments, and it never falls back to accounts in a section (`contactsFor(…, { accounts: false })`). The
   Routing Table's menus offer exactly that list. An office division joins it when the table names it or someone adds it by
   name, and stays until it's removed there (settings key `hive_listed`).
   **Routing Table** (Hive → Settings, first tile; settings key `hive_coderoutes`, `POST /api/hive/coderoutes`) lists every
   title of the Utah Code. Clicking a title's number lists its chapters (`GET /api/hive/code`); **Give it its own row**
   lets a chapter go to its own divisions, and every other chapter goes where the title goes. A bill matches the most
   specific row with a division (`63G-2-201` under `63G-2`, then title `63G`). Names always come from the Legislature's
   Code index (`lib/utah-code.js`; run `python3 tools/build_code.py` when the Code changes). `lib/routes.js` folds chapters
   that go where their title goes into the title, for uploads and, once per database, for tables from before Dec. 27, 2026
   (`titlesOnly` in `lib/hive.js`; the earlier table is kept under the settings key `hive_coderoutes_before`).
   **Keyword rules** (settings key `hive_wordroutes`, `POST /api/hive/wordroutes`) are part of the table: one or more words
   separated by commas (any one is enough), an optional section of Code the bill also has to change, and divisions. A rule
   with a section shows under it; the rest are at the bottom. Whole words in any case, plurals included; `!` or a star
   matches any ending (`prosecut!`), and Westlaw's connectors work (`attorney general /10 enforc!`; see `site/search.js`). A rule looks at the title, summary and highlighted provisions, or at the full bill text when
   **Also look in the full bill text** is checked. Its divisions are added to the Code rows', never instead of them. The
   matching is in `site/assess.js` (`wordHits`), shared by the browser and the server; the server doesn't load whole bill
   texts, so the browser names the full-text rules it matched. Bills nothing matches fall back to the AI or subject suggestion.
   **Import a spreadsheet** reads the office's routing workbook: the **first sheet** has a Code reference column, Division(s)
   (one per line; "Division (agency)" is read as the division) and Send To / CC email columns. A division the site doesn't
   know becomes a custom division with its emails. Other sheets are only references (an email directory, Fiscal Note Rules).
   **Download .csv** exports the table, with names and emails if wanted.
3. New bills and every new substitute appear as cards in the **Inbox**. Confirm the division(s) and press
   Enter. Everything queued in one sitting goes out as one email per bill and division (with that bill's PDF attached) when the POC leaves the
   dashboard, signs out, presses **Send now**, or after 10 idle minutes.
4. Divisions answer from the email: **No impact** (no state fiscal impact, regulatory burden on business, or new
   duties), **Probable impact** or **Wrong section** (who should get it). The links work without signing in, so anyone
   with the email can answer for that section; the email says so, lists every division that has the bill, and says whom to email about substantive changes. A bill that came in by FiNS email shows no automatic assessment. Otherwise each card's automatic assessment covers each of those kinds of impact separately (`kinds` on the card's
   `ai`), with the specific provision, fiscal note line or Code section behind it.
   The **Probable impact** form has two parts. **Regulatory impact**: FiNS's regulatory burden question, Burden Estimate
   and Impact Explanation (up to 8,000 characters). **State fiscal impact**: yes or no. Yes opens **Personnel** (each new
   position, its time as a percent of an FTE or as hours in a fiscal year, 2,080 hours = 1 FTE, and an optional work
   location; as many as needed), **Other expenses** (description, amount, ongoing or one-time), Code sections and an
   explanation, with a running total: the positions in FTEs and hours (Finance prices them; the site doesn't guess rates)
   and the other expenses in dollars.
   Suggested answers come from the bill. A confirm page comes before anything is saved. A yes on State Fiscal Impact
   emails everyone whose account is in the **Finance** section (plus anyone under Who gets requests → Finance) and puts
   the answer on Hive → **Finance review**, where Finance marks it reviewed (`fin_review` on `hive_requests`,
   `POST /api/hive/finreview`; only once the division has answered). A regulatory impact alone doesn't go to Finance.
   Any new or changed answer clears its Reviewed mark, and clears the card's **Entered in FiNS** mark with a note in its
   history ("Answer changed after it was entered in FiNS. Check FiNS.").
   **Finance permission level:** every account in the Finance section gets it automatically; an admin can give it to anyone
   else under Admin → Edit. Finance sees every Probable impact answer in full, uses Answered → Download .csv, and checks
   Entered in FiNS (`POST /api/hive/finsdone`, who and when are logged) and Reviewed by Finance. Finance can't route,
   remind or change settings, and never gets contact lists, recipient emails or tokens.
   Each division's first email attaches the bill PDF and links to the bill on le.utah.gov.
   Each email also names the other divisions that have the same bill.
5. Unanswered requests get a reminder every 24 hours, up to 7, to the same To and CC people. **Remind** on a card sends one
   now and asks whether it replaces the next automatic one or goes in addition. (Older contacts had a separate division
   director list; it's still copied, and shows as CC once the contacts are saved again.)
6. **Who opens it:** admins, accounts with "Can open the Hive", and every Executive section except Intern and Lead
   Intern (automatic, in `lib/auth.js`). Interns see only the parts of the Hive turned on for them under **Admin → Edit**,
   and can't change anything. The server builds every Hive response (`hive/state`, `hive/responses`, `hive/log`,
   `hive/summary`) from these permissions (`hiveLevel` in `functions/api/[[route]].js`): interns and other accounts get
   status only, with no dollar amounts, answer text, names typed into answers, recipient emails or tokens.
7. **Bills page:** the **Office fiscal note** column shows ✗ (not answered), ✓ (answered), ⚑ (left out) or ○ (no request needed, on older cards);
   hover or tap it for the whole story. `GET /api/hive/summary`.
8. Until Outlook (`MAIL_MAILBOX` + `MS_*`) or Resend is set up, emails are saved to the **Outbox** instead of sent.
   **Admin → Email → Send emails** is a master switch, **off until an admin turns it on** (settings key `email_cfg`): while
   it's off every email, alert emails included, goes to the Outbox marked "Not sent: email is turned off". Every To, CC and
   Reply-To address is checked first (format, no line breaks, no duplicates, the allowed domains, default `agutah.gov`, and
   at most 25 recipients); skipped addresses are noted in the Outbox, and an email with no valid recipients isn't sent. The
   Hive log and the Draft review trail say what really happened: emailed, saved to Outbox (email is off), saved to Outbox
   (email isn't set up), or failed. Changes to the switch are logged (`GET/POST /api/email`, admins).
9. The answer pages (`/respond/…`, `/review/…`) never record anything when they're opened: only a POST from a button
   press does, so email link scanners can't answer for anyone.
10. **Routing sends only the bill and the divisions.** `POST /api/hive/route` takes `{ id, divisions }` and
   `POST /api/hive/clear` takes `{ id, out: true }` (or `{ id, undo: true }`). The server checks the divisions against the
   Hive's list and works out the assessment, title and bill PDF itself with `site/assess.js` (the same code the Inbox
   card uses) from `site/data/<session>/hive/<BILL>.json`, which `tools/build_hive.py` writes in each data update. So
   nothing long or full of bill text is posted from the browser, and the firewall doesn't need exceptions for it.
   Repeating a request (a double click, a held-down Enter) changes nothing, and the queue is claimed before it's
   emailed so two sends at once can't email a division twice.
11. **Hive → Settings → Automatic summaries** (settings key `hive_opts`) turns the automatic assessment off or on: on
   Inbox cards, in request emails and in the explanations filled in on the Probable impact form. Routing suggestions
   don't change.

In the Inbox, **Leave out** (key `L`) takes a bill out of the fiscal note process: the card is flagged (status
`excluded`), nobody is emailed, and it's listed under **Left out** (a flag in the Bills page column) until **Put back**.
**Add sections** on a card adds several sections at once. On **Needs attention**, **Remove** takes a row off
(`POST /api/hive/drop`); with nothing else on the card, the bill goes back to the Inbox. On **Waiting**, **Pause
reminders** stops a bill's automatic reminders for 1, 3 or 7 days or until turned back on (`POST /api/hive/pause`,
`rem_pause` on `hive_cards`). The **Leaderboard** ranks sections by the share of their requests they answer times a speed
factor (answering everything in an hour beats answering half in ten minutes), gives them names like Queen Bee and Busy
Bee, and **Share the standings** makes a picture to text or email.

**Answered** opens on every answered bill (also: fiscal impact, not in FiNS yet, no fiscal impact), and **Open in Excel**
opens the Hive workbook. Everyone who can see
Answered can switch the filter.

Hive's Inbox and status lists have a **Sort** menu (oldest first by default) and the Inbox has **From Legislature** (only
cards from the le.utah.gov data update). **Who gets requests** has one **Executive** entry: a request for any Executive section
goes to it (`hiveUnit` in `lib/hive.js`); people keep their Executive titles on their accounts. **Answered → Download Excel file**
(full Hive or the intern "status" panel) exports every division response for the last 24 hours, 7 days, the session or
custom dates (`POST /api/hive/responses`), logged in `hive_log` under `_export`.

### FiNS email intake

Hive → Settings → **FiNS email intake** (admins). When the office's FiNS notifications go to the `FINS_MAILBOX` shared mailbox, the
15-minute email job reads new mail there (`lib/fins.js`). Each "FiNS | FN: … Unnumbered Fiscal Note is Now Public"
email, and each "Input for Fiscal Note" email (body: "… has been assigned for a Fiscal Note"), becomes a Hive card right away
(marked **From FiNS email**), before the next Legislature data update. Both kinds for the same bill make one card with both
emails in `meta.emails`; the intake log shows which kind each was (`fins_mail.kind`). Every other email is logged and skipped. Turn it on or check now on the Admin tab.

## Email updates

Signed-in people turn on email updates under Updates → **Get updates by email**. They go to the email on the person's
account (already checked when the account was approved), so there's no confirmation email; settings can be changed or
turned off any time (`GET/POST /api/mysub`, stored in `email_subs` with `confirmed = 1`). The older sign-up by email
address with a confirmation link (`/api/subscribe`) still works for links already sent. A signed-in call to it always
uses the account's email (a typed address is ignored); for a guest, a link to the account with that address waits in
`pending_user` and is applied only when the confirmation link is clicked, and it never replaces a sign-up's account.

## Tests

`bash tests/run.sh` checks every JavaScript file's syntax and runs the regression tests in `tests/` (Node 22's test
runner, with an in-memory stand-in for the D1 database).

## Session data

The site shows the 2027 General Session (`DEFAULT_SESSION` in `site/app.js`). Signed-in people can switch to 2026 under
**Account → Session data** (saved to their account); guests always see 2027.

## Bills → Settings → Import bill tracker

Upload the office's Excel bill tracker (or a CSV), match its columns to Deseret Docket's fields (bill #, position,
department, division, assigned to, notes, AG office action, priority, each association's position), check the preview
(new, updates, conflicts, errors), choose who wins each conflict, and import. **Undo it** reverses the last import. The
column matches are saved in the `import_map` setting. `POST /api/bills/import`.

## Making changes

Every commit to `main` republishes the site in about a minute. To undo a bad change: Cloudflare →
Deployments → pick an earlier deployment → **Rollback to this deployment**.

## The shared bill tracker workbook

- **Bills → Settings → Bill tracker workbook:** paste the workbook's Share link, the name people see, the sheet Deseret Docket fills in
  (default “Deseret Docket”; no other sheet is touched), which bills (the office list or every bill) and the session.
- **Who sees it:** admins always; anyone else only with Admin → Edit → **Can see the shared bill tracker workbook**. They get a
  card on the Updates page with the link, the last sync and a preview.
- **Sync:** `sync_tracker.py` runs as the last step of each weekday data update (four times a day, right after the
  Legislature data), using the `MS_*` secrets above.
- **Downloads:** only admins, and accounts an admin gives "Can download the bill list", see the Download Excel file buttons. Files are named `Draft <session> Bill Tracker <date>.xlsx` (made in the browser by `site/xlsx.js`: navy heading row, alternating rows, column widths that fit, frozen heading, filters) and end with the Attorney Work Product line. The shared workbooks get the same look when `sync_tracker.py` writes them.

## Departments that aren't bill designations

A department or division with `"designate": false` in `site/config.json` (today: the **Executive** department, and
**Administration → Finance**) is used for accounts, Hive routing, the implementation tracker and the org
chart, but is never offered as a bill's department or division. `hiveSections` in `site/config.json` lists the
permanent Hive-only sections from the routing sheet (Tax, Litigation, GRAMA …), shown under **Other sections**; they
keep their `cu-…` ids. Hive → Settings → **Custom divisions** adds more routing-only units (a name and Send/CC emails),
stored in the `hive_customdivs` setting.

## Waggle (interns)

Waggle was called Beeline, and the Hive was called the Fiscal Hive. Older databases are renamed the first time the new code
runs (`renameOld` in `lib/hive.js`). Waggle's logo is in `site/brand/` (`waggle.svg`, `waggle-mono.svg`, `waggle-16.svg`).


The lead intern's desk, and each intern's assignments and reports. Server code in `lib/waggle.js`; tables `waggle_days` and `waggle_reports`; settings key `waggle`.

- **Who:** accounts in **Executive → Intern** see their own assignments. **Executive → Lead Intern** starts with the intern permissions plus
  **Runs Waggle** (Admin → Edit), which every admin also has.
- **Plan a day:** pick the day (tomorrow by default; any past session day works for practice). Every committee meeting shows by morning and
  afternoon with its agenda. ⚑ flags mark items likely to matter to the office: an office position, priority, division, assignee or association
  position, a fiscal note or bill text naming the Attorney General, or the AG coming up in an earlier hearing. Click a ⚑ to add
  or remove one. Meetings with a flag start out covered. Pick interns from the dropdowns or press **Auto-rotate**; set floor time (House or Senate
  for each intern) and who covers the media availability; add a note; **Send assignments** emails each intern their day (time, room, agenda link and
  flagged items). Plans save on their own.
- **Rotation:** Auto-rotate gives each meeting the intern who has covered that committee least, keeps everyone's House and Senate time even
  (committees plus floor), switches chambers between morning and afternoon when it can, and keeps both chambers covered during floor time.
  **Rotation so far** shows the tallies.
- **Reports:** interns open each assignment and get a report filled in from the agenda, the committee's actions and votes, the minutes and transcript
  (with any mention of the AG's office), or for floor time, the day's floor actions. For a media availability it pulls the summary, topics and the
  transcript lines about each bill. They fix anything wrong, check off every part, add notes and send it in.
- **Compile and submit:** Waggle → Reports shows each report as it comes in, who wrote it and what's missing. **Submit report** emails the compilation to
  whoever has the section Chief Deputy Attorney General or Director of External Relations (on by default, with the email on their account; unchecking
  them stores their username in the `waggle` setting's `skip`) plus anyone else with an account picked under Waggle → Settings (stored in `to`).
- **Intern guide:** `site/internguide.js`. Interns (Executive → Intern or Lead Intern) and all admins see it on Waggle → Intern guide; interns also get a link at the top of Waggle
  and as a pop-up the first time they sign in (the `guideSeen` pref). Names come from accounts by section; `site/staff.js` makes the hover cards (phone and
  email from Your account → Your profile, photo and bio from the org chart) and holds the office contacts who may not have accounts.
- **See how Waggle works** (top of the tab) walks through the whole day as a demo, built from a real agenda; nothing is saved or sent.
- **Today's meetings:** the day's committee meetings come in from le.utah.gov by themselves; the card at the top of
  Plan a day says how many and lets the lead intern add any that are missing (how many to add, then name, time, chamber,
  room and agenda link for each). Added meetings (`manual` in the plan) save with the plan, sort into the morning or
  afternoon list by time, and are assigned and reported on like any other.
- **Day plan:** the fixed parts (morning committees, floor time, afternoon committees) stay; **Settings → Day plan events**
  holds the extra events each new plan starts with (Lunch, specialty meetings such as SWAP and ULELC, anything else), each
  renamed, retimed, assigned or dropped per day. A **suggested kind of day** comes from that day's committee calendar (floor
  times aren't in the downloaded data, so "Multiple floor times" is picked by hand); later calendar changes are flagged, never
  applied on their own. **Day on the Hill** shows Rotunda events from `site/config.json` → `sessions` → `dayOnTheHill`.
- **Top Dog for the Day** comes off every other assignment that day (the lead can add them back). **Committee requests**
  (`waggle_requests`) close at the cutoff in Settings (default 5 p.m. the day before). **Swaps and hand-offs**
  (`waggle_swaps`, every step logged) change the saved plan when accepted; the lead can cancel or reverse them.
  **Fairness** counts what each intern covered on saved days, so hand changes and swaps rebalance the next Auto-rotate.
- **Media availabilities** live only in Waggle (no longer on Updates), scheduled under Lunch for the House and the Senate. A bill named in a media availability
  gets a **Media avail.** tag and a "Said at media availabilities" section on its page with the line and a link to the video.
- Until email is connected, assignment and report emails wait in Hive → Settings → Outbox.

## Outreach

The relationship side of the session, for admins and anyone with Admin → Edit → **Can use Outreach**:

- **Draft review:** every draft out for the office's review, in three columns by whose turn it is: **Waiting on us**, **Waiting on
  divisions** and **Waiting on the drafter**, each with how long it's been there.
  1. **Log a draft** when one comes in from the drafter (LRGC), a sponsor or a stakeholder: the bill or bill file, version, who it's from
     and their email, the legislators to copy, a link to the draft, the point of contact, the divisions and the due dates.
  2. **Send to divisions** emails each division (its people under Hive → Settings → Who gets requests) with **No concerns** and
     **Send comments** buttons. They answer without signing in; comments can include suggested language. A division that answered some
     other way can be recorded with **Record answer**.
  3. One reminder goes out by itself on the due date (or two days after the request with no due date); **Remind** sends one any time.
     When the last division answers, whoever sent it gets an email with every answer and any redlines.
  4. **Send feedback back** drafts the email to the drafter from the divisions' comments (with or without division names). Open it in
     Outlook or Outlook on the web, send it, then press **Yes, mark it sent back**.
  5. **Log a reply or call** adds to the draft's trail; **New version came in** closes the round and starts the next one with the same
     people and divisions. The bill page (or the bill file's page) shows its draft review too.
  Until email is connected, the division emails wait in Hive → Settings → Outbox. **See it with email connected** walks through how
  it works once Outlook is hooked up (spotting drafts in the POC's inbox, sending from their own mailbox in the drafter's thread, and
  logging replies automatically), which would need Microsoft Graph Mail.Send and Mail.Read permissions on the mailboxes of the people who use it.
- **Meetings:** who the office met with (legislators, staff, stakeholders), who from the office went, bills discussed, notes and a follow-up date.
- **Asks:** what the office asked each legislator for, what they said or committed to, status, owner and follow-up date.
- **Testimony:** pick a bill and get a two-minute draft built from the office position, what the bill does, the divisions it touches,
  the fiscal note and Hive estimates, earlier versions and association positions. Edit, rehearse against a timer, save, copy or print.
- **Amendments:** language requests tied to the bill's page and lines, with status and owner.
- **Interim:** study items for each interim committee, with the division affected and who's preparing.
- **Overview:** the walk-through, the wish list, what's due this week, committee meetings in the next two weeks that need testimony, recent meetings, and sponsors of
  bills the office has a position on that nobody has met with yet.
- Every bill page (Hearings and debate tab) and legislator profile shows the office's outreach with them.
- **Birthdays:** the Birthday hunt list (plus the workbook import), soonest first. Reminder emails go to whoever holds
  Executive → Director of External Relations when each is sent (none: nothing sent, and Outreach and Admin show a notice).
  The Director (or an admin) picks off, daily, the day before, weekly (Monday or Friday) or monthly (first or last day) here
  or in Your account; setting `bday_rem`, sent by the 15-minute email job (`bdayTick` in `lib/outreach.js`).
- Follow-up dates you own show as a badge on the tab; the 15-minute email job emails the owner once a follow-up comes due
  (owners need an account with an email address). Stored in the `outreach` table.

### Wish list and language

Outreach → **Wish list** keeps ideas for future sessions in three lists (OAG wish list, client wish list, outside ideas),
like the office's spreadsheet (**Import your spreadsheet** reads it: section rows, then Priority, To Do, OAG Team or Group,
Summary, Next Steps, OAG POC). Each idea moves from Idea to Writing the language, Language ready, Sent to sponsor or
drafter, Bill file opened, Numbered bill and Passed (or Parked). Open an idea to type or attach the language,
**Get the divisions' input** (starts a Draft review of the office's own language) and **Send to the sponsor and drafter**
(an email from you in Outlook).

- **Redlines:** divisions can answer a Draft review by attaching a marked-up Word or PDF file instead of (or as well as)
  typing comments. Files are kept in D1 (`files`, `file_parts`; `lib/files.js`), up to 10 MB each, attached to the
  "everything's in" email and downloadable from the review.
- **Emails come from the sender:** division emails are written as a note from whoever pressed Send, signed with the name
  and title in **Your account → Your profile**, sent under their name, and replies go to their email. Admins whose
  login is in `DOCKET_USERS` set their name, email and section there too (stored in `profiles`).
- **Testimony** suggests the committee meetings a bill is on the agenda for (or pick another), and greets that
  committee's chair by name.
- **Interim** lists the Legislature's study items under each interim committee, from `site/data/interim.json`.
  `build_interim.py` reads the year's approved list (the PDF link in `site/config.json` → `interimStudyItems`; add
  next year's when the Legislative Management Committee approves it, usually in April) at the end of the data update.
- The walk-through at the top of Outreach → Overview (`site/outdemo.js`) shows the whole loop.

## Interim

Admins, and accounts with Admin → Edit → **Can use Interim** (older accounts follow their Outreach setting):

- **Rumor bills:** bills someone heard are coming: who's carrying it, how the office heard, how sure (whisper, likely,
  confirmed), the divisions it would touch and words to watch for. When a bill file or bill appears with the same
  sponsor or words in common, the card (and Interim → Overview) offers it; **That's it** links them. **Get the divisions'
  input** starts a Draft review, like a wish list idea.
- **Wish list** and **Study items** moved here from Outreach (old links redirect).
- A bill's page shows when it came from a rumor or the wish list.

## The activity log

Outreach → Activity log and Interim → Activity log list one line for everything that happened, written automatically:
each save in Outreach and Interim (new item, status change, follow-up, bill linked, point of contact), every Draft
review step, and each division that answers from its email. Stored in the `activity` table (`lib/activity.js`).

**Outlook, later:** a sync job (with a Microsoft Graph app registration: Calendars.Read, Mail.Read) can post calendar
meetings and emails with legislators to `POST /api/cron/activity` with the `X-Cron-Key` header:
`{ "events": [{ "at", "by", "src": "outlook-cal" | "outlook-mail", "what", "title", "legs": ["PETERT"], "bills": [], "ext": "<Graph id>" }] }`.
`ext` keeps repeats out. Only who, when and the subject are logged.

Outreach also has **Quick log** (one line after a call, email, text or hallway conversation; saved as a meeting with
how it happened) and **Legislators**, every legislator with when the office last talked with them.

## Phone numbers

Phone numbers live in the `profiles` table (`phone`), so they work for every kind of account. People add their own when they ask for an
account or accept an invitation (optional field), under Your account → Your profile, or from the prompt Waggle shows interns without one
(`POST /api/profile/phone`). Admins add or fix anyone's number in the account form, with the Phone button next to admins set in Cloudflare,
or inline on **Waggle → Phone list** (`POST /api/users { action: "phone" }`). Waggle shows the numbers on the Phone list, the plan's
interns and who-goes-where table, the Reports status table, and next to the interns you're paired with.

## Leadership positions

The Executive section holds the Executive Team's titles: Chief Deputy Attorney General, Solicitor General, Civil Deputy Attorney General,
Public Protection Deputy Attorney General, Criminal Deputy Attorney General, Administrator and Director of External Relations (plus
Intern and Lead Intern). Everyone in Executive except Intern and Lead Intern gets the Hive automatically.

**Executive → Chief Deputy Attorney General** (`ex-cdag`) and **Executive → Director of External Relations** (`ex-der`) get access to everything
(enforced in `lib/auth.js` → `findUser`, whatever their saved permissions say), including Outreach; no other section gets Outreach automatically.
Only an admin can put someone in either section. The site names whoever holds them in the intern guide, on Waggle, and as the default report recipients.

## Interns

The **Intern** section (Executive → Intern in `site/config.json`, id `ex-intern`) starts an account with: can see
the office priority and notes, can change association positions and notes, no Hive, Outreach, Interim, watch
list or shared tracker. It applies when an admin picks Intern as the section while approving, inviting or adding
someone (and on the server when no permissions are sent). The admin can change anything afterward.

## Learn additions

- **Meet the Legislature:** each person taps the legislators they've talked with (setting `lgmet`), with a "who
  should I meet next" suggestion and standings.
- **Birthday hunt:** everyone signed in adds birthdays the office doesn't have, each with a source (setting `bdays`,
  keyed by chamber, district and last name so incoming legislators match once they're in the data). An admin can
  load the birthdays the office already has from the Elected Officials Contacts workbook; only the House and Senate
  sheets' district, names and birthday are read. Nothing personal is kept in this repository.

## Help → About

Shows what the latest updates did (edit `CHANGES` at the top of `site/changes.js` with each release) and usage
counts from `GET /api/stats` (accounts, who used the site today, this week and this month from the `seen` table,
office edits, Hive, Outreach, Interim and Learn). Counts only, signed-in accounts only.

## Schedules

- Data: weekdays at about 6:40 am, 12:40 pm, 5:25 pm and 7:40 pm Mountain (an hour later during
  daylight saving time). Run it by hand from the Actions tab any time.
- Email: every 15 minutes; each person's emails go out at the times and on the days they chose.
  The same job sends idle Hive queues, 24-hour reminders and implementation-tracker reminders.
  GitHub's timer can run a few minutes late.
- Media availabilities: every 30 minutes, 10 am–6 pm on weekdays, January–March (or run it by hand with a link).
- Session dates and deadlines (the sine die bar) live in `site/config.json` under `sessions`; add each new
  session's dates from le.utah.gov when they're posted.

## Try it on your own computer (guest view only)

    cd site
    python3 -m http.server 8000
    # open http://localhost:8000

## The Bills page: Watching, Find and notes

- **Watching:** the eye in the Watching column adds a bill to that person's own list (table `watching`). It replaced the
  office watch list of words and Code chapters. Sort by the column, or pick Show → Watching.
- **Find** searches bill details, Utah Code sections a bill changes (`13`-style numbers need “Title 13”; `13-11` and `76-5-102` work as is)
  and the words in the bill text. Commas mean “any of these.”
- **Search connectors** (`site/search.js`): Westlaw's `/n`, `+n`, `/s`, `+s`, `/p`, `+p`, `&`, `%`, `OR`, parentheses, `!`, `*` and `#`
  work in Find, the Hive's keyword rules and the word list for email updates. A space still means a phrase, and AND, OR and NOT
  count only in capitals. `/p` is a numbered subsection with everything under it. `docket_search.py` is the same code for the email
  job; `tests/search-cases.json` checks both, so change them together.
- **Notes** and **What the AG office will have to do** on a bill's page are the Notes and AG office action columns, in the table,
  the Excel download and the shared workbook. They save when the person clicks away.
