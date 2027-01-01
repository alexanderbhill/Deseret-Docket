/* Deseret Docket click-through tour and the Help menu.
   The tour visits each page, highlights a real feature and explains it. It starts on someone's first
   sign-in and can be run again any time from Help → Take the tour. Steps a person can't use are skipped. */
'use strict';
const TOUR=[
  {hash:'updates',sel:'nav.tabs',title:'Welcome to Deseret Docket',text:'This quick tour walks through each page. Use Next and Back, or press Esc to stop. You can take it again any time from Help.'},
  {hash:'updates',sel:'main .card',title:'Today’s updates',text:'Every change to a bill today, newest first: new hearings, substitutes, floor moves, and fiscal notes. Switch between the office list, your bills, and every bill.'},
  {hash:'updates',sel:'#emForm',need:'me',title:'Email alerts',text:'Turn on the emails you want, choose the days and times, and pick which bills they cover.'},
  {hash:'bills',sel:'#billForm',title:'Find any bill',text:'Filter by what’s on the office list, assigned to you, on your Watching list, or heard this week. Find searches bill numbers, titles, sponsors, and notes, Utah Code sections (13-11 or 76-5-102), and the words in every bill.'},
  {hash:'bills',sel:'table.bills thead',title:'Arrange the table your way',text:'Click a heading to sort. Drag a heading to move the column, or use Columns to hide and reorder. Your layout is saved to your account.'},
  {hash:'bills',sel:'td.c-sponsor .spn',title:'Sponsor cards',text:'Hover a sponsor’s name for their photo and district, plus a button that starts an email to them with the bill number and title already in the subject line.'},
  {hash:'bills',sel:'td.c-position, td.c-departments',need:'me',title:'The office’s columns',text:'Each bill’s division and department come from the Hive’s Routing Table, and it’s assigned to the people who answer for that division. Position, priority, association positions, and notes are here too.'},
  {hash:'updates',sel:'#hearingsCard',title:'Hearings',text:'Upcoming committee agendas with your bills, soonest first. When two important bills are heard at the same time in different rooms, you’ll see a warning.'},
  {hash:'learn-members',sel:'#legRank',title:'Members and their bills',text:'On the Learn tab: every legislator, ranked by how many bills they’re sponsoring. Open a profile for a photo, committees, and how each member’s votes line up with the positions you track.'},
  {hash:'budget',sel:'.budtabs',title:'Budget',text:'Tabs for the big picture, any appropriations committee’s budget and fiscal notes, legislators’ and the office’s requests, and what’s said in appropriations meetings.'},
  {hash:'bills',sel:'td.c-watching .eyebtn',need:'me',title:'Watching',text:'Click the eye to keep an eye on a bill, and again to stop. The list is yours alone. Click the Watching heading to bring those bills to the top.'},
  {hash:'hive',sel:'main .card',need:'hive',title:'Hive',text:'Each new bill goes to the sections that would know what it costs the office. They answer by email, and the answers come back here. New to fiscal notes? Press Walk me through it.'},
  {hash:'waggle',sel:'main .card',need:'waggle',title:'Waggle',text:'Plans which interns cover which committees and floor time, and gathers their reports into one summary for leadership.'},
  {hash:'outreach',sel:'.ol-left .card',need:'out',title:'Outreach',text:'One line for every bill the office has worked on. Open it for each conversation, ask, amendment, and draft. Follow-up dates go on your to-do list by themselves.'},
  {hash:'postsession',sel:'main .card',need:'wrap',title:'Session wrap-up',text:'The end-of-session scorecard, governor watch, implementation tracker, and your personal season recap.'},
  {hash:'learn',sel:'main .card',title:'Learn the Legislature',text:'Games and visual guides for new staff and interns: match faces to names, guess who said it, and walk through how a bill becomes law.'},
  {hash:'admin',sel:'main .card',need:'admin',title:'Admin',text:'Approve account requests, invite people, choose what each person can see and change, and turn the site’s emails on or off.'},
  {hash:'updates',sel:'#sineDie',title:'Sine die countdown',text:'Always at the bottom of the page: the time left until the session ends at sine die.'},
  {hash:'updates',sel:'#helpBtn',title:'That’s the tour',text:'Help is here whenever you need it, including this tour. Enjoy the session!'},
];
let TS=null;
function tourSteps(){return TOUR.filter(s=>!s.need||(s.need==='me'&&ME)||(s.need==='admin'&&isAdmin())||(s.need==='hive'&&canHive())||(s.need==='waggle'&&canWaggle())||(s.need==='out'&&canOutreach())||(s.need==='wrap'&&ME&&wrapVisible()))}
function startTour(){endTour(true);TS={i:0,steps:tourSteps()};const spot=document.createElement('div');spot.className='tour-spot';const pop=document.createElement('div');pop.className='tour-pop';pop.setAttribute('role','dialog');pop.setAttribute('aria-modal','true');pop.setAttribute('aria-labelledby','tourTitle');document.body.append(spot,pop);TS.spot=spot;TS.pop=pop;TS.timer=setInterval(placeTour,400);tourStep()}
function endTour(silent){if(!TS)return;clearInterval(TS.timer);TS.spot.remove();TS.pop.remove();TS=null;if(!silent){lsSet('docket-tour-done',1);if(ME)api('prefs',{tourDone:true}).catch(()=>{})}}
function tourTarget(){const s=TS.steps[TS.i];const el=s&&document.querySelector(s.sel);return el&&el.getClientRects().length?el:null}
// Bring the step's target into view: a short one to the middle, one taller than the window to its top.
function tourScroll(el,smooth){const r=el.getBoundingClientRect(),tall=r.height>innerHeight*0.5;
  scrollTo({top:Math.max(0,scrollY+r.top-(tall?70:(innerHeight-r.height)/3)),behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'auto'})}
