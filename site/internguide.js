/* The Legislative Intern Guide (2027 General Session). Interns see it once as a pop-up the first time they sign in
   after their account is approved, and keep it on the Beeline tab (Beeline → Intern guide). Names come from the
   accounts: whoever has the section Chief Deputy Attorney General, Director of External Relations or Lead Intern,
   each with a hover card (phone, email and org-chart profile). The intern contact list fills in as interns register. */
'use strict';
const isInternMe=()=>!!ME&&isInternSection(ME.section||'');
// The pop-up is waiting: an intern who hasn't closed it yet.
const igPending=()=>isInternMe()&&!(ME.prefs&&ME.prefs.guideSeen);
const IG_SECS=[['role','Your role'],['day','A day at the Capitol'],['lunch','Lunch'],['docket','Deseret Docket'],['reports','Reports'],['protocol','Protocol'],['conduct','Code of conduct'],['tips','Advice'],['contacts','Contacts']];
const IG_BP=`<div class="nm">Business professional</div><p class="small" style="margin:4px 0 8px">You represent the office, so dress this way every day. You’ll walk a lot, so choose comfortable shoes.</p>
 <div class="ig-bp"><div><b>Women</b><ul><li>A suit (pants or skirt), or a dress with a blazer</li><li>A blouse or fine-knit top under the jacket</li><li>Skirts and dresses at or below the knee</li><li>Comfortable closed-toe flats or low heels</li><li>Simple jewelry</li></ul></div>
 <div><b>Men</b><ul><li>A suit, or a blazer with dress slacks</li><li>A collared dress shirt and a tie</li><li>Comfortable dress shoes, a matching belt, and dark socks</li><li>Clean-shaven or a neatly kept beard</li></ul></div></div>
 <p class="tiny muted" style="margin:8px 0 0"><b>Not at the Capitol:</b> jeans, sneakers, leggings, T-shirts, hoodies, shorts, hats, or flip-flops.</p>`;

function igLearnTiles(){
  if(typeof LEARN_READ==='undefined')return '';
  const all=[...LEARN_READ,...LEARN_PLAY];const by=k=>all.find(t=>t[0]===k)||all.find(t=>t[0].includes(k));
  const tile=(k,why)=>{const t=by(k);if(!t)return '';const ext=/^https?:/.test(t[0]);const seen=typeof learnIsSeen==='function'?learnIsSeen(t[0]):true;
    return `<a class="ig-lt${seen?'':' unseen'}" href="${ext?esc(t[0]):'#learn-'+t[0]}"${ext?' target="_blank" rel="noopener"':''} data-learnk="${esc(t[0])}"><span class="ico">${t[1]}</span><span><b>${esc(t[2])}${ext?ic('external'):''}</b><span class="small">${why||esc(t[3])}</span></span>${seen?'':'<span class="ig-new">Not opened yet</span>'}</a>`};
  return `<h3>Stay on top of the news</h3>
   <div class="ig-lts">${tile('utahpolicy','Read Utah Policy every morning for what happened at the Capitol yesterday and what’s coming today; sign up for their daily Legislature newsletter there.')}${tile('adambrown','Adam Brown, a BYU political scientist, tracks every session: bill counts, how each legislator votes, and where they rank.')}</div>
   <h3>Learn the Legislature</h3>
   <p class="small">Open every tile on the <a href="#learn">Learn</a> tab before day one. Tiles you haven’t opened yet are marked.</p>
   <div class="ig-lts">${tile('process')}${tile('ag')}${tile('terms')}${tile('parking-maps','Where to park, which entrance to use, and building maps to find every committee room.')}${tile('members')}${tile('districts')}</div>
   <h3>Learn by playing</h3>
   <div class="ig-lts">${tile('faces')}${tile('map')}${tile('agquiz')}${tile('meet')}${tile('bdays','Add the birthdays of legislators the office doesn’t have yet, with where you found each one. Every one you find helps the office compile a full list of legislators’ birthdays.')}</div>`;
}
function igInterns(){
  const l=OFFSTAFF().filter(s=>isInternSection(s.section)).sort((a,b)=>(b.section==='ex-lead-intern')-(a.section==='ex-lead-intern')||a.name.localeCompare(b.name));
  return l.length?`<div class="ig-ppl">${l.map(s=>staffContact(s,s.section==='ex-lead-intern'?'Lead intern':'Intern')).join('')}</div>`:'<p class="small muted">Interns appear here as their accounts are approved.</p>';
}
function igStaff(){
  const lead=[['ex-cdag','Chief Deputy Attorney General'],['ex-der','Director of External Relations']].map(([sec,t])=>{const l=staffIn(sec);return l.length?l.map(s=>staffContact(s,t)).join(''):`<div class="ig-p"><b>${esc(t)}</b><span class="tiny muted">Shows here once an admin gives their account this section.</span></div>`}).join('');
  return `<div class="ig-ppl">${lead}${STAFF_FIXED.map(f=>staffContact(staffBy(f.u))).join('')}</div>`;
}

