/* Walk-throughs ("Walk me through it"), all in one fixed-size window with keyboard shortcuts: the bill tracker workbook,
   and the whole Hive round trip (POC → division
   email → the impact form → confirm → reminder → dashboard), the alert emails people sign up for on Updates, and the draft review
   loop with Outlook connected (drafter's email → divisions → POC → back to the drafter in the same thread). Everything
   here is a mock-up built from a real bill; nothing is saved or sent. The email designs match
   lib/hive.js (requestEmail) and send_alerts.py (wrap_html). */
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
   <p style="font-size:17px;color:#002147;font-weight:600">${reminder?`Reminder: an impact check is waiting for ${esc(div)}`:`1 bill needs an impact check from ${esc(div)}`}</p>
   <p>Check each bill for any impact on your section, then click one answer:</p><ul style="margin:0 0 8px;padding-left:20px"><li><b>No impact</b>: no state fiscal impact, regulatory burden on business, or new duties.</li><li><b>Probable impact</b>: opens a short form.</li><li><b>Wrong section</b>: tell us who should get it.</li></ul>
   <div style="padding:16px 0;border-top:1px solid #dbe3ea"><div style="font-weight:700;color:#002147;font-size:16px">${esc(shortNum(b.num))}: ${esc(b.title)}</div>
    <p style="margin:6px 0">${esc((b.description||'A one-paragraph summary of what the bill does goes here.').slice(0,280))}</p>
    <div style="background:#ebf4f8;border-left:3px solid #3c5a78;padding:8px 12px;margin:8px 0;font-size:14px"><b>Automatic assessment: Likely impact</b><ul style="margin:6px 0 0;padding-left:18px"><li><b>State fiscal impact:</b> Likely. The bill requires the Attorney General to enforce a new registration requirement (Section 63G-2-201)</li><li><b>Regulatory burden on business:</b> Likely. It requires sellers to register and pay a $50 fee</li><li><b>New duties or caseload:</b> Likely. It gives the office civil penalty cases to bring</li></ul></div>
    <p style="margin:8px 0;font-size:14px;color:#5b6672">${esc(div)} is getting this bill.</p>
    <div style="font-size:14px;margin-bottom:6px"><span style="color:#2e4d6d;text-decoration:underline">Read the bill on le.utah.gov</span> · <span style="color:#2e4d6d;text-decoration:underline">Bill PDF</span>${reminder?'':` <span style="color:#5b6672">(also attached: ${esc(b.num)}.pdf)</span>`}</div>
    ${dbtn('No impact','#3c5a78','#fff')}${dbtn('Probable impact','#002147','#fff')}${dbtn('Wrong section','#e9d8a6','#002147')}<p style="margin:8px 0 0;font-size:14px;color:#5b6672">If this bill needs any substantive changes, please email Katie Hass and Daniel Burton.</p></div>
   <p style="color:#5b6672;font-size:13px">Anyone with these links can answer for your section.</p>
   <p style="color:#8a929b;font-size:11px;text-align:center">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
}
function hiveDemo(){
  const b=demoBill(),div=demoDiv(b),poc=(ME&&(ME.display||ME.user))||'the point of contact';
  const yr=+String(b.session||UI.session).slice(0,4)||2027;
  const q=(t,a,sug)=>`<div style="margin:8px 0"><div class="small" style="display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px"><b>${t}</b>${sug?'<span class="pill solid tiny">Suggested</span>':''}</div><span class="demo-in">${a}</span></div>`;
  const amt=(v)=>`<div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Agency</th><th>Ongoing</th><th>One-time (${yr})</th><th>One-time (${yr+1})</th><th>One-time (${yr+2})</th></tr></thead><tbody><tr><td><b>Attorney General</b></td><td>${v[0]}</td><td>${v[1]}</td><td>$0</td><td>$0</td></tr></tbody></table></div>`;
  return [
   ['A new bill shows up','The system',`<p>Each new bill and new substitute becomes a card in the Hive <b>Inbox</b>, from the Legislature’s data update (four times every weekday) or${typeof FH!=='undefined'&&FH&&FH.finsConnected?'':', once IT connects it,'} straight from FiNS’s “Fiscal Note is Now Public” and “Input for Fiscal Note” emails. A new substitute always gets its own card, because changes can change the impact.</p>
     <div class="demo-card"><div class="kicker">New bill · ${esc(sessName(b.session))}</div><b class="serif">${esc(shortNum(b.num))}: ${esc(b.title)}</b><div class="small muted">${esc(b.sponsor)}</div>
      <div class="demo-ai"><b>Suggested division:</b> <span class="chip">${esc(div)}</span> <span class="tiny muted">High confidence</span><br><b>Fiscal note likely needed?</b> Likely: it adds duties for the office.</div></div>`],
   ['The POC confirms where it goes',poc,`<p>The point of contact reads the card, keeps or changes the suggested division, and presses <kbd>Enter</kbd> (or <kbd>L</kbd> to leave it out of the fiscal note process). The next card slides in.</p>
     <div class="demo-card"><b class="serif">${esc(shortNum(b.num))}</b> → <span class="chip">${esc(div)}</span> <span class="pill pass">Queued</span></div>
     <div class="fh-queue" style="margin-top:12px"><b>1 bill queued for 1 division.</b> <span>One email per division goes out when you leave the Hive, sign out, or after 10 idle minutes.</span><span class="btn sm primary">Send now</span></div>`],
   ['What the division gets',`${div} staff`,`<p>One email per division, listing every bill it needs to look at, with each bill’s PDF attached. Its <b>Send</b> people are on the To line and its <b>CC</b> people (directors included) are copied; Every button is a link that works without signing in, so anyone who has the email can answer for the section; the email asks people not to forward it.</p>${dmail('Deseret Docket <docket@…>',`${div}: Send contacts`,`Impact check: 1 bill for ${div}`,fhEmailHTML(b,div,false),`${div}: CC contacts`)}`],
   ['Three ways to answer',`${div} staff`,`<div class="demo-3">
      <div><b>No impact</b><p class="small">Recorded right away, and it means no state fiscal impact, regulatory burden on business, or new duties.</p><div class="demo-page"><b>Thanks!</b><span class="small">Recorded: no impact of any kind for ${esc(shortNum(b.num))}.</span></div></div>
      <div><b>Probable impact</b><p class="small">Opens a short form: regulatory impact, then state fiscal impact. The next steps walk through it.</p></div>
      <div><b>Wrong section</b><p class="small">They pick who should get it instead:</p><div class="demo-page"><label class="tiny">Should go to</label><span class="demo-in">Financial Crimes ▾</span></div></div></div>`],
   ['Probable impact: regulatory impact',`${div} staff`,`<p>The form starts with FiNS’s regulatory question. Answers marked <b>Suggested</b> are filled in from the bill’s provisions; they can change any of them.</p>
     <div class="demo-page">${q('Does this bill change the regulatory burden for business?','Yes')}
      ${q('Burden Estimate','↑ Low Increase',1)}${q('Impact Explanation (up to 8,000 characters)','The bill adds requirements for businesses or individuals. It requires sellers to register with the Division of Consumer Protection; imposes a $50 registration fee…',1)}</div>`],
   ['State fiscal impact',`${div} staff`,`<p>Does the bill affect the state’s finances? <b>No</b> skips straight to “Anything else.” <b>Yes</b> opens Personnel and Other expenses, with a note that <b>Finance</b> will review it. Each position’s time goes in as a percent of an FTE or as hours in a fiscal year (2,080 hours = 1 FTE), and they can add as many as they need.</p>
     <div class="demo-page">${q('Does this bill affect the state’s finances?','Yes')}
      <div class="small"><b>Personnel</b></div>${q('Position 1','Investigator · 50% of an FTE (1,040 hours a year)')}${q('Position 2','AAG · 260 hours (0.125 FTE)')}<span class="btn sm">+ Add a position</span>
      <div class="small" style="margin-top:8px"><b>Other expenses</b></div>${q('Case-tracking software license','$6,800 one-time')}<span class="btn sm">+ Add an expense</span>
      <div class="small" style="margin-top:8px"><b>Running total</b>: 0.625 FTE (1,300 hours a year) for Finance to price, plus <b>$6,800 one-time</b> in other expenses</div>
      ${q('Explain the fiscal impact','Section 63G-2-201 requires the Attorney General to enforce the registration requirement…',1)}</div>`],
   ['Check, then send',`${div} staff`,`<p>Nothing is saved until they’ve read everything they’re sending on one page. <b>Edit</b> goes back; <b>Confirm and send</b> records it. Because they said the bill affects the state’s finances, everyone in <b>Finance</b> gets an email and the bill shows up on Hive → <b>Finance review</b>. (A regulatory impact alone doesn’t go to Finance.)</p>
     <div class="demo-page" style="gap:4px"><div class="small"><b>Regulatory impact</b></div><dl class="kv small"><dt>Changes regulatory burden?</dt><dd>Yes</dd><dt>Burden Estimate</dt><dd>↑ Low Increase</dd></dl>
      <div class="small"><b>State fiscal impact</b></div><dl class="kv small"><dt>Personnel</dt><dd>Investigator, 0.5 FTE · AAG, 0.125 FTE</dd><dt>Other expenses</dt><dd>Case-tracking software license: $6,800 one-time</dd><dt>Other expenses total</dt><dd>$6,800 one-time, plus 0.625 FTE for Finance to price</dd></dl>
      <div><span class="btn sm">← Edit</span> <span class="btn sm primary">Confirm and send</span></div></div>`],
   ['No answer? A reminder','The system',`<p>A division that hasn’t answered gets a reminder every <b>24 hours</b> (weekends count, up to 7), to the same To and CC people. Anyone on the Executive Team can press <b>Remind</b> on a card to send one now, and choose whether it replaces the next automatic reminder or goes in addition. The card shows who sent the last one.</p>${dmail('Deseret Docket <docket@…>',`${div}: Send contacts`,`Reminder: impact check for ${div}`,fhEmailHTML(b,div,true),`${div}: CC contacts`)}`],
   ['Answers land on the dashboard',poc,`<p>Each answer moves the card from <b>Waiting</b> to <b>Answered</b>. <b>Answered</b> opens on the bills with a fiscal impact, so whoever types the office’s answer into FiNS can check <b>Entered in FiNS</b> right there.</p>
     <div class="demo-card"><b class="serif">${esc(shortNum(b.num))}</b> <span class="pill pass">Answered</span><div class="small">${esc(div)}: state fiscal impact · 0.625 FTE · $6,800 one-time · burden ↑ Low Increase</div></div>
     <p class="small">Not every bill needs to go through this. <b>Leave out</b> on an Inbox card takes a bill out of the process (it’s kept under Left out until it’s put back).</p>
     <p class="small">On the Bills page, the <b>Office fiscal note</b> column shows an X until the office has answered and a check mark after; hover it for the whole story.</p>`]];
}
function alertsDemo(){
  const b=demoBill(),site='deseret-docket.pages.dev';
  const W=(title,intro,body)=>`<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#1d1d1b"><div style="font:600 22px Georgia,serif;margin:8px 0 2px">${title}</div><div style="color:#6b6b66;font-size:14px;margin-bottom:16px">${intro}</div>${body}
    <p style="color:#6b6b66;font-size:13px;margin-top:22px;border-top:1px solid #e3e2dd;padding-top:12px">From the Deseret Docket bill tracker. Links open the public view of each bill; signing in isn't needed.<br><u style="color:#7a4a0a">Change what you get</u> · <u style="color:#7a4a0a">Unsubscribe</u></p></div>`;
  const sec=(t,inner)=>`<div style="background:#fff;border:1px solid #e3e2dd;border-radius:8px;padding:14px 16px;margin:0 0 14px"><div style="font-weight:600;margin-bottom:8px">${t}</div>${inner}</div>`;
  const line=(x,extra)=>`<div style="margin:0 0 10px"><b style="color:#7a4a0a">${esc(shortNum(x.num))}</b> <span style="font-family:Georgia,serif">${esc(x.title)}</span><div style="color:#6b6b66;font-size:14px">${esc(x.sponsor)}${extra||''}</div></div>`;
  const others=Object.values(BILLS).flat().filter(x=>!x.file&&x!==b&&x.title&&!(typeof isBudgetBill==='function'&&isBudgetBill(x))&&x.session===b.session&&(x.sug||[]).length).slice(3,5);
  const d=new Date(TODAY);do{d.setDate(d.getDate()+1)}while(d.getDay()===0||d.getDay()===6);
  const cal=sec(`${WD[d.getDay()]}, ${fmtLong(d)} · 8:00 a.m. · House Judiciary Committee`,[b,...others].map(x=>line(x,' · Room 20 House Building')).join(''));
  const ws=FILES[UI.session]||[];
  return [
   ['Pick what you want','You',`<p>On the Updates tab, turn on the emails you want, choose the days and time, and narrow them to the office list, your assignments, or bills you pick. A confirmation email makes sure the address is yours.</p>
     <div class="demo-toggles">${[['Morning roundup','Hearings for the next week and every change since the last email.',1],['Evening heads-up','The night before a bill on your list is heard.',1],['New bill files','Bill requests legislators opened since the last email.',0],['Fiscal notes','New and updated fiscal notes, with the cost.',1],['Session wrap-up','At sine die: what passed, what died.',0]].map(([t,dsc,on])=>`<div class="demo-tog"><span class="sw ${on?'on':''}"></span><div><b>${t}</b><div class="small muted">${dsc}</div></div></div>`).join('')}</div>`],
   ['The morning roundup','Your inbox, at the time you picked',dmail('Deseret Docket <alerts@…>','you@example.gov',`Deseret Docket: ${1+others.length} bills on the calendar`,W('Your Deseret Docket',`${WD[TODAY.getDay()]}, ${fmtLong(TODAY)}. Hearings for the next week, soonest first.`,`<h3 style="font:600 18px Georgia,serif;margin:12px 0 4px">On the calendar</h3>${cal}<h3 style="font:600 18px Georgia,serif;margin:18px 0 4px">Since the last email</h3>${sec('2 changes',line(b,' · <b>New substitute</b>: 1st Substitute')+line(b,' · <b>Fiscal note</b>: $45,000 ongoing'))}`))],
   ['The evening heads-up','Your inbox, the night before',dmail('Deseret Docket <alerts@…>','you@example.gov',`Tomorrow: ${1+others.length} bills in committee`,W('Coming up tomorrow',`${WD[d.getDay()]}, ${fmtLong(d)}. When and where each bill is heard.`,cal))],
   ['New bill files','Your inbox',dmail('Deseret Docket <alerts@…>','you@example.gov','Deseret Docket: new bill files opened',W('New bill files',`${WD[TODAY.getDay()]}, ${fmtLong(TODAY)}.`,sec(`${Math.min(3,ws.length)||3} new`,(ws.length?ws.slice(0,3):[{title:'Victim Services Amendments',sponsor:'Rep. Example',act:'In process'}]).map(f=>`<div style="margin:0 0 8px"><span style="font-family:Georgia,serif">${esc(f.title)}</span><div style="color:#6b6b66;font-size:14px">${esc(f.sponsor)} · ${esc(f.act||'')}</div></div>`).join(''))))],
   ['Change or stop anytime','You',`<p>Every email ends with <b>Change what you get</b> and <b>Unsubscribe</b> links that work without signing in. Nothing goes out on days or times you didn’t pick.</p>`]];
}