function placeTour(){
  if(!TS)return;const el=tourTarget(),spot=TS.spot,pop=TS.pop;
  if(!el){spot.style.cssText='left:50%;top:40%;width:0;height:0';pop.style.left=Math.max(12,(innerWidth-pop.offsetWidth)/2)+'px';pop.style.top=Math.max(12,innerHeight*0.3)+'px';return}
  // The page can move under the tour while it's still loading (bill text, photos): for the first few seconds of a step,
  // a target that has slid out of view is brought back.
  const r0=el.getBoundingClientRect();if(Date.now()-(TS.at||0)>900&&Date.now()-TS.at<8000&&(r0.top<0||r0.top>innerHeight*0.6)&&getComputedStyle(el).position!=='fixed')tourScroll(el);
  // Light up as much of it as leaves room for the card underneath.
  const r=el.getBoundingClientRect(),pad=6,room=innerHeight-60-pop.offsetHeight-pad*2-12-r.top;const h=Math.min(r.height,innerHeight*0.6,room>=110?room:Infinity);
  spot.style.left=(r.left-pad)+'px';spot.style.top=(r.top-pad)+'px';spot.style.width=(r.width+pad*2)+'px';spot.style.height=(h+pad*2)+'px';
  const pw=pop.offsetWidth,ph=pop.offsetHeight;let top=r.top+h+pad+12;if(top+ph>innerHeight-50)top=r.top-ph-pad-12;if(top<12)top=Math.max(12,r.top+20);top=Math.max(12,Math.min(top,innerHeight-ph-60));
  pop.style.left=Math.max(12,Math.min(r.left,innerWidth-pw-12))+'px';pop.style.top=top+'px';
}
async function tourStep(){
  const s=TS.steps[TS.i];if(!s){endTour();return}
  if((location.hash.slice(1)||'updates').split('-')[0]!==s.hash){location.hash='#'+s.hash}
  for(let k=0;k<25&&TS&&!document.querySelector(s.sel);k++)await new Promise(r=>setTimeout(r,120));
  if(!TS)return;const el=tourTarget();TS.at=Date.now();if(el)tourScroll(el,true);
  const n=TS.steps.length;
  TS.pop.innerHTML=`<div class="tour-dots" aria-hidden="true">${TS.steps.map((x,i)=>`<i class="${i===TS.i?'on':''}"></i>`).join('')}</div><h3 id="tourTitle">${esc(s.title)}</h3><p>${esc(s.text)}</p>
   <div class="nav"><span class="grow">${TS.i+1} of ${n}</span>${TS.i?'<button type="button" class="btn sm" data-tb>Back</button>':''}<button type="button" class="btn sm" data-tx>${TS.i===n-1?'Close':'Skip tour'}</button>${TS.i<n-1?'<button type="button" class="btn sm primary" data-tn>Next</button>':''}</div>`;
  TS.pop.querySelector('[data-tn]')?.addEventListener('click',()=>{TS.i++;tourStep()});
  TS.pop.querySelector('[data-tb]')?.addEventListener('click',()=>{TS.i--;tourStep()});
  TS.pop.querySelector('[data-tx]').addEventListener('click',()=>endTour());
  setTimeout(placeTour,350);(TS.pop.querySelector('[data-tn]')||TS.pop.querySelector('[data-tx]')).focus();
}
document.addEventListener('keydown',e=>{if(!TS)return;if(e.key==='Escape')endTour();else if(e.key==='ArrowRight'&&TS.i<TS.steps.length-1){TS.i++;tourStep()}else if(e.key==='ArrowLeft'&&TS.i>0){TS.i--;tourStep()}});
window.addEventListener('resize',()=>TS&&placeTour());
// First sign-in: start the tour once.
function maybeStartTour(){if(typeof igPending==='function'&&igPending()){setTimeout(()=>{if(igPending()&&!document.querySelector('dialog[open]'))showGuidePopup()},700);return}if(ME&&!(ME.prefs&&ME.prefs.tourDone)&&!lsGet('docket-tour-done',0))setTimeout(startTour,900)}

