/* Help → About: what the most recent updates did, and how the site is being used.
   Add a new entry to the top of CHANGES with each release (newest first). The stats come from /api/stats: counts
   only, never names, and only for signed-in accounts. */
'use strict';
const CHANGES=[
 ['2026-12-31','Hive: why a section was suggested, and a walkthrough for newcomers',[
   'Hover over a section’s name on a bill to see who gets the email and <b>why it was suggested</b>: the part of the Code or the keyword that matched, with the bill’s own lines.',
   'On Needs attention, <b>Remove</b> now asks whether the bill goes to the <b>Inbox</b> or to <b>Answered</b>.',
   'The Hive’s walkthrough starts from what a fiscal note is and why the office answers, then follows a bill through every step. The Outreach, Waggle and bill tracker walkthroughs and the tour match how things work now; the one for email updates is gone.',
   'Editing a section’s name or emails keeps what you’ve typed while the page refreshes, takes one person on each line, and points out anything that isn’t an email address.',
   '<b>Help → Features</b> is one honeycomb instead of a long list of tiles, and the tabs use its drawings.',
   'A Hive email that goes to one section says <b>only</b> that section is getting the bill. The tour keeps what it’s describing on the screen.']],
 ['2026-12-30','Outreach rebuilt, and one list of sections',[
   '<b>Outreach</b> is now a list of bills with everything that’s been done on each one, next to a <b>To do</b> list. <b>Log something</b> is one form for conversations, asks, amendments, drafts and the rest. Rumored bills, the wish list and study items moved in from Interim.',
   'Find a bill by number or title when you log something, or type a title and add the actual bill once it’s published. <b>Send an email</b> puts the text and the bill’s PDF in an Outlook draft.',
   '<b>Hive → Settings → Sections and their emails</b> is the only list of divisions and departments. Bills get theirs from the <b>Routing Table</b>, or from how they were routed in the Inbox, and are assigned to each section’s <b>To</b> people. All of it can be changed by hand.',
   'Notes are signed and dated. Testimony is built on the bill’s own page or from a hearing on Updates.',
   'Bills you left out of the Hive can go back to the <b>Inbox</b> or to <b>Answered</b>, with a note on whether there was an impact. Bills and the Hive sort by what’s entered in FiNS, and Learn can look up a legislator’s sponsorships.']],
 ['2026-12-29','Westlaw connectors in every bill search',[
   '<b>Find</b> on the Bills page, the Hive’s keyword rules and the word list for email updates now take Westlaw’s connectors: <b>/10</b> and <b>+10</b> (within that many words), <b>/s</b> and <b>/p</b> (same sentence or numbered subsection), <b>&amp;</b>, <b>%</b> (but not), OR and parentheses. For example, <b>attorney general /10 enforc!</b>',
   '<b>!</b> or <b>*</b> at the end of a word finds any ending, a star inside a word is any one letter, and <b>#</b> before a word leaves out its plural.',
   'A search that’s missing something, like a word after /10, says what to fix. <b>Search connectors</b> next to each box lists them all. Searches without connectors work the way they did.']],
 ['2026-12-28','Clearer Hive emails',[
   'The Hive’s emails list every division getting the bill, including the one the email is for, say more plainly what <b>No impact</b> means, and say whom to email if a bill needs substantive changes.',
   'A bill that came in by FiNS email no longer shows an automatic assessment, in the Inbox or in the email.']],
 ['2026-12-28','Apis is part of Deseret Docket',[
   'The aide-de-camp’s workspace now runs on this site, with the same sign-in and database, instead of on a site of its own. The tab works the same, and what the aide enters is saved for whoever has the position next.',
   'The Student Advisory Council application, the parent permission form and the event request form are at /apis/apply, /apis/permission and /apis/request.']],
 ['2026-12-28','One Routing Table for the Hive',[
   'Hive → Settings opens with the <b>Routing Table</b>. It lists the titles of the Utah Code; click a title’s number to see its chapters and give one a row of its own. The rest of the title keeps going where the title goes.',
   'Keyword rules are part of the table now, and a rule can need both a word or phrase <b>and</b> a section of Code. The menus offer only the sections under Sections and their emails.',
   '<b>Download .csv</b> exports the table, with the names and email addresses of who gets each request if you want them.',
   'The Hive’s emails say which other divisions are getting the same bill, and hovering over an award on the Leaderboard says what it means.',
   'A news story is tied to a bill only when it gives the bill’s number, or its title in a story about legislation.']],
 ['2026-12-27','Hive: send bills by keyword, and an Apis tab for the aide-de-camp',[
   'Hive → Settings has <b>Keyword routing</b>: words and phrases (drone, student loan, prosecut*), each with the division that should see any bill that uses them. The Inbox suggests those divisions alongside the ones from the Code routing table and says which word matched.',
   'As you type a keyword, it shows how many bills this session use it. A keyword can look at the title and summary only, or at the full bill text, and a spreadsheet of keywords can be imported.',
   'A new position, <b>Executive → Aide-de-camp</b>. Whoever has it gets the Apis tab automatically, and nobody else does. An admin sets it under Admin → Accounts → Edit → Section; giving it to someone new moves it.']],
 ['2026-12-22','Hive: one email per bill, roomier answer buttons, a simpler Waiting list',[
   'Each bill now gets its own email to each section (and its own reminders), with that bill’s PDF attached and its own answer links.',
   'The No impact, Probable impact and Wrong section buttons in the email have more room between them, so they’re easier to tap in Outlook.',
   'Waiting shows less on each line: the sections and “waiting,” a <b>Remind</b> button, and one note about reminders. Pausing, History and <b>Remove and put back in the Inbox</b> are under <b>More</b>.',
   'Any section under Settings → Sections and their emails can be removed; it comes off the routing table too.',
   'Hover over a section in the routing table to see who gets its requests.',
   'When a bill’s Code sections aren’t in the routing table, the Inbox only suggests sections on the Sections and their emails list.']],
 ['2026-12-21','Watching, search inside bills, and agency tiles on fiscal notes',[
   'The Bills page has a <b>Watching</b> column: click the eye to add a bill to your own list, click again to take it off. Sort by the heading, or pick Show → Watching. It replaces the watch list.',
   '<b>Find</b> now searches Utah Code sections (Title 13, 13-11, 76-5-102) and every word of the bill text, along with numbers, titles, sponsors and notes. Separate several searches with commas.',
   'Fiscal impact shows an <b>OAG</b> tile when the fiscal note includes the Attorney General’s Office, and other agencies’ acronyms (HHS, DEQ) when it doesn’t. Sorting the column puts OAG first.',
   'Notes and <b>What the AG office will have to do</b> on a bill’s page say which spreadsheet column they fill in, and save on their own. A bill with only a note now reaches the shared workbook too.',
   'The test hearing on Updates is gone, the blue header is shorter, and the overview on Help → Features loads.']],
 ['2026-12-19','Cleaner Bills, a reworked Hive, and Excel files that look like the site',[
   'Bill text opens as the Legislature’s PDF instead of unformatted XML. Coming back from a bill puts you where you were in the list, the watch list has a Hide button, and the table no longer scrolls into empty space.',
   'Menus, checkboxes and sorts show their result right away, without skipping cards or leaving the page.',
   'Downloads are Excel files with the site’s colors, alternating rows and columns wide enough to read. Answered has <b>Open in Excel</b> for the new Hive workbook (Hive → Settings).',
   'Hive: icons on every tab, <b>Add sections</b> (several at once), <b>Remove</b> on Needs attention, <b>Pause reminders</b> on Waiting, a leaderboard that rewards answering everything quickly (with a share button), and settings that start folded up. The Hive sends only to the sections in its routing table, which now lists every Utah Code title.',
   'Waggle: icons instead of emojis, a tidier Phone list, interns always go to floor time, and no more floor time defaults or “What kind of day.”',
   'Admin → <b>Office divisions</b> adds or removes the divisions people can pick for their accounts. Accounts show names and emails.',
   'The weekday data update had been stopping before it could publish; it now finishes even when one part is slow.']],
 ['2026-12-18','Hive: smoother Inbox, permanent routing sections, and a summaries switch',[
   'Queue and Leave out now work on the first try on every card (you no longer have to skip and come back), and a double click or a held-down Enter queues a bill only once.',
   '<b>No request needed</b> is gone: <b>Leave out</b> (or the L key) is the one way to take a bill out, and it works again.',
   'The sections from the routing sheet (Tax, Litigation, GRAMA and the rest) are permanent now, under <b>Other sections</b>. Custom divisions can still be added.',
   'Hive → Settings → <b>Automatic summaries</b> turns the automatic assessment on cards, in emails and in the form’s explanations on or off. Routing suggestions stay either way.',
   'Routing a bill now sends only the bill and the divisions; the site works out the assessment and the bill’s PDF itself. Resolutions (H.J.R. 1 and the like) can be routed too.']],
 ['2026-12-17','Hive: Code routing reaches every division and every address',[
   'A bill now gets a request for <b>every</b> division its Code sections route to (it stopped at four before), and a Code chapter with no division yet no longer hides the routed title above it.',
   'Routing workbook upload: addresses separated only by spaces are read one by one; divisions that only appear on shared rows keep their own people (the email directory decides when it can, otherwise you’re warned they share addresses); a division listed only with CC addresses comes through; and uploading again updates the sections an earlier upload made.']],
 ['2026-12-17','Hive: safer answer links, Finance permissions, an email switch, and routing from the office workbook',[
   'A <b>No impact</b> link no longer answers by itself: a person presses <b>Confirm: no impact</b>. Opening any answer link records nothing.',
   'Any new or changed answer clears Finance’s Reviewed mark, and clears <b>Entered in FiNS</b> with a note on the card to check FiNS.',
   '<b>Finance</b> is now a permission level: every Probable impact answer in full, the .csv, Entered in FiNS and Reviewed by Finance. Everyone else gets only what their parts of the Hive show (interns: status only).',
   '<b>Admin → Email</b>: a Send emails switch (off until an admin turns it on), allowed domains and a recipient limit. Logs say whether each email was sent, saved to the Outbox or failed.',
   'Code-to-division routing reads the <b>first sheet</b> of the office’s routing workbook, with each division’s own emails; the other sheets add names and whole-title rules. The Hive’s Reset button is gone.']],
 ['2026-12-16','Hive: leave a bill out, reset a bill, no more rates or Appropriations flag',[
   '<b>Leave out</b> on an Inbox card (or the L key) takes a bill out of the fiscal note process. It’s flagged and listed under <b>Left out</b> until someone puts it back.',
   '<b>Reset</b> deletes everything the Hive has for a bill (every version’s requests, answers and history) and starts it over in the Inbox.',
   'Finance’s FTE rates spreadsheet is gone: the form lists positions in FTEs and hours, and Finance prices them. The Appropriations threshold and its flags are gone too.']],
 ['2026-12-16','Hive routes by Code, a simpler impact form, Finance review, and easier email updates',[
   'Hive → Settings → <b>Code-to-division routing</b>: upload a spreadsheet of Utah Code references and the divisions that handle them (every sheet is read), or add a reference and its section’s emails by hand. The Inbox suggests divisions from it first, and falls back to the bill’s subject and wording.',
   'The <b>Probable impact</b> form now asks two things: the regulatory burden, and <b>State fiscal impact</b>. A yes opens Personnel (each position as a percent of an FTE or hours a year, as many as needed) and Other expenses, and sends it to <b>Finance</b>, who get an email and a new <b>Finance review</b> list. The State Revenue and State Expenditure pages are gone.',
   'Each card’s automatic assessment covers every kind of impact (state fiscal, regulatory burden, new duties or caseload) with the specific reason, and the suggested explanations quote the bill’s own provisions, Code sections and fiscal note. “No impact” says what it covers.',
   'The request email is shorter, and directors go on the CC line instead of a separate spot. <b>Answered</b> opens on bills with a fiscal impact so they can be checked off as entered in FiNS.',
   'Email updates go straight to the email on your account, with no confirmation step; change or turn them off any time. Waggle’s <b>Today’s meetings</b> lets the lead intern add meetings le.utah.gov doesn’t have yet.']],
 ['2026-12-15','Bills view settings, Hive sorting and downloads, a fuller Waggle day, and birthdays in Outreach',[
   'The Bills page opens to every bill and bill file. The gear button (<b>View settings</b>) lets each person pick their own default view; <b>Reset to default</b> goes back. “My division’s bills” is a new view. The Sort by and Show menus fit on phones.',
   'Hive: a <b>From Legislature</b> button, a Sort menu (oldest first by default), one <b>Executive</b> entry under Who gets requests, and <b>Download .csv</b> on Answered, with every division response and FiNS answer for the time range you pick. The FiNS email intake also reads “Input for Fiscal Note” emails and keeps one card per bill.',
   'Waggle: a suggested kind of day from the committee calendar, lunch with the House and Senate media availabilities under it, specialty meetings and your own events (Settings → Day plan events), Day on the Hill, Top Dog for the Day, committee requests, swaps and hand-offs, and a fuller fairness view.',
   'Outreach → Birthdays lists upcoming birthdays, with reminder emails to the Director of External Relations. Legislature in the news keeps only Utah Legislature stories. Finance is now under Administration. Leadership on the district map has a dark outer ring. The intern guide frames interns as analysts, has no signature lines, and drops the Deseret Docket steps.']],
 ['2026-12-04','The Hive, a clearer Waggle logo, and tidier settings',[
   'The Fiscal Hive is now the <b>Hive</b>, and answers are <b>Probable impact</b> instead of “probable fiscal impact,” because divisions should weigh a bill’s whole impact: money, staff time, new duties and caseload.',
   'Waggle has a simpler logo: a dotted figure eight, the path of a honeybee’s waggle dance.',
   'Settings moved to where they’re used: Bills → Settings (the workbook, imports, association positions), Budget → Settings (the budget request), Hive → Settings (Finance’s rates, FiNS email intake) and Waggle → Settings (the Legislature’s intern list). What an intern can see in the Hive, and who can download the bill list, are set on each account under Admin.',
   'The Hive walk-through shows the full Probable impact form, FTEs and the confirm page, with every impact statement.',
   'Sign in with your office Microsoft account (once IT turns it on): your name and title fill in by themselves. The Waggle phone list has <b>Add to contacts</b>. Divisions’ Hive answers show up in the Session wrap-up’s implementation tracker for bills that pass. Bill list downloads are named “Draft …” and marked Attorney Work Product.']],
 ['2026-12-04','Hive asks FiNS’s questions, FTEs, Waggle, and 2027 by default',[
   'The <b>Probable impact</b> form divisions open from their email now asks the same questions as the Legislature’s fiscal note system (FiNS): any impact, the regulatory burden (with an icon for each Burden Estimate), and State Revenue and State Expenditure for the Attorney General, which must match before it can be sent. Answers are suggested from the bill, and a confirm page comes before anything is sent. The first email attaches the bill PDF.',
   'Divisions can mark <b>FTEs</b>: the position (AAG, Investigator, Paralegal, Legal Assistant or another title) and where the employee will work. Finance gets an email, and the form estimates the cost from Finance’s FY27 rates, which an admin uploads.',
   'The Executive Team gets the Hive automatically. A <b>Remind</b> button on each waiting card sends a reminder now and asks whether it replaces the next automatic one; reminders go every 24 hours, with each division’s director copied. Interns see the parts an admin turns on.',
   'The Bills page has an <b>Office fiscal note</b> column: an X until the office has answered, a check mark after. Hover for who it went to, when, the answers and comments.',
   'New Executive titles (Solicitor General, the three Deputy Attorneys General, Administrator) and a <b>Finance</b> section. Beeline is now <b>Waggle</b>, with a new logo.',
   'The site shows the <b>2027</b> session; switch to 2026 under Account → Session data. Admins can import the office’s Excel bill tracker, and try reading FiNS emails straight into the Hive.']],
 ['2026-12-03','Intern guide, leadership positions, and cleanup',[
   'The <b>Legislative Intern Guide</b> lives on Waggle → Intern guide for interns, and opens as a welcome pop-up the first time an intern signs in after approval. Names in it come from accounts, and hovering over any staff name shows their phone, email, and org-chart profile.',
   'Two new sections under Executive: <b>Chief Deputy Attorney General</b> and <b>Director of External Relations</b>. They get access to everything, and they’re the only accounts that get Outreach automatically.',
   'Waggle: the lead intern picks who gets the compiled reports from a list of accounts (the two leadership positions are always included), and the button is now <b>Submit report</b>.',
   'Updates: the shared tracker and the .csv download share one tile, and media availabilities live only in Waggle. Budget: the warm and pushback lists are compact and open on hover or click.',
   'Phone numbers: <b>Waggle → Phone list</b> shows everyone with an account; admins can add or fix any number there or in the account form, people can add their own when they sign up or in their profile, and interns without one are asked on Waggle.',
   'Every walk-through now opens from the same <b>Walk me through it</b> button into one fixed-size window, so Back and Next never move. Use ← and → (or J and K), Home and End, 1–9 to jump, and Esc to close. New: a walk-through of the bill tracker workbook in Excel.',
   'Learn marks the tiles you haven’t opened yet. Frozen table headings no longer show text scrolling underneath.']],
 ['2026-11-26','Intern contacts, and Learn tweaks',[
   'Each legislator’s profile can show a <b>Contact their intern</b> button (email, phone, copy). An admin uploads the Legislature’s intern list on the Admin tab, checks how each row matched, and imports it; one-off fixes can be made from the profile. Guests never see intern contacts.',
   '<b>Meet the Legislature</b> now counts on the Learn leaderboard. The <b>Birthday hunt</b> sits with the games but stays off the leaderboard, and it records month and day only, never a birth year.',
   '<b>How a bill becomes law</b> opens with a link to a short video walk-through.']],
 ['2026-11-26','Interim tab, rumor bills, and an activity log that writes itself',[
   'A new <b>Interim</b> tab holds the wish list, interim study items, and a new <b>Rumor bills</b> board for bills people say are coming. When a bill file opens with the same sponsor or the same words, the site offers it as a match to link in one click. Rumors, like wish list ideas, can go to the divisions through Draft review.',
   'Outreach is rebuilt around a short <b>Needs you</b> list, <b>Quick log</b> (one line after a call, email, or hallway conversation) and a <b>Legislators</b> view showing when the office last talked with each one.',
   'An <b>activity log</b> on both tabs records every meeting, status change, Draft review step, and division answer by itself, with a spot ready for Outlook calendar and email once IT connects it.',
   'Learn has <b>Meet the Legislature</b> (tap each face once you’ve talked with them) and the <b>Birthday hunt</b>, where everyone helps find the birthdays the office doesn’t have yet, with a source for each.',
   'People are named by their full name everywhere, not their username. Draft review’s legislator and division lists are now type-to-find pickers with suggestions from the bill.',
   'Wide tables keep the bill number and title in place while you scroll sideways (choose others with <b>Freeze</b> or the pin on a heading), with a scroll bar on top too. Bills can be filtered and grouped by legislator, and Updates links to every unnumbered bill file on the Bills tab.',
   'A new <b>Intern</b> section under Executive starts interns with the right permissions: see priorities, add notes, and association positions, nothing else unless an admin turns it on.']],
 ['2026-11-25','Outreach and Draft review',[
   'The Outreach tab: meetings with legislators, asks, a testimony builder with a rehearsal timer, amendment requests, and interim study items.',
   'Draft review tracks a draft from the drafter, out to the divisions (who answer from their email, with redlines) and back.',
   'The wish list with its language, emails sent under your own name and title, and a walk-through of the whole loop.']],
 ['2026-11-25','Executive department and the shared tracker',[
   'An Executive department for accounts and Hive routing, custom Hive divisions, a Share button on hearings, AG Office Showdown, and org chart bios.',
   'The shared Excel bill tracker fills itself in four times a day once Microsoft 365 is connected.']],
 ['2026-11-20','Legislator profiles, Learn, and the landing page',[
   'Legislator profiles with bills by committee, vote alignment, and the cities each district covers; prep packets; hover cards for committees, divisions, and legislators.',
   'Learn the Legislature overhaul: district map, the AG’s Office explained, Who said it?, leaderboard.',
   'A new sign-in page with account requests and invitations, Add to calendar for hearings, and a phone layout pass.']],
 ['2026-11-19','Hive and bill intelligence',[
   'Hive: bill cards for new bills and substitutes, batched division emails, one-click answers, reminders, and the Appropriations threshold.',
   'Floor calendar watch, substitute summaries, bill collisions, “this bill has run before,” news coverage and media availability summaries.']],
];
let STATS=null;
function loadStats(){if(STATS===null&&ME){STATS=undefined;api('stats').then(j=>{STATS=j;if(location.hash.startsWith('#about'))route(true)}).catch(()=>{STATS={error:true}})}return STATS||null}
let CHG_ALL=false;
function aboutExtrasHTML(){
  const S=loadStats(), show=CHG_ALL?CHANGES:CHANGES.slice(0,2);
  const news=`<div class="card"><h2>${ic('spark','h')}What’s new</h2><div class="chg">${show.map(([d,t,items],i)=>`<div class="chg-e ${i===0?'latest':''}"><div class="chg-d">${i===0?'<span class="pill gold">Latest</span>':''}<span class="small muted">${esc(fmtLong(pd(d+'T12:00')))}</span></div><div><h3>${esc(t)}</h3><ul>${items.map(x=>`<li>${x}</li>`).join('')}</ul></div></div>`).join('')}</div>
   ${CHANGES.length>2?`<button type="button" class="linkbtn small" id="chgAll">${CHG_ALL?'Show less':`Earlier updates (${CHANGES.length-2})`}</button>`:''}</div>`;
  if(!ME)return news;
  const o=S&&!S.error?S.outreach||{}:{};
  const n=v=>(+v||0).toLocaleString();
  const tile=(label,v,sub)=>`<div class="st-t"><b>${v}</b><span>${label}</span>${sub?`<small>${sub}</small>`:''}</div>`;
  const legsN=(LEGS||[]).filter(l=>l.id).length||104, S0=UI.session, bills=allRows(S0).filter(b=>!b.file).length, files=allRows(S0).filter(b=>b.file).length;
  const spark=S&&S.daily&&S.daily.length?(()=>{const max=Math.max(...S.daily.map(x=>x[1]),1),w=Math.max(4,Math.floor(300/S.daily.length));return `<svg viewBox="0 0 ${S.daily.length*w} 48" class="st-spark" role="img" aria-label="Edits to office information each day for the last 30 days">${S.daily.map((x,i)=>`<rect x="${i*w+1}" y="${48-Math.max(2,x[1]/max*46)}" width="${w-2}" height="${Math.max(2,x[1]/max*46)}" rx="1.5"><title>${esc(x[0])}: ${x[1]} edits by ${x[2]} ${x[2]===1?'person':'people'}</title></rect>`).join('')}</svg>`})():'';
  const stats=`<div class="card"><h2>${ic('chart','h')}How the office is using it</h2>
   ${!S?'<p class="small muted">Loading…</p>':S.error?'<p class="small muted">The numbers didn’t load. Try again in a minute.</p>':`
   <h4 class="out-sub">People</h4><div class="st-grid">${tile('accounts',n(S.accounts),S.pending?`${n(S.pending)} waiting for approval`:'')}${tile('used it today',n(S.activeToday))}${tile('used it this week',n(S.active7))}${tile('used it this month',n(S.active30))}${tile('email alert sign-ups',n(S.emailSubs))}</div>
   <h4 class="out-sub">Bills</h4><div class="st-grid">${tile(`bills in the ${esc(sessName(S0))}`,n(bills),`plus ${n(files)} bill files`)}${tile('on the office list',n(S.officeBills))}${tile('with an office position',n(S.positions))}${tile('with team notes',n(S.notes))}${tile('edits this week',n(S.edits7),`by ${plural(+S.editors7||0,'person','people')} · ${n(S.edits)} all time`)}</div>
   ${spark?`<div class="st-sparkwrap"><span class="tiny muted">Edits to office information, last 30 days</span>${spark}</div>`:''}
   <h4 class="out-sub">Hive and Outreach</h4><div class="st-grid">${tile('fiscal note requests',n(S.fiscalAsked),S.fiscalAsked?`${Math.round((S.fiscalAnswered||0)/S.fiscalAsked*100)}% answered`:'')}${tile('drafts reviewed',n(o.review))}${tile('meetings and calls logged',n(o.meet))}${tile('wish list ideas',n(o.wish))}${tile('rumored bills',n(o.rumor))}${tile('things logged this week',n(S.activity7))}</div>
   <h4 class="out-sub">Learn</h4><div class="st-grid">${tile('people playing the games',n(S.gamers))}${tile('meeting legislators',n(S.metPeople),S.metTotal?`${n(S.metTotal)} introductions in all`:'')}${tile('birthdays found',`${n(S.bdays)}<small> of ${legsN}</small>`)}</div>
   <p class="tiny muted">Counts only. “Used it” counts the accounts that opened the site, once an hour at most.</p>`}</div>`;
  return news+stats;
}
function aboutBind(){on('chgAll','onclick',()=>{CHG_ALL=!CHG_ALL;route(true)})}