function internGuideHTML(opts={}){
  const C=whoIs('ex-cdag'),D=whoIs('ex-der'),L=whoIs('ex-lead-intern'),Lc=whoIs('ex-lead-intern',true);
  const HR=staffChip(staffBy('fixed:hmaher'));
  const text3=`${C}, ${D}, and ${L}`;
  return `<div class="ig">
 <header class="ig-mast"><div class="ig-brand">${typeof BEE!=='undefined'?BEE:'🐝'}<span>Deseret Docket</span></div>
  <h1>Legislative Intern Guide, 2027 General Session</h1>
  <nav class="ig-nav" aria-label="Guide sections">${IG_SECS.map(([k,l])=>`<button type="button" data-igjump="${k}">${l}</button>`).join('')}${opts.print===false?'':`<button type="button" class="ig-print" data-igprint>${ic('file')}Print or save as PDF</button>`}</nav></header>

<section class="ig-card" id="ig-role">
 <h2>You are the office’s eyes and ears</h2>
 <p class="ig-desc">The Legislature moves fast. Bills are substituted, amended, circled, and voted on in minutes, sometimes in two rooms at once. Your job is to keep up with every change without drawing attention to yourself or the office.</p>
 <div class="ig-g2">
  <div class="ig-box"><h3>Eyes: what isn’t said into the microphone</h3><p class="small">Much of what matters happens off the record. Note:</p><ul class="small">
   <li>Two legislators talking off to the side</li><li>A legislator leaving their seat to talk to another</li><li>Legislators leaving suddenly</li><li>Body language, reactions, and who huddles with whom</li><li>Anything else noteworthy that isn’t spoken into the mic</li></ul></div>
  <div class="ig-box"><h3>Ears: what’s said about each bill</h3><ul class="small">
   <li><b>Discussion:</b> who said what, by name. Was it a legislator, a member of the public, an organization, or a lobbyist?</li>
   <li><b>Action taken:</b> passed, failed, held, circled, returned to Rules, amended, or substituted</li>
   <li><b>Votes:</b> the count, and any surprising yes or no</li>
   <li><b>Hallway intel:</b> what other legislators’ interns say is coming up or worrying their bosses</li></ul></div>
 </div>
 <div class="ig-alert"><b>If the Attorney General’s office is mentioned at all,</b> text ${text3} immediately: who brought us up, on which bill, and why.</div>
</section>

<section class="ig-card" id="ig-day">
 <h2>A day at the Capitol</h2>
 <p class="ig-desc">A typical session day. Your own times, rooms, and agenda links come from Beeline the evening before.</p>
 <ol class="ig-sched">
  <li><span class="t">7:30 a.m.</span><div><b>Morning meeting</b><span>Team huddle: the day’s schedule, a refresher on bills coming up, and your committee and floor assignments.</span></div></li>
  <li><span class="t">8:00–10:50</span><div><b>Morning committees</b><span>Get to committee early for a good seat, especially for a high-profile bill. Find the outlets in each committee room; your laptop will run low more often than you expect, so charge whenever you can.</span></div></li>
  <li><span class="t">11:00–12:00</span><div><b>Morning floor time</b><span>House or Senate, as assigned.</span></div></li>
  <li><span class="t">After floor</span><div><b>Media availabilities and caucuses</b><span>One intern covers each media availability when assigned.</span></div></li>
  <li><span class="t">2:00–3:50</span><div><b>Afternoon floor time or committees</b><span>Switch chambers from the morning when Beeline rotates you.</span></div></li>
  <li><span class="t">4:00–6:00</span><div><b>Evening floor time or committees</b><span>Late in the session, floor time often runs well into the evening.</span></div></li>
  <li><span class="t">End of day</span><div><b>Submit your reports</b><span>Submit each report in Beeline, then check tomorrow’s assignments.</span></div></li>
 </ol>
</section>

<section class="ig-card" id="ig-lunch">
 <h2>Lunch</h2>
 <p class="ig-desc">Food options on Capitol Hill are limited, so plan ahead.</p>
 <div class="ig-g2">
  <div class="ig-box"><h3>🥪 Bring your own</h3><p class="small">The easiest option. Bring a lunch from home and keep it in the office fridge.</p></div>
  <div class="ig-box"><h3>🏛️ On the Capitol complex</h3><ul class="small"><li><b>Vending machines</b> on the first floor of the Capitol. Your access card gets you into the room.</li><li><b>The café in the Senate Building</b>, which sells premade food.</li></ul><p class="small" style="margin-top:8px">Those are the only options on the Capitol complex.</p></div>
 </div>
 <p class="small" style="margin-top:14px">The office will have snacks, but don’t rely on them for a meal.</p>
</section>

<section class="ig-card" id="ig-docket">
 <h2>Deseret Docket in five steps</h2>
 <p class="ig-desc">Deseret Docket is the office’s bill tracker and the one place you’ll work from all session. It updates with Legislature data four times every weekday.</p>
 <ol class="ig-steps">
  <li><b class="h">Sign in</b>Use the one-time link in your invitation email to choose a username and password. Never share your login.</li>
  <li><b class="h">Check Beeline every evening</b><span class="ig-ui">Beeline</span> → <span class="ig-ui">My assignments</span> shows tomorrow’s times, rooms, and agendas. Items marked <span class="ig-flag">⚑</span> are the ones most likely to matter to the office.</li>
  <li><b class="h">Read the bill before you walk in</b>Open each bill from the agenda and read the office’s position and notes. They are confidential.</li>
  <li><b class="h">Watch, listen, and take notes</b>If the office comes up, text ${text3} right away, then keep taking notes.</li>
  <li><b class="h">Submit your report</b>Open the assignment in Beeline. The report fills itself in from the agenda, votes, and transcript. Fix anything wrong, check off each part, add what only you saw, and press <span class="ig-ui">Submit report</span>.</li>
 </ol>
 ${igLearnTiles()}
 <div class="ig-alert"><b>Keep everything confidential.</b> Deseret Docket itself is confidential: office positions, priorities, notes, assignments, reports, the org chart, the contact lists, and anything else you see once you sign in. So is everything said in the office and everything in internal emails and attorney comments. Don’t share your login, show your screen, send screenshots or exports, or tell anyone outside the office what the site says or which bills the office is watching. This holds during and after your internship.</div>
</section>

<section class="ig-card" id="ig-reports">
 <h2>Writing a good report</h2>
 <p class="ig-desc">Beeline does the busywork. Your value is in what the transcript can’t catch.</p>
 <div class="ig-g2">
  <div class="ig-box"><h3>Every report should have</h3><ul class="small"><li>Each bill heard, the action taken, and the vote</li><li>Who spoke for and against, by name and affiliation</li><li>Any mention of the AG’s office, word for word if you can</li><li>Questions or concerns from committee members</li><li>Amendments or substitutes adopted</li></ul></div>
  <div class="ig-box"><h3>Add your own notes on</h3><ul class="small"><li>Side conversations and reactions</li><li>Signals of where a bill is headed next</li><li>Anything you’re unsure about. When in doubt, write it down.</li></ul></div>
 </div>
 <p class="small" style="margin-top:14px">${Lc} sees each report as it comes in, along with anything missing, then compiles them and sends one daily summary to ${C} and ${D}.</p>
</section>

<section class="ig-card" id="ig-protocol">
 <h2>Protocol: what not to do</h2>
 <div class="ig-g2">
  <div class="ig-box"><h3>Don’t comment for the office</h3><p class="small">If a chair asks whether anyone from the AG’s office wants to comment on a bill, you do not identify yourself or comment. If someone asks who you’re with and what the office thinks of a bill, don’t share the tracker or anything you’ve heard. Pass the question to ${C} as soon as possible.</p></div>
  <div class="ig-box"><h3>Don’t share the tracker</h3><p class="small">Deseret Docket and the shared bill tracker are for the office only. They hold internal emails, attorney comments, and other confidential material.</p></div>
  <div class="ig-box"><h3>Don’t talk to reporters for the office</h3><p class="small">Be polite and refer every reporter to ${C}. Don’t post about office positions, strategy, or what you hear in the office.</p></div>
  <div class="ig-box"><h3>Don’t vent in public</h3><p class="small">Capitol hallways carry sound. Need to vent? Do it in our office. What’s said in the office stays there.</p></div>
 </div>
</section>

<section class="ig-card" id="ig-conduct">
 <h2>Intern code of conduct</h2>
 <p class="ig-desc">As a legislative intern you represent the Office of the Utah Attorney General at all times, on and off the clock. Read each item, then sign the acknowledgment at the end. A violation of this code may end your internship.</p>
 <ol class="ig-code">
  <li><b>Principles and professionalism</b>Act with honesty, integrity, and courtesy toward everyone, including people who disagree with the office. Be on time, finish your assignments, take initiative, and keep a professional tone in speech, email, and text. How you act decides whether future interns get the same chance.</li>
  <li><b>Respect for everyone</b>No harassment, abuse, threats, or discrimination of any kind. Our job is to build trust, so respect different backgrounds, cultures, beliefs, and parties, and respect others’ privacy and work. Bring concerns to ${L}, ${C}, or HR (${HR}).</li>
  <li><b>Laws and office policies</b>Obey federal and Utah law, the office’s policies, state employee rules, and the rules of the Capitol complex. When you’re unsure whether something is appropriate, ask ${L} first.</li>
  <li><b>Confidentiality</b>Office positions, attorney notes, internal emails, everything on Deseret Docket, and anything said in the office stay in the office, during and after your internship.</li>
  <li><b>Political neutrality</b>You never speak for the office or advocate a position on a bill while representing it. Don’t campaign or promote political or religious causes on work time or with state resources. If asked about your own views, use good judgment and respect others’ right to theirs.</li>
  <li><b>Media and social media</b>Refer every reporter to ${C}. Don’t post about office positions, bill strategy, or private conversations you see or hear at the Capitol.</li>
  <li><b>State property</b>Your badge, laptop, accounts, and office supplies are for office work. Care for them and return everything at the end of the session.</li>
  <li><b>Drugs, alcohol, and smoking</b>The office is a drug-free workplace. No alcohol at the Capitol or the office, and no smoking or vaping in state buildings or near their entrances. Off duty, drink responsibly or not at all; you’re still seen as part of the office.</li>
  <li><b>Dress and grooming</b>You represent the office, so dress <span class="infox" tabindex="0" data-info="html:bp" data-infohtml="${esc(IG_BP)}">business professional</span> every day. Be neat and well groomed. You’ll walk a ton between committee rooms and floors, so wear comfortable shoes.</li>
  <li><b>Schedule and attendance</b>Work the schedule you agree on with ${L}. If you’ll be late or out, tell ${L} as early as you can, or ${C} directly.</li>
 </ol>
 <div class="ig-sign"><b>Acknowledgment</b><p class="small" style="margin-top:6px">I have read the Intern Code of Conduct and agree to follow it. I understand that a violation may be grounds for ending my internship with the Office of the Utah Attorney General.</p>
  <div class="ig-lines"><div>Intern name (printed)</div><div>Signature</div><div>Date</div></div></div>
</section>

<section class="ig-card" id="ig-tips">
 <h2>Advice from past interns</h2>
 <ul class="ig-tips">
  <li><b>Build relationships with the Attorney General’s staff.</b> Get to know the people in the office, and let them get to know your work. Those relationships are who you’ll ask for letters of recommendation later.</li>
  <li><b>Meet as many other interns on Capitol Hill as you can.</b> Make it your goal. You and they are the future of Utah politics, and they hear things you won’t.</li>
  <li><b>Stay engaged.</b> Committee ended early? Find another one to watch. When it feels slow, ask yourself what you’d need to know to feel good about this bill.</li>
  <li><b>Follow one bill from start to finish.</b> Pick one that interests you. It’s the fastest way to master the process.</li>
  <li><b>Ask questions.</b> There are no dumb ones. Wondering why a bill exists? Ask.</li>
  <li><b>Follow Capitol reporters on social media</b> for news as it breaks.</li>
  <li><b>Find the humor.</b> It helps with the stress.</li>
 </ul>
</section>

<section class="ig-card" id="ig-contacts">
 <h2>Contacts</h2>
 <p class="ig-desc">Hover over or tap a name for their phone number, email, and profile.</p>
 <h3>Office</h3>${igStaff()}
 <h3>Interns</h3>${igInterns()}
</section>
<footer class="ig-foot">Deseret Docket · Office of the Utah Attorney General · Legislative Intern Guide, 2027 General Session · Confidential, internal use only</footer>
</div>`;
}