// Help menu (in the masthead)
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('#helpBtn');const open=document.querySelector('.helpmenu');
  if(open&&!open.contains(e.target)){open.remove();const hb=$('helpBtn');hb&&hb.setAttribute('aria-expanded','false')}
  if(!b||open)return;
  const m=document.createElement('div');m.className='helpmenu';m.setAttribute('role','menu');
  m.innerHTML=`<button type="button" role="menuitem" data-h="tour">${ic('spark')}Tutorial</button><a role="menuitem" href="#features">${ic('comb')}Features</a>${ME?`<a role="menuitem" href="#account">${ic('user')}Account</a>`:`<a role="menuitem" href="/login">${ic('user')}Sign in</a>`}<a role="menuitem" href="#about">${ic('impact')}About</a>`;
  document.body.appendChild(m);const r=b.getBoundingClientRect();m.style.top=(r.bottom+6)+'px';m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px';b.setAttribute('aria-expanded','true');
  m.onclick=ev=>{const h=ev.target.dataset.h;m.remove();if(h==='tour')startTour();};
  m.querySelector('button,a').focus();
});

// ---------- Help → Features: a honeycomb with one cell for each part of the site. Pick a cell to read what it does.
// Each thing is said once, in the cell it belongs to. Pictures: navy lines with a honey fill, drawn for this page.
const FEATS=[
  {k:'updates',t:'Updates',at:[16.67,0],say:'What changed today and what’s coming up.',pts:['Every change to a bill, newest first','Committee hearings, soonest first','Emails on the days and times you choose'],
    art:'<path class="f" d="M28 38a4.500 4.500 0 0 1-9 0z"/><path d="M12 34V21a12 12 0 0 1 24 0v13l4 4H8z"/><path d="M24 9V5M41 15l4-3M7 15l-4-3"/>'},
  {k:'hive',t:'Hive',at:[50,0],need:()=>canHive(),say:'Finds out what a bill would cost the office.',pts:['New bills go to the sections that would know','Sections answer from an email, without signing in','Finance sees every answer with money in it'],
    art:'<path class="f" d="M15 8h18a5 5 0 0 1 0 8H15a5 5 0 0 1 0-8z"/><path d="M11 16h26a5 5 0 0 1 0 10H11a5 5 0 0 1 0-10z"/><path class="f" d="M9 26h30a5 5 0 0 1 0 10H9a5 5 0 0 1 0-10z"/><path d="M12 36h24v7H12z"/><path class="n" d="M20 43v-4a4 4 0 0 1 8 0v4z"/>'},
  {k:'outreach',t:'Outreach',at:[0,30],need:()=>canInterim(),say:'The office’s work with legislators and drafters.',pts:['Conversations, asks, amendments, and drafts on each bill','A to-do list that fills in follow-ups','Rumored bills and the office’s wish list'],
    art:'<path d="M5 9h25v17H16l-7 6v-6H5z"/><path class="f" d="M20 20h23v16h-4v6l-7-6H20z"/><path d="M26 26h11M26 31h7"/>'},
  {k:'bills',t:'Bills',at:[33.33,30],say:'Every bill and bill file in one table.',pts:['The office’s position, priority, notes, and who’s assigned','Search every word of every bill','Open one for its changes, hearings, votes, and history'],
    art:'<path d="M15 5h20l6 6v27H15z"/><path class="f" d="M7 11h20l7 7v26H7z"/><path d="M27 11v7h7M13 25h14M13 31h14M13 37h8"/>'},
  {k:'waggle',t:'Waggle',at:[66.67,30],need:()=>typeof canWaggle==='function'&&canWaggle(),say:'Puts interns where the office needs eyes.',pts:['Plans each day’s committees and floor time','Starts each report from the agenda and votes','Sends leadership one summary'],
    art:'<path d="M24 24c6-12 20-12 20 0s-14 12-20 0S4 12 4 24s14 12 20 0z" stroke-dasharray="1 5" stroke-width="3"/><ellipse class="f" cx="24" cy="24" rx="7.500" ry="5.500"/><path d="M22 19v10M26 19v10"/><path class="w" d="M23 18c-4-8-10-4-6 0M26 18c2-9 9-6 5-1"/>'},
  {k:'budget',t:'Budget',at:[16.67,60],say:'Where the state’s money is going.',pts:['Each appropriations committee’s budget','Fiscal notes and funding requests','What’s said about them in meetings'],
    art:'<ellipse class="f" cx="15" cy="23" rx="10" ry="4"/><path d="M5 23v16c0 5 20 5 20 0V23M5 31c0 5 20 5 20 0"/><ellipse class="f" cx="34" cy="11" rx="10" ry="4"/><path d="M24 11v8M44 11v28c0 4-12 5-17 2.500M44 20c0 4-10 5-16 3M44 30c0 4-10 5-17 3"/>'},
  {k:'learn',t:'Learn',at:[50,60],say:'Get to know the Legislature.',pts:['Every member’s bills, committees, and votes','Games for putting names to faces','How a bill becomes law, step by step'],
    art:'<path class="f" d="M24 13c-5-5-12-6-20-5v29c8-1 15 0 20 5z"/><path d="M24 13c5-5 12-6 20-5v29c-8-1-15 0-20 5z"/><path d="M30 19c3-2 6-2 9-2M30 26c3-2 6-2 9-2"/>'},
];
let FEATK='bills';
const featOk=f=>!f.need||f.need();
function featPanel(){
  const f=FEATS.find(x=>x.k===FEATK),ok=featOk(f);
  return `<h3>${f.t}</h3><p class="fc-say">${f.say}</p><ul>${f.pts.map(p=>`<li>${p}</li>`).join('')}</ul>
   ${ok?`<a class="btn primary" href="#${f.k}">Open ${f.t}</a>`:ME?'<p class="small muted">Your account doesn’t have this yet. An admin can turn it on.</p>':'<a class="btn primary" href="/login">Sign in to use it</a>'}`;
}
function pageFeatures(){
  return shell('',`<div class="card fc-card"><div class="fc">
   <div class="fc-comb" role="tablist" aria-label="Parts of Deseret Docket">${FEATS.map(f=>`<button type="button" role="tab" id="fc-${f.k}" class="fc-cell" data-feat="${f.k}" aria-selected="${f.k===FEATK}" aria-controls="fcPanel" tabindex="${f.k===FEATK?0:-1}" style="left:${f.at[0]}%;top:${f.at[1]}%"><span><svg viewBox="0 0 48 48" aria-hidden="true">${f.art}</svg><b>${f.t}</b></span></button>`).join('')}</div>
   <div class="fc-side"><h2>What’s in Deseret Docket</h2><div id="fcPanel" role="tabpanel" aria-labelledby="fc-${FEATK}" class="fc-panel">${featPanel()}</div>
    <p class="small muted fc-foot">New here? <button type="button" class="linkbtn" id="featTour">Take the tour</button>${ME?'. In the last week of session, a Session wrap-up tab adds a scorecard of the office’s positions.':''}</p></div></div></div>`);
}
function featPick(k,focus){
  FEATK=k;document.querySelectorAll('[data-feat]').forEach(b=>{const on=b.dataset.feat===k;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;if(on&&focus)b.focus()});
  const p=$('fcPanel');if(p){p.innerHTML=featPanel();p.setAttribute('aria-labelledby','fc-'+k)}
}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-feat]');if(t)featPick(t.dataset.feat,true);else if(e.target&&e.target.id==='featTour')startTour()});
document.addEventListener('keydown',e=>{const t=e.target.closest&&e.target.closest('[data-feat]');if(!t)return;const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;e.preventDefault();const i=FEATS.findIndex(f=>f.k===t.dataset.feat);featPick(FEATS[(i+d+FEATS.length)%FEATS.length].k,true)});

