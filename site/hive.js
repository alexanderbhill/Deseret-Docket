/* Hive: the fiscal note request dashboard.
   New bills and every new substitute show up as cards. The point of contact (POC) confirms which
   division should weigh in; everything routed in one sitting is emailed together, one email per
   division, when they leave the dashboard, sign out, press Send now, or after 10 idle minutes.
   Divisions answer from the email (No impact / Probable impact / Wrong section) and the answers
   come back here. */
'use strict';
let FH=null, FHVIEW='inbox', FHI=0, FHFILTER='all', AIDATA={};
// Inbox: the divisions picked for each card, by card id (kept while you move between cards), the card on screen,
// whether a Queue or Leave out is on its way to the server, and a short pause after one so a double press of Enter
// doesn't act on the next card before you've seen it.
let FHSELS={}, FHCUR=null, FHN=0, FHBUSY=false, FHCOOL=0, FHADDOPEN=false;
// Hive → Settings: which tiles are open (they start folded up).
const FHSETOPEN=new Set(); // every tile starts folded; the ones someone opens stay open
// Divisions someone set by hand on the Bills page come first; otherwise the Routing Table's.
function fhSel(id,ai,b){const s=FHSELS[id]||(FHSELS[id]={divs:[],touched:false});if(!s.touched){const m=b&&setMeta(b,'divisions'),own=m&&m.src!=='hive'?divsOf(b).filter(fhRouteOk):[];s.divs=(own.length?own:(ai&&ai.divs)||[]).slice()}return s}
// Answered list: which bills to show (fiscal impact first, so whoever enters answers in FiNS sees those) and Finance review's tab.
let FHANS=lsGet('docket-fh-ans2','all'), FHFIN='todo';
// Sort for the Inbox and the status lists. Oldest first by default (the bill that has waited longest is at the top);
// each browser remembers a different choice.
let FHSORT=lsGet('docket-fh-sort','old');
const FH_SORTS=[['old','Oldest first'],['new','Newest first'],['num','Bill number'],['sug','Suggested order'],['notfins','Not entered in FiNS first'],['fins','Entered in FiNS first']];
// When an Inbox card started waiting: the FiNS email, or when the Legislature posted this version of the bill.
function inboxSince(x){
  if(x.fins&&!x.b.vers)return (x.fins.meta&&x.fins.meta.received)||x.fins.created_at||'';
  const v=(x.b.vers||[]).find(v=>v[0]===verOf(x.b));const t=(v&&v[1])||(x.b.date?ymd(x.b.date):'');
  const f=x.fins&&((x.fins.meta&&x.fins.meta.received)||x.fins.created_at)||'';
  return f&&(!t||f<t)?f:t;
}
const fhSortSel=()=>`<label class="fh-sort small"><span>Sort</span><select id="fhSort" aria-label="Sort">${FH_SORTS.filter(([k])=>k==='sug'?FHVIEW==='inbox':/fins$/.test(k)?FHVIEW==='answered':true).map(([k,l])=>`<option value="${k}" ${FHSORT===k?'selected':''}>${l}</option>`).join('')}</select></label>`;
// Status lists (Waiting, Needs attention, Answered, Left out): by when the request went out.
function fhSortCards(cards){const t=c=>c.sent_at||c.updated_at||'';const fin=FHVIEW==='answered'&&/fins$/.test(FHSORT)?(FHSORT==='fins'?1:-1):0,k=['sug','fins','notfins'].includes(FHSORT)?'old':FHSORT;
  return cards.slice().sort((a,b)=>fin&&fin*((b.fins_done?1:0)-(a.fins_done?1:0))||(k==='new'?t(b).localeCompare(t(a)):k==='num'?a.num.localeCompare(b.num):t(a).localeCompare(t(b))||a.num.localeCompare(b.num)))}
const FH_IDLE_MS=10*60e3;
let fhLastAct=Date.now(), fhPingAt=0;

// ---------- the assessment shown on each card: the AI's when the data update has one, otherwise automatic.
// It covers every kind of impact the division's form asks about, not just money, and where the bill goes comes first
// from the Routing Table (Settings), then the AI or keyword suggestion. The same code (assess.js) runs
// on the server when a bill is routed, so the browser only sends the bill's id and the divisions picked.
function loadAI(s){if(AIDATA[s]!==undefined)return;AIDATA[s]=null;getJSON(`data/${s}/ai.json`).then(j=>{AIDATA[s]=j||{};if(location.hash.startsWith('#hive'))route(true)}).catch(()=>{AIDATA[s]={}})}
const IMPACT_KINDS=HiveAssess.IMPACT_KINDS;
const LEVEL_LABEL={likely:'Likely',unlikely:'Not likely',unsure:'Not sure'};
const hpText=b=>((TEXT[b.session]||{})[b.num]||[]).filter(p=>p[0]==='Highlighted provisions').map(p=>p[1].replace(/[\u0001\u0002]/g,'')).join(' ');
// ---------- the Routing Table (Hive → Settings): the most reliable way to know where a bill goes.
// FH.codeRoutes.rows: [{ c: "67", d: "State Officers and Employees", divs: ["ex-executive"] }]: every title, and
// the chapters (67-5) someone gave a row of their own.
const codeRows=()=>((FH&&FH.codeRoutes&&FH.codeRoutes.rows)||[]);
const fhRouteOk=d=>fhDivs().some(x=>x.id===d);
function codeRoute(b){return HiveAssess.codeRoute(b,codeRows(),fhRouteOk)}
// Its keyword rules: FH.wordRoutes.rows: [{ k: "drone, unmanned aircraft", c: "72-10" or "", divs: ["cv-…"], full: true|false }].
const wordRows=()=>((FH&&FH.wordRoutes&&FH.wordRoutes.rows)||[]);
// The bill's whole text without what it strikes out, for keyword rows that look past the summary.
const FULLTX=new Map();
function fullText(b){if(!(TEXT[b.session]||{})[b.num])return '';const k=b.session+b.num;if(!FULLTX.has(k)){if(FULLTX.size>1200)FULLTX.clear();FULLTX.set(k,DocketSearch.doc(TEXT[b.session][b.num].map(p=>[p[0],p[1].replace(/\u0001[^\u0002]*\u0002/g,' ')])).text)}return FULLTX.get(k)}
function wordHits(b,rows){const R=rows||wordRows();return HiveAssess.wordHits(b,R,hpText(b),R.some(r=>r.full)?fullText(b):'')}
function autoAssess(b){return HiveAssess.assess(b,{words:wordRows(),text:wordRows().some(r=>r.full)?fullText(b):'',hp:hpText(b),ai:(AIDATA[b.session]||{})[b.num],rows:codeRows(),divOk:fhRouteOk,routeOk:fhRouteOk})}
// Automatic summaries can be turned off under Hive → Settings (the division suggestions stay).
const fhSummaries=()=>!(FH&&FH.opts&&FH.opts.summaries===false);
const NEED_LABEL={likely:'Likely impact',unlikely:'Probably no impact',unsure:'Not sure'};
const NEED_CLS={likely:'warn',unlikely:'muted',unsure:'ink'};

// ---------- cards: one per bill version
const fhVerPill=v=>v&&!/^introduced$/i.test(String(v).trim())?`<span class="pill ink">${esc(v)}</span>`:'';
const verOf=b=>(b.version||'Introduced').replace(/[^A-Za-z0-9 .\-]/g,'').slice(0,40)||'Introduced';
const cardId=b=>`${b.session}/${b.num}/${verOf(b)}`;
// A card that came in by FiNS email before the data update has the bill: enough of a bill to show and route.
const finsCards=()=>(FH.cards||[]).filter(c=>c.status==='new'&&c.src==='fins');
function finsBill(c){const m=c.meta||{};return {key:`${c.session}/${c.num}`,session:c.session,num:c.num,file:false,title:c.title,sponsor:m.sponsor||'',version:c.version,description:'',secs:[],sug:[],docs:[],fn:null,_fins:c}}
function candidates(){
  const S=UI.session; const have=new Set((FH.cards||[]).filter(c=>c.status!=='new').map(c=>c.id));
  const fins=new Map(finsCards().map(c=>[c.id,c]));
  const fromData=(BILLS[S]||[]).filter(b=>!b.file&&!have.has(cardId(b))).map(b=>{
    const prev=(FH.cards||[]).filter(c=>c.num===b.num&&c.session===b.session&&c.status!=='new').sort((x,y)=>(y.routed_at||'').localeCompare(x.routed_at||''))[0];
    // The Legislature's data wins as soon as it has the bill: a FiNS email card for any version of it folds into
    // this card (shown with the le.utah.gov summary, sponsor and documents), instead of staying a separate early card.
    let fc=fins.get(cardId(b));if(!fc)fc=[...fins.values()].find(c=>c.session===b.session&&c.num===b.num)||null;
    for(const c of [...fins.values()])if(c.session===b.session&&c.num===b.num)fins.delete(c.id);
    return {b,ai:autoAssess(b),prev,fins:fc||null};
  });
  // FiNS emails for bills the data update hasn't brought in yet
  const early=[...fins.values()].filter(c=>c.session===S).map(c=>{const b=finsBill(c);return {b,ai:HiveAssess.early(b),prev:null,fins:c}});
  return [...early,...fromData];
}
function inboxList(){
  let l=candidates();
  if(FHFILTER==='likely') l=l.filter(x=>x.ai.need==='likely');
  else if(FHFILTER==='fins') l=l.filter(x=>x.fins);
  else if(FHFILTER==='leg') l=l.filter(x=>!x.fins); // came in through the le.utah.gov data update, not a FiNS email
  else if(FHFILTER==='office') l=l.filter(x=>onOffice(x.b));
  else if(FHFILTER==='subs') l=l.filter(x=>x.prev);
  const rank={likely:0,unsure:1,unlikely:2};
  if(FHSORT==='old'||FHSORT==='new'){const d=FHSORT==='new'?-1:1;l.forEach(x=>x._since=inboxSince(x));return l.sort((a,c)=>d*String(a._since||'9').localeCompare(String(c._since||'9'))||SORTS.num(a.b,c.b))}
  if(FHSORT==='num') return l.sort((a,c)=>SORTS.num(a.b,c.b));
  return l.sort((a,c)=>(c.fins?1:0)-(a.fins?1:0)||(c.prev?1:0)-(a.prev?1:0)||rank[a.ai.need]-rank[c.ai.need]||SORTS.num(a.b,c.b));
}
// Who an answer is from: a section, or the office itself (Left out → Put it in Answered).
const officeAns=r=>r.division==='of-office';
// Where a “wrong section” answer says the bill should go: a section, or “not sure.”
const fhSug=s=>s==='unknown'?'not sure':divName(s);
const reqsOf=id=>(FH.requests||[]).filter(r=>r.card_id===id);
const cardTotal=id=>reqsOf(id).filter(r=>r.status==='impact').reduce((s,r)=>s+(+r.answer.amount||0),0);
const queued=()=>(FH.requests||[]).filter(r=>r.status==='queued'&&r.poc===ME.user);

async function fhLoad(force){
  const S=UI.session;
  if(FH&&FH.session===S&&!force) return;
  try{const j=await api('hive/state?session='+encodeURIComponent(S));applySections(j.sections);FH={...j,session:S};FH_CUSTOM=(j.customDivs||[]).filter(d=>!hiveSecs().some(x=>x.id===d.id)).map(d=>({...d,dept:'custom'}));}catch(e){FH={error:e.message,session:S}}
  if(location.hash.startsWith('#hive'))route(true);
}
async function fhAct(path,body,msg){try{const r=await api(path,body);if(msg)toast(msg);await fhLoad(true);return r}catch(e){toast(e.message);return null}}

