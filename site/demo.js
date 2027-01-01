/* Walk-throughs ("Walk me through it"), all in one fixed-size window with keyboard shortcuts: the bill tracker workbook,
   the Hive from what a fiscal note is to entering the answer in FiNS, Outreach (outdemo.js) and Waggle (waggle.js).
   Everything here is a mock-up built from a real bill; nothing is saved or sent. The email design matches
   lib/hive.js (requestEmail). When something works differently, change its steps here in the same commit. */
'use strict';
function demoBill(){
  const pool=Object.values(BILLS).flat().filter(b=>!b.file&&b.title&&b.sponsor);
  const nb=b=>!(typeof isBudgetBill==='function'&&isBudgetBill(b));
  const b=pool.find(b=>nb(b)&&b.agm&&(b.sug||[]).length&&b.fn&&!b.fn.none)||pool.find(b=>nb(b)&&(b.sug||[]).length&&b.fn)||pool.find(b=>(b.sug||[]).length)||pool[0];
  return b||{num:'HB0101',title:'Crime Victim Restitution Amendments',sponsor:'Rep. Example',session:UI.session,sug:['cr-victims'],key:''};
}
const demoDivs=b=>[...new Set([...divsOf(b),...secList().filter(x=>x.bills).map(x=>x.id),...(b.sug||[])])];
const demoDiv=b=>divName(demoDivs(b)[0]||'cr-victims');
const dmail=(from,to,subj,body,cc)=>`<div class="dmail"><div class="dmail-hd"><div><span class="tiny muted">From</span> ${esc(from)}</div><div><span class="tiny muted">To</span> ${esc(to)}</div>${cc?`<div><span class="tiny muted">CC</span> ${esc(cc)}</div>`:''}<div><span class="tiny muted">Subject</span> <b>${esc(subj)}</b></div></div><div class="dmail-body">${body}</div></div>`;
const dbtn=(l,bg,fg)=>`<span style="display:inline-block;margin:4px 6px 4px 0;padding:9px 14px;border-radius:6px;background:${bg};color:${fg};font-weight:600;font-size:14px">${l}</span>`;
function fhEmailHTML(b,div,reminder){
  return `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333">
   <div style="background:#002147;color:#fff;padding:14px 18px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Hive · Deseret Docket</div>
   <div style="padding:6px 18px 18px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px">
   <p style="font-size:17px;color:#002147;font-weight:600">${reminder?`Reminder: the impact check on ${esc(shortNum(b.num))} is waiting for ${esc(div)}`:`${esc(shortNum(b.num))} needs an impact check from ${esc(div)}`}</p>
   <p>Check the bill for any impact on your section, then click one answer:</p><ul style="margin:0 0 8px;padding-left:20px"><li><b>No impact</b>: no state fiscal impact, regulatory burden on business, or new duties.</li><li><b>Probable impact</b>: opens a short form.</li><li><b>Wrong section</b>: tell us who should get it.</li></ul>
   <div style="padding:16px 0;border-top:1px solid #dbe3ea"><div style="font-weight:700;color:#002147;font-size:16px">${esc(shortNum(b.num))}: ${esc(b.title)}</div>
    <p style="margin:6px 0">${esc((b.description||'A one-paragraph summary of what the bill does goes here.').slice(0,280))}</p>
    <div style="background:#ebf4f8;border-left:3px solid #3c5a78;padding:8px 12px;margin:8px 0;font-size:14px"><b>Automatic assessment: Likely impact</b><ul style="margin:6px 0 0;padding-left:18px"><li><b>State fiscal impact:</b> Likely. The bill requires the Attorney General to enforce a new registration requirement (Section 13-99-201)</li><li><b>Regulatory burden on business:</b> Likely. It requires sellers to register and pay a $50 fee</li><li><b>New duties or caseload:</b> Likely. It gives the office civil penalty cases to bring</li></ul></div>
    <p style="margin:8px 0;font-size:14px;color:#5b6672">${esc(div)} is getting this bill.</p>
    <div style="font-size:14px;margin-bottom:6px"><span style="color:#2e4d6d;text-decoration:underline">Read the bill on le.utah.gov</span> · <span style="color:#2e4d6d;text-decoration:underline">Bill PDF</span>${reminder?'':` <span style="color:#5b6672">(also attached: ${esc(b.num)}.pdf)</span>`}</div>
    ${dbtn('No impact','#3c5a78','#fff')}${dbtn('Probable impact','#002147','#fff')}${dbtn('Wrong section','#e9d8a6','#002147')}<p style="margin:8px 0 0;font-size:14px;color:#5b6672">If this bill needs any substantive changes, please email Katie Hass and Daniel Burton.</p></div>
   <p style="color:#5b6672;font-size:13px">Anyone with these links can answer for your section.</p>
   <p style="color:#8a929b;font-size:11px;text-align:center">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
}
// The Hive, start to finish, for someone who has never worked with the Legislature: what a fiscal note is and why the
// office answers, then every step as it works now. Legislature facts: Utah Code 36-12-13, Joint Rule JR4-2-403,
// and budget.utah.gov's Fiscal Notes 101. Check them when the rules change.
function hiveDemo(){
  // One made-up bill all the way through, so every step tells the same story.
  const b={num:'HB0101',title:'Online Seller Registration Amendments',sponsor:'Rep. Example',description:'This bill requires online sellers to register with the state and pay a fee, and directs the Attorney General to enforce the requirement.',session:UI.session};
  const all=secList().filter(x=>x.bills),d0=all.find(x=>/consumer|commercial|antitrust/i.test(x.name))||all[0],div=d0?d0.name:'Commercial Enforcement',num='HB 101',f1='13-99-201';
  const poc=(ME&&(ME.display||ME.user))||'The point of contact';
  const yr=+String(b.session||UI.session).slice(0,4)||2027,other=(all.find(x=>x!==d0&&/tax/i.test(x.name))||all.find(x=>x!==d0)||{name:'Tax'}).name;
  const q=(t,a,sug)=>`<div style="margin:8px 0"><div class="small" style="display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px"><b>${t}</b>${sug?'<span class="pill solid tiny">Suggested</span>':''}</div><span class="demo-in">${a}</span></div>`;
  const path=(l,on)=>`<ol class="hv-path">${l.map(([i,t,d],n)=>`<li class="${n===on?'on':''}"><span>${ic(i)}</span><div><b>${t}</b><div class="small muted">${d}</div></div></li>`).join('')}</ol>`;
  const defs=l=>`<dl class="hv-defs">${l.map(([t,d])=>`<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
  const row=(pill,txt,btns)=>`<div class="demo-card"><div><b class="serif">${num}: ${esc(b.title)}</b> ${pill}</div><div class="small">${txt}</div>${btns?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${btns}</div>`:''}</div>`;
  const bt=(i,t,p)=>`<span class="btn sm ${p?'primary':''}">${i?ic(i):''}${t}</span>`;
  return [
   ['Start here: how a bill becomes law','New to the Legislature',`<p>The Utah Legislature meets for <b>45 days</b> every winter and takes up hundreds of bills. A <b>bill</b> is a proposal to change state law.</p>
     ${path([['pencil','Drafted','A legislator, the <b>sponsor</b>, asks for a bill. Legislative attorneys write it, and it gets a number, like H.B. 15 (House) or S.B. 15 (Senate).'],['mic','Heard in committee','A small group of legislators takes testimony and votes on whether it moves ahead.'],['ballot','Voted on twice','The full House and the full Senate each have to pass it.'],['check','Sent to the governor','Who signs it, lets it become law without a signature, or vetoes it.']])}
     <p class="small">A bill can change along the way. A rewritten version is called a <b>substitute</b>. The last night of the session is <b>sine die</b>; the countdown is at the bottom of every page.</p>`],
   ['What a fiscal note is','New to the Legislature',`<p>A <b>fiscal note</b> is the Legislature’s estimate of what a bill would cost or bring in if it became law. Every bill gets one, and it’s posted with the bill for everyone to read.</p>
     ${defs([['What it covers','State spending and revenue, costs to local governments, costs to residents and businesses, and whether the bill adds or removes regulation.'],['What it isn’t','A vote for or against the bill, or a promise of money. Legislators decide on funding separately.'],['Who writes it','The <b>Legislative Fiscal Analyst</b> (LFA), the Legislature’s nonpartisan budget staff.']])}`],
   ['Why our office answers','Everyone',`<p>The analysts can’t know what every bill means for every agency, so they ask. The Attorney General’s Office is asked about bills that could mean more work or cost for us: cases to bring or defend, rules to review, agencies to advise.</p>
     ${defs([['If we answer','The note counts our attorneys’ and investigators’ time, and the Legislature sees the real cost.'],['If we don’t','The bill can pass with no money for work we’re then required to do.'],['Why it’s a rush','The analyst has three business days to finish a note, and agencies get about one of them.']])}
     <p class="small">The Legislature’s system for this is called <b>FiNS</b>. Our answer is typed in there at the end.</p>`],
   ['What the Hive does','Everyone',`<p>No one person knows what a bill means for every section of the office. The Hive gets each bill to the people who do, and gets their answer back in time.</p>
     ${path([['inbox','Inbox','A new bill arrives with sections suggested.'],['send','Queue it','The point of contact confirms the sections, and each gets an email.'],['mail','The section answers','From the email, in a minute or two.'],['dollar','Finance reviews','Only when a bill would cost the office money.'],['check','Entered in FiNS','The office’s answer goes to the Legislature.']])}
     <p class="small">The <b>point of contact</b> is whoever runs the Hive for the office. The next steps follow one bill all the way through.</p>`],
   ['1. A bill lands in the Inbox','Automatic',`<p>Every new bill becomes a card in the <b>Inbox</b>. They come from the Legislature’s website four times each weekday${typeof FH!=='undefined'&&FH&&FH.finsConnected?', and right away from FiNS’s emails':'. Once IT connects the FiNS mailbox, they’ll also come straight from FiNS’s emails'}.</p>
     <div class="demo-card"><b class="serif">${num}: ${esc(b.title)}</b><div class="small muted">${esc(b.sponsor)}</div>
      <div class="demo-ai"><span class="pill warn">Likely impact</span> <b>Automatic assessment</b><ul class="small" style="margin:6px 0 0;padding-left:18px"><li><b>State fiscal impact:</b> the bill gives the office work to do</li><li><b>Regulatory burden on business:</b> it adds a registration and a fee</li><li><b>New duties or caseload:</b> it names the Attorney General</li></ul></div></div>
     <p class="small">The assessment is a first guess from the bill’s words, to help you read faster. It doesn’t decide anything. Cards that came by FiNS email don’t have one.</p>`],
   ['2. Check where it’s going',poc,`<p>Under <b>Send to</b> are the sections the <b>Routing Table</b> suggests, from the parts of the Utah Code the bill changes and the words it uses. <b>Hover over a name</b> to see who gets the email and the exact lines of the bill that pointed there.</p>
     <div class="demo-page"><div><span class="chip"><span class="infox">${esc(div)}</span> <span class="tiny muted">suggested</span> ×</span> ${bt('plus','Add sections')}</div>
      <div class="spcard infocard why" style="position:static;box-shadow:none;width:auto!important;max-height:none;margin-top:4px"><div class="nm">${esc(div)}</div><dl class="why-who"><dt>To</dt><dd>The people who answer</dd><dt>CC</dt><dd>The people who are copied</dd></dl><div class="why-b"><h4>Why this section</h4><p><b>It changes Title ${esc(f1.split('-')[0])}</b></p><blockquote><cite>${esc(f1)}(2)</cite>The attorney general <del>may</del> shall enforce this section…</blockquote></div></div></div>
     <p class="small">Wrong one? Press <b>×</b>. Missing one? <b>Add sections</b>.</p>`],
   ['3. Queue it, or leave it out',poc,`<p>When the sections look right, queue the bill. If it has nothing to do with the office, leave it out.</p><div class="demo-3" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><b>Queue</b> <kbd>Enter</kbd><p class="small">The bill is ready to go, and the next card slides in.</p></div><div><b>Leave out</b> <kbd>L</kbd><p class="small">Nobody needs to check this one. Nothing is emailed, and it’s kept under <b>Left out</b>, where you can put it in the Inbox or in Answered later.</p></div></div>
     <div class="fh-queue" style="margin-top:12px"><b>1 bill queued for 1 division.</b> <span>It goes out when you leave the Hive, sign out, or after 10 idle minutes.</span><span class="btn sm primary" style="flex:none;margin-left:auto;font-size:14px">Send now</span></div>
     <p class="small">Until it’s sent, you can still change your mind. <kbd>→</kbd> skips a card and <kbd>←</kbd> goes back.</p>`],
   ['4. The section gets an email',`${div} staff`,`<p>Each section gets one email for each bill, with the bill attached. <b>To</b> people answer; <b>CC</b> people are copied. The buttons work without signing in, so anyone with the email can answer for the section.</p>${dmail('Deseret Docket <docket@…>',`${div}: To people`,`Impact check: ${shortNum(b.num)} for ${div}`,fhEmailHTML(b,div,false),`${div}: CC people`)}`],
   ['5. They pick one of three answers',`${div} staff`,`<p>Each button in the email opens a page with that answer.</p><div class="demo-3">
      <div><b>No impact</b><p class="small">The bill wouldn’t cost the office anything, change the rules for businesses, or add work. They press <b>Confirm</b> and they’re done.</p></div>
      <div><b>Probable impact</b><p class="small">It would do at least one of those. It opens a short form, which is next.</p></div>
      <div><b>Wrong section</b><p class="small">It isn’t theirs. They pick who should get it, or say they’re not sure:</p><div class="demo-page"><span class="demo-in">Not sure who, but not us</span></div></div></div>
     <p class="small">Opening a link never answers by itself. Somebody has to press the button on the page.</p>`],
   ['6. Probable impact: the rules for business',`${div} staff`,`<p>The form asks two questions. The first is about <b>regulatory burden</b>: does the bill add or remove licenses, permits, fees, penalties, or reports for businesses or residents? Answers marked <b>Suggested</b> were filled in from the bill. Check them and change what’s wrong.</p>
     <div class="demo-page">${q('Does this bill change the regulatory burden for business?','Yes')}${q('Burden Estimate','↑ Low Increase',1)}${q('Impact Explanation','It requires sellers to register and pay a $50 fee…',1)}</div>`],
   ['7. Probable impact: the cost to the state',`${div} staff`,`<p>The second question is about money. <b>Yes</b> opens two lists: the people it would take, and anything else it would cost. Estimates are fine.</p>
     <div class="demo-page">${q('Does this bill affect the state’s finances?','Yes')}${q('Position 1','Investigator, 50% of full time (1,040 hours a year)')}${q('Other expenses','Case-tracking software, $6,800 one-time')}${q('Explain the fiscal impact',`Section ${esc(f1)} requires the office to enforce the registration requirement…`,1)}</div>
     ${defs([['FTE','Full-time equivalent: one person working full time for a year, or 2,080 hours. Half time is 0.5 FTE.'],['Ongoing or one-time','Ongoing costs come back every year, like a salary. One-time costs happen once, like buying software.']])}
     <p class="small">They don’t need to know salaries. <b>Finance</b> prices the positions.</p>`],
   ['8. They check it and send it',`${div} staff`,`<p>Everything they entered is on one page before it’s saved. <b>Edit</b> goes back. <b>Confirm and send</b> records it, and they can use the same email to change their answer later.</p>
     <div class="demo-page"><dl class="kv small"><dt>Regulatory burden</dt><dd>↑ Low Increase</dd><dt>Affects state finances?</dt><dd>Yes (Finance will be emailed to review it)</dd><dt>Personnel</dt><dd>Investigator, 0.5 FTE</dd><dt>Other expenses</dt><dd>$6,800 one-time</dd></dl><div>${bt('','← Edit')} ${bt('','Confirm and send',1)}</div></div>`],
   ['9. Waiting, and reminders',poc,`<p>Sent bills sit under <b>Waiting</b> until every section has answered. A section that hasn’t gets a reminder every <b>24 hours</b>, weekends too, up to ${(typeof FH!=='undefined'&&FH&&FH.maxAuto)||7} times.</p>
     ${row('',`${esc(div)}: <span class="muted">waiting</span>`,bt('bell','Remind',1)+bt('','More ▾'))}
     ${defs([['Remind','Sends one now. You choose whether it replaces the next automatic one or is extra.'],['More','Pause the reminders, see the bill’s history, or take it back and put it in the Inbox.']])}`],
   ['10. Needs attention',poc,`<p>A bill comes here when a section says it’s the wrong one, or when a section has nobody to email.</p>
     ${row('',`<b>${esc(div)}</b> says it was sent to the wrong place and should go to <b>${esc(other)}</b>.`,`<span class="demo-in" style="display:inline-block;margin:0">${esc(other)} ▾</span>${bt('','Send',1)}${bt('x','Remove…')}`)}
     ${defs([['Send','Sends it to the section you pick. The suggestion is already filled in.'],['Remove','Asks where the bill should go: back to the <b>Inbox</b> to route again, or to <b>Answered</b> with your own answer and a quick note.']])}`],
   ['11. Finance reviews the money','Finance',`<p>When a section says a bill affects the state’s finances, Finance gets an email and the whole answer shows up under <b>Finance review</b>. Finance prices the positions, checks the rest, and marks it reviewed. A regulatory impact by itself doesn’t go to Finance.</p>
     ${row('',`${esc(div)}: 0.5 FTE to price · $6,800 one-time`,`<label class="check tiny" style="margin:0"><input type="checkbox" checked disabled><span>Reviewed by Finance</span></label>`)}`],
   ['12. Answered, and entered in FiNS','Finance',`<p>Once every section has answered, the bill moves to <b>Answered</b>. Finance types the office’s answer into FiNS, then checks <b>Entered in FiNS</b> so everyone knows it’s done.</p>
     ${row('<span class="pill pass">Answered</span>',`${esc(div)}: state fiscal impact · 0.5 FTE · $6,800 one-time`,`<label class="check tiny" style="margin:0"><input type="checkbox" checked disabled><span>Entered in FiNS</span></label>`)}
     <p class="small">If a section changes its answer after that, both checkmarks clear, so nobody misses it. The list downloads as an Excel file, and the <b>Office fiscal note</b> column on Bills shows where each bill stands.</p>`],
   ['13. When the bill changes','Everyone',`<p>A <b>substitute</b> can change what a bill costs, so each new one comes back to the Inbox as its own card, marked <span class="pill warn">New substitute</span>, with the last answers on it. Route it the same way.</p>
     ${path([['file','Introduced','Answered: $6,800 one-time'],['diff','1st Substitute','New card in the Inbox'],['mail','Same sections','They check what changed and answer again']],1)}`],
   ['Keeping it running','Whoever runs the Hive',`<p>Everything the Hive goes by is under <b>Settings</b>:</p>
     ${defs([['Routing Table','Which section gets bills that change each title of the Utah Code, plus rules for words and phrases. When a suggestion is wrong more than once, fix it here.'],['Sections and their emails','Each section’s name and who’s on its To and CC lines. Changes apply to reminders for bills already sent.'],['Outbox','A copy of every email. When email is turned off, they wait here and nobody gets them.'],['Automatic summaries','Turns the first-guess assessment on or off.']])}
     <p class="small">The <b>Leaderboard</b> ranks sections by how many requests they answer and how fast. That’s everything. Start with the Inbox.</p>`]];
}

// The person the walk-throughs are about: whoever is signed in (their profile name), so nothing reads as one fixed person's job.
const demoMe=()=>(ME&&(ME.display||ME.user))||'You';
// The bill tracker workbook: how Deseret Docket fills in the office's Excel tracker. A mock-up with real bills.
function trackerDemo(){
  const pool=Object.values(BILLS).flat().filter(b=>!b.file&&b.title&&!(typeof isBudgetBill==='function'&&isBudgetBill(b)));
  const mine=pool.filter(b=>typeof onOffice==='function'&&ME&&onOffice(b));
  const rows=(mine.length>=5?mine:pool.filter(b=>(b.sug||[]).length)).slice(0,6);
  const pos=['Support','Monitor','Oppose','Monitor','Support','No position'],pri=['High','Medium','High','Low','Medium','Low'];
  const dept=b=>{const d=divsOf(b)[0]||(b.sug||[])[0];return d?(typeof divName==='function'?divName(d):d):'Civil'};
  const tc=(typeof TRK!=='undefined'&&TRK&&TRK.cfg)||{};const name=tc.name||'2027 Bill Tracker (Draft)';const sheet=tc.sheet||'Deseret Docket';
  const xl=(hiRow,hiCol,tab)=>`<div class="xl"><div class="xl-bar"><span class="xl-logo">X</span><b>${esc(name)}.xlsx</b><span class="xl-saved">Saved to SharePoint</span></div>
   <div class="xl-rib">${['File','Home','Insert','Data','Review','View'].map((t,i)=>`<span class="${i===1?'on':''}">${t}</span>`).join('')}</div>
   <div class="xl-grid"><table><thead><tr><th></th>${['A','B','C','D','E','F'].map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>
    <tr class="xl-h"><th>1</th><td>Bill</td><td>Title</td><td>Division</td><td>Position</td><td>Priority</td><td>Last action</td></tr>
    ${rows.map((b,i)=>`<tr><th>${i+2}</th><td>${esc(shortNum(b.num))}</td><td>${esc(b.title)}</td><td>${esc(dept(b))}</td><td class="${hiRow===i&&hiCol==='pos'?'xl-hi':''}">${esc(hiRow===i&&hiCol==='pos'?'Support':pos[i])}</td><td>${pri[i]}</td><td>${esc(String(b.act||'In committee').slice(0,34))}</td></tr>`).join('')}
   </tbody></table></div>
   <div class="xl-tabs"><span class="${tab==='team'?'on':''}">Team notes</span><span class="${tab!=='team'?'on':''}">${esc(sheet)}</span><span>+</span></div></div>`;
  const b0=rows[0]||{num:'HB0101',title:'Example Bill'};
  return [
   ['The office’s tracker, in Excel','Everyone with access',`<p>The office keeps its bill tracker as an Excel workbook on SharePoint. Deseret Docket keeps one sheet of it up to date, so the workbook always matches the office list.</p>${xl(-1,'',0)}`],
   ['Deseret Docket fills in its own sheet','Automatic',`<p>Four times each weekday (${esc(TRK_TIMES)}), Deseret Docket rewrites the <b>${esc(sheet)}</b> sheet with every bill on the office list. Every other sheet, like your team’s notes, is left alone.</p>${xl(-1,'',0)}`],
   ['Change a bill on Deseret Docket…','You',`<p>Set the office position on ${esc(shortNum(b0.num))} in the Bills table, or on the bill’s page. Divisions and assignments are already filled in from the Hive’s Routing Table, and you can change those too.</p><div class="demo-page"><div><b class="billnum">${esc(shortNum(b0.num))}</b> <span class="serif">${esc(b0.title)}</span></div><div class="small" style="margin-top:6px">Position: <span class="pill pass">Support</span> <span class="tiny muted">saved just now</span></div></div>`],
   ['…and the workbook catches up','Automatic',`<p>At the next update the row changes in Excel too. Nobody has to copy anything across.</p>${xl(0,'pos',0)}`],
   ['Open it, or download a copy','Updates page',`<p>The tracker tile on the Updates page has <b>Open in Excel</b>. Admins, and anyone they allow, also get <b>Download Excel file</b>: the office list with the same columns.</p><div class="demo-page"><div><b>${esc(name)}</b></div><div style="margin-top:8px">${dbtn('Open in Excel','#002147','#fff')}${dbtn('Download Excel file','#fff','#002147')}</div></div>`],
   ['Who can see it','Admins',`<p>Only the people an admin allows see the workbook: Admin → Edit → <b>Can see the shared bill tracker workbook</b>. <b>Can download the bill list as an Excel file</b> is its own checkbox. Admins have both.</p>`]];
}
const DEMO_NAMES={hive:'Hive',waggle:'Waggle',outreach:'Outreach',tracker:'Bill tracker workbook'};
// The one launcher every walk-through uses.
const walkBtn=(kind,step)=>`<button type="button" class="btn sm walk-btn" data-demo="${kind}"${step!=null?` data-step="${step}"`:''}>${ic('spark')}Walk me through it</button>`;
// Every walk-through opens in the same fixed-size window: same place for Back and Next on every step, and keyboard
// shortcuts (← → or J K to move, Home and End, 1–9 to jump, Esc to close).
function openDemo(kind,start){
  const steps=kind==='hive'?hiveDemo():kind==='waggle'&&typeof waggleDemo==='function'?waggleDemo():kind==='outreach'&&typeof outreachDemo==='function'?outreachDemo():kind==='tracker'?trackerDemo():null;if(!steps)return;let i=Math.max(0,Math.min(steps.length-1,+start||0));
  let dlg=$('demoDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='demoDlg';dlg.className='demo-dlg';document.body.appendChild(dlg)}
  const go=n=>{n=Math.max(0,Math.min(steps.length-1,n));if(n!==i){i=n;draw()}};
  const draw=()=>{const [t,who,html]=steps[i];
    dlg.innerHTML=`<div class="demo-top"><div><span class="kicker">${ic('spark')}Walk-through · ${esc(DEMO_NAMES[kind]||'Deseret Docket')} · Step ${i+1} of ${steps.length}</span><h2>${esc(t)}</h2><span class="chip">${ic('user')}${esc(who)}</span></div><button type="button" class="btn sm" data-dx aria-label="Close the walk-through">Close</button></div>
     <div class="demo-dots" role="tablist">${steps.map((s,j)=>`<button type="button" role="tab" aria-selected="${j===i}" class="${j===i?'on':j<i?'done':''}" data-dgo="${j}" title="${j+1}. ${esc(s[0])}" aria-label="Step ${j+1}: ${esc(s[0])}"></button>`).join('')}</div>
     <div class="demo-body" tabindex="-1">${html}</div>
     <div class="demo-nav"><button type="button" class="btn" data-dprev ${i===0?'disabled':''}>← Back</button><span class="tiny muted demo-keys"><kbd>←</kbd> <kbd>→</kbd> to move · <kbd>Esc</kbd> to close · A mock-up; nothing is saved or sent.</span><button type="button" class="btn primary" data-dnext>${i===steps.length-1?'Done':'Next →'}</button></div>`;
    dlg.querySelector('[data-dx]').onclick=()=>dlg.close();
    dlg.querySelector('[data-dprev]').onclick=()=>go(i-1);
    dlg.querySelector('[data-dnext]').onclick=()=>{if(i<steps.length-1)go(i+1);else dlg.close()};
    dlg.querySelectorAll('[data-dgo]').forEach(b=>b.onclick=()=>go(+b.dataset.dgo));
    dlg.querySelector('[data-dnext]').focus({preventScroll:true});
  };
  draw();if(!dlg.open)dlg.showModal();dlg.querySelector('[data-dnext]').focus({preventScroll:true});
  dlg.onkeydown=e=>{if(e.target.matches&&e.target.matches('input,textarea,select'))return;
    const k=e.key;if(k==='ArrowRight'||k==='j'||k==='PageDown'){e.preventDefault();go(i+1)}else if(k==='ArrowLeft'||k==='k'||k==='PageUp'){e.preventDefault();go(i-1)}
    else if(k==='Home'){e.preventDefault();go(0)}else if(k==='End'){e.preventDefault();go(steps.length-1)}else if(/^[1-9]$/.test(k)){go(+k-1)}};
}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-demo]');if(b){e.preventDefault();openDemo(b.dataset.demo,b.dataset.step)}});