// The person the walk-throughs are about: whoever is signed in (their profile name), so nothing reads as one fixed person's job.
const demoMe=()=>(ME&&(ME.display||ME.user))||'You';
const demoFirst=()=>demoMe().split(' ')[0];
// Matches lib/review.js reviewEmail: a note from the person sending it, signed with their name and title.
function revEmailHTML(name,ver,from,div,due,reminder,ours){
  const me=demoMe(),first=demoFirst();
  return `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333">
   <div style="background:#002147;color:#fff;padding:14px 18px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Draft review · Deseret Docket</div>
   <div style="padding:6px 18px 18px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px">
   <p style="font-size:17px;color:#002147;font-weight:600">${reminder?`Reminder: ${esc(div)}’s comments on ${esc(name)}`:ours?`Please review our proposed language: ${esc(name)}`:`Please review: ${esc(name)}`}</p>
   <p>${reminder?`Just a reminder that ${esc(first)} still needs to hear whether ${esc(div)} has any concerns with this draft. Comments were due <b>${esc(due)}</b>.`:ours?`${esc(first)} is getting language ready that the AG’s Office plans to propose, and would like ${esc(div)}’s input before it goes to a sponsor and the drafting attorney. Does ${esc(div)} have any concerns? Please answer by <b>${esc(due)}</b>.`:`${esc(first)} is gathering the AG’s Office’s comments on this draft for ${esc(from)}, drafting attorney (LRGC). Does ${esc(div)} have any concerns? Please answer by <b>${esc(due)}</b>.`}</p>
   <div style="background:#ebf4f8;border-radius:8px;padding:10px 14px;margin:8px 0"><div style="font-weight:700;color:#002147;font-size:16px">${esc(name)} <span style="font-weight:500;color:#5b6672">(${esc(ver)})</span></div>
    ${ours?'':`<div style="font-size:14px;color:#5b6672">From ${esc(from)}, drafting attorney (LRGC)</div><div style="font-size:14px;margin-top:4px;color:#2e4d6d;text-decoration:underline">Open the draft</div>`}</div>
   <p style="font-size:14px"><b>What to look for:</b> ${ours?'Whether 60 days works for victims paid in installments.':'The new deadlines on lines 40–58 and who has to give notice.'}</p>
   ${dbtn('No concerns','#3c5a78','#fff')}${dbtn('Send comments or a redline','#002147','#fff')}
   <p style="font-size:14px;color:#5b6672">You can type comments and suggested language, or attach your marked-up Word or PDF file.</p>
   <p>Thanks,<br>${esc(me)}${ME&&ME.title?`<br><span style="color:#5b6672">${esc(ME.title)}, Utah Attorney General’s Office</span>`:''}</p>
   <p style="color:#8a929b;font-size:11px;text-align:center">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
}
function reviewDemo(){
  const me=demoMe(),first=demoFirst(),b=demoBill(),name=b.file?b.title:`${shortNum(b.num)} ${b.title}`,ver='Draft 2',drafter='Jordan Smith',sp=b.sponsor||'Rep. Example';
  const divs=demoDivs(b).slice(0,4).map(divName);
  const due=(()=>{const d=new Date(TODAY);let n=0;while(n<3){d.setDate(d.getDate()+1);if(d.getDay()%6)n++}return `${WD[d.getDay()]}, ${fmtLong(d)}`})();
  const lane=(t,items)=>`<div class="rev-lane ${t}" style="min-width:0"><h3 style="font-size:14px">${REV_TURN[t]}</h3>${items}</div>`;
  const mini=(st,html)=>`<div class="rev-card ${st}" style="padding:10px"><b class="small">${esc(name)}</b><div class="tiny muted">${ver} · ${drafter} · ${esc(first)}</div>${html}</div>`;
  const chips=sts=>`<div class="rev-divs">${divs.map((d,i)=>`<span class="rev-div ${sts[i]}">${sts[i]==='none'?ic('check'):sts[i]==='comments'?ic('pencil'):sts[i]==='waiting'?ic('clock'):''}${esc(d)}</span>`).join('')}</div>`;
  const conn=`<span class="pill pass" style="font-size:11.5px">With Outlook connected</span>`, now=`<span class="pill muted" style="font-size:11.5px">Works now</span>`;
  return [
   ['The draft arrives',`The drafter → ${first}’s inbox`,`<p>${conn} The drafting attorney emails ${esc(first)} the draft as usual. Deseret Docket watches ${esc(first)}’s inbox for messages from <b>le.utah.gov</b> with a draft attached, matches it to the bill or bill file, and offers to log it. No copying anything over.</p>
     ${dmail(`${drafter} <jsmith@le.utah.gov>`,`${me} (AG’s Office)`,`${name}: ${ver} for your review`,`<p>Hi ${esc(first)},</p><p>Attached is ${ver} of ${esc(name)} for ${esc(sp)}. We’d appreciate the office’s comments by the end of next week.</p><p>Thanks,<br>${drafter}<br>Office of Legislative Research and General Counsel</p><p class="small">${ic('file')}${esc(b.num||'Draft')}_${ver.replace(' ','')}.pdf</p>`)}
     <div class="demo-card" style="margin-top:10px"><div class="kicker">New draft spotted in ${esc(first)}’s inbox</div><b class="serif">${esc(name)} · ${ver}</b><div class="small muted">From ${drafter} (LRGC) · ${esc(sp)} copied</div><div style="margin-top:6px"><span class="btn sm primary">Log it</span> <span class="btn sm">Not a draft</span></div></div>
     <p class="small muted">Today, whoever sent the request presses <b>Log something → Draft to review</b> and pastes in the details. It takes about 20 seconds.</p>`],
   [`${first} sends it to the divisions`,me,`<p>${now} ${esc(first)} picks the divisions and a due date and presses <b>Send to divisions</b>. Each division gets its own email; it lands in <b>Waiting on divisions</b>, and the clock starts.</p>
     <div class="rev-lanes" style="grid-template-columns:repeat(3,minmax(0,1fr))">${lane('us','')}${lane('team',mini('team',`<div class="small">0 of 4 answered <span class="pill muted">Due ${esc(due.split(', ').slice(1).join(', '))}</span></div>${chips(['waiting','waiting','waiting','waiting'])}`))}${lane('drafter','')}</div>`],
   ['What each division gets',`${divs[0]} staff`,`<p>${now} One email per bill, with its PDF attached, sent to the people under Hive → Settings → Sections and their emails. Both buttons are private links tied to that division and this draft, so nobody signs in.</p>${dmail('Deseret Docket <alerts@…>',`${divs[0]}: Send contacts`,`Draft review: ${name} (${ver}) for ${divs[0]}`,revEmailHTML(name,ver,drafter,divs[0],due,false))}`],
   ['They answer from the email',`Division staff`,`<div class="demo-3">
      <div><b>No concerns</b><p class="small">One confirm button, then done.</p><div class="demo-page"><b>Thank you!</b><span class="small">Recorded for ${esc(divs[1])}: no concerns.</span></div></div>
      <div><b>Send comments</b><p class="small">Comments, plus suggested language if they have it:</p><div class="demo-page"><label class="tiny">Comments</label><span class="demo-in">Line 44: 30 days isn’t enough time for the office to respond.</span><label class="tiny">Suggested language</label><span class="demo-in">“within 60 days”</span></div></div>
      <div><b>On the board</b><p class="small">Each answer turns its chip as it comes in.</p>${mini('team',`<div class="small">2 of 4 answered</div>${chips(['comments','none','waiting','waiting'])}`)}</div></div>`],
   ['No answer? One reminder','The system',`<p>${now} On the due date, any division that hasn’t answered gets one automatic reminder. ${esc(first)} can press <b>Remind</b> any time, for everyone waiting or one division.</p>${dmail('Deseret Docket <alerts@…>',`${divs[3]}: Send contacts`,`Reminder: comments on ${name} for ${divs[3]}`,revEmailHTML(name,ver,drafter,divs[3],due,true))}`],
   [`${first} hears when it’s all in`,me,`<p>${now} When the last division answers, the draft moves to <b>Waiting on us</b> and ${esc(first)} gets one email with every answer in it.</p>${dmail('Deseret Docket <alerts@…>',me,`Ready to send back: ${name}`,`<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif"><p style="font-size:17px;color:#002147;font-weight:600">Every division has answered on ${esc(name)}</p><p>It’s ready for you to put the office’s feedback together and send it back to ${drafter}.</p>${divs.map((d,i)=>`<div style="padding:8px 0;border-top:1px solid #dbe3ea"><b>${esc(d)}</b>: ${i===0?'Comments<div class="small">Line 44: 30 days isn’t enough time for the office to respond. Suggested: “within 60 days”</div>':'No concerns'}</div>`).join('')}${dbtn('Put the feedback together','#002147','#fff')}</div>`)}`],
   ['Send it from Outlook, in the same thread',me,`<p>${conn} Deseret Docket drafts the office’s feedback from the divisions’ answers. ${esc(first)} edits it and presses <b>Send from Outlook</b>. It goes from <b>${esc(first)}’s own mailbox</b>, as a reply in the drafter’s thread with ${esc(sp)} copied, and it’s logged the moment it leaves. No “did it go out?” step.</p>
     <div class="demo-page" style="gap:8px"><div class="small"><b>To</b> ${drafter} <span class="muted">jsmith@le.utah.gov</span> · <b>CC</b> ${esc(sp)}</div><div class="small"><b>Subject</b> RE: ${esc(name)}: ${ver} for your review</div>
      <div class="demo-in" style="white-space:pre-wrap;font-size:13.5px">Hi Jordan,\n\nThank you for sending ${esc(name)} (${ver}). Here is the Attorney General’s Office’s feedback:\n\n• Line 44: 30 days isn’t enough time for the office to respond.\n  Suggested language: “within 60 days”\n\nPlease let me know if you have any questions.\n\nDaniel</div>
      <div><span class="btn sm primary">${ic('mail')}Send from Outlook</span> <span class="btn sm">Open in Outlook instead</span></div></div>
     <p class="small muted">Today, <b>Open in Outlook</b> fills in a new email with the same text, and ${esc(first)} presses <b>Yes, mark it sent back</b> after sending.</p>`],
   ['The drafter’s reply is logged by itself',`The drafter → ${first}’s inbox`,`<p>${conn} When the drafter replies in that thread, the reply shows up in the draft’s trail without anyone logging it. If it has a new version attached, Deseret Docket asks whether to start the next round with the same divisions.</p>
     <div class="rev-lanes" style="grid-template-columns:repeat(3,minmax(0,1fr))">${lane('us','')}${lane('team','')}${lane('drafter',mini('drafter',`<div class="small">Sent back by ${esc(first)} · 2 days</div><div class="rev-banner us" style="margin-top:6px;font-size:13px">${ic('file')}${drafter} replied with <b>Draft 3</b>. <span class="btn sm primary">Start the next round</span></div>`))}</div>
     <ol class="rev-log" style="margin-top:12px"><li><span class="tiny muted">Today · ${drafter}</span><div class="small">Replied: “Took the 60-day change. Draft 3 attached.”</div></li><li><span class="tiny muted">2 days ago · ${esc(first)}</span><div class="small">Sent the office’s feedback back to ${drafter}, ${esc(sp)}</div></li><li><span class="tiny muted">3 days ago · ${esc(divs[0])}</span><div class="small">${esc(divs[0])}: sent comments</div></li></ol>`],
   ['What works now, and what reading Outlook would add','Admins',`<p><b>Works now:</b> logging drafts, the three columns, the division emails and their answer pages, reminders, the “all in” email to whoever sent the request, the feedback draft, and the trail.</p>
     <p><b>Connecting Outlook adds</b> the three green steps: spotting drafts in ${esc(first)}’s inbox, sending the feedback from their own mailbox in the same thread, and logging replies on its own. IT would add two Microsoft Graph permissions to the app registration the office already uses for the bill tracker workbook: <b>Mail.Send</b> and <b>Mail.Read</b>, limited to the mailboxes of the people who use Draft review. That’s best done once Deseret Docket is running on the office’s own servers.</p>`]];
}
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
   ['Change a bill on Deseret Docket…','You',`<p>Set the office position on ${esc(shortNum(b0.num))} in the Bills table, the way you always do.</p><div class="demo-page"><div><b class="billnum">${esc(shortNum(b0.num))}</b> <span class="serif">${esc(b0.title)}</span></div><div class="small" style="margin-top:6px">Position: <span class="pill pass">Support</span> <span class="tiny muted">saved just now</span></div></div>`],
   ['…and the workbook catches up','Automatic',`<p>At the next update the row changes in Excel too. Nobody has to copy anything across.</p>${xl(0,'pos',0)}`],
   ['Open it, or download a .csv','Updates page',`<p>The tracker tile on the Updates page has <b>Open in Excel</b> and, for admins, <b>Download .csv</b>: the office list with the same columns, ready for Excel, Numbers, or Google Sheets.</p><div class="demo-page"><div><b>${esc(name)}</b></div><div style="margin-top:8px">${dbtn('Open in Excel','#002147','#fff')}${dbtn('Download .csv','#fff','#002147')}</div></div>`],
   ['Who can see it','Admins',`<p>Only the people an admin allows see the workbook: Admin → Edit → <b>Can see the shared bill tracker workbook</b>. Admins see it and the download automatically.</p>`]];
}
const DEMO_NAMES={hive:'Hive',review:'Draft review',waggle:'Waggle',outreach:'Outreach',alerts:'Email alerts',tracker:'Bill tracker workbook'};
// The one launcher every walk-through uses.
const walkBtn=(kind,step)=>`<button type="button" class="btn sm walk-btn" data-demo="${kind}"${step!=null?` data-step="${step}"`:''}>${ic('spark')}Walk me through it</button>`;
// Every walk-through opens in the same fixed-size window: same place for Back and Next on every step, and keyboard
// shortcuts (← → or J K to move, Home and End, 1–9 to jump, Esc to close).
function openDemo(kind,start){
  const steps=kind==='hive'?hiveDemo():kind==='review'?reviewDemo():kind==='waggle'&&typeof waggleDemo==='function'?waggleDemo():kind==='outreach'&&typeof outreachDemo==='function'?outreachDemo():kind==='tracker'?trackerDemo():alertsDemo();let i=Math.max(0,Math.min(steps.length-1,+start||0));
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