// ---------- who sees what: "all", or the panels an admin turned on for interns (look, don't touch)
const fhPanels=()=>FH&&FH.panels?FH.panels:(ME&&ME.hivePanels)||[];
const fhAll=()=>fhPanels()==='all';
const fhSee=p=>fhAll()||(Array.isArray(fhPanels())&&fhPanels().includes(p));
// The Finance permission level (the Finance section automatically, or anyone an admin gives it): every Probable impact answer
// in full, the answered list and its .csv, Entered in FiNS and Reviewed by Finance. No routing, reminders or settings.
const fhFin=()=>fhAll()||fhSee('finance');
// ---------- page
function pageHive(){
  if(!canHive()) return shell('',`<div class="card" style="max-width:640px"><h2>Hive</h2><p class="desc">${ME?'Your account doesn’t have access to the Hive. Ask an admin to turn it on.':'Sign in to use the Hive.'}</p></div>`);
  const S=UI.session;
  if(!BILLS[S]){loadSession(S).then(()=>route(true));return shell('hive','<div class="card"><p>Loading bills…</p></div>')}
  loadAI(S);
  if(!FH||FH.session!==S){fhLoad();return shell('hive','<div class="card"><p>Loading the Hive…</p></div>')}
  if(FH.error) return shell('hive',`<div class="card"><h2>Hive</h2><p class="desc">${esc(FH.error)}</p></div>`);
  const inbox=inboxList(), q=queued(), cards=FH.cards||[];
  const waiting=cards.filter(c=>c.status==='sent'), attention=cards.filter(c=>c.status==='attention'||reqsOf(c.id).some(r=>r.status==='nocontact')), answered=cards.filter(c=>c.status==='answered');
  const out=cards.filter(c=>c.status==='excluded');
  const finTodo=finReqs().filter(r=>!r.fin_review);
  const qDivs=new Set(q.map(r=>r.division)).size, qBills=new Set(q.map(r=>r.card_id)).size;
  const FHTABIC={inbox:'inbox',waiting:'hourglass',attention:'alert',answered:'check',out:'flag',finance:'dollar',board:'trophy',settings:'gear'};
  const views=[['inbox','Inbox',inbox.length,'inbox'],['waiting','Waiting',waiting.length,'status'],['attention','Needs attention',attention.length,'status'],['answered','Answered',answered.length,'status'],['out','Left out',out.length,'inbox'],['finance','Finance review',finTodo.length,'finance'],['board','Leaderboard','','board'],['settings','Settings','','admin']].filter(v=>v[3]==='admin'?fhAll():v[0]==='answered'?fhSee('status')||fhFin():fhSee(v[3]));
  if(!views.some(v=>v[0]===FHVIEW)&&views.length) FHVIEW=views[0][0];
  let body='';
  if(FHVIEW==='inbox') body=fhInbox(inbox);
  else if(FHVIEW==='waiting') body=fhList(waiting,`Sent and waiting for answers. Divisions that haven’t answered get a reminder every 24 hours (up to ${FH.maxAuto||7}); press <b>Remind</b> to send one now. Reminders go to the same To and CC people.`);
  else if(FHVIEW==='attention') body=fhAttention(attention);
  else if(FHVIEW==='answered') body=fhAnswered(answered);
  else if(FHVIEW==='finance') body=fhFinance();
  else if(FHVIEW==='out') body=fhLeftOut(out);
  else if(FHVIEW==='board') body=fhBoard();
  else body=fhSettings();
  return shell('hive',`
   <div class="card fh-head"><div class="fh-title"><div><h2>Hive</h2><p class="desc">Route each new bill and substitute to the divisions that should estimate its impact. Divisions answer by email; their answers land here.</p>${fhAll()?'':fhFin()?'<p class="small rev-banner">Finance: every answer that says a bill would affect the state’s finances, in full. Mark each one reviewed, and check <b>Entered in FiNS</b> on Answered once it’s in FiNS.</p>':'<p class="small rev-banner">You can look at the parts of the Hive an admin turned on for you. Only the Executive Team and the point of contact can route or remind.</p>'}${walkBtn('hive')}</div>${fhSee('accuracy')?fhAccuracy():''}</div>
    ${q.length?`<div class="fh-queue" role="status"><b>${plural(qBills,'bill')} queued for ${plural(qDivs,'division')}.</b> <span>One email per division goes out when you leave the Hive, sign out, or after 10 idle minutes.</span><button class="btn sm primary" id="fhSend">Send now</button></div>`:''}
    ${!fhAll()?'':FH.email&&!FH.email.on?`<div class="fh-note"><b>Send emails is off</b> (Admin → Email), so nothing is sent: messages are saved to the <a href="#hive" data-fhview="settings" data-fhopen="Outbox">Outbox</a>. Everything else works, including the answer links.</div>`:FH.mailReady?'':`<div class="fh-note">Email isn’t connected yet, so messages are saved to the <a href="#hive" data-fhview="settings" data-fhopen="Outbox">Outbox</a> instead of being sent. Everything else works, including the answer links.</div>`}
    <nav class="fh-tabs" aria-label="Hive views">${views.map(([k,l,n])=>`<button type="button" data-fhview="${k}" class="${FHVIEW===k?'on':''}" aria-pressed="${FHVIEW===k}">${ic(FHTABIC[k]||'list')}${l}${n!==''?` <span class="n">${n}</span>`:''}</button>`).join('')}</nav></div>
   ${body}`);
}
function fhAccuracy(){
  const o=FH.opts||{};if(o.hideAcc)return '';
  const routed=(FH.cards||[]).filter(c=>!['cleared','new','excluded'].includes(c.status)&&c.ai&&(c.ai.divs||[]).length&&(!o.accFrom||String(c.routed_at||c.sent_at||'')>=o.accFrom));
  if(!routed.length) return `<div class="acc"><div class="acc-l">Suggestion accuracy</div><div class="small muted">Shows up once bills have been routed.</div></div>`;
  const miss=c=>!c.kept_ai||reqsOf(c.id).some(r=>r.status==='wrong'||r.status==='rerouted');
  const hits=routed.filter(c=>!miss(c)).length, pct=Math.round(hits/routed.length*100);
  return `<div class="acc" title="A bill counts as a miss if the POC changed the suggested divisions before sending, or a division answered “wrong section.”"><div class="acc-l">Suggestion accuracy</div><div class="acc-n">${pct}%</div><div class="bar acc-bar" style="--c:${pct>=80?'var(--green)':pct>=60?'var(--steel)':'var(--maroon)'}"><i style="width:${pct}%"></i></div><div class="small muted">${hits} of ${routed.length} sent to the right place the first time · <button class="linkbtn small" data-fhmiss>see misses</button></div></div>`;
}
// Every unit the Hive can send to: the office's divisions (Executive included) plus custom ones.
// Hive routing has a single Executive entry (ex-executive, "Executive", no title); the other Executive sections are
// titles on people's accounts, not places to send requests. Interns never get requests.
// The permanent Hive sections (config.json → hiveSections) come next, under their own heading.
const fhAllUnits=()=>{const seen=new Set();return [...secList(),...(BASEDIVS||CONFIG.divisions).filter(d=>d.dept!=='executive'||d.id==='ex-executive'),...hiveSecs(),...FH_CUSTOM].filter(d=>!seen.has(d.id)&&seen.add(d.id))};
// Where the Hive can send a bill: the sections under Settings → Sections and their emails that get bills, A to Z.
const fhDivs=()=>secList().filter(d=>d.bills).sort((a,b)=>a.name.localeCompare(b.name));
function fhOpts(skip,cur,all){return (all?fhAllUnits().slice().sort((a,b)=>a.name.localeCompare(b.name)):fhDivs()).filter(x=>!(skip||[]).includes(x.id)).map(x=>`<option value="${x.id}" ${cur===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}
const fhWho=d=>(c=>c.send.length?`To: ${c.send.map(x=>x.n||x.e).join(', ')}${fhCcAll(c).length?' · CC: '+fhCcAll(c).map(x=>x.n||x.e).join(', '):''}`:'No contacts yet: add them under Settings → Sections and their emails')(fhContact(d));
function divChips(sel,ai,b){
  return `<div class="fh-divs">${sel.map(d=>`<span class="chip fh-chip"><span class="dot" style="--c:${msColor('divisions',d)}"></span>${fhName(d,b)}${(ai.divs||[]).includes(d)?' <span class="tiny muted">suggested</span>':''}<button type="button" data-fhrm="${esc(d)}" aria-label="Remove ${esc(divName(d))}">×</button></span>`).join('')||'<span class="small muted">No division chosen yet.</span>'}
   <details class="fh-addp" id="fhAddP"><summary class="btn sm">${ic('plus')}Add sections</summary><div class="fh-addpop"><input type="search" id="fhAddQ" placeholder="Find a section" aria-label="Find a section"><div class="fh-addlist">${fhDivs().filter(x=>!sel.includes(x.id)).map(x=>`<label class="check"><input type="checkbox" value="${esc(x.id)}" data-fhpick><span>${esc(x.name)}</span></label>`).join('')||'<p class="small muted">Every section is already on this card.</p>'}</div><button type="button" class="btn sm primary" id="fhAddGo" disabled>Add</button></div></details></div>`;
}
function fhInbox(list){
  const filt=fhSortSel()+`<div class="seg" role="group" aria-label="Show">${[['all','All new'],['fins','From FiNS'],['leg','From Legislature'],['likely','Likely impact'],['subs','New substitutes'],['office','Office list']].map(([k,l])=>`<button type="button" data-fhf="${k}" class="${FHFILTER===k?'on':''}" aria-pressed="${FHFILTER===k}">${l}</button>`).join('')}</div>`;
  if(!list.length) return `<div class="card"><div class="fh-bar">${filt}</div><p class="empty">Nothing new to route. New bills and substitutes appear here after each data update.</p></div>`;
  FHI=Math.max(0,Math.min(FHI,list.length-1));FHN=list.length;FHCUR=list[FHI];
  const {b,ai,prev,fins}=FHCUR;const fm=fins?fins.meta||{}:null;
  const sel=fhSel(cardId(b),ai,b);const busy=FHBUSY?'disabled':'';
  const pr=prev?reqsOf(prev.id):[];
  return `<div class="card"><div class="fh-bar">${filt}<span class="small muted">${FHI+1} of ${list.length} · keys: <kbd>Enter</kbd> queue · <kbd>L</kbd> leave out · <kbd>→</kbd> skip · <kbd>←</kbd> back</span></div>
   <div class="fh-stack"><div class="fh-ghost g2"></div><div class="fh-ghost g1"></div>
   <article class="fh-card" aria-labelledby="fhT">
    <div class="fh-top"><a class="billnum" href="${billHref(b)}">${esc(shortNum(b.num))}</a>${fhVerPill(verOf(b))}${fins?`<span class="pill solid" title="${esc(((fins.meta||{}).emails||[]).map(e=>e.kind==='input'?'Input for Fiscal Note':'Fiscal Note is Now Public').join(' + ')||'The Legislature’s fiscal note system emailed the office about this bill')}">From FiNS email${((fins.meta||{}).emails||[]).length>1?` (${((fins.meta||{}).emails||[]).length})`:''}</span>`:''}${prev?`<span class="pill warn">New substitute: needs a fresh look</span>`:''}${onOffice(b)?'<span class="pill muted">Office list</span>':''}<span class="grow"></span><span class="small muted">${(()=>{const t=inboxSince(FHCUR);const d=t&&new Date(t.length<=10?t+'T12:00':t);return d&&!isNaN(d)?`Waiting since ${esc(fmtMD(d))} · `:''})()}${esc(b.sponsor.replace(/^(Rep|Sen)\.\s*/,''))}</span></div>
    <div class="fh-body"><h3 id="fhT">${esc(b.title)}</h3>
    <p class="serif">${esc(ai.sum||b.description||'No summary yet.')}</p>
    ${fm?`<div class="fh-prev small"><b>FiNS email</b>${fm.received?` · ${fmtLong(new Date(fm.received))}`:''}${fm.sponsor?` · Sponsor: ${esc(fm.sponsor)}`:''}${fm.analyst?` · Analyst: ${esc(fm.analyst)}`:''}${fm.attorney?` · Drafting attorney: ${esc(fm.attorney)}`:''} · <a href="${esc(fm.url||'#')}" target="_blank" rel="noopener">Bill on le.utah.gov</a></div>`:''}
    ${fhSummaries()&&!fins?`<div class="fh-ai ${ai.need}"><div><span class="pill ${NEED_CLS[ai.need]}">${NEED_LABEL[ai.need]}</span> <b>${ai.src==='ai'?'AI assessment':'Automatic assessment'}</b> <span class="tiny muted">${ai.conf}% confident</span></div>${(ai.kinds||[]).length?`<ul class="fh-kinds small">${ai.kinds.map(k=>`<li><span class="pill tiny ${NEED_CLS[k.level]}">${LEVEL_LABEL[k.level]}</span> <b>${esc((IMPACT_KINDS.find(x=>x[0]===k.k)||[,''])[1])}</b>: ${esc(k.why)}</li>`).join('')}</ul>`:`<div class="small">${esc(ai.why)}.</div>`}</div>`:''}
    ${prev?`<div class="fh-prev small"><b>Earlier version (${esc(prev.version)}):</b> ${pr.length?pr.map(r=>`${esc(divName(r.division))}: ${fhAnswerText(r)}`).join(' · '):esc(prev.status==='cleared'?'No request was needed.':prev.status==='excluded'?'Left out of the fiscal note process.':'Not answered yet.')}</div>`:''}
    <span class="flabel" style="margin-top:14px">Send to</span>${ai.route&&ai.route.src==='code'?`<div class="tiny muted" style="margin-bottom:4px">Suggested by the Routing Table: ${esc(codeRoute(b).codes.slice(0,4).map(r=>`${/-/.test(r.c)?'':'Title '}${r.c} ${r.d}`).join('; '))}</div>`:ai.route&&ai.route.src==='words'?'':codeRows().length&&(b.secs||[]).length?`<div class="tiny muted" style="margin-bottom:4px">None of its Code sections (${esc(b.secs.slice(0,4).join(', '))}${b.secs.length>4?'…':''}) have a division in the Routing Table, so this comes from the bill’s subject and wording.</div>`:''}${((ai.route||{}).words||[]).length?`<div class="tiny muted" style="margin-bottom:4px">Suggested by keyword: ${ai.route.words.slice(0,4).map(w=>`“${esc(w.hit)}”${w.c?` with ${esc(w.c)}`:''}${w.where==='text'?' in the bill text':''}`).join(', ')}</div>`:''}${divChips(sel.divs,ai,b)}</div>
    <div class="fh-actions"><button class="btn" data-fhgo="-1" ${FHI?'':'disabled'}>← Back</button><span class="grow"></span><button class="btn" data-fhgo="1" ${FHI<list.length-1?'':'disabled'}>Skip →</button>${fhAll()?`<button class="btn" id="fhOut" ${busy} title="Take this bill out of the fiscal note process. It’s flagged and kept under Left out until you put it back. (L)">${ic('flag')}Leave out</button><button class="btn primary" id="fhQueue" ${sel.divs.length&&!FHBUSY?'':'disabled'}>${FHBUSY?'Saving…':`Queue for ${plural(sel.divs.length,'division')}`}</button>`:''}</div>
   </article></div></div>`;
}
const BURDEN_LABEL={'high-dec':'↓↓↓ High Decrease','med-dec':'↓↓ Medium Decrease','low-dec':'↓ Low Decrease',none:'— No Impact','low-inc':'↑ Low Increase','med-inc':'↑↑ Medium Increase','high-inc':'↑↑↑ High Increase'};
function fhAnswerText(r){
  // Accounts without full or Finance access get each answer's status only (no amounts or answer text).
  if(r.lim&&r.status==='impact') return 'probable impact';
  const a=r.answer||{};const x=[];
  if(a.any&&a.any.reg==='yes'&&a.any.burden)x.push(`burden ${esc(BURDEN_LABEL[a.any.burden]||a.any.burden)}`);
  if(a.fte&&a.fte.yes){const t=(a.fte.list||[]).reduce((s,f)=>s+(f.fte==null?1:+f.fte||0),0);x.push(`${plural(a.fte.list.length,'position')} (${Math.round(t*1000)/1000} FTE)`)}
  if(a.state&&a.state.yes==='yes')x.unshift('state fiscal impact');
  const extra=x.length?` · ${x.join(' · ')}`:'';
  if(officeAns(r))return `<b>${r.status==='impact'?'there was an impact':'no impact'}</b>${a.notes?`. ${esc(a.notes)}`:''}${a.by?` <span class="tiny muted">(${esc(a.by)})</span>`:''}`;
  if(r.status==='impact') return a.on!=null?`<b>${money(+a.on||0)}</b> ongoing · <b>${money(+a.one||0)}</b> one-time${extra}${a.covers?` · ${esc(a.covers.slice(0,120))}`:''}`:`<b>${money(+a.amount)}</b> ${esc(a.kind||'')}${a.covers?` · ${esc(a.covers.slice(0,120))}`:''}`;
  if(r.status==='no_impact'&&extra) return `no impact${extra}`;
  if(r.status==='impact'&&a.state&&!(+a.on||+a.one)) return `probable impact${extra}${a.covers?` · ${esc(a.covers.slice(0,120))}`:''}`;
  return {queued:'queued',sending:'sending…',pending:'<span class="muted">waiting</span>',no_impact:'no impact',wrong:`wrong section${r.answer.suggest?` → ${esc(fhSug(r.answer.suggest))}`:''}`,rerouted:'sent elsewhere',nocontact:'<span style="color:var(--maroon)">no contact</span>'}[r.status]||esc(r.status);
}
function fhList(cards,desc,extra){
  const rows=fhSortCards(cards);
  return `<div class="card"><div class="fh-bar">${fhSortSel()}${extra||''}</div><p class="desc">${desc}</p>${rows.length?`<div class="fh-rows">${rows.map(c=>{const rs=reqsOf(c.id).filter(r=>r.status!=='rerouted');const tot=cardTotal(c.id);const last=rs.map(r=>r.last_reminded_at).filter(Boolean).sort().pop();const b=BYKEY[`${c.session}/${c.num}`];
    return `<div class="fh-row"><div><a class="billnum" href="${b?billHref(b):'#'}">${esc(shortNum(c.num))}</a> ${fhVerPill(c.version)}<div class="serif">${esc(c.title)}</div><div class="tiny muted">${c.sent_at?`Sent ${esc(fmtMD(new Date(c.sent_at)))}`:rs.some(officeAns)?'Answered':'Queued'} by ${esc(c.poc===ME.user?'you':pn(c.poc))}</div></div>
     <div class="fh-reqs">${rs.map(r=>`<div><span class="dot" style="--c:${msColor('divisions',r.division)}"></span> ${officeAns(r)?esc(divName(r.division)):fhName(r.division,c)}: ${fhAnswerText(r)}</div>`).join('')}${tot?`<div class="fh-total">Other expenses: ${money(tot)}</div>`:''}</div>
     ${rs.some(r=>r.status==='pending')?fhWaitBtns(c,rs,last):`<div class="fh-rbtns">${c.status==='answered'&&fhFin()?`<label class="check tiny" style="margin:0"><input type="checkbox" data-fhfins="${esc(c.id)}" ${c.fins_done?'checked':''}><span>Entered in FiNS</span></label>`:c.fins_done?'<span class="pill pass tiny">Entered in FiNS</span>':''}${fhAll()&&rs.length&&rs.every(officeAns)?`<button class="btn sm" data-fhpull="${esc(c.id)}">${ic('inbox')}Back to Inbox</button>`:''}${fhSee('log')||fhFin()?`<button class="btn sm" data-fhlog="${esc(c.id)}">History</button>`:''}</div>`}</div>`}).join('')}</div>`:'<p class="empty">Nothing here.</p>'}</div>`;
}
// A waiting bill's controls: Remind, and everything else (pausing, history, sending it back) in one menu, with a
// single line underneath saying what's going on with its reminders.
function fhWaitBtns(c,rs,last){
  const paused=fhPaused(c);
  const note=paused?`Reminders paused${c.rem_pause==='off'?'':` until ${fmtMD(new Date(c.rem_pause))}`}`:last?fhLastRem(rs):'';
  const pause=paused?`<button type="button" data-fhpause="${esc(c.id)}|0">${ic('bell')}Turn reminders back on</button>`:[['1','1 day'],['3','3 days'],['7','a week'],['off','until I turn them back on']].map(([v,l])=>`<button type="button" data-fhpauseset="${esc(c.id)}|${v}">${ic('clock')}Pause reminders ${v==='off'?l:'for '+l}</button>`).join('');
  return `<div class="fh-wait">${fhAll()?`<div class="fh-rbtns"><button class="btn sm primary fh-bell" data-fhbell="${esc(c.id)}" title="Email a reminder now to every section that hasn’t answered" aria-label="Send a reminder for ${esc(shortNum(c.num))}">${ic('bell')}Remind</button>
    <details class="fh-more"><summary class="btn sm" aria-label="More for ${esc(shortNum(c.num))}">More ▾</summary><div class="fh-menu" role="menu">${pause}${fhSee('log')?`<button type="button" data-fhlog="${esc(c.id)}">${ic('clock')}History</button>`:''}<button type="button" class="danger" data-fhpull="${esc(c.id)}">${ic('x')}Remove and put back in the Inbox</button></div></details></div>`:fhSee('log')?`<div class="fh-rbtns"><button class="btn sm" data-fhlog="${esc(c.id)}">History</button></div>`:''}
    ${note?`<div class="tiny muted fh-waitnote">${paused?ic('bell'):''}${esc(note)}</div>`:''}</div>`;
}
// Automatic reminders for one bill can be paused for a while, or until someone turns them back on.
const fhPaused=c=>c.rem_pause&&(c.rem_pause==='off'||c.rem_pause>new Date().toISOString());
function fhPauseCtl(c){
  if(fhPaused(c))return `<span class="pill muted" title="Automatic reminders are paused for this bill">${ic('bell')}Paused${c.rem_pause==='off'?'':` until ${esc(fmtMD(new Date(c.rem_pause)))}`}</span><button class="btn sm" data-fhpause="${esc(c.id)}|0">Turn reminders back on</button>`;
  return `<select class="fh-pausesel" data-fhpausesel="${esc(c.id)}" aria-label="Pause automatic reminders for ${esc(shortNum(c.num))}"><option value="">Pause reminders…</option><option value="1">For 1 day</option><option value="3">For 3 days</option><option value="7">For a week</option><option value="off">Until I turn them back on</option></select>`;
}
// A division's answer says the bill affects the state's finances: the State Fiscal Impact question, or (older answers)
// dollar amounts or FTEs.
const reqFiscal=r=>r.status==='impact'&&!!r.answer&&(r.answer.state?r.answer.state.yes==='yes':(+r.answer.amount>0||!!(r.answer.fte&&r.answer.fte.yes)));
const cardFiscal=c=>reqsOf(c.id).some(reqFiscal);
// Answered: everyone who can see it can filter by fiscal impact; it opens on the bills with one, so they can be checked
// off as they're entered in FiNS.
function fhAnswered(answered){
  const fis=answered.filter(cardFiscal), non=answered.filter(c=>!cardFiscal(c));
  const list=FHANS==='fiscal'?fis:FHANS==='none'?non:FHANS==='notfins'?fis.filter(c=>!c.fins_done):answered;
  const seg=`<div class="seg" role="group" aria-label="Show">${[['fiscal','Fiscal impact',fis.length],['notfins','Fiscal impact, not in FiNS yet',fis.filter(c=>!c.fins_done).length],['none','No fiscal impact',non.length],['all','All answered',answered.length]].map(([k,l,n])=>`<button type="button" data-fhans="${k}" class="${FHANS===k?'on':''}" aria-pressed="${FHANS===k}">${l} <span class="n">${n}</span></button>`).join('')}</div>`;
  const wb=FH.workbook||{};
  const xl=wb.url?`<a class="btn sm primary" href="${esc(wb.url)}" target="_blank" rel="noopener">${ic('external')}Open in Excel</a>`:fhAll()?`<button type="button" class="btn sm primary" data-fhview="settings" data-fhopen="Hive workbook" title="Add the Hive workbook’s Share link under Settings">${ic('external')}Open in Excel</button>`:'';
  return fhList(list,`${FHANS==='none'?'These have no state fiscal impact (some may still have a regulatory one).':FHANS==='all'?'':'These are the bills a division said would affect the state’s finances. Check <b>Entered in FiNS</b> once the office’s answer is in.'}${fhSee('status')||fhFin()?` <span class="fh-xl">${xl}<button type="button" class="btn sm" id="fhCsv">${ic('download')}Download Excel file</button></span>`:xl?` <span class="fh-xl">${xl}</span>`:''}`,seg);
}
// ---------- Finance review: every division answer that says a bill affects the state's finances.
const finReqs=()=>(FH.requests||[]).filter(reqFiscal).sort((a,b)=>String(b.answered_at||'').localeCompare(String(a.answered_at||'')));
const POSL={aag:'AAG',investigator:'Investigator',paralegal:'Paralegal','legal-assistant':'Legal Assistant',other:'Other'};
const LOCL={dedicated:'Dedicated workspace',shared:'Shared workspace',remote:'Fully remote'};
const fteTxt=f=>{const x=f.fte==null?1:+f.fte||0;return `${Math.round(x*1000)/1000} FTE (${Math.round(x*2080).toLocaleString()} hrs/yr)`};
function fhFinance(){
  const all=finReqs(), todo=all.filter(r=>!r.fin_review), done=all.filter(r=>r.fin_review);
  const list=FHFIN==='done'?done:todo;
  const can=fhFin();
  const seg=`<div class="seg" role="group" aria-label="Show">${[['todo','To review',todo.length],['done','Reviewed',done.length]].map(([k,l,n])=>`<button type="button" data-fhfin="${k}" class="${FHFIN===k?'on':''}" aria-pressed="${FHFIN===k}">${l} <span class="n">${n}</span></button>`).join('')}</div>`;
  return `<div class="card"><div class="fh-bar">${seg}</div><p class="desc">Every time a division says a bill affects the state’s finances, everyone in Finance gets an email and the answer shows up here, in full, for entering in FiNS. Check it, then mark it reviewed. A regulatory impact alone doesn’t come here (it’s under Answered).</p>
   ${list.length?list.map(fhFinItem).join(''):`<p class="empty">${FHFIN==='done'?'Nothing reviewed yet.':'Nothing waiting for Finance.'}</p>`}</div>`;
}
// One division's whole answer, the way Finance needs it to fill in FiNS.
function fhFinItem(r){
  const c=(FH.cards||[]).find(x=>x.id===r.card_id)||{};const a=r.answer||{},F=a.form||{},any=a.any||F.any||{},st=a.state||{},fs=F.state||{},ppl=(a.fte&&a.fte.list)||[],oth=st.other||[];
  const b=BYKEY[`${c.session}/${c.num}`];const rv=String(r.fin_review||'').split('|');const can=fhFin();
  const leg=c.num?`https://le.utah.gov/~${String(c.session||'').slice(0,4)}/bills/static/${c.num}.html`:'';
  // Older answers had State Revenue and State Expenditure with amounts by column (ongoing, then each year one-time).
  const cols=x=>x&&x.amt?Object.entries({on:'Ongoing',y1:'Year 1 one-time',y2:'Year 2 one-time',y3:'Year 3 one-time'}).filter(([k])=>x.amt[k]!=null&&x.amt[k]!=='').map(([k,l])=>`${l}: ${money(+x.amt[k]||0)}`).join(' · '):'';
  const older=[['State revenue',F.rev||a.rev],['State expenditure',F.exp||a.exp]].filter(([,x])=>x&&(x.yes||cols(x)));
  const secs=st.secs||fs.secs||(F.exp||{}).secs||'';const lines=a.lines||st.lines||fs.lines||(F.exp||{}).lines||'';
  const row=(k,v)=>v?`<dt>${k}</dt><dd>${v}</dd>`:'';
  return `<div class="fh-fin"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:baseline"><a class="billnum" href="${b?billHref(b):'#'}">${esc(shortNum(c.num||''))}</a> ${fhVerPill(c.version||'')} <span class="serif" style="flex:1">${esc(c.title||'')}</span>${leg?`<a class="small" href="${esc(leg)}" target="_blank" rel="noopener">Bill on le.utah.gov</a>`:''}</div>
     <div class="small muted" style="margin:2px 0 6px">${esc(divName(r.division))} answered${a.by?` (${esc(a.by)})`:''}${r.answered_at?` ${esc(fmtLong(new Date(r.answered_at)))} ${esc(fmtTime(new Date(r.answered_at)))}`:''}</div>
     <dl class="kv small">${row('Any impact',`State fiscal impact: <b>${st.yes==='yes'||a.fiscal?'Yes':'No'}</b> · Regulatory burden: <b>${any.reg==='yes'?'Yes':any.reg==='no'?'No':'—'}</b>`)}
      ${any.reg==='yes'?row('Burden estimate',esc(BURDEN_LABEL[any.burden]||any.burden||'—'))+row('Regulatory explanation',`<span style="white-space:pre-wrap">${esc(any.why||'')}</span>`):''}
      ${older.map(([k,x])=>row(k,`${x.yes==='yes'?'Yes':x.yes==='no'?'No':''}${cols(x)?` · ${cols(x)}`:''}${x.why?`<div style="white-space:pre-wrap">${esc(x.why)}</div>`:''}`)).join('')}
      ${row('Code sections',esc(secs))}${row('Line numbers',esc(lines))}</dl>
     <div class="grid2" style="margin-top:8px;gap:12px;align-items:start"><div><b class="small">Personnel (FTEs)</b>${ppl.length?`<table><tbody>${ppl.map(f=>`<tr><td>${esc(f.pos==='other'?`Other: ${f.title||''}`:(POSL[f.pos]||f.pos)+(f.title?` (${f.title})`:''))}</td><td>${fteTxt(f)}</td><td class="small muted">${esc(LOCL[f.loc]||'Location not given')}</td></tr>`).join('')}</tbody></table>`:'<div class="small muted">No new positions</div>'}</div>
      <div><b class="small">Other expenses</b>${oth.length?`<table><tbody>${oth.map(o=>`<tr><td>${esc(o.desc)}</td><td>${money(o.amt)}</td><td class="small muted">${o.kind==='one-time'?'one-time':'ongoing'}</td></tr>`).join('')}</tbody></table>`:'<div class="small muted">None</div>'}</div></div>
     <div class="small" style="margin-top:6px"><b>So far:</b> ${money(+a.on||0)} ongoing, ${money(+a.one||0)} one-time in other expenses${ppl.length?`, plus ${Math.round(ppl.reduce((x,f)=>x+(f.fte==null?1:+f.fte||0),0)*1000)/1000} FTE in positions to price`:''}</div>
     ${st.why||a.covers?`<details class="small" open><summary>Fiscal impact explanation</summary><p style="white-space:pre-wrap">${esc(st.why||a.covers)}</p></details>`:''}
     ${a.notes?`<details class="small" open><summary>Notes</summary><p style="white-space:pre-wrap">${esc(a.notes)}</p></details>`:''}
     <div style="margin-top:6px">${can?`<label class="check tiny" style="margin:0"><input type="checkbox" data-fhfinrev="${esc(r.id)}" ${r.fin_review?'checked':''}><span>Reviewed by Finance</span></label>`:''}${r.fin_review?` <span class="tiny muted">${esc(fmtMD(new Date(rv[0])))}${rv[1]?' by '+esc(pn(rv[1])):''}</span>`:''}</div></div>`;
}
// Left out: bills taken out of the fiscal note process from the Inbox. One can go back to the Inbox, or to Answered with the
// office's own short note on whether there was an impact.
function fhLeftOut(cards){
  const rows=fhSortCards(cards);
  return `<div class="card"><div class="fh-bar">${fhSortSel()}</div><p class="desc">Bills you took out of the fiscal note process with <b>Leave out</b>. Nobody is emailed about them. Put one back in the <b>Inbox</b> to route it, or in <b>Answered</b> with a quick note on whether there was an impact.</p>
   ${rows.length?`<div class="fh-rows">${rows.map(c=>{const b=BYKEY[`${c.session}/${c.num}`];return `<div class="fh-row"><div><span class="pill warn">${ic('flag')}Left out</span> <a class="billnum" href="${b?billHref(b):'#'}">${esc(shortNum(c.num))}</a> ${fhVerPill(c.version)}<div class="serif">${esc(c.title)}</div><div class="tiny muted">Left out by ${esc(c.poc===ME.user?'you':pn(c.poc))}${c.updated_at?' · '+fmtLong(new Date(c.updated_at)):''}</div></div><div></div>
    <div class="fh-rbtns">${fhAll()?`<button class="btn sm primary" data-fhback="${esc(c.id)}">${ic('inbox')}Put in Inbox</button><button class="btn sm" data-fhans2="${esc(c.id)}">${ic('check')}Put in Answered</button>`:''}${fhSee('log')?`<button class="btn sm" data-fhlog="${esc(c.id)}">History</button>`:''}</div></div>`}).join('')}</div>`:'<p class="empty">Nothing left out.</p>'}</div>`;
}
// "Reminded Dec 4 by Jane Doe" / "Automatic reminder Dec 4"
function fhLastRem(rs){const r=rs.filter(x=>x.last_reminded_at).sort((a,b)=>b.last_reminded_at.localeCompare(a.last_reminded_at))[0];if(!r)return '';
  return r.last_reminder_kind==='auto'||(!r.last_reminder_kind&&r.last_reminder_by==='system')?`Automatic reminder ${fmtMD(new Date(r.last_reminded_at))}`:`Reminded ${fmtMD(new Date(r.last_reminded_at))}${r.last_reminder_by?' by '+pn(r.last_reminder_by):''}${r.last_reminder_kind==='manual-add'?' (extra)':''}`}
function fhAttention(cards){
  if(!cards.length) return `<div class="card"><p class="empty">Nothing needs attention.</p></div>`;
  return `<div class="card"><div class="fh-bar">${fhSortSel()}</div><p class="desc">A section said a bill was sent to the wrong place, or there’s nobody to email for a section. Send it to the right section, or press <b>Remove</b> to put the bill in the Inbox or in Answered.</p><div class="fh-rows">${fhSortCards(cards).map(c=>{const rs=reqsOf(c.id).filter(r=>r.status==='wrong'||r.status==='nocontact');
    return rs.map(r=>{const sug=r.answer&&r.answer.suggest&&r.answer.suggest!=='unknown'?r.answer.suggest:'';
     return `<div class="fh-row attn"><div><b>${esc(shortNum(c.num))}</b> ${fhVerPill(c.version)}<div class="serif">${esc(c.title)}</div></div>
      <div>${r.status==='wrong'?`<div>${fhName(r.division,c)} says it was sent to the wrong place${sug?` and should go to ${fhName(sug,c)}`:''}.</div>${r.answer.note?`<div class="small">“${esc(r.answer.note)}”${r.answer.by?` (${esc(r.answer.by)})`:''}</div>`:''}`:`<div><b>${esc(divName(r.division))}</b> has nobody to email. <button class="linkbtn" data-fhview="settings" data-fhopen="Sections and their emails">Add their email</button>, then resend.</div>`}</div>
      ${fhAll()?`<div class="fh-rbtns"><select data-fhto="${esc(r.id)}" aria-label="Send to">${sug||r.status!=='wrong'?'':'<option value="">Send to…</option>'}${fhOpts(r.status==='wrong'?[r.division]:[],sug||r.division)}</select><button class="btn sm primary" data-fhreroute="${esc(c.id)}|${esc(r.id)}">Send</button><button class="btn sm" data-fhdrop="${esc(c.id)}|${esc(r.id)}" title="Take this off Needs attention: put the bill in the Inbox or in Answered">${ic('x')}Remove…</button></div>`:'<div></div>'}</div>`}).join('')}).join('')}</div></div>`;
}
function median(a){if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y);const m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}
// Leaderboard: how many of their requests a section answers AND how fast. Answering every bill in an hour beats
// answering half of them in ten minutes: the score is the share answered times a speed factor.
const FH_HR=h=>h<1?`${Math.max(1,Math.round(h*60))} min`:h<48?`${h.toFixed(h<10?1:0)} hrs`:`${(h/24).toFixed(1)} days`;
const mtHour=iso=>{const d=new Date(iso);return +new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',hour:'numeric',hour12:false}).format(d)%24};
function fhBoardRows(){
  const by={};
  for(const r of FH.stats||[]){if(!r.sent_at)continue;const x=by[r.division]=by[r.division]||{h:[],n:0,ans:0,fast:0,wk:[],wrong:0,early:0,late:0,quick:0};x.n++;
    if(r.answered_at&&['no_impact','impact','wrong'].includes(r.status)){const h=Math.max(0,(new Date(r.answered_at)-new Date(r.sent_at))/36e5);x.h.push(h);x.ans++;
      if(r.status==='wrong')x.wrong++;if(h<=24)x.fast++;if(h<=0.25)x.quick++;const hr=mtHour(r.answered_at);if(hr<8)x.early++;if(hr>=20)x.late++;
      if(Date.now()-new Date(r.answered_at)<7*864e5)x.wk.push(h)}}
  return Object.entries(by).filter(([d,x])=>x.ans&&divById(d)).map(([d,x])=>{const med=median(x.h),cov=x.ans/x.n;
    // Speed factor: 1 for instant, 0.5 at a day, 0.25 at three days.
    const speed=1/(1+med/24);const score=Math.round(cov*speed*100);
    return {d,med,cov,score,pct:Math.round(x.fast/x.n*100),ans:x.ans,n:x.n,wk:median(x.wk),wrong:x.wrong,early:x.early,late:x.late,quick:x.quick}})
   .sort((a,b)=>b.score-a.score||a.med-b.med||b.ans-a.ans);
}
// The names a section can earn (shown as badges).
function fhBadges(r,i){const b=[];
  if(i===0)b.push(['Queen Bee','Top of the board']);
  if(r.n>=3&&r.ans===r.n)b.push(['Full Comb','Answered every request']);
  if(r.pct>=80)b.push(['Same-Day Swarm','80% or more answered within a day']);
  if(r.med<1)b.push(['Lightning Wings','Typically answers in under an hour']);
  else if(r.med<4)b.push(['Quick Buzz','Typically answers in under four hours']);
  if(r.quick)b.push(['Nectar Rush','Answered one within 15 minutes']);
  if(r.ans>=25)b.push(['Worker Bee','25 or more answers']);else if(r.ans>=10)b.push(['Busy Bee','10 or more answers']);
  if(r.ans>=5&&!r.wrong)b.push(['Hive Mind','Never sent one back as the wrong section']);
  if(r.early)b.push(['Early Bird','Answered before 8 a.m.']);
  if(r.late)b.push(['Night Owl','Answered after 8 p.m.']);
  if(r.wk!=null&&r.wk<r.med/2)b.push(['Waggle Dancer','Twice as fast this week']);
  return b}
function fhBoard(){
  const rows=fhBoardRows();
  const weekly=rows.filter(r=>r.wk!=null).sort((a,b)=>a.wk-b.wk)[0];
  return `<div class="card fh-boardcard"><div class="fh-boardhead"><div><h2>Leaderboard</h2><p class="desc">Ranked by how many of their requests each section answers and how fast. Answering every bill in an hour beats answering half of them in ten minutes.</p></div>${rows.length?`<button type="button" class="btn" id="fhShare">${ic('share')}Share the standings</button>`:''}</div>
   ${weekly?`<div class="fh-weekly">${ic('trophy')}<b>This week’s fastest:</b> ${esc(divName(weekly.d))}, typically answering in ${FH_HR(weekly.wk)}</div>`:''}
   ${rows.length?`<ol class="fh-board">${rows.map((r,i)=>`<li><span class="rk ${i<3?'m'+(i+1):''}">${i+1}</span><span><b>${esc(divName(r.d))}</b><div class="badges">${fhBadges(r,i).map(([n,t])=>`<span class="bdg" tabindex="0" data-full="${esc(t)}">${esc(n)}</span>`).join('')}</div></span><span class="v"><b>${r.score}</b> pts<span class="tiny muted">${r.ans} of ${r.n} answered · typically ${FH_HR(r.med)}</span></span></li>`).join('')}</ol>`:'<p class="empty">The board fills in as sections answer.</p>'}
   ${rows.length?`<details class="small" style="margin-top:10px"><summary>How the names are earned</summary><ul class="fh-badgekey">${[['Queen Bee','Top of the board'],['Full Comb','Answered every request (3 or more)'],['Same-Day Swarm','80% or more answered within a day'],['Lightning Wings','Typically answers in under an hour'],['Quick Buzz','Typically answers in under four hours'],['Nectar Rush','Answered one within 15 minutes'],['Busy Bee','10 or more answers'],['Worker Bee','25 or more answers'],['Hive Mind','5 or more answers and never “wrong section”'],['Early Bird','Answered before 8 a.m.'],['Night Owl','Answered after 8 p.m.'],['Waggle Dancer','Twice as fast this week as usual']].map(([n,t])=>`<li><span class="bdg">${n}</span> ${t}</li>`).join('')}</ul></details>`:''}</div>`;
}
// Share: a picture of the standings, to text or email (the phone's share sheet where there is one, otherwise a download).
async function fhShareBoard(){
  const rows=fhBoardRows().slice(0,10);if(!rows.length)return;
  const W=900,rowH=64,top=150,H=top+rows.length*rowH+70;const cv=document.createElement('canvas');cv.width=W*2;cv.height=H*2;const g=cv.getContext('2d');g.scale(2,2);
  g.fillStyle='#fbf8f1';g.fillRect(0,0,W,H);g.fillStyle='#002147';g.fillRect(0,0,W,110);
  g.fillStyle='#f2c14e';g.font='600 15px system-ui,sans-serif';g.fillText('DESERET DOCKET · HIVE',40,42);
  g.fillStyle='#fff';g.font='700 34px Georgia,serif';g.fillText('Leaderboard',40,84);
  g.fillStyle='rgba(255,255,255,.8)';g.font='15px system-ui,sans-serif';const when=new Date();g.textAlign='right';g.fillText(`${fmtLong(when)} · ${fmtTime(when)}`,W-40,84);g.textAlign='left';
  g.fillStyle='#5b6672';g.font='14px system-ui,sans-serif';g.fillText('Ranked by share of requests answered and how fast',40,136);
  const medal=['#d4a72c','#a7b0ba','#b87333'];
  rows.forEach((r,i)=>{const y=top+i*rowH;g.fillStyle=i%2?'#f1ece0':'#ffffff';g.fillRect(30,y,W-60,rowH-6);
    g.fillStyle=medal[i]||'#002147';g.beginPath();g.arc(62,y+rowH/2-3,18,0,Math.PI*2);g.fill();g.fillStyle='#fff';g.font='700 16px system-ui,sans-serif';g.textAlign='center';g.fillText(String(i+1),62,y+rowH/2+3);g.textAlign='left';
    g.fillStyle='#14202b';g.font='600 19px system-ui,sans-serif';let nm=divName(r.d);while(g.measureText(nm).width>470&&nm.length>4)nm=nm.slice(0,-2);if(nm!==divName(r.d))nm+='…';g.fillText(nm,96,y+26);
    g.fillStyle='#5b6672';g.font='13.5px system-ui,sans-serif';g.fillText(fhBadges(r,i).slice(0,3).map(b=>b[0]).join(' · ')||' ',96,y+47);
    g.textAlign='right';g.fillStyle='#002147';g.font='700 22px system-ui,sans-serif';g.fillText(`${r.score} pts`,W-50,y+28);g.fillStyle='#5b6672';g.font='13px system-ui,sans-serif';g.fillText(`${r.ans} of ${r.n} · typically ${FH_HR(r.med)}`,W-50,y+47);g.textAlign='left'});
  g.fillStyle='#5b6672';g.font='12.5px system-ui,sans-serif';g.fillText('Attorney Work Product / Attorney-Client Communication',40,H-28);
  const blob=await new Promise(r=>cv.toBlob(r,'image/png'));const file=new File([blob],`Hive leaderboard ${ymd(when)}.png`,{type:'image/png'});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Hive leaderboard'});return}}catch(e){if(e&&e.name==='AbortError')return}
  try{if(navigator.clipboard&&window.ClipboardItem){await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);toast('Copied the standings as a picture. Paste it into a text or email. A copy downloaded too.')}}catch(_){}
  const u=URL.createObjectURL(blob);const x=document.createElement('a');x.href=u;x.download=file.name;document.body.appendChild(x);x.click();x.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
// A division name (or a few, separated by commas) → the site's divisions, by name, short name or keyword.
function fhMatchDivs(txt){
  const parts=String(txt||'').split(/\s*(?:[;,/|\n]|\band\b|&)\s*/i).map(x=>x.trim()).filter(Boolean);
  const norm=x=>x.toLowerCase().replace(/\(.*?\)/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const out=new Set();
  for(const p of parts){const n=norm(p);if(!n)continue;
    let d=CONFIG.divisions.find(x=>x.id===p||norm(x.name)===n)||CONFIG.divisions.find(x=>norm(x.name).includes(n)&&n.length>=4)||CONFIG.divisions.find(x=>n.includes(norm(x.name)))
      ||CONFIG.divisions.find(x=>(x.name.match(/\(([^)]+)\)/)||[])[1]&&norm(x.name.match(/\(([^)]+)\)/)[1])===n)
      ||CONFIG.divisions.find(x=>(x.keywords||[]).some(k=>norm(k)===n));
    if(d)out.add(d.id)}
  return [...out];
}
// ---------- Code-to-division routing: upload, preview, apply. (The Routing Table itself is fhCodeCard below.)
// The FIRST sheet of the workbook is the routing table: the first thing the Inbox looks at to suggest where a bill goes.
// Other sheets are only references: an email directory (Division, Name, Email columns) puts names on the addresses, and a
// "Fiscal Note Rules" sheet adds whole Code titles and chapters the first sheet doesn't list (rules marked "ok" only).
let FHCODE=null, FHCQ='', FHCONLY=false;
const CODE_RE=/^[A-Z]{0,2}\d{1,3}[A-Z]{0,2}-\d{1,4}[a-z]{0,2}(?:-\d+(?:\.\d+)?)?$/i;
const TITLE_RE=/^\d{1,3}[A-Z]{0,2}$/i; // a whole Code title, like 4 or 63G (from the rules sheet)
const normCode=x=>String(x||'').replace(/\s+/g,'').replace(/^Utah\s*Code/i,'').replace(/[§.]+$/,'');
async function fhReadAllSheets(file){
  if(/\.csv$|\.txt$/i.test(file.name)) return [{name:file.name,rows:parseCSV(await file.text())}];
  const X=await loadXLSX();const wb=X.read(await file.arrayBuffer());
  return wb.SheetNames.map(n=>({name:n,rows:X.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:''}).map(r=>r.map(x=>String(x).trim())).filter(r=>r.some(Boolean))}));
}
// The heading row: among the first rows, the one with the most short heading-like cells (titles and notes above it are skipped).
const HDR_CELL=/^(code(?:\s*(?:ref(?:erence)?|section|\/.*))?|reference|description|division(?:\(s\)|s)?|send(?:\s*to)?|to|cc|copy|section|routes?\s*to|team|e-?mail|name|role|notes?|change|chapter|title|rule.*|status|what it covers|.*\(bill routing\))$/i;
function fhHeaderRow(rows){let best=-1,score=1;rows.slice(0,12).forEach((r,i)=>{const n=r.filter(c=>c&&c.length<=40&&HDR_CELL.test(c.trim())).length;if(n>score){score=n;best=i}});return best}
// "Commercial Enforcement (Commerce - DOPL (Occupational and Professional Licensing))" → the division, "Commercial Enforcement";
// the last parenthetical is the agency it covers. One cell can name several divisions, one per line.
function fhSplitUnit(t){t=String(t||'').trim();if(!t.endsWith(')'))return {base:t,agency:''};let d=0;for(let i=t.length-1;i>=0;i--){if(t[i]===')')d++;else if(t[i]==='('){d--;if(!d){const base=t.slice(0,i).trim();return base?{base,agency:t.slice(i+1,-1).trim()}:{base:t,agency:''}}}}return {base:t,agency:''}}
const fhUnitNorm=x=>String(x||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
// A division name from the sheet → the site's division, only on an exact name match (with or without its parenthetical).
function fhUnitMatch(base){const n=fhUnitNorm(base);if(!n)return null;
  const d=fhAllUnits().find(x=>x.id===base||fhUnitNorm(x.name)===n||fhUnitNorm(fhSplitUnit(x.name).base)===n);return d?d.id:null}
function fhCodeParse(sheets,file){
  const main=sheets.find(sh=>sh.rows.length);if(!main)return {err:'That file is empty.'};
  // Reference sheets: names for the email addresses, and the fiscal note rules.
  const names={},dirDiv={};let rules=null;
  for(const sh of sheets){if(sh===main)continue;const hi=fhHeaderRow(sh.rows);if(hi<0)continue;const h=sh.rows[hi].map(x=>x.toLowerCase());
    const ec=h.findIndex(x=>/e-?mail/.test(x)),nc=h.findIndex(x=>/^name$/.test(x));
    const xc=h.findIndex(x=>/^division/.test(x)&&!/bill routing/.test(x));
    if(ec>=0&&nc>=0)for(const r of sh.rows.slice(hi+1))if(/@/.test(r[ec]||'')&&r[nc])names[r[ec].trim().toLowerCase()]=r[nc].trim();
    if(ec>=0&&xc>=0)for(const r of sh.rows.slice(hi+1))if(/@/.test(r[ec]||'')&&r[xc])dirDiv[r[ec].trim().toLowerCase()]=r[xc].trim();
    const tc=h.findIndex(x=>/rule type/.test(x)),cc=h.findIndex(x=>/^code/.test(x)),dc=h.findIndex(x=>/^division/.test(x)),sc=h.findIndex(x=>/^status$/.test(x)),wc=h.findIndex(x=>/what it covers|description/.test(x));
    if(tc>=0&&cc>=0&&dc>=0)rules={name:sh.name,rows:sh.rows.slice(hi+1).map(r=>({type:r[tc]||'',code:r[cc]||'',div:r[dc]||'',ok:sc<0||/^ok$/i.test(r[sc]||''),what:wc>=0?r[wc]||'':''}))};
  }
  const named=l=>l.map(x=>({n:x.n||names[x.e.toLowerCase()]||'',e:x.e}));
  const rows=main.rows;const hi=fhHeaderRow(rows);
  const hdr=hi>=0?rows[hi].map(x=>x.toLowerCase()):[];const body=hi>=0?rows.slice(hi+1):rows;const width=Math.max(...body.map(r=>r.length),hdr.length);
  const score=i=>body.filter(r=>CODE_RE.test(normCode(r[i]))).length;
  let ccol=-1,best=0;for(let i=0;i<width;i++){const n=score(i);if(n>best){best=n;ccol=i}}
  if(ccol<0||best<Math.min(2,body.length))return {err:`No Code references found on the first sheet (${main.name}). It needs a column of references like 67-5 or 63G-2.`};
  const mail=i=>body.some(r=>/@/.test(r[i]||''));
  const col=(re,skip)=>hdr.findIndex((h,i)=>re.test(h)&&!skip.includes(i));
  let dc=col(/desc|title|name|chapter|act\b/,[ccol]);
  let vc=col(/division|route|routing|unit|team|assign|owner|office|^section$|section to|goes to/,[ccol,dc]);
  const mailCols=[...Array(width).keys()].filter(i=>i!==ccol&&mail(i));
  if(dc<0)dc=[...Array(width).keys()].find(i=>i!==ccol&&i!==vc&&!mailCols.includes(i)&&body.some(r=>(r[i]||'').length>3))??-1;
  // Pass 1: each row's Code reference, description, divisions and emails.
  const raw=[];let skipped=0;
  for(const r of body){
    const c=normCode(r[ccol]);if(!CODE_RE.test(c)){if(r.some(Boolean))skipped++;continue}
    const send=[],cc=[];for(const i of mailCols){const l=fhPeopleParse(r[i]);const tgt=/cc|copy/.test(hdr[i]||'')?cc:send;for(const x of l)if(![...send,...cc].some(y=>y.e.toLowerCase()===x.e.toLowerCase()))tgt.push(x)}
    const units=(vc>=0?String(r[vc]||''):'').split(/\s*[\n;]\s*/).map(x=>x.trim()).filter(Boolean);
    raw.push({c,d:dc>=0?r[dc]:'',units,send,cc});
  }
  // "State Agency Counsel (SAC) (Lt. Governor)" is the division "State Agency Counsel (SAC)", so a cell that says just
  // "State Agency Counsel (SAC)" (here or in the rules) is that same division, not "State Agency Counsel".
  const bases=new Set([...raw.flatMap(r=>r.units),...(rules?rules.rows.map(x=>x.div):[])].map(fhSplitUnit).filter(u=>u.agency).map(u=>fhUnitNorm(u.base)));
  const unitOf=t=>bases.has(fhUnitNorm(t))?{base:String(t).trim(),agency:''}:fhSplitUnit(t);
  for(const r of raw)r.units=r.units.map(unitOf);
  // Pass 2: each division's own emails. A row naming one division gives that division's emails; a row naming several
  // has all their emails together, so each division keeps its own and any that are left over go to the one not seen alone.
  const own={};const key=u=>fhUnitNorm(u.base);
  const add=(k,send,cc)=>{const o=own[k]=own[k]||{send:[],cc:[]};for(const [l,t] of [[send,o.send],[cc,o.cc]])for(const x of l)if(![...o.send,...o.cc].some(y=>y.e.toLowerCase()===x.e.toLowerCase()))t.push(x)};
  for(const r of raw)if(r.units.length===1)add(key(r.units[0]),r.send,r.cc);
  // A division never seen alone: the email directory says whose an address is when it can; otherwise it keeps the
  // addresses left over on EVERY row it's named on (so two divisions that share rows don't get each other's people).
  // Divisions that can't be told apart (always named together, no directory) share the addresses and are flagged.
  const dirIs=(e,u)=>{const d=dirDiv[e.toLowerCase()];if(!d)return null;const n=fhUnitNorm(d),b=fhUnitNorm(u.base),sp=fhSplitUnit(u.base);
    return n===b||n===fhUnitNorm(sp.base)||(sp.agency&&n===fhUnitNorm(sp.agency))||fhUnitNorm(fhSplitUnit(d).base)===fhUnitNorm(sp.base)};
  const pend=new Map();
  for(const r of raw)if(r.units.length>1){const mine=new Set(r.units.filter(u=>own[key(u)]).flatMap(u=>[...own[key(u)].send,...own[key(u)].cc].map(x=>x.e.toLowerCase())));
    const left=l=>l.filter(x=>!mine.has(x.e.toLowerCase()));
    for(const u of r.units)if(!own[key(u)]){const p=pend.get(key(u))||{u,rows:[],with:new Set()};p.rows.push({send:left(r.send),cc:left(r.cc),units:r.units});r.units.forEach(v=>key(v)!==key(u)&&p.with.add(key(v)));pend.set(key(u),p)}}
  const shared={};const picks=new Map();
  for(const [k,p] of pend){const pick={send:[],cc:[]};const seen=new Set();let common=null;
    for(const row of p.rows){const here=new Set();for(const [l,t] of [[row.send,'send'],[row.cc,'cc']])for(const x of l){const e=x.e.toLowerCase(),m=dirIs(e,p.u);
      if(m===true){if(!seen.has(e)){seen.add(e);pick[t].push(x)}}
      else if(m===null&&!row.units.some(v=>key(v)!==k&&dirIs(e,v)))here.add(e+'|'+t)}
      common=common?new Set([...common].filter(x=>here.has(x))):here}
    const all=[...p.rows.flatMap(r=>r.send),...p.rows.flatMap(r=>r.cc)];
    for(const ct of common||[]){const [e,t]=ct.split('|');if(seen.has(e))continue;seen.add(e);pick[t].push(all.find(x=>x.e.toLowerCase()===e))}
    picks.set(k,pick)}
  for(const [k,pick] of picks){add(k,pick.send,pick.cc);
    const sig=l=>[...l.send,...l.cc].map(x=>x.e.toLowerCase()).sort().join(',');
    const twins=[...pend.get(k).with].filter(o=>picks.has(o)&&sig(picks.get(o))&&sig(picks.get(o))===sig(pick));
    if(twins.length)shared[k]=twins.map(o=>pend.get(o).u.base)}
  // Fiscal note rules: whole titles and chapters the first sheet doesn't list (only rules marked "ok").
  const have=new Set(raw.map(r=>r.c.toLowerCase()));let ruleN=0;
  if(rules)for(const x of rules.rows){if(!x.ok||!/^code (title|chapter)/i.test(x.type))continue;
    const c=normCode(String(x.code).replace(/^(title|chapter)\s*/i,''));if(!(CODE_RE.test(c)||TITLE_RE.test(c))||have.has(c.toLowerCase()))continue;
    const u=unitOf(x.div);const ex=raw.find(r=>r.c.toLowerCase()===c.toLowerCase()&&r.rule);
    if(ex){if(!ex.units.some(v=>key(v)===key(u)))ex.units.push(u);continue}
    raw.push({c,d:x.what||'',units:[u],send:[],cc:[],rule:true});ruleN++}
  // Match each division to the site's divisions; unknown ones become new sections with their own emails.
  const by=new Map(), unmatched=new Map(), contacts={};
  for(const r of raw){const cur=by.get(r.c.toLowerCase())||{c:r.c,d:[],divs:[],send:r.send,cc:r.cc,txt:[],agency:[],rule:!!r.rule};
    if(r.d&&!cur.d.includes(r.d))cur.d.push(r.d);
    for(const u of r.units){const id=fhUnitMatch(u.base)||(!(own[key(u)]||{send:[]}).send.length?(fhMatchDivs(u.base)[0]||null):null);
      if(u.agency&&!/division-wide/i.test(u.agency)&&!cur.agency.includes(u.agency))cur.agency.push(u.agency);
      if(id){if(!cur.divs.includes(id))cur.divs.push(id);const o=own[key(u)];if(o&&(o.send.length||o.cc.length))contacts[id]={send:named(o.send),cc:named(o.cc)};continue}
      if(!cur.txt.includes(u.base))cur.txt.push(u.base);
      const o=own[key(u)]||{send:[],cc:[]};const m=unmatched.get(key(u))||{name:u.base,send:named(o.send),cc:named(o.cc),codes:[],shared:shared[key(u)]||[]};m.codes.push(r.c);unmatched.set(key(u),m)}
    by.set(r.c.toLowerCase(),cur)}
  const out=[...by.values()].map(r=>({...r,d:[r.d.join(' / '),r.agency.length?`(${r.agency.join('; ')})`:''].filter(Boolean).join(' '),send:named(r.send),cc:named(r.cc)}));
  return {file:file.name,sheet:main.name,rows:out,unmatched:[...unmatched.values()],contacts,skipped,rules:ruleN,named:Object.keys(names).length,replace:false,keepHand:true};
}
function fhCodeCard(){
  if(!FHCH){FHCH={};api('hive/code').then(j=>{FHCH=j.chapters||{};route(true)}).catch(()=>{FHCH=null})}
  const R=codeRows(),W=wordRows(),q=FHCQ.trim().toLowerCase().replace(/^title\s+/,''),has=x=>String(x||'').toLowerCase().includes(q);
  const divHit=r=>(r.divs||[]).some(d=>has(divName(d))),hit=r=>has(r.c)||has(r.d)||divHit(r),ruleHit=r=>has(r.k)||has(r.c)||divHit(r);
  const titles=R.filter(r=>!/-/.test(r.c)),own=t=>R.filter(r=>r.c.startsWith(t+'-')),rulesIn=t=>W.filter(r=>r.c&&(r.c===t||r.c.startsWith(t+'-'))),loose=W.filter(r=>!r.c);
  const blank=titles.filter(r=>!(r.divs||[]).length).length;
  // Each title shown, with what under it matches the search: everything when the title itself does.
  const list=titles.filter(t=>!FHCONLY||!(t.divs||[]).length).map(t=>{const all=!q||hit(t),kids=own(t.c),ch=(FHCH||{})[t.c]||[];
    return {t,kids:all?kids:kids.filter(hit),rules:all?rulesIn(t.c):rulesIn(t.c).filter(ruleHit),ch:all?ch:ch.filter(c=>has(c[0])||has(c[1])),all}}).filter(x=>x.all||x.kids.length||x.rules.length||x.ch.length);
  const lr=FHCONLY?[]:loose.filter(r=>!q||ruleHit(r));
  const chips=(r,rm,add,label)=>`<span class="rt-divs">${(r.divs||[]).map(d=>`<span class="chip" tabindex="0" data-full="${esc(divName(d)+'\n'+fhWho(d))}">${esc(divName(d))} <button type="button" class="linkbtn tiny" ${rm(d)} aria-label="Remove ${esc(divName(d))} from ${esc(label)}">${ic('x')}</button></span>`).join('')}<select ${add} aria-label="Add a division for ${esc(label)}"><option value="">${(r.divs||[]).length?'+ Add…':'Pick a division…'}</option>${fhOpts(r.divs)}</select></span>`;
  const codeChips=r=>chips(r,d=>`data-crrm="${esc(r.c)}|${esc(d)}"`,`data-cradd="${esc(r.c)}"`,r.c);
  const rule=(r,cls)=>{const k=esc(fhRuleKey(r));return `<div class="rt-row rt-rule ${cls}"><span class="rt-key">${ic('search')}<b>${esc(r.k)}</b></span><span class="rt-name small muted">${r.c?`Only when a bill changes ${/-/.test(r.c)?'':'Title '}${esc(r.c)} · `:''}${r.full?'Looks in the full bill text':'Looks in the title and summary'}</span>${chips(r,d=>`data-wrm="${k}" data-wd="${esc(d)}"`,`data-wadd="${k}"`,r.k)}<span class="rt-act"><button class="btn sm" data-wedit="${k}" aria-label="Edit the rule for ${esc(r.k)}">Edit</button><button class="btn sm" data-wdel="${k}" aria-label="Delete the rule for ${esc(r.k)}">Delete</button></span></div>`};
  const names=l=>(l||[]).map(d=>`<b>${esc(divName(d))}</b>`).join(' and ');
  const block=({t,kids,rules,ch,all})=>{const open=FHOPENT.has(t.c)||(!all&&ch.length>0),under=c=>r=>r.c===c||r.c.startsWith(c+'-');
    const mine=rules.filter(r=>!kids.some(k=>under(k.c)(r)));
    return `<div class="rt-title"><div class="rt-row"><button type="button" class="rt-code" data-rtopen="${esc(t.c)}" aria-expanded="${open}" title="Show the chapters of Title ${esc(t.c)}">Title ${esc(t.c)}<span class="rt-car" aria-hidden="true"></span></button><span class="rt-name">${esc(t.d)}</span>${codeChips(t)}<span class="rt-act"></span></div>
     ${open?`<div class="rt-sub"><p class="small">${(t.divs||[]).length?`Every chapter goes to ${names(t.divs)}, except any with a row of its own.`:'No division yet, so these chapters don’t route anything unless one has a row of its own.'}</p>${ch.length?`<ul>${ch.map(([c,d])=>`<li><b>${esc(c)}</b><span>${esc(d)}</span>${R.some(r=>r.c===c)?'<span class="tiny muted">Has its own row</span>':`<button type="button" class="btn sm" data-rtpull="${esc(c)}" aria-label="Give ${esc(c)} its own row">${ic('plus')}Give it its own row</button>`}</li>`).join('')}</ul>`:'<p class="small muted">Loading the chapters…</p>'}</div>`:''}
     ${mine.map(r=>rule(r,'rt-in')).join('')}
     ${kids.map(k=>`<div class="rt-row rt-in"><b class="rt-code">${esc(k.c)}</b><span class="rt-name">${esc(k.d||'')}${(k.divs||[]).length?'':`<span class="tiny muted" style="display:block">Goes where Title ${esc(t.c)} goes until you pick a division</span>`}</span>${codeChips(k)}<span class="rt-act"><button class="btn sm" data-crdel="${esc(k.c)}" aria-label="Put ${esc(k.c)} back under Title ${esc(t.c)}">Put back</button></span></div>${rules.filter(under(k.c)).map(r=>rule(r,'rt-in2')).join('')}`).join('')}</div>`};
  const meta=FH.codeRoutes||{};
  return `<div class="card" id="fhRouteCard"><h2>Routing Table</h2><p class="desc">Where each bill goes, by the part of the Utah Code it changes and the words it uses. Click a title’s number to see its chapters and give one a row of its own; the rest of that title keeps going where the title goes.</p>
   <div class="rt-bar"><button type="button" class="btn" id="fhRtCsv">${ic('download')}Download .csv</button><button type="button" class="btn" id="fhRtAdd" aria-expanded="${FHWOPEN}">${ic('plus')}Add a keyword rule</button><span class="grow"></span>${meta.at?`<span class="tiny muted">Last changed ${fmtMD(new Date(meta.at))}${meta.by&&meta.by!=='setup'?` by ${esc(pn(meta.by))}`:''}</span>`:''}</div>
   ${FHWOPEN?fhRuleForm():''}
   <div class="filters"><div class="field grow"><label for="fhCq">Find</label><input id="fhCq" type="search" value="${esc(FHCQ)}" placeholder="Code, name, keyword or division"></div><label class="check" style="align-self:end"><input type="checkbox" id="fhConly" ${FHCONLY?'checked':''}><span>Only titles with no division (${blank})</span></label></div>
   <div class="rt">${list.map(block).join('')}${lr.length?`<h3 class="rt-h">Words and phrases, in any part of the Code</h3>${lr.map(r=>rule(r,'')).join('')}`:''}${list.length||lr.length?'':'<p class="empty">Nothing matches.</p>'}</div>
   ${fhImportHTML()}</div>`;
}
// The chapters of every title, which titles are open, and the keyword rule being added or changed.
let FHCH=null,FHW=null,FHWOPEN=false,FHWERR='';const FHOPENT=new Set();
const fhRuleKey=r=>`${String(r.k).toLowerCase()}|${String(r.c||'').toLowerCase()}`;
const fhRuleRow=k=>wordRows().find(r=>fhRuleKey(r)===k);
const fhWordBills=(k,c,full)=>{const row=[{k,c,divs:['x'],full}];return (BILLS[UI.session]||[]).filter(b=>!b.file&&wordHits(b,row).length)};
function fhWordPreview(k,c,full){if(!HiveAssess.wordTerms(k).length)return '';const wrong=HiveAssess.wordError(k);if(wrong)return `<span style="color:var(--maroon)">${esc(wrong)}.</span>`;const l=fhWordBills(k,c,full);
  return l.length?`<b>${plural(l.length,'bill')} this session:</b> ${l.slice(0,8).map(b=>`<a href="${billHref(b)}">${esc(shortNum(b.num))}</a>`).join(', ')}${l.length>8?` and ${l.length-8} more`:''}${l.length>60?'. That’s a lot: a longer phrase or a section of Code would narrow it down.':''}`:'No bills this session match yet. New ones will be caught as they’re filed.'}
// "Title 13", "13", "13-10" and "13-10 Utah Antitrust Act" (picked from the list) all mean the code itself.
const fhCodeOf=v=>normCode((String(v||'').trim().replace(/^title\s+/i,'').match(/^\S+/)||[''])[0]);
function fhRuleForm(){const E=FHW||{k:'',c:'',divs:[],full:false};
  return `<form id="fhWordAdd" class="fh-caform rt-form"><h3>${FHW?'Change this rule':'Add a keyword rule'}</h3><div class="filters"><div class="field grow"><label for="fhWk">Word or phrase</label><input id="fhWk" maxlength="400" required value="${esc(E.k)}" placeholder="e.g. drone, or attorney general /10 enforc!" aria-describedby="fhWhelp"></div>
     <div class="field"><label for="fhWc">And a section of Code <span class="tiny muted">(optional)</span></label><input id="fhWc" list="fhWcl" value="${esc(E.c||'')}" placeholder="e.g. 72 or 72-10" autocomplete="off"><datalist id="fhWcl">${codeRows().filter(r=>!/-/.test(r.c)).map(r=>`<option value="${esc(r.c)}">Title ${esc(r.c)}: ${esc(r.d)}</option>${((FHCH||{})[r.c]||[]).map(([c,d])=>`<option value="${esc(c)}">${esc(c)}: ${esc(d)}</option>`).join('')}`).join('')}</datalist></div>
     <div class="field"><label for="fhWd">Goes to</label><select id="fhWd" ${FHW&&FHW.divs.length?'':'required'}><option value="">${FHW&&FHW.divs.length?'Keep its divisions':'Choose a division…'}</option>${fhOpts(E.divs)}</select></div></div>
    <p class="tiny muted" id="fhWhelp">Separate words that mean the same thing with commas; any one is enough. Plurals count, and <b>!</b> or <b>*</b> matches any ending: <b>prosecut!</b> finds prosecutor and prosecution. Westlaw’s connectors work too: <b>attorney general /10 enforc!</b> finds the two within 10 words of each other. <button type="button" class="linkbtn" data-searchtips>Search connectors</button>. With a section of Code, a bill has to use the words <b>and</b> change that part of the Code. A rule adds its divisions to the ones the bill’s Code sections already go to.</p>
    <label class="check"><input type="checkbox" id="fhWf" ${E.full?'checked':''}><span>Also look in the full bill text <span class="tiny muted">(finds more, including bills that only mention it in passing)</span></span></label>
    <p class="small" id="fhWprev" role="status">${FHW?fhWordPreview(E.k,E.c,E.full):''}</p>
    <p><button class="btn primary">${FHW?'Save':'Add rule'}</button> <button type="button" class="btn" id="fhWcancel">Cancel</button></p></form>`}
// Bring in a spreadsheet: the office's routing workbook, or a list of keywords.
function fhImportHTML(){const P=FHCODE&&FHCODE.rows;
  return `<details class="rt-import" data-keep="rt-import" ${FHCODE||FHWERR?'open':''}><summary>Import a spreadsheet</summary>
   <div class="filters"><div class="field"><label for="fhCodeFile">Code references and their divisions</label><input type="file" id="fhCodeFile" accept=".xlsx,.xls,.csv,.txt"></div><div class="field"><label for="fhWfile">Keywords and their divisions</label><input type="file" id="fhWfile" accept=".xlsx,.xls,.csv,.txt"></div></div>
   <p class="tiny muted">For Code references, the <b>first sheet</b> needs a column of references (13 or 13-10) and a Division column, with Send To and CC email columns if you have them. A division the site doesn’t have becomes a new section with its own emails. Chapters that go where their title goes are folded into the title. You’ll see a preview first. A keyword list needs Keyword and Division columns, and can have a Code column.</p>
   ${FHCODE&&FHCODE.err?`<p class="small" role="alert" style="color:var(--maroon)">${esc(FHCODE.err)}</p>`:''}${FHWERR?`<p class="small" role="alert" style="color:var(--maroon)">${esc(FHWERR)}</p>`:''}
   ${P?`<div class="fh-prev small"><b>${esc(FHCODE.file)}</b>${FHCODE.sheet?` (sheet “${esc(FHCODE.sheet)}”)`:''}: ${plural(P.length,'Code reference')}${FHCODE.named?` · names for ${plural(FHCODE.named,'email address','email addresses')} from the email directory`:''} · ${P.filter(r=>r.divs.length).length} matched to a division the site already has · ${P.filter(r=>r.send.length||r.cc.length).length} with emails${FHCODE.skipped?` · ${FHCODE.skipped} rows skipped (no Code reference)`:''}
     ${FHCODE.unmatched.length?`<div style="margin-top:6px"><b>Division names the site doesn’t know:</b> ${FHCODE.unmatched.map(u=>`${esc(u.name)} (${plural(u.codes.length,'code')}${u.send.length||u.cc.length?`, ${FH_CUSTOM.some(d=>d.name.toLowerCase()===u.name.toLowerCase())?'updates its section, adding':'becomes a new section emailing'} ${esc(fhPeopleStr(u.send.length?u.send:u.cc))}${u.send.length?'':' (the sheet lists them only as CC, so they’ll get the requests)'}`:', no emails: pick a division for these rows after importing'})${(u.shared||[]).length?` <span style="color:var(--maroon)">${ic('alert')}always listed together with ${esc(u.shared.join(', '))}, so they share these addresses: check them under Sections and their emails after importing</span>`:''}`).join('; ')}</div>`:''}
     ${P.some(r=>r.divs.length||r.txt.length)?'':'<div style="margin-top:6px">This file has no division column, so there’s nothing to route yet. Add a Division column and upload it again.</div>'}</div>
    <div class="tablewrap" style="max-height:280px;overflow:auto"><table class="compact"><thead><tr><th>Code</th><th>Description</th><th>Division</th><th>Emails</th></tr></thead><tbody>${P.slice(0,300).map(r=>`<tr><td>${esc(r.c)}</td><td class="small">${esc(r.d)}</td><td class="small">${r.divs.map(divName).map(esc).join(', ')||(r.txt.length?`<i>${esc(r.txt.join(', '))}</i>`:'<span class="muted">—</span>')}</td><td class="tiny">${esc(fhPeopleStr(r.send))}${r.cc.length?` · CC ${esc(fhPeopleStr(r.cc))}`:''}</td></tr>`).join('')}</tbody></table></div>${P.length>300?`<p class="tiny muted">Showing 300 of ${P.length}.</p>`:''}
    <label class="check"><input type="checkbox" id="fhCodeRepl" ${FHCODE.replace?'checked':''}><span>Replace every Code row in the table with this file, including changes made here. Unchecked: add these and update matching references. Keyword rules stay either way.</span></label>
    <p><button class="btn primary" id="fhCodeApply">Import ${plural(P.length,'reference')}</button> <button class="btn" id="fhCodeCancel">Cancel</button></p>`:''}</details>`}
// A list to import: a column of keywords and a column of divisions (headings like “Keyword” and “Division”), and maybe a Code column.
function fhWordParse(sheets){
  const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  for(const sh of sheets){for(let i=0;i<Math.min(sh.rows.length,15);i++){const h=sh.rows[i].map(norm);const kc=h.findIndex(x=>/^(key ?words?|words?|phrases?|terms?|topics?)\b/.test(x)),cc=h.findIndex((x,j)=>j!==kc&&/\bcode\b/.test(x)),dc=h.findIndex((x,j)=>j!==kc&&j!==cc&&/division|section|team|goes to|send to|assigned/.test(x));
    if(kc<0||dc<0)continue;const rows=[],miss=new Set();
    for(const r of sh.rows.slice(i+1)){const k=String(r[kc]||'').trim();if(!k)continue;const names=String(r[dc]||'').split(/[;\n]+/).map(x=>x.trim()).filter(Boolean),L=fhDivs();
      const divs=[...new Set(names.flatMap(n=>{const u=L.find(d=>norm(d.name)===norm(n))||L.find(d=>d.id===fhMatchDivs(n)[0]);if(!u)miss.add(n);return u?[u.id]:[]}))];rows.push({k,c:cc>=0?fhCodeOf(r[cc]):'',divs})}
    return {rows,miss:[...miss]}}}
  throw new Error('Couldn’t find a Keyword column and a Division column in that file. Put those headings on the first row and try again.')}
// Everything on the Routing Table that has its own buttons and menus.
function fhRouteWire(on){
  const set=(r,was,msg)=>fhAct('hive/wordroutes',{action:'set',row:r,was},msg);let t;
  on('fhRtCsv','onclick',fhRtCsvDlg);
  on('fhRtAdd','onclick',()=>{FHWOPEN=!FHWOPEN||!!FHW;FHW=null;route(true);const i=$('fhWk');if(i)i.focus()});
  app.querySelectorAll('[data-rtopen]').forEach(b=>b.onclick=()=>{const c=b.dataset.rtopen;b.getAttribute('aria-expanded')==='true'?FHOPENT.delete(c):FHOPENT.add(c);route(true);const n=app.querySelector(`[data-rtopen="${CSS.escape(c)}"]`);if(n)n.focus({preventScroll:true})});
  app.querySelectorAll('[data-rtpull]').forEach(b=>b.onclick=()=>{b.disabled=true;const c=b.dataset.rtpull;fhAct('hive/coderoutes',{action:'set',row:{c,divs:[]}},`${c} has its own row. Pick its division.`).then(r=>{if(!r){b.disabled=false;return}const s=app.querySelector(`[data-cradd="${CSS.escape(c)}"]`);if(s){s.scrollIntoView({block:'center'});s.focus({preventScroll:true})}})});
  const prev=()=>{clearTimeout(t);t=setTimeout(()=>{const el=$('fhWprev');if(el)el.innerHTML=fhWordPreview($('fhWk').value,fhCodeOf($('fhWc').value),$('fhWf').checked)},250)};
  on('fhWk','oninput',prev);on('fhWc','oninput',prev);on('fhWf','onchange',prev);on('fhWcancel','onclick',()=>{FHW=null;FHWOPEN=false;route(true)});
  on('fhWordAdd','onsubmit',async e=>{e.preventDefault();const k=$('fhWk').value.trim(),c=fhCodeOf($('fhWc').value),d=$('fhWd').value;if(!HiveAssess.wordTerms(k).length){toast('Enter a word or phrase of at least two letters');return}const wrong=HiveAssess.wordError(k);if(wrong){toast(wrong+'.');return}
    if(document.activeElement)document.activeElement.blur(); // the page waits to refresh while someone is typing
    const same=fhRuleRow(fhRuleKey({k,c})),divs=[...new Set([...(FHW?FHW.divs:[]),...(same?same.divs:[]),...(d?[d]:[])])];
    if(await set({k,c,divs,full:$('fhWf').checked},FHW?{k:FHW.k,c:FHW.c}:null,`${FHW?'Saved':'Added'} “${k}”${c?` in ${c}`:''}`)){FHW=null;FHWOPEN=false;route(true)}});
  on('fhWfile','onchange',async e=>{const f=e.target.files[0];if(!f)return;FHWERR='';try{const p=fhWordParse(await fhReadAllSheets(f)),ok=p.rows.filter(r=>r.divs.length);
      if(ok.length)await fhAct('hive/wordroutes',{action:'merge',rows:ok},`Imported ${plural(ok.length,'keyword rule')}`);
      if(p.miss.length)FHWERR=`${ok.length?'Some rows weren’t':'Nothing was'} imported, because these aren’t on the Sections and their emails list: ${p.miss.slice(0,8).join(', ')}. Add ${p.miss.length===1?'it':'them'} there, then import again.`}catch(err){FHWERR=err.message}route(true)});
  app.querySelectorAll('[data-wadd]').forEach(x=>x.onchange=()=>{const r=fhRuleRow(x.dataset.wadd);if(r&&x.value)set({...r,divs:[...(r.divs||[]),x.value]},null,`“${r.k}” also goes to ${divName(x.value)}`)});
  app.querySelectorAll('[data-wrm]').forEach(b=>b.onclick=()=>{const r=fhRuleRow(b.dataset.wrm),d=b.dataset.wd;if(r)set({...r,divs:(r.divs||[]).filter(x=>x!==d)},null,`Removed ${divName(d)} from “${r.k}”`)});
  app.querySelectorAll('[data-wedit]').forEach(b=>b.onclick=()=>{const r=fhRuleRow(b.dataset.wedit);if(!r)return;FHW={...r};FHWOPEN=true;route(true);const i=$('fhWk');if(i){i.scrollIntoView({block:'center'});i.focus({preventScroll:true})}});
  app.querySelectorAll('[data-wdel]').forEach(b=>b.onclick=()=>{const r=fhRuleRow(b.dataset.wdel);if(!r||!confirm(`Delete the rule for “${r.k}”?`))return;fhAct('hive/wordroutes',{action:'delete',k:r.k,c:r.c||''},`Deleted “${r.k}”`)});
}
// Download .csv: the Routing Table as it stands, one row for each Code row or rule and division, with who gets the requests if wanted.
function fhRtCsvDlg(){
  let dlg=$('fhCsvDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='fhCsvDlg';document.body.appendChild(dlg)}
  dlg.innerHTML=`<form method="dialog" style="min-width:min(420px,100%)"><h2 style="margin-top:0">${ic('download')}Download the Routing Table</h2>
   <p class="desc">Every title, the chapters with their own rows and the keyword rules, with the divisions each goes to.</p>
   <fieldset style="border:0;padding:0;margin:0"><legend class="flabel">Also add the people who get the requests</legend>
    <label class="check"><input type="checkbox" id="fhRtN"><span>Names</span></label><label class="check"><input type="checkbox" id="fhRtE"><span>Email addresses</span></label></fieldset>
   <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn primary" id="fhRtGo">Download Excel file</button><button type="button" class="btn" id="fhRtX">Cancel</button></div></form>`;
  $('fhRtX').onclick=()=>dlg.close();
  $('fhRtGo').onclick=()=>{const o=fhRtSheet($('fhRtN').checked,$('fhRtE').checked);xlsxDownload(`Routing Table ${fhMTday(new Date())}.xlsx`,o);dlg.close();toast('Downloaded the Routing Table')};
  dlg.showModal();
}
function fhRtSheet(names,emails){
  const R=codeRows(),W=wordRows(),rows=[];
  const col=(l,k)=>l.map(x=>x[k]).filter(Boolean).join('\n');
  const add=(c,d,k,where,divs)=>{for(const id of divs.length?divs:['']){const p=id?fhContact(id):{send:[],cc:[]},cc=id?fhCcAll(p):[];
    rows.push([c,d,k,where,id?divName(id):'',...(names?[col(p.send,'n'),col(cc,'n')]:[]),...(emails?[col(p.send,'e'),col(cc,'e')]:[])])}};
  const rule=r=>add(r.c||'Any',r.c?((R.find(x=>x.c===r.c)||{}).d||(((FHCH||{})[r.c.split('-')[0]]||[]).find(x=>x[0]===r.c)||[])[1]||''):'',r.k,r.full?'Full bill text':'Title and summary',r.divs||[]);
  for(const r of R){const t=R.find(x=>x.c===r.c.split('-')[0]);add(r.c,r.d||'','','',(r.divs||[]).length?r.divs:(/-/.test(r.c)&&t&&t.divs)||[]);
    // A rule sits under its own Code row, or under the title when its chapter doesn't have one.
    W.filter(w=>w.c&&(w.c===r.c||(!/-/.test(r.c)&&w.c.startsWith(r.c+'-')&&!R.some(x=>x.c===w.c)))).forEach(rule)}
  W.filter(w=>!w.c).forEach(rule);
  return {head:['Utah Code','Description','Word or phrase','Where it looks','Division',...(names?['Send to (names)','CC (names)']:[]),...(emails?['Send to (emails)','CC (emails)']:[])],rows,foot:'Attorney Work Product / Attorney-Client Communication',sheet:'Routing Table'};
}
async function fhCodeApply(){
  const P=FHCODE;if(!P||!P.rows)return;
  const btn=$('fhCodeApply');if(btn)btn.disabled=true;
  try{
    // 1. Division names the site doesn't know, with emails: new sections (custom divisions).
    const made={};
    // A division listed only with CC addresses: those people get the requests (someone has to be on the To line).
    // A section an earlier upload already made gets this file's addresses added to it (step 2), not ignored.
    const per={...(P.contacts||{})};
    for(const u of P.unmatched.filter(u=>u.send.length||u.cc.length)){const send=u.send.length?u.send:u.cc, cc=u.send.length?u.cc:[];
      const ex=FH_CUSTOM.find(d=>d.name.toLowerCase()===u.name.toLowerCase());
      if(ex){made[u.name.toLowerCase()]=ex.id;per[ex.id]={send,cc};continue}
      const r=await api('hive/section',{name:u.name,dept:'',bills:true,send,cc});if(r&&r.id)made[u.name.toLowerCase()]=r.id}
    const rows=P.rows.map(r=>({c:r.c,d:r.d,divs:[...r.divs,...r.txt.map(t=>made[t.toLowerCase()]).filter(Boolean)]}));
    // 2. Emails beside a division the site knows: added to that division's contacts (Who gets requests).
    // (Each division gets its own emails, worked out from the sheet, not every address on a row that names several.)
    if(Object.keys(per).length){const c={};for(const [d,v] of Object.entries(per)){const x=fhContact(d);c[d]={send:x.send.slice(),cc:fhCcAll(x),dir:[]};
      for(const [l,k] of [[v.send,'send'],[v.cc,'cc']])for(const p of l)if(![...c[d].send,...c[d].cc].some(y=>y.e.toLowerCase()===p.e.toLowerCase()))c[d][k].push(p)}
      await api('hive/contacts',{contacts:c})}
    // 3. The routing table itself.
    const res=await api('hive/coderoutes',{action:$('fhCodeRepl')&&$('fhCodeRepl').checked?'replace':'merge',rows,file:P.file})||{};
    toast(`Imported ${plural(rows.length-(res.skipped||[]).length,'Code reference')}${res.folded?` (${res.folded} folded into their titles)`:''}${(res.skipped||[]).length?`; skipped ${res.skipped.slice(0,5).join(', ')}, not in the Utah Code`:''}${Object.keys(made).length?` and ${plural(Object.keys(made).length,'new section')}`:''}`);
    FHCODE=null;await fhLoad(true);
  }catch(e){toast(e.message);if(btn)btn.disabled=false}
}
// Who gets a division's requests: Send people are on the To line and answer; CC people are copied.
function fhContact(id){
  // The one Executive entry starts from the older per-title Executive entries, merged, until someone saves it.
  if(id==='ex-executive'&&!(FH.contacts||{})[id]){const old=Object.keys(FH.contacts||{}).filter(k=>/^ex-/.test(k)&&k!=='ex-aide'&&k!=='ex-intern'&&k!=='ex-lead-intern').map(k=>fhContact(k));
    if(old.length){const m=l=>{const seen=new Set();return l.filter(x=>!seen.has(x.e)&&seen.add(x.e))};return {send:m(old.flatMap(o=>o.send)),cc:m(old.flatMap(o=>o.cc)),dir:m(old.flatMap(o=>o.dir))}}}
  const c=(FH.contacts||{})[id];if(!c)return {send:[],cc:[],dir:[]};return Array.isArray(c)?{send:c.map(e=>({e,n:''})),cc:[],dir:[]}:{send:c.send||[],cc:c.cc||[],dir:c.dir||[]}}
// Older contacts kept division directors in their own list; they show (and save) as CC now.
const fhCcAll=c=>{const seen=new Set();return [...(c.cc||[]),...(c.dir||[])].filter(x=>{const k=String(x.e).toLowerCase();if(seen.has(k))return false;seen.add(k);return true})};
const fhPeopleStr=l=>(l||[]).map(x=>x.n?`${x.n} <${x.e}>`:x.e).join(', ');
const fhPeopleLines=l=>(l||[]).map(x=>x.n?`${x.n} <${x.e}>`:x.e).join('\n');
// What someone typed that isn't an email address (each of these would otherwise be dropped without a word).
const fhPeopleBad=t=>String(t||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean).filter(x=>{const l=fhPeopleParse(x);return !l.length||l.some(p=>!/^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(p.e))});
// "Name <a@x.gov>", "a@x.gov", "a@x.gov b@x.gov" (spaces only) and "Name a@x.gov" all work.
const fhPeopleParse=t=>String(t||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean).flatMap(x=>{const m=x.match(/^(.*?)\s*<([^>]+)>$/);if(m)return [{n:m[1].replace(/^"|"$/g,''),e:m[2].trim()}];
  const l=x.match(/[^\s<>"]+@[^\s<>"]+/g)||[];if(l.length===1){const n=x.replace(l[0],'').replace(/^["\s]+|["\s]+$/g,'');return [{n,e:l[0]}]}return l.length?l.map(e=>({n:'',e})):[{n:'',e:x}]}).filter(x=>/@/.test(x.e));
// Hive settings: automatic summaries on or off (the suggested divisions stay either way).
function fhOptsCard(){const on=fhSummaries();
  return `<div class="card"><h2>Automatic summaries</h2><p class="desc">The automatic assessment on each Inbox card (whether a bill is likely to have each kind of impact, and why), the same assessment in the divisions’ request emails, and the explanations filled in for them on the Probable impact form. Turning it off doesn’t change routing: the suggested divisions still come from the Routing Table and the bill’s subject.</p>
   <label class="check"><input type="checkbox" id="fhOptSum" ${on?'checked':''}><span><b>${on?'On':'Off'}:</b> show automatic summaries</span></label><p class="tiny muted">Applies to bills queued from now on; requests already sent keep what they had.</p></div>`}
let FHOUT=null;
function fhSettings(){
  if(!FHOUT){api('hive/outbox').then(j=>{FHOUT=j;route(true)}).catch(()=>{FHOUT={outbox:[]}})}
  return `<div class="fh-settings">
   ${fhCodeCard()}
   ${fhSectionsCard()}
   <div class="card"><h2>Outbox</h2>${FH.email?`<div class="email-state ${FH.email.on?'on':'off'}" role="status"><b>Send emails: ${FH.email.on?'On':'Off'}</b> <span>${FH.email.on?'':'Nothing is sent; every email is saved here, marked “Not sent: email is turned off.”'} Allowed domains: ${esc((FH.email.domains||[]).join(', '))}.${isAdmin()?' Change it under <a href="#admin">Admin → Email</a>.':''}</span></div>`:''}<p class="desc">${FH.mailReady?`Every email the site has sent, newest first${FH.mailVia==='outlook'?' (through Outlook)':FH.mailVia==='resend'?' (through Resend)':''}.`:'Email isn’t connected yet (IT needs to connect the office’s Outlook mailbox; see docs/IT-HANDOFF.md), so emails wait here. Open one to see exactly what a division would get, and use its links to test answering.'}</p>
    ${FHOUT&&FHOUT.outbox.length?`<div class="rows">${FHOUT.outbox.slice(0,30).map(m=>`<div class="row" style="grid-template-columns:110px minmax(0,1fr) auto"><span class="small">${fmtMD(new Date(m.at))} ${fmtTime(new Date(m.at))}</span><div class="what" style="font-size:14.5px">${esc(m.subject)}<span class="sub">to ${esc(m.to_addr)}</span></div><div class="r">${m.sent?'<span class="pill pass">Sent</span>':m.error?`<span class="pill warn" title="${esc(m.error)}">Failed</span>`:/email is turned off/.test(m.note||'')?'<span class="pill muted">Not sent: email is off</span>':/no valid recipients/.test(m.note||'')?'<span class="pill warn">Not sent: no valid recipients</span>':'<span class="pill muted">Waiting</span>'}${m.note&&/Skipped/.test(m.note)?`<span class="pill warn" title="${esc(m.note)}">Skipped ${(m.note.match(/Skipped/g)||[]).length}</span>`:''}<button class="btn sm" data-fhmail="${m.id}">Open</button></div></div>`).join('')}</div>`:'<p class="empty">No emails yet.</p>'}</div>
   ${fhOptsCard()}
   ${fhAccCard()}
   ${fhWorkbookCard()}
   ${typeof hiveAdminHTML==='function'?hiveAdminHTML():''}</div>`;
}
// Sections: the one list of the office's departments and sections. Everything on the site that lists divisions uses it.
// Two parts: sections bills are routed to, and ones that never get bills (Executive and Administration positions, and any others).
let FHSEC=null,FHDEPTS=null,FHSECERR='';
function fhSectionsCard(){
  const get=secList().filter(d=>d.bills),not=secList().filter(d=>!d.bills);
  const row=d=>{const c=fhContact(d.id),cc=fhCcAll(c);return `<div class="sec-row"><span class="dot" style="--c:${deptColor(d.dept)}"></span><div class="what"><b>${esc(d.name)}</b><span class="sub">${c.send.length?`To: ${esc(fhPeopleStr(c.send))}`:d.bills?'<span style="color:var(--maroon)">To: nobody yet</span>':'No contact email'}${cc.length?' · CC: '+esc(fhPeopleStr(cc)):''}</span></div>
    <span class="r"><button class="btn sm" data-fhcuedit="${esc(d.id)}">${ic('pencil')}Edit</button>${d.fixed?'':`<button class="btn sm" data-fhsecdel="${esc(d.id)}" aria-label="Remove ${esc(d.name)}">${ic('x')}Remove</button>`}</span></div>`};
  const part=(t,desc,l,bills)=>`<div class="sec-part"><div class="sec-h"><h3>${ic(bills?'inbox':'users')}${t} <span class="tiny muted">${l.length}</span></h3><button type="button" class="btn sm primary" data-fhsecnew="${bills?1:0}">${ic('plus')}Add a section</button></div><p class="small muted">${desc}</p>
    ${FHSEC&&!FHSEC.id&&FHSEC.part===bills?fhSecForm():''}${CONFIG.departments.concat({id:'',name:'No department yet'}).map(dp=>{const m=l.filter(x=>x.dept===dp.id);return m.length?`<div class="sec-dep">${esc(dp.name)}</div>${m.map(d=>FHSEC&&FHSEC.id===d.id?fhSecForm():row(d)).join('')}`:''}).join('')||'<p class="empty">None yet.</p>'}</div>`;
  return `<div class="card" data-fhcard="Sections and their emails"><h2>Sections and their emails</h2><p class="desc">The office’s sections, for all of Deseret Docket. The divisions and departments people can pick on Bills, on their accounts, and everywhere else come only from this list. <b>To</b> people answer the Hive’s requests, and the bills sent to their section are assigned to them. <b>CC</b> people are copied and aren’t assigned anything.</p>
    ${part('Bills get routed to these','These are the choices in the Routing Table, the Inbox, and the Division menu on Bills.',get,true)}
    ${part('These don’t get bills','Executive and Administration positions, and any other section that needs a place on the list but no bills. People can still have them on their accounts. Bug reports go to the Aide-de-camp’s email.',not,false)}
    ${fhDeptsHTML()}</div>`;
}
function fhSecForm(){const E=FHSEC,ex=/^ex-/.test(E.id||'')&&E.id!=='ex-executive';
  return `<form id="fhCuForm" class="fh-cuform sec-form"><h4>${E.id?`Edit ${esc(divName(E.id))}`:'Add a section'}</h4>
    <div class="field"><label for="fhCuName">Section name</label><input id="fhCuName" maxlength="80" value="${esc(E.name||'')}" placeholder="e.g. Opioid Settlement Team" required></div>
    <div class="field"><label for="fhCuDept">Department</label><select id="fhCuDept"><option value="">Pick a department…</option>${CONFIG.departments.map(x=>`<option value="${esc(x.id)}" ${E.dept===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>
    ${ex?'<p class="small muted">Bills for the Executive Team go to the <b>Executive</b> section, so this position doesn’t get any itself.</p>':`<fieldset class="sec-bills"><legend class="flabel">Bills</legend><label class="check"><input type="radio" name="fhCuBills" value="1" ${E.bills?'checked':''}><span>Bills can be routed to it</span></label><label class="check"><input type="radio" name="fhCuBills" value="0" ${E.bills?'':'checked'}><span>Doesn’t get bills</span></label></fieldset>`}
    ${[['fhCuSend','To <span class="tiny muted">(one person on each line)</span>',E.send||'','Jane Doe <jdoe@agutah.gov>'],['fhCuCc','CC <span class="tiny muted">(optional)</span>',E.cc||'','Copied on every request']].map(([id,l,v,ph])=>`<div class="field"><label for="${id}">${l}</label><textarea id="${id}" rows="${Math.max(2,Math.min(8,v.split('\n').length+1))}" placeholder="${esc(ph)}" spellcheck="false">${esc(v)}</textarea></div>`).join('')}
    ${FHSECERR?`<p class="small" role="alert" style="color:var(--maroon)">${esc(FHSECERR)}</p>`:''}
    <p><button class="btn primary" id="fhCuSave">${E.id?'Save changes':'Add section'}</button> <button type="button" class="btn" id="fhCuCancel">Cancel</button></p></form>`}
function fhDeptsHTML(){
  if(!FHDEPTS)return `<div class="sec-part"><div class="sec-h"><h3>${ic('building')}Departments <span class="tiny muted">${CONFIG.departments.length}</span></h3><button type="button" class="btn sm" id="fhDpEdit">${ic('pencil')}Change the departments</button></div><p class="small">${CONFIG.departments.map(d=>`<span class="chip"><span class="dot" style="--c:${d.color}"></span>${esc(d.name)}</span>`).join(' ')}</p></div>`;
  return `<div class="sec-part"><h3>${ic('building')}Departments</h3><form id="fhDpForm">${FHDEPTS.map((d,i)=>`<div class="dp-row"><input type="color" data-dpc="${i}" value="${esc(d.color)}" aria-label="Color for ${esc(d.name||'the new department')}"><input data-dpn="${i}" value="${esc(d.name)}" maxlength="60" aria-label="Department name" placeholder="Department name"><button type="button" class="btn sm" data-dpup="${i}" ${i?'':'disabled'} aria-label="Move ${esc(d.name)} up">↑</button><button type="button" class="btn sm" data-dpx="${i}" aria-label="Remove ${esc(d.name)}">${ic('x')}</button></div>`).join('')}
    <p><button type="button" class="btn sm" id="fhDpAdd">${ic('plus')}Add a department</button></p><p><button class="btn primary">Save departments</button> <button type="button" class="btn" id="fhDpCancel">Cancel</button></p></form></div>`;
}
async function fhSecSave(body,msg){const r=await api('hive/section',body);toast(msg+(r.rows?`. It came off ${plural(r.rows,'row')} in the Routing Table.`:''));await fhLoad(true);return r}
function fhSecWire(on){
  app.querySelectorAll('[data-fhsecnew]').forEach(b=>b.onclick=()=>{FHSEC={bills:b.dataset.fhsecnew==='1',part:b.dataset.fhsecnew==='1'};FHSECERR='';route(true);const i=$('fhCuName');if(i)i.focus()});
  app.querySelectorAll('[data-fhcuedit]').forEach(b=>b.onclick=()=>{const d=secList().find(x=>x.id===b.dataset.fhcuedit);if(!d)return;const c=fhContact(d.id);FHSEC={...d,part:d.bills,send:fhPeopleLines(c.send),cc:fhPeopleLines(fhCcAll(c))};FHSECERR='';route(true);const i=$('fhCuName');if(i){i.scrollIntoView({block:'center'});i.focus({preventScroll:true})}});
  // What's typed is kept as it's typed, so the page refreshing itself in the background can't put the old name or emails back.
  const secKeep=()=>{if(!FHSEC)return;const br=document.querySelector('input[name=fhCuBills]:checked');FHSEC={...FHSEC,name:$('fhCuName').value,dept:$('fhCuDept').value,bills:br?br.value==='1':!!FHSEC.bills,send:$('fhCuSend').value,cc:$('fhCuCc').value}};
  on('fhCuForm','oninput',secKeep);on('fhCuForm','onchange',secKeep);
  on('fhCuCancel','onclick',()=>{FHSEC=null;FHSECERR='';route(true)});
  on('fhCuForm','onsubmit',async e=>{e.preventDefault();const bad=[...fhPeopleBad($('fhCuSend').value),...fhPeopleBad($('fhCuCc').value)];
    if(bad.length){secKeep();FHSECERR=`${bad.length===1?'This line needs':'These lines need'} a full email address: ${bad.join('; ')}`;if(document.activeElement)document.activeElement.blur();route(true);return}
    const br=document.querySelector('input[name=fhCuBills]:checked');const v={id:FHSEC.id||'',name:$('fhCuName').value.trim(),dept:$('fhCuDept').value,bills:!!br&&br.value==='1',send:fhPeopleParse($('fhCuSend').value),cc:fhPeopleParse($('fhCuCc').value)};
    if(document.activeElement)document.activeElement.blur();$('fhCuSave').disabled=true;
    try{const had=FHSEC;FHSEC=null;FHSECERR='';try{await fhSecSave(v,v.id?`${v.name} saved`:`Added ${v.name}`)}catch(err){FHSEC={...had,...v,send:fhPeopleLines(v.send),cc:fhPeopleLines(v.cc)};throw err}}catch(err){FHSECERR=err.message}route(true)});
  app.querySelectorAll('[data-fhsecdel]').forEach(b=>b.onclick=async()=>{const d=secList().find(x=>x.id===b.dataset.fhsecdel);if(!d)return;const n=[...codeRows(),...wordRows()].filter(r=>(r.divs||[]).includes(d.id)).length;
    if(!confirm(`Remove ${d.name} and its emails?${n?` It comes off ${plural(n,'row')} in the Routing Table, so those won’t suggest it anymore.`:''} Requests already sent to it keep their answers.`))return;
    b.disabled=true;if(!await fhAct('hive/section',{action:'remove',id:d.id},`Removed ${d.name}`))b.disabled=false});
  const dpRead=()=>{app.querySelectorAll('[data-dpn]').forEach(i=>{FHDEPTS[+i.dataset.dpn].name=i.value});app.querySelectorAll('[data-dpc]').forEach(i=>{FHDEPTS[+i.dataset.dpc].color=i.value})};
  on('fhDpEdit','onclick',()=>{FHDEPTS=CONFIG.departments.map(d=>({id:d.id,name:d.name,color:d.color}));route(true)});
  on('fhDpCancel','onclick',()=>{FHDEPTS=null;route(true)});
  on('fhDpAdd','onclick',()=>{dpRead();FHDEPTS.push({name:'',color:'#3b7a78'});route(true);const l=app.querySelectorAll('[data-dpn]');if(l.length)l[l.length-1].focus()});
  app.querySelectorAll('[data-dpx]').forEach(b=>b.onclick=()=>{dpRead();FHDEPTS.splice(+b.dataset.dpx,1);route(true)});
  app.querySelectorAll('[data-dpup]').forEach(b=>b.onclick=()=>{dpRead();const i=+b.dataset.dpup;FHDEPTS.splice(i-1,0,FHDEPTS.splice(i,1)[0]);route(true)});
  on('fhDpForm','oninput',()=>{if(FHDEPTS)dpRead()});
  on('fhDpForm','onsubmit',async e=>{e.preventDefault();dpRead();if(document.activeElement)document.activeElement.blur();const r=await fhAct('hive/depts',{depts:FHDEPTS},'Departments saved');if(r){FHDEPTS=null;route(true)}});
}
// Suggestion accuracy (the meter at the top of the Hive): hide it, or start it over from today.
function fhAccCard(){const o=FH.opts||{};
  return `<div class="card"><h2>Suggestion accuracy meter</h2><p class="desc">The meter at the top of the Hive: how often the suggested sections were right the first time.${o.accFrom?` It counts bills routed since ${esc(fmtLong(new Date(o.accFrom)))}.`:''}</p>
   <label class="check"><input type="checkbox" id="fhAccShow" ${o.hideAcc?'':'checked'}><span>Show the meter</span></label>
   <p style="margin-top:8px"><button type="button" class="btn sm" id="fhAccReset">${ic('repeat')}Start it over from today</button>${o.accFrom?` <button type="button" class="linkbtn small" id="fhAccAll">Count every bill again</button>`:''}</p></div>`}
// The Hive's shared Excel workbook (like the Bills page's bill tracker): the Share link, and which parts of each answer go in it.
const FH_WB_FIELDS=[['bill','Bill number'],['version','Version'],['title','Short title'],['sponsor','Sponsor'],['division','Section'],['who','Who answered'],['sent','Date sent'],['answered','Date answered'],['response','Response'],['reg','Changes regulatory burden'],['burden','Burden level'],['regwhy','Regulatory impact explanation'],['fiscal','State fiscal impact'],['positions','Positions'],['fte','Total FTE'],['other','Other expenses'],['ongoing','Ongoing total'],['onetime','One-time total'],['secs','Code sections'],['why','Fiscal impact explanation'],['comments','Comments'],['reminders','Reminders sent'],['fins','Entered in FiNS'],['review','Reviewed by Finance']];
function fhWorkbookCard(){const w=FH.workbook||{};const on=new Set(w.fields&&w.fields.length?w.fields:FH_WB_FIELDS.map(f=>f[0]));const sy=w.sync;
  return `<div class="card" data-fhcard="Hive workbook"><h2>Hive workbook</h2><p class="desc">The shared Excel workbook for the Hive’s answers. Paste its Share link and choose what goes in it; Deseret Docket fills in one sheet four times each weekday, right after the Legislature data update, and <b>Open in Excel</b> on Answered opens it.</p>
   <form id="fhWbForm" class="grid2" style="gap:12px;align-items:end">
    <div class="field" style="grid-column:1/-1"><label for="fhWbUrl">Share link to the workbook</label><input id="fhWbUrl" value="${esc(w.url||'')}" placeholder="https://agutah-my.sharepoint.com/:x:/g/personal/…" style="width:100%"></div>
    <div class="field"><label for="fhWbSheet">Sheet Deseret Docket fills in</label><input id="fhWbSheet" value="${esc(w.sheet||'Hive')}" maxlength="31" style="width:100%"></div>
    <div class="field"><label for="fhWbScope">Which answers</label><select id="fhWbScope" style="width:100%"><option value="all" ${w.scope!=='fiscal'?'selected':''}>Every answer</option><option value="fiscal" ${w.scope==='fiscal'?'selected':''}>Only answers with a state fiscal impact</option></select></div>
    <fieldset style="grid-column:1/-1;border:0;padding:0;margin:0"><legend class="flabel">Columns</legend><div class="daypick">${FH_WB_FIELDS.map(([k,l])=>`<label><input type="checkbox" data-fhwbf="${k}" ${on.has(k)?'checked':''}>${esc(l)}</label>`).join('')}</div></fieldset>
    <div style="grid-column:1/-1"><button class="btn primary">Save</button>${w.by?` <span class="tiny muted">Last changed by ${esc(pn(w.by))}, ${fmtLong(new Date(w.at))}</span>`:''}</div></form>
   ${sy?`<p class="small" style="margin-top:10px">${sy.ok?`<span class="pill pass">Synced</span> ${plural(sy.rows||0,'answer')}, ${esc(fmtLong(new Date(sy.at)))} at ${esc(fmtTime(new Date(sy.at)))}`:`<span class="pill warn">Not written yet</span> ${esc(sy.error||'')}`}</p>`:''}</div>`}
// A link to one of the Hive's Settings tiles from another page (Admin → Accounts) opens that tile.
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[data-fhopen]');if(a&&!location.hash.startsWith('#hive')){FHVIEW=a.dataset.fhview;FHSETOPEN.add(a.dataset.fhopen)}});
// ---------- binding (called from app.js bind via the hook below)
function fhOpenDlg(html){let dlg=$('fhDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='fhDlg';document.body.appendChild(dlg)}dlg.innerHTML=html+'<div style="text-align:right;margin-top:12px"><button class="btn" id="fhDlgX">Close</button></div>';dlg.showModal();$('fhDlgX').onclick=()=>dlg.close()}
function fhBind(){
  if(!location.hash.startsWith('#hive')) return;
  app.querySelectorAll('[data-fhview]').forEach(b=>b.onclick=e=>{e.preventDefault();FHVIEW=b.dataset.fhview;FHOUT=null;if(b.dataset.fhopen)FHSETOPEN.add(b.dataset.fhopen);route(true)});
  app.querySelectorAll('[data-fhf]').forEach(b=>b.onclick=()=>{FHFILTER=b.dataset.fhf;FHI=0;route(true)});
  on('fhCsv','onclick',fhCsvDlg);
  on('fhOptSum','onchange',async e=>{const v=e.target.checked;e.target.disabled=true;const r=await fhAct('hive/opts',{summaries:v},`Automatic summaries ${v?'on':'off'}`);if(!r){e.target.checked=!v;e.target.disabled=false}});
  on('fhSort','onchange',e=>{FHSORT=e.target.value;lsSet('docket-fh-sort',FHSORT);FHI=0;route(true)});
  app.querySelectorAll('[data-fhgo]').forEach(b=>b.onclick=()=>fhGo(+b.dataset.fhgo));
  // The divisions picked on the card on screen (each card keeps its own while you move between cards).
  const curSel=()=>FHCUR?fhSel(cardId(FHCUR.b),FHCUR.ai,FHCUR.b):null;
  app.querySelectorAll('[data-fhrm]').forEach(b=>b.onclick=()=>{const s=curSel();if(!s)return;s.touched=true;s.divs=s.divs.filter(d=>d!==b.dataset.fhrm);route(true)});
  // Add sections: tick as many as you like, press Add, and they're on the card.
  const addGo=$('fhAddGo'),addP=$('fhAddP');
  if(addP){if(FHADDOPEN){addP.open=true;const q=$('fhAddQ');if(q)q.focus()}addP.ontoggle=()=>{FHADDOPEN=addP.open;if(addP.open){const q=$('fhAddQ');if(q)q.focus()}}}
  app.querySelectorAll('[data-fhpick]').forEach(c=>c.onchange=()=>{if(addGo)addGo.disabled=!app.querySelector('[data-fhpick]:checked')});
  on('fhAddQ','oninput',e=>{const q=e.target.value.toLowerCase().trim();app.querySelectorAll('[data-fhpick]').forEach(c=>{c.closest('label').style.display=q&&!c.parentNode.textContent.toLowerCase().includes(q)?'none':''})});
  on('fhAddQ','onkeydown',e=>{if(e.key==='Enter'){e.preventDefault();const vis=[...app.querySelectorAll('[data-fhpick]')].filter(c=>c.closest('label').style.display!=='none');if(vis.length===1){vis[0].checked=true;if(addGo){addGo.disabled=false;addGo.click()}}}});
  on('fhAddGo','onclick',()=>{const s=curSel();if(!s)return;const add=[...app.querySelectorAll('[data-fhpick]:checked')].map(c=>c.value);if(!add.length)return;s.touched=true;for(const v of add)if(!s.divs.includes(v))s.divs.push(v);FHADDOPEN=false;route(true)});
  // Needs attention → Remove: pick the Inbox or Answered.
  app.querySelectorAll('[data-fhdrop]').forEach(b=>b.onclick=()=>{const i=b.dataset.fhdrop.lastIndexOf('|');fhDropDlg(b.dataset.fhdrop.slice(0,i),b.dataset.fhdrop.slice(i+1))});
  app.querySelectorAll('[data-fhpausesel]').forEach(s=>s.onchange=()=>{if(!s.value)return;const d=s.value;fhAct('hive/pause',{id:s.dataset.fhpausesel,days:d==='off'?'off':+d},d==='off'?'Automatic reminders paused until you turn them back on':`Automatic reminders paused for ${plural(+d,'day')}`)});
  app.querySelectorAll('[data-fhpauseset]').forEach(b=>b.onclick=()=>{const [id,d]=b.dataset.fhpauseset.split('|');fhAct('hive/pause',{id,days:d==='off'?'off':+d},d==='off'?'Automatic reminders paused until you turn them back on':`Automatic reminders paused for ${plural(+d,'day')}`)});
  app.querySelectorAll('[data-fhpull]').forEach(b=>b.onclick=async()=>{const id=b.dataset.fhpull,c=(FH.cards||[]).find(x=>x.id===id);if(!c)return;const n=reqsOf(id).filter(r=>r.answered_at&&r.status!=='rerouted').length;
    const own=c.status==='answered';if(!confirm(own?`Put ${shortNum(c.num)} back in the Inbox? The office’s note comes off it.`:`Take ${shortNum(c.num)} back out of Waiting and put it in the Inbox to route again?\n\nThe links in the emails already sent stop working${n?`, and the ${plural(n,'answer')} already in will be cleared`:''}.`))return;
    b.disabled=true;if(await fhAct('hive/pullback',{id},'Back in the Inbox')){if(!own)FHVIEW='waiting'}else b.disabled=false});
  app.querySelectorAll('[data-fhpause]').forEach(b=>b.onclick=()=>{const [id,d]=b.dataset.fhpause.split('|');fhAct('hive/pause',{id,days:+d},'Automatic reminders are back on')});
  on('fhShare','onclick',()=>fhShareBoard().catch(e=>toast('Couldn’t make the picture: '+e.message)));
  on('fhAccShow','onchange',e=>fhAct('hive/opts',{hideAcc:!e.target.checked},e.target.checked?'Accuracy meter shown':'Accuracy meter hidden'));
  on('fhAccReset','onclick',()=>{if(confirm('Start the accuracy meter over? It will count only bills routed from now on.'))fhAct('hive/opts',{accFrom:new Date().toISOString()},'Accuracy meter starts over today')});
  on('fhAccAll','onclick',()=>fhAct('hive/opts',{accFrom:''},'Accuracy meter counts every bill again'));
  on('fhWbForm','onsubmit',async e=>{e.preventDefault();const fields=[...app.querySelectorAll('[data-fhwbf]:checked')].map(x=>x.dataset.fhwbf);if(!fields.length){toast('Pick at least one column.');return}
    await fhAct('hive/workbook',{url:$('fhWbUrl').value.trim(),sheet:$('fhWbSheet').value.trim(),scope:$('fhWbScope').value,fields},'Hive workbook saved')});
  // Settings: every tile starts folded up; open the ones you need (they stay open while you work).
  if(FHVIEW==='settings')app.querySelectorAll('.fh-settings>.card').forEach(card=>{const h=card.querySelector('h2');if(!h)return;const k=card.dataset.fhcard||h.textContent.trim();
    const d=document.createElement('details');d.className=card.className+' fh-fold';if(card.id)d.id=card.id;d.dataset.fhcard=k;const sm=document.createElement('summary');sm.appendChild(h);d.appendChild(sm);while(card.firstChild)d.appendChild(card.firstChild);card.replaceWith(d);
    d.open=FHSETOPEN.has(k);d.ontoggle=()=>{d.open?FHSETOPEN.add(k):FHSETOPEN.delete(k)}});
  on('fhQueue','onclick',()=>fhCardAct('queue'));
  on('fhOut','onclick',()=>fhCardAct('out'));
  app.querySelectorAll('[data-fhback]').forEach(b=>b.onclick=()=>{b.disabled=true;fhAct('hive/clear',{id:b.dataset.fhback,undo:true},'Back in the Inbox').then(r=>{if(!r)b.disabled=false})});
  app.querySelectorAll('[data-fhans2]').forEach(b=>b.onclick=()=>{const c=(FH.cards||[]).find(x=>x.id===b.dataset.fhans2);if(!c)return;
    fhOpenDlg(`<h2>Put ${esc(shortNum(c.num))} in Answered</h2><p class="small serif">${esc(c.title)}</p>
     ${fhImpFields()}
     <p><button class="btn primary" id="fhImpGo">Put in Answered</button></p>`);
    $('fhImpGo').onclick=async()=>{const a=fhImpRead();if(!a)return;
      $('fhImpGo').disabled=true;$('fhDlg').close();await fhAct('hive/clear',{id:c.id,answered:true,...a},`${shortNum(c.num)} is in Answered`)}});
  on('fhSend','onclick',async e=>{e.currentTarget.disabled=true;const r=await fhAct('hive/flush',{});if(r)toast(r.sent?`Sent ${plural(r.sent,'email')}: one for each bill and section`:'Nothing could be sent: check that each division has a contact')});
  app.querySelectorAll('[data-fhbell]').forEach(b=>b.onclick=()=>{const id=b.dataset.fhbell;const c=(FH.cards||[]).find(x=>x.id===id);const waiting=reqsOf(id).filter(r=>r.status==='pending');const mode=lsGet('docket-remind-mode','replace');
    fhOpenDlg(`<h2>Send a reminder</h2><p class="small">${esc(shortNum(c?c.num:''))}: ${esc(c?c.title:'')}</p><p class="small">Goes to ${waiting.map(r=>`<b>${esc(divName(r.division))}</b>`).join(', ')||'nobody'} now, to the same To and CC people.</p>
     <fieldset class="fh-remind"><legend class="flabel">And the automatic reminder (every 24 hours)?</legend>
      <label class="check"><input type="radio" name="fhRm" value="replace" ${mode!=='add'?'checked':''}><span><b>Replace the next automatic reminder.</b> The 24-hour clock restarts now, so the next automatic one comes 24 hours from now.</span></label>
      <label class="check"><input type="radio" name="fhRm" value="add" ${mode==='add'?'checked':''}><span><b>Send this in addition.</b> The automatic reminders keep their schedule.</span></label></fieldset>
     <p><button class="btn primary" id="fhRmGo">Send reminder</button></p>`);
    $('fhRmGo').onclick=async()=>{$('fhRmGo').disabled=true;const m=(document.querySelector('input[name=fhRm]:checked')||{}).value||'replace';lsSet('docket-remind-mode',m);$('fhDlg').close();const r=await fhAct('hive/remind',{id,mode:m});if(r)toast(r.reminded?((r.words||[]).every(w=>w==='emailed')?`Reminder sent (${plural(r.reminded,'email')})`:`Reminder ${plural(r.reminded,'email')}: ${[...new Set(r.words)].join('; ')}`):'Everyone has already answered')}});
  app.querySelectorAll('[data-fhfins]').forEach(x=>x.onchange=()=>fhAct('hive/finsdone',{id:x.dataset.fhfins,done:x.checked},x.checked?'Marked entered in FiNS':'Unmarked'));
  app.querySelectorAll('[data-fhreroute]').forEach(b=>b.onclick=async()=>{const i=b.dataset.fhreroute.indexOf('|');const id=b.dataset.fhreroute.slice(0,i),from=b.dataset.fhreroute.slice(i+1);const sel=app.querySelector(`[data-fhto="${CSS.escape(from)}"]`);if(!sel)return;if(!sel.value){toast('Pick a section first.');sel.focus();return}b.disabled=true;const r=await fhAct('hive/reroute',{id,from,division:sel.value},`Queued for ${divName(sel.value)}`);if(!r)b.disabled=false});
  app.querySelectorAll('[data-fhlog]').forEach(b=>b.onclick=async()=>{try{const j=await api('hive/log?id='+encodeURIComponent(b.dataset.fhlog));fhOpenDlg(`<h2>History</h2><p class="small muted">${esc(b.dataset.fhlog.replace(/\//g,' · '))}</p><table class="compact"><tbody>${j.log.map(x=>`<tr><td style="white-space:nowrap">${fmtMDY(new Date(x.at))} ${fmtTime(new Date(x.at))}</td><td>${esc(pn(x.by))}</td><td>${esc(x.what)}</td></tr>`).join('')||'<tr><td>No history.</td></tr>'}</tbody></table>`)}catch(e){toast(e.message)}});
  app.querySelectorAll('[data-fhmiss]').forEach(b=>b.onclick=()=>{const miss=(FH.cards||[]).filter(c=>!['cleared','new','excluded'].includes(c.status)&&(c.ai.divs||[]).length&&(!c.kept_ai||reqsOf(c.id).some(r=>r.status==='wrong'||r.status==='rerouted')));
    fhOpenDlg(`<h2>Where the suggestion missed</h2>${miss.length?`<table class="compact"><thead><tr><th>Bill</th><th>Suggested</th><th>Sent to</th><th>Why</th></tr></thead><tbody>${miss.map(c=>`<tr><td>${esc(shortNum(c.num))}</td><td>${esc((c.ai.divs||[]).map(divName).join(', '))}</td><td>${esc((c.divisions||[]).map(divName).join(', '))}</td><td class="small">${!c.kept_ai?'POC changed it':'Division said wrong section'}</td></tr>`).join('')}</tbody></table>`:'<p>No misses yet.</p>'}`)});
  app.querySelectorAll('[data-fhans]').forEach(b=>b.onclick=()=>{FHANS=b.dataset.fhans;lsSet('docket-fh-ans2',FHANS);route(true)});
  app.querySelectorAll('[data-fhfin]').forEach(b=>b.onclick=()=>{FHFIN=b.dataset.fhfin;route(true)});
  app.querySelectorAll('[data-fhfinrev]').forEach(x=>x.onchange=()=>fhAct('hive/finreview',{id:x.dataset.fhfinrev,done:x.checked},x.checked?'Marked reviewed':'Moved back to To review'));
  on('fhCodeFile','onchange',async e=>{const f=e.target.files[0];if(!f)return;try{FHCODE=fhCodeParse(await fhReadAllSheets(f),f)}catch(err){FHCODE={err:err.message}}route(true)});
  fhRouteWire(on);
  on('fhCodeCancel','onclick',()=>{FHCODE=null;route(true)});
  on('fhCodeApply','onclick',fhCodeApply);
  on('fhCq','oninput',e=>{FHCQ=e.target.value;const p=e.target.selectionStart;route();const i=$('fhCq');if(i){i.focus();i.setSelectionRange(p,p)}});
  on('fhConly','onchange',e=>{FHCONLY=e.target.checked;route(true)});
  const crRow=c=>codeRows().find(r=>r.c===c);
  app.querySelectorAll('[data-cradd]').forEach(x=>x.onchange=()=>{const r=crRow(x.dataset.cradd);if(!r||!x.value)return;fhAct('hive/coderoutes',{action:'set',row:{...r,divs:[...(r.divs||[]),x.value]}},`${r.c} → ${divName(x.value)}`)});
  app.querySelectorAll('[data-crrm]').forEach(b=>b.onclick=()=>{const [c,d]=b.dataset.crrm.split('|');const r=crRow(c);if(!r)return;fhAct('hive/coderoutes',{action:'set',row:{...r,divs:(r.divs||[]).filter(x=>x!==d)}},`Removed ${divName(d)} from ${c}`)});
  app.querySelectorAll('[data-crdel]').forEach(b=>b.onclick=()=>{const c=b.dataset.crdel;const r=crRow(c);if(r&&(r.divs||[]).length&&!confirm(`Put ${c} back under Title ${c.split('-')[0]}? It will go where the title goes, not to ${r.divs.map(divName).join(' and ')}.`))return;fhAct('hive/coderoutes',{action:'delete',c},`${c} is back under Title ${c.split('-')[0]}`)});
  fhSecWire(on);
  app.querySelectorAll('[data-fhmail]').forEach(b=>b.onclick=async()=>{try{const j=await api('hive/outbox-one?id='+b.dataset.fhmail);const m=j.mail;fhOpenDlg(`<h2 style="font-size:17px">${esc(m.subject)}</h2><p class="small muted">To ${esc(m.to_addr)} · ${fmtLong(new Date(m.at))}${m.error?` · <span style="color:var(--maroon)">${esc(m.error)}</span>`:''}</p>${m.note?`<p class="small" style="white-space:pre-wrap;color:var(--maroon)">${esc(m.note)}</p>`:''}<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" style="width:100%;height:60vh;border:1px solid var(--line);border-radius:8px" srcdoc="${esc(m.html.replace(/<a /g,'<a target="_blank" '))}"></iframe>`)}catch(e){toast(e.message)}});
}
// The office's own answer: was there an impact, and a quick note (Left out and Needs attention → Answered).
const fhImpFields=()=>`<fieldset class="fh-remind"><legend class="flabel">Was there an impact?</legend>
      <label class="check"><input type="radio" name="fhImp" value="no"><span><b>No impact</b></span></label>
      <label class="check"><input type="radio" name="fhImp" value="yes"><span><b>There was an impact.</b> Finance sees it under Finance review, with your note.</span></label></fieldset>
     <label class="flabel" for="fhImpNote">Quick note</label><textarea id="fhImpNote" rows="3" maxlength="2000" placeholder="e.g. Same as last year’s bill; no new work for the office" style="width:100%"></textarea>`;
function fhImpRead(){const impact=(document.querySelector('input[name=fhImp]:checked')||{}).value,note=$('fhImpNote').value.trim();
  if(!impact){toast('Pick whether there was an impact.');return null}if(!note){toast('Write a quick note.');$('fhImpNote').focus();return null}return {impact,note}}
// Needs attention → Remove: back to the Inbox to route again, or to Answered with the office's own answer. When other
// sections have the bill too, the window says what happens to them before anything is saved.
function fhDropDlg(id,rid){
  const c=(FH.cards||[]).find(x=>x.id===id),r=reqsOf(id).find(x=>x.id===rid);if(!c||!r)return;
  const num=shortNum(c.num);
  const others=reqsOf(id).filter(x=>x.id!==rid&&x.status!=='rerouted'&&!officeAns(x)),ans=others.filter(x=>x.answered_at).length,open=others.filter(x=>!x.answered_at||x.status==='wrong');
  const names=l=>[...new Set(l.map(x=>divName(x.division)))].map(n=>`<b>${esc(n)}</b>`).join(', ');
  fhOpenDlg(`<h2>Where should ${esc(num)} go?</h2><p class="small serif">${esc(c.title)}</p>
   <fieldset class="fh-remind fh-where"><legend class="sr">Where it goes</legend>
    <label class="check"><input type="radio" name="fhTo" value="inbox" checked><span><b>Back to the Inbox</b>, to route it again.${others.length?` It’s taken back from ${names(others)} too: their email links stop working${ans?`, and ${plural(ans,'answer')} already in ${ans===1?'is':'are'} cleared`:''}.`:''}</span></label>
    <label class="check"><input type="radio" name="fhTo" value="answered"><span><b>To Answered</b>, with the office’s own answer.${open.length?` It stays open until ${names(open)} ${open.length===1?'is':'are'} settled too.`:''}</span></label></fieldset>
   <div id="fhDropAns" hidden>${fhImpFields()}</div>
   <p><button class="btn primary" id="fhDropGo">Put in the Inbox</button></p>`);
  const to=()=>(document.querySelector('input[name=fhTo]:checked')||{}).value;
  document.querySelectorAll('input[name=fhTo]').forEach(x=>x.onchange=()=>{const a=to()==='answered';$('fhDropAns').hidden=!a;$('fhDropGo').textContent=a?'Put in Answered':'Put in the Inbox'});
  $('fhDropGo').onclick=async()=>{const a=to()==='answered'?fhImpRead():{};if(!a)return;$('fhDropGo').disabled=true;$('fhDlg').close();
    if(a.impact){const j=await fhAct('hive/drop',{id,req:rid,to:'answered',...a});if(j)toast(j.status==='answered'?`${num} is in Answered`:`Saved. ${num} moves to Answered once the other sections are settled.`)}
    else await fhAct(others.length?'hive/pullback':'hive/drop',others.length?{id}:{id,req:rid},`${num} is back in the Inbox`)};
}
// Move between Inbox cards (never past either end).
function fhGo(d){const n=Math.max(0,Math.min(FHI+d,FHN-1));if(n!==FHI){FHI=n;route(true)}}
// Queue the card on screen for its divisions, or leave it out. Only the bill's id (and the divisions) go to the server,
// which works out the assessment, title and PDF itself. One at a time: the buttons and keys wait until it's saved.
async function fhCardAct(kind){
  const x=FHCUR;if(!x||FHBUSY||!fhAll())return;
  const key=cardId(x.b),id=x.fins&&(x.b._fins||x.fins.id===key)?x.fins.id:key,sel=fhSel(key,x.ai,x.b),divs=sel.divs.slice();
  if(kind==='queue'&&!divs.length){toast('Pick at least one division first.');return}
  FHBUSY=true;app.querySelectorAll('#fhQueue,#fhOut').forEach(b=>b.disabled=true);
  try{
    const r=kind==='queue'?await fhAct('hive/route',{id,divisions:divs,words:((x.ai.route||{}).words||[]).filter(w=>w.where==='text').map(w=>w.k)},`${shortNum(x.b.num)} queued for ${divs.map(divName).join(', ')}`)
      :await fhAct('hive/clear',{id,out:true},`${shortNum(x.b.num)} left out of the fiscal note process`);
    if(r){delete FHSELS[key];FHCOOL=Date.now()+700}
  }finally{FHBUSY=false;if(location.hash.startsWith('#hive'))route(true)}
}
// keyboard shortcuts on the inbox card
document.addEventListener('keydown',e=>{
  if(!location.hash.startsWith('#hive')||FHVIEW!=='inbox'||document.querySelector('dialog[open]')||(typeof TS!=='undefined'&&TS))return;
  if(['INPUT','TEXTAREA','SELECT'].includes((e.target.tagName||''))||e.metaKey||e.ctrlKey||e.altKey)return;
  const click=id=>{const el=$(id);if(el&&!el.disabled){e.preventDefault();el.click()}};
  // Enter on a focused button or link does that button's own job, not Queue; a held-down key only counts once.
  if(e.key==='Enter'&&['BUTTON','A','SUMMARY'].includes(e.target.tagName||''))return;
  if(e.repeat){if(['Enter','l','L'].includes(e.key))e.preventDefault();return}
  if(e.key==='Enter'||e.key==='l'||e.key==='L'){if(FHBUSY||Date.now()<FHCOOL){e.preventDefault();return}click(e.key==='Enter'?'fhQueue':'fhOut')}
  else if(e.key==='ArrowRight'){e.preventDefault();fhGo(1)}else if(e.key==='ArrowLeft'){e.preventDefault();fhGo(-1)}
});
// ---------- sending the queue: leaving the dashboard, closing the page, or 10 idle minutes
['click','keydown','pointermove','scroll'].forEach(ev=>document.addEventListener(ev,()=>{if(!location.hash.startsWith('#hive'))return;fhLastAct=Date.now();if(canHive()&&Date.now()-fhPingAt>60e3){fhPingAt=Date.now();api('hive/ping',{}).catch(()=>{})}},{passive:true}));
setInterval(()=>{if(FH&&ME&&queued().length&&Date.now()-fhLastAct>FH_IDLE_MS){fhLastAct=Date.now();fhAct('hive/flush',{}).then(r=>{if(r&&r.sent)toast(`You were away for 10 minutes, so your queued requests were emailed (${plural(r.sent,'email')}).`)})}},30e3);
let fhWasOn=location.hash.startsWith('#hive');
window.addEventListener('hashchange',()=>{const onNow=location.hash.startsWith('#hive');if(fhWasOn&&!onNow&&FH&&ME&&queued().length){fhAct('hive/flush',{}).then(r=>{if(r&&r.sent)toast(`Hive: sent ${plural(r.sent,'email')}`)})}fhWasOn=onNow});
window.addEventListener('pagehide',()=>{if(FH&&ME&&queued().length&&location.hash.startsWith('#hive'))navigator.sendBeacon('/api/hive/flush',new Blob(['{}'],{type:'application/json'}))});

// ---------- Answered → Download .csv: every division response, one row each, for a chosen time range.
const fhMT=iso=>{if(!iso)return '';const d=new Date(iso);if(isNaN(d))return '';const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit',hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(d).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ${p.dayPeriod}`};
const fhMTday=d=>fhMT(d.toISOString()).slice(0,10);
function fhCsvDlg(){
  let dlg=$('fhCsvDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='fhCsvDlg';document.body.appendChild(dlg)}
  const today=fhMTday(new Date());
  dlg.innerHTML=`<form method="dialog" style="min-width:min(420px,100%)"><h2 style="margin-top:0">${ic('download')}Download answered fiscal notes</h2>
   <p class="desc">One row per division response, with every FiNS-form answer. The download is recorded in the Hive’s audit log.</p>
   <fieldset style="border:0;padding:0;margin:0"><legend class="flabel">How far back</legend>
    ${[['24h','Last 24 hours'],['7d','Last 7 days'],['session',`This session (${esc(sessName(UI.session))})`],['custom','Custom dates']].map(([k,l],i)=>`<label class="check"><input type="radio" name="fhCsvR" value="${k}" ${i===1?'checked':''}><span>${l}</span></label>`).join('')}
    <div class="filters" id="fhCsvDates" hidden style="margin:6px 0 0 26px"><div class="field"><label for="fhCsvFrom">Start</label><input type="date" id="fhCsvFrom" value="${today}"></div><div class="field"><label for="fhCsvTo">End</label><input type="date" id="fhCsvTo" value="${today}"></div></div></fieldset>
   <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn primary" id="fhCsvGo">Download Excel file</button><button type="button" class="btn" id="fhCsvX">Cancel</button></div></form>`;
  const R=()=>(dlg.querySelector('input[name=fhCsvR]:checked')||{}).value;
  dlg.querySelectorAll('input[name=fhCsvR]').forEach(r=>r.onchange=()=>{$('fhCsvDates').hidden=R()!=='custom'});
  $('fhCsvX').onclick=()=>dlg.close();
  $('fhCsvGo').onclick=async()=>{
    const range=R(),from=$('fhCsvFrom').value,to=$('fhCsvTo').value;
    if(range==='custom'&&(!from||!to||from>to)){toast('Pick a start date on or before the end date.');return}
    try{
      const j=await api('hive/responses',{session:UI.session,range,from,to});
      let rows=j.rows||[];
      if(range==='custom')rows=rows.filter(r=>{const d=fhMTday(new Date(r.answered_at));return d>=from&&d<=to});
      const now=new Date();
      const f=range==='custom'?from:range==='24h'?fhMTday(new Date(now-864e5)):range==='7d'?fhMTday(new Date(now-7*864e5)):(rows.length?fhMTday(new Date(rows[0].answered_at)):((CONFIG.sessions||{})[UI.session]||{}).start||today);
      const t=range==='custom'?to:today;
      fhDownloadCsv(rows,`Hive responses ${f} to ${t}.xlsx`);dlg.close();toast(`Downloaded ${plural(rows.length,'response')}`);
    }catch(e){toast(e.message)}};
  dlg.showModal();
}
function fhDownloadCsv(rows,name){
  const q=v=>v;
  const yn=v=>v==='yes'||v===true?'Yes':v==='no'||v===false?'No':'';
  const BURD={'high-dec':'High decrease','med-dec':'Medium decrease','low-dec':'Low decrease',none:'No impact','low-inc':'Low increase','med-inc':'Medium increase','high-inc':'High increase'};
  const money0=v=>v===''||v==null?'':Math.round(+v||0);
  const head=['Bill number','Version','Short title','Sponsor','Division','Who answered','Date sent','Date answered','Response','Changes regulatory burden','Burden level','Regulatory impact explanation',
    'State fiscal impact','Positions','Total FTE','Other expenses','Ongoing total','One-time total','Personnel estimate ongoing','Personnel estimate one-time','Code sections','Fiscal impact explanation',
    'Comments','Reminders sent','Entered in FiNS','Reviewed by Finance'];
  const lines=[];
  for(const r of rows){
    const a=r.answer||{},F=a.form||{},any=F.any||a.any||{},b=BYKEY[`${UI.session}/${r.num}`];
    // Newer answers have a State Fiscal Impact section; older ones had State Expenditure.
    const st=a.state||F.state||null,exp=F.exp||{};
    const fiscal=st?st.yes==='yes':exp.yes==='yes'||!!(a.fte&&a.fte.yes);
    const resp=r.status==='wrong'?'Wrong section':r.status==='impact'?'Probable impact':'No impact';
    const form=r.status!=='wrong'&&!!(F.any||F.state);
    const comments=r.status==='wrong'?[a.suggest&&a.suggest!=='unknown'?`Should go to ${divName(a.suggest)}`:a.suggest==='unknown'?'Not sure where it should go':'',a.note].filter(Boolean).join('. '):(a.notes||'');
    const est=a.estimate||null;
    const other=((st&&st.other)||[]).map(o=>`${o.desc}: $${Math.round(+o.amt||0).toLocaleString('en-US')} ${o.kind==='one-time'?'one-time':'ongoing'}`).join('; ');
    const done=String(r.fins_done||''),rev=String(r.fin_review||'');
    lines.push([shortNum(r.num),r.version,(b&&b.title)||r.title,(b&&b.sponsor)||r.sponsor,divName(r.division),a.by||'',fhMT(r.sent_at),fhMT(r.answered_at),resp,
      form?yn(any.reg):'',form&&any.reg==='yes'?(BURD[any.burden]||any.burden||''):'',form&&any.reg==='yes'?any.why||'':'',
      r.status==='wrong'?'':fiscal?'Yes':'No',a.fteText||'',a.fte&&a.fte.yes?a.fteTotal:'',other,fiscal?money0(a.on):'',fiscal?money0(a.one):'',est?Math.round(est.on||0):'',est?Math.round(est.one||0):'',
      fiscal?((st&&st.secs)||exp.secs||''):'',fiscal?((st&&st.why)||exp.why||a.covers||''):'',
      comments,r.reminders||0,done?`Yes (${fhMT(done.split('|')[0])}${done.split('|')[1]?', '+pn(done.split('|')[1]):''})`:'No',rev?`Yes (${fhMT(rev.split('|')[0])}${rev.split('|')[1]?', '+pn(rev.split('|')[1]):''})`:fiscal?'No':'']);
  }
  xlsxDownload(name,{head,rows:lines,foot:'Attorney Work Product / Attorney-Client Communication',sheet:'Hive responses'});
}