// ---------- Help → About: who built it, how the office's information is protected, and how to send feedback.
// Bugs and feature requests go to the Aide-de-camp: the email under that position in Hive → Settings → Sections and their
// emails, or the account that holds it. With neither (and for guests), "contactEmail" in config.json.
const feedbackTo=()=>(ME&&ME.aide&&ME.aide.email)||(CONFIG&&CONFIG.contactEmail)||'';
function pageAbout(){
  const to=feedbackTo();
  const sec=[
    ['users','Only people the office approves','Every account is approved or invited by an admin, who chooses what each person can see and change. Guests see public bill information only, and nothing a guest changes is saved.'],
    ['gear','Passwords are never stored','Passwords are scrambled with PBKDF2 (100,000 rounds) before they’re saved, so nobody, including admins, can read them. Sign-ins use signed, secure cookies that expire.'],
    ['building','Office information stays in the site’s database','Positions, notes, assignments, and Hive answers live in the site’s own Cloudflare database. They aren’t sold, shared, or sent to outside services.'],
    ['spark','No AI reads the office’s data','The site doesn’t send office information to any AI service. The “Ask Claude” buttons only open claude.ai in your browser with a bill’s public title and summary, and only when you click them.'],
    ['file','Public information comes from public sources','Bill data comes from the Utah Legislature’s website and API, news from Utah newspapers’ public feeds, and the budget from the Legislature’s budget data.'],
    ['mail','Emails never include office positions','Alert emails link to the public bill pages and leave out the office’s positions and notes.'],
    ['clock','Every change is on the record','Each edit to a bill’s office information is logged with who made it and when. Open “Office history” on any bill to see it.'],
  ];
  return shell('',`<div class="card about-hero"><div class="ab-top">${BEE}<div><h2>About Deseret Docket</h2><p class="desc">A bill tracker for the Utah Legislature, built by Alexander Hill.</p></div></div>
    ${to?`<p>Questions or comments? Email <a href="mailto:${esc(to)}">${esc(to)}</a>.</p>`:''}
    <div class="fbbtns"><button type="button" class="dlbig" data-fb="bug">${ic('x')}<span><b>Report a bug</b><small>Something broken, wrong, or confusing</small></span></button><button type="button" class="dlbig alt" data-fb="feature">${ic('spark')}<span><b>Request a feature</b><small>An idea that would make the site more useful</small></span></button></div></div>
   ${typeof aboutExtrasHTML==='function'?aboutExtrasHTML():''}
   <div class="card"><h2>${ic('scale','h')}How the office’s information is protected</h2><div class="feats">${sec.map(x=>`<div class="feat"><span class="fi">${ic(x[0])}</span><span><b>${esc(x[1])}</b><span>${esc(x[2])}</span></span></div>`).join('')}</div></div>
   <dialog id="fbDlg"></dialog>`);
}
let FB_FROM='';
function feedbackDlg(kind){
  const dlg=$('fbDlg');const bug=kind==='bug';const to=feedbackTo();
  dlg.innerHTML=`<form method="dialog" class="fbform"><h2>${ic(bug?'x':'spark')}${bug?'Report a bug':'Request a feature'}</h2>
   <div class="field"><label for="fbWhat">${bug?'What went wrong?':'What would you like the site to do?'}</label><textarea id="fbWhat" rows="4" required placeholder="${bug?'I clicked… and expected… but instead…':'It would help if…'}"></textarea></div>
   ${bug?`<div class="field" style="margin-top:10px"><label for="fbWhere">Where did it happen? (page or bill)</label><input id="fbWhere" value="${esc(FB_FROM||'')}"></div>`:''}
   <p class="small muted">This opens an email${to?` to ${esc(to)}`:''} in your mail app${bug?', with your browser details added to help track it down':''}. Nothing is sent until you press send.</p>
   <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn" id="fbCancel">Cancel</button><button class="btn primary" id="fbGo">${ic('mail')}Open the email</button></div></form>`;
  dlg.showModal();$('fbCancel').onclick=()=>dlg.close();
  $('fbGo').onclick=e=>{e.preventDefault();const what=$('fbWhat').value.trim();if(!what){$('fbWhat').focus();return}
    const subject=`Deseret Docket ${bug?'bug':'feature request'}: ${what.slice(0,60)}${what.length>60?'…':''}`;
    const body=`${what}\n\n${bug?`Where: ${$('fbWhere').value.trim()||'—'}\nPage: ${location.origin}/${FB_FROM||''}\nBrowser: ${navigator.userAgent}\nScreen: ${innerWidth}×${innerHeight}\n`:''}From: ${ME?(ME.display||ME.user):'a guest'}`;
    location.href=`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;dlg.close()};
}
addEventListener('hashchange',e=>{if(!location.hash.startsWith('#about'))FB_FROM=location.hash;else{try{const h=new URL(e.oldURL).hash;if(!h.startsWith('#about'))FB_FROM=h}catch{}}});
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-fb]');if(t)feedbackDlg(t.dataset.fb)});