// Beeline → Intern guide
function beeGuidePage(){return `<div class="card ig-wrap">${internGuideHTML()}</div>`}
// The prominent link at the top of Beeline for interns.
function igBanner(){return isInternMe()?`<a class="ig-banner" href="#beeline-guide"><span class="ig-bi" aria-hidden="true">📘</span><span><b>Your intern guide</b><span class="small">Your role, a day at the Capitol, Deseret Docket, the code of conduct, and who to call.</span></span><span class="btn primary sm">Open the guide</span></a>`:''}

// The pop-up the first time an intern signs in after approval.
function showGuidePopup(){
  let dlg=$('igDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='igDlg';dlg.className='ig-dlg';document.body.appendChild(dlg)}
  dlg.innerHTML=`<div class="ig-dlg-top"><span><b>Welcome to the office${ME.first?', '+esc(ME.first):''}!</b> Start with your intern guide. It stays on the Beeline tab.</span><button type="button" class="btn primary" id="igDone">Got it</button></div><div class="ig-dlg-body">${internGuideHTML()}</div>`;
  dlg.showModal();
  const done=()=>{ME.prefs=ME.prefs||{};ME.prefs.guideSeen=true;api('prefs',{guideSeen:true}).catch(()=>{});if(dlg.open)dlg.close();if(typeof maybeStartTour==='function')setTimeout(maybeStartTour,400)};
  $('igDone').onclick=done;dlg.addEventListener('cancel',done,{once:true});
}

document.addEventListener('click',e=>{
  const j=e.target.closest&&e.target.closest('[data-igjump]');
  if(j){e.preventDefault();const root=j.closest('.ig');const t=root&&root.querySelector('#ig-'+j.dataset.igjump);if(t)t.scrollIntoView({behavior:'smooth',block:'start'});return}
  const pr=e.target.closest&&e.target.closest('[data-igprint]');
  if(pr){e.preventDefault();const root=pr.closest('.ig');if(!root)return;let box=$('igPrint');if(!box){box=document.createElement('div');box.id='igPrint';document.body.appendChild(box)}
    box.innerHTML=root.outerHTML;document.body.classList.add('ig-printing');const off=()=>{document.body.classList.remove('ig-printing');box.innerHTML='';removeEventListener('afterprint',off)};addEventListener('afterprint',off);window.print();return}
  // Learn tiles opened from the guide count as opened.
  const lk=e.target.closest&&e.target.closest('[data-learnk]');if(lk&&typeof markLearnSeen==='function')markLearnSeen(lk.dataset.learnk);
  // Leaving the pop-up through a link inside it closes it (and counts as seen).
  const a=e.target.closest&&e.target.closest('#igDlg a[href^="#"]');if(a&&$('igDone'))$('igDone').click();
});
