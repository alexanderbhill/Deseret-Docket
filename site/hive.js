/* Hive: the fiscal note request dashboard.
   New bills and every new substitute show up as cards. The point of contact (POC) confirms which
   division should weigh in; everything routed in one sitting is emailed together, one email per
   division, when they leave the dashboard, sign out, press Send now, or after 10 idle minutes.
   Divisions answer from the email (No impact / Probable impact / Wrong section) and the answers
   come back here. */
'use strict';
let FH=null, FHVIEW='inbox', FHI=0, FHFILTER='all', FHSEL=null, AIDATA={};
// Sort for the Inbox and the status lists. Oldest first by default (the bill that has waited longest is at the top);
// each browser remembers a different choice.
let FHSORT=lsGet('docket-fh-sort','old');
const FH_SORTS=[['old','Oldest first'],['new','Newest first'],['num','Bill number'],['sug','Suggested order']];
// When an Inbox card started waiting: the FiNS email, or when the Legislature posted this version of the bill.
function inboxSince(x){
  if(x.fins&&!x.b.vers)return (x.fins.meta&&x.fins.meta.received)||x.fins.created_at||'';
  const v=(x.b.vers||[]).find(v=>v[0]===verOf(x.b));const t=(v&&v[1])||(x.b.date?ymd(x.b.date):'');
  const f=x.fins&&((x.fins.meta&&x.fins.meta.received)||x.fins.created_at)||'';
  return f&&(!t||f<t)?f:t;
}
const fhSortSel=()=>`<label class="fh-sort small"><span>Sort</span><select id="fhSort" aria-label="Sort">${FH_SORTS.filter(([k])=>k!=='sug'||FHVIEW==='inbox').map(([k,l])=>`<option value="${k}" ${FHSORT===k?'selected':''}>${l}</option>`).join('')}</select></label>`;
// Status lists (Waiting, Needs attention, Answered, Appropriations): by when the request went out.
function fhSortCards(cards){const t=c=>c.sent_at||c.updated_at||'';const k=FHSORT==='sug'?'old':FHSORT;
  return cards.slice().sort((a,b)=>k==='new'?t(b).localeCompare(t(a)):k==='num'?a.num.localeCompare(b.num):t(a).localeCompare(t(b))||a.num.localeCompare(b.num))}
const FH_IDLE_MS=10*60e3;
let fhLastAct=Date.now(), fhPingAt=0;

// ---------- the assessment shown on each card: the AI's when the data update has one, otherwise automatic
function loadAI(s){if(AIDATA[s]!==undefined)return;AIDATA[s]=null;getJSON(`data/${s}/ai.json`).then(j=>{AIDATA[s]=j||{};if(location.hash.startsWith('#hive'))route(true)}).catch(()=>{AIDATA[s]={}})}
// Words that point to money: what the bill costs or spends, not new duties for the office.
const NEED_RE=/\b(appropriat\w*|grant program|restricted account|special revenue fund|expendable (?:special revenue )?fund|general fund|income tax fund|ongoing (?:funding|appropriation)|one-time (?:funding|appropriation)|fee (?:increase|schedule)|new (?:position|fte)s?|full-time equivalent)\b/gi;
function autoAssess(b){
  const ai=(AIDATA[b.session]||{})[b.num];
  const r=autoAssess0(b,ai);r.fins=finsSuggest(b,r.need);return r;
}
function autoAssess0(b,ai){
  if(ai&&(!ai.ver||ai.ver===b.version)) return {divs:(ai.divs||b.sug||[]).filter(divById),need:ai.need||'unsure',why:ai.why||'',sum:ai.sum||b.description||'',conf:ai.conf||70,src:'ai'};
  const divs=(b.sug||[]).filter(divById).slice(0,3);
  const c=fnCost(b);
  if(b.fn&&c&&(c.on>0||c.one>0)) return {divs,need:'likely',why:`The Legislature’s fiscal note shows a cost of ${money(Math.max(0,c.on)+Math.max(0,c.one))} to state funds`,sum:b.description||'',conf:85,src:'auto'};
  const text=[b.title,b.description,...((TEXT[b.session]||{})[b.num]||[]).filter(p=>p[0]==='Highlighted provisions').map(p=>p[1].replace(/[\u0001\u0002]/g,''))].join(' ');
  const hits=[...new Set((text.match(NEED_RE)||[]).map(x=>x.toLowerCase().replace(/\s+/g,' ')))];
  if(b.fn&&b.fn.none) return {divs,need:'unlikely',why:'The Legislature’s fiscal note found no direct cost to the state',sum:b.description||'',conf:70,src:'auto'};
  if(hits.length>=2) return {divs,need:'likely',why:`The bill text mentions ${hits.slice(0,3).map(h=>`“${h}”`).join(', ')}`,sum:b.description||'',conf:Math.min(75,50+hits.length*8),src:'auto'};
  if(hits.length===1) return {divs,need:'unsure',why:`The bill text mentions “${hits[0]}”`,sum:b.description||'',conf:45,src:'auto'};
  return {divs,need:'unlikely',why:'Nothing in the title, summary, or fiscal note points to a cost',sum:b.description||'',conf:40,src:'auto'};
}
// Suggested answers for the division's FiNS-style form: the Code sections the bill amends, a burden estimate from the
// words in the bill, a draft explanation, and whether it mentions new positions. Stored on the card when it's routed.
const BURDEN_UP=/\b(licens(?:e|ing|ure)|permit|registration|certif(?:y|ication)|fee|penalt(?:y|ies)|civil fine|shall (?:submit|maintain|disclose|notify|file|report)|inspection)\b/gi;
const BURDEN_DOWN=/\b(repeal(?:s|ed)?|exempt(?:s|ion)?|no longer (?:required|requires)|eliminat(?:es|ing) (?:the )?requirement|removes? (?:the )?requirement|reduc(?:es|ing) (?:the )?fee)\b/gi;
function finsSuggest(b,need){
  const hp=((TEXT[b.session]||{})[b.num]||[]).filter(p=>p[0]==='Highlighted provisions').map(p=>p[1].replace(/[\u0001\u0002]/g,'')).join(' ');
  const text=[b.title,b.description,hp].join(' ');
  const up=[...new Set((text.match(BURDEN_UP)||[]).map(x=>x.toLowerCase()))],down=[...new Set((text.match(BURDEN_DOWN)||[]).map(x=>x.toLowerCase()))];
  const burden=up.length>down.length?(up.length>=4?'med-inc':'low-inc'):down.length>up.length?(down.length>=3?'med-dec':'low-dec'):'none';
  const sum=(b.description||'').replace(/^This bill:?\s*/i,'');
  return {secs:(b.secs||[]).slice(0,40),burden,burdenWhy:burden==='none'?'':`The bill ${up.length>down.length?'adds':'removes'} requirements for businesses or individuals (${(up.length>down.length?up:down).slice(0,4).join(', ')}).`,
    expWhy:sum?`The Office of the Attorney General would need resources to carry out this bill, which ${sum.slice(0,500)}`:'',revWhy:'',fte:/\b(new (?:position|fte)s?|full-time equivalent|additional (?:attorney|investigator|staff))\b/i.test(text),impact:need==='likely'?'yes':''};
}
// The bill version's own PDF on le.utah.gov (attached to the division's first email).
function billPdf(b){
  const v=(b.docs||[]).find(d=>d[0]===b.version)||(b.docs||[]).slice(-1)[0];
  const x=((v&&v[1])||[]).map(d=>d[2]).find(u=>/^https:\/\/le\.utah\.gov\/Session\/\d{4}\/bills\/[a-z]+\/[A-Z0-9]+\.(xml|pdf)$/i.test(u||''));
  return x?x.replace(/\.xml$/i,'.pdf'):`https://le.utah.gov/Session/${String(b.session).slice(0,4)}/bills/introduced/${b.num}.pdf`;
}
const NEED_LABEL={likely:'Likely impact',unlikely:'Probably none',unsure:'Not sure'};
const NEED_CLS={likely:'warn',unlikely:'muted',unsure:'ink'};

// ---------- cards: one per bill version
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
    const fc=fins.get(cardId(b));if(fc)fins.delete(fc.id);
    return {b,ai:autoAssess(b),prev,fins:fc||null};
  });
  // FiNS emails for bills the data update hasn't brought in yet
  const early=[...fins.values()].filter(c=>c.session===S).map(c=>{const b=finsBill(c);return {b,ai:{divs:[],need:'unsure',why:'Arrived by FiNS email before the Legislature data update; the bill’s summary and suggested divisions show up after the next update',sum:'',conf:0,src:'auto',fins:finsSuggest(b,'unsure')},prev:null,fins:c}});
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
const reqsOf=id=>(FH.requests||[]).filter(r=>r.card_id===id);
const cardTotal=id=>reqsOf(id).filter(r=>r.status==='impact').reduce((s,r)=>s+(+r.answer.amount||0),0);
const queued=()=>(FH.requests||[]).filter(r=>r.status==='queued'&&r.poc===ME.user);

async function fhLoad(force){
  const S=UI.session;
  if(FH&&FH.session===S&&!force) return;
  try{const j=await api('hive/state?session='+encodeURIComponent(S));FH={...j,session:S};FH_CUSTOM=(j.customDivs||[]).map(d=>({...d,dept:'custom'}));}catch(e){FH={error:e.message,session:S}}
  if(location.hash.startsWith('#hive'))route(true);
}
async function fhAct(path,body,msg){try{const r=await api(path,body);if(msg)toast(msg);await fhLoad(true);return r}catch(e){toast(e.message);return null}}

// ---------- who sees what: "all", or the panels an admin turned on for interns (look, don't touch)
const fhPanels=()=>FH&&FH.panels?FH.panels:(ME&&ME.hivePanels)||[];
const fhAll=()=>fhPanels()==='all';
const fhSee=p=>fhAll()||(Array.isArray(fhPanels())&&fhPanels().includes(p));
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
  const approp=cards.filter(c=>cardTotal(c.id)>FH.threshold);
  const qDivs=new Set(q.map(r=>r.division)).size, qBills=new Set(q.map(r=>r.card_id)).size;
  const views=[['inbox','Inbox',inbox.length,'inbox'],['waiting','Waiting',waiting.length,'status'],['attention','Needs attention',attention.length,'status'],['answered','Answered',answered.length,'status'],['approp','Appropriations',approp.length,'approp'],['board','Leaderboard','','board'],['settings','Settings','','admin']].filter(v=>v[3]==='admin'?fhAll():fhSee(v[3]));
  if(!views.some(v=>v[0]===FHVIEW)&&views.length) FHVIEW=views[0][0];
  let body='';
  if(FHVIEW==='inbox') body=fhInbox(inbox);
  else if(FHVIEW==='waiting') body=fhList(waiting,`Sent and waiting for answers. Divisions that haven’t answered get a reminder every 24 hours (up to ${FH.maxAuto||7}); press <b>Remind</b> to send one now. Each division’s director is copied.`);
  else if(FHVIEW==='attention') body=fhAttention(attention);
  else if(FHVIEW==='answered') body=fhList(answered,`Every division asked has answered.${fhSee('status')?` <button type="button" class="btn sm" id="fhCsv">${ic('download')}Download .csv</button>`:''}`);
  else if(FHVIEW==='approp') body=fhList(approp,`Bills whose estimated impact adds up to more than ${money(FH.threshold)}. These have to go through the Appropriations committee.`);
  else if(FHVIEW==='board') body=fhBoard();
  else body=fhSettings();
  return shell('hive',`
   <div class="card fh-head"><div class="fh-title"><div><h2>Hive</h2><p class="desc">Route each new bill and substitute to the divisions that should estimate its impact. Divisions answer by email; their answers land here.</p>${fhAll()?'':'<p class="small rev-banner">You can look at the parts of the Hive an admin turned on for interns. Only the Executive Team and the point of contact can route or remind.</p>'}${walkBtn('hive')}</div>${fhSee('accuracy')?fhAccuracy():''}</div>
    ${q.length?`<div class="fh-queue" role="status"><b>${plural(qBills,'bill')} queued for ${plural(qDivs,'division')}.</b> <span>One email per division goes out when you leave the Hive, sign out, or after 10 idle minutes.</span><button class="btn sm primary" id="fhSend">Send now</button></div>`:''}
    ${FH.mailReady||!fhAll()?'':`<div class="fh-note">Email isn’t connected yet, so messages are saved to the <a href="#hive" data-fhview="settings">Outbox</a> instead of being sent. Everything else works, including the answer links.</div>`}
    <nav class="fh-tabs" aria-label="Hive views">${views.map(([k,l,n])=>`<button type="button" data-fhview="${k}" class="${FHVIEW===k?'on':''}" aria-pressed="${FHVIEW===k}">${l}${n!==''?` <span class="n">${n}</span>`:''}</button>`).join('')}</nav></div>
   ${body}`);
}
function fhAccuracy(){
  const routed=(FH.cards||[]).filter(c=>c.status!=='cleared'&&c.status!=='new'&&c.ai&&(c.ai.divs||[]).length);
  if(!routed.length) return `<div class="acc"><div class="acc-l">Suggestion accuracy</div><div class="small muted">Shows up once bills have been routed.</div></div>`;
  const miss=c=>!c.kept_ai||reqsOf(c.id).some(r=>r.status==='wrong'||r.status==='rerouted');
  const hits=routed.filter(c=>!miss(c)).length, pct=Math.round(hits/routed.length*100);
  return `<div class="acc" title="A bill counts as a miss if the POC changed the suggested divisions before sending, or a division answered “wrong section.”"><div class="acc-l">Suggestion accuracy</div><div class="acc-n">${pct}%</div><div class="bar acc-bar" style="--c:${pct>=80?'var(--green)':pct>=60?'var(--steel)':'var(--maroon)'}"><i style="width:${pct}%"></i></div><div class="small muted">${hits} of ${routed.length} sent to the right place the first time · <button class="linkbtn small" data-fhmiss>see misses</button></div></div>`;
}
// Every unit the Hive can send to: the office's divisions (Executive included) plus custom ones.
// Hive routing has a single Executive entry (ex-executive, "Executive", no title); the other Executive sections are
// titles on people's accounts, not places to send requests. Interns never get requests.
const fhDivs=()=>[...CONFIG.divisions.filter(d=>d.dept!=='executive'||d.id==='ex-executive'),...FH_CUSTOM];
const fhGroups=()=>[...CONFIG.departments,...(FH_CUSTOM.length?[{id:'custom',name:'Custom'}]:[])];
function fhOpts(skip,cur){return fhGroups().map(d=>`<optgroup label="${esc(d.name)}">${fhDivs().filter(x=>x.dept===d.id&&!(skip||[]).includes(x.id)).map(x=>`<option value="${x.id}" ${cur===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}
function divChips(sel,ai){
  const opts=fhOpts(sel);
  return `<div class="fh-divs">${sel.map(d=>`<span class="chip fh-chip" data-full="${esc((c=>c.send.length?`To: ${c.send.map(x=>x.n||x.e).join(', ')}${c.cc.length?' · CC: '+c.cc.map(x=>x.n||x.e).join(', '):''}`:'No contacts yet: add them under Settings')(fhContact(d)))}"><span class="dot" style="--c:${msColor('divisions',d)}"></span>${esc(divName(d))}${(ai.divs||[]).includes(d)?' <span class="tiny muted">suggested</span>':''}<button type="button" data-fhrm="${esc(d)}" aria-label="Remove ${esc(divName(d))}">×</button></span>`).join('')||'<span class="small muted">No division chosen yet.</span>'}
   <select id="fhAdd" aria-label="Add a division"><option value="">+ Add a division</option>${opts}</select></div>`;
}
function fhInbox(list){
  const filt=fhSortSel()+`<div class="seg" role="group" aria-label="Show">${[['all','All new'],['fins','From FiNS'],['leg','From Legislature'],['likely','Likely impact'],['subs','New substitutes'],['office','Office list']].map(([k,l])=>`<button type="button" data-fhf="${k}" class="${FHFILTER===k?'on':''}" aria-pressed="${FHFILTER===k}">${l}</button>`).join('')}</div>`;
  if(!list.length) return `<div class="card"><div class="fh-bar">${filt}</div><p class="empty">Nothing new to route. New bills and substitutes appear here after each data update.</p></div>`;
  FHI=Math.max(0,Math.min(FHI,list.length-1));
  const {b,ai,prev,fins}=list[FHI];const fm=fins?fins.meta||{}:null;
  if(!FHSEL||FHSEL.id!==cardId(b)) FHSEL={id:cardId(b),divs:ai.divs.slice()};
  const pr=prev?reqsOf(prev.id):[];
  return `<div class="card"><div class="fh-bar">${filt}<span class="small muted">${FHI+1} of ${list.length} · keys: <kbd>Enter</kbd> queue · <kbd>N</kbd> no request · <kbd>→</kbd> skip · <kbd>←</kbd> back</span></div>
   <div class="fh-stack"><div class="fh-ghost g2"></div><div class="fh-ghost g1"></div>
   <article class="fh-card" aria-labelledby="fhT">
    <div class="fh-top"><a class="billnum" href="${billHref(b)}">${esc(shortNum(b.num))}</a><span class="pill ink">${esc(verOf(b))}</span>${fins?`<span class="pill solid" title="${esc(((fins.meta||{}).emails||[]).map(e=>e.kind==='input'?'Input for Fiscal Note':'Fiscal Note is Now Public').join(' + ')||'The Legislature’s fiscal note system emailed the office about this bill')}">From FiNS email${((fins.meta||{}).emails||[]).length>1?` (${((fins.meta||{}).emails||[]).length})`:''}</span>`:''}${prev?`<span class="pill warn">New substitute: needs a fresh look</span>`:''}${onOffice(b)?'<span class="pill muted">Office list</span>':''}<span class="grow"></span><span class="small muted">${(()=>{const t=inboxSince(list[FHI]);const d=t&&new Date(t.length<=10?t+'T12:00':t);return d&&!isNaN(d)?`Waiting since ${esc(fmtMD(d))} · `:''})()}${esc(b.sponsor.replace(/^(Rep|Sen)\.\s*/,''))}</span></div>
    <div class="fh-body"><h3 id="fhT">${esc(b.title)}</h3>
    <p class="serif">${esc(ai.sum||b.description||'No summary yet.')}</p>
    ${fm?`<div class="fh-prev small"><b>FiNS email</b>${fm.received?` · ${fmtLong(new Date(fm.received))}`:''}${fm.sponsor?` · Sponsor: ${esc(fm.sponsor)}`:''}${fm.analyst?` · Analyst: ${esc(fm.analyst)}`:''}${fm.attorney?` · Drafting attorney: ${esc(fm.attorney)}`:''} · <a href="${esc(fm.url||'#')}" target="_blank" rel="noopener">Bill on le.utah.gov</a></div>`:''}
    <div class="fh-ai ${ai.need}"><div><span class="pill ${NEED_CLS[ai.need]}">${NEED_LABEL[ai.need]}</span> <b>${ai.src==='ai'?'AI assessment':'Automatic assessment'}</b> <span class="tiny muted">${ai.conf}% confident</span></div><div class="small">${esc(ai.why)}.</div></div>
    ${prev?`<div class="fh-prev small"><b>Earlier version (${esc(prev.version)}):</b> ${pr.length?pr.map(r=>`${esc(divName(r.division))}: ${fhAnswerText(r)}`).join(' · '):esc(prev.status==='cleared'?'No request was needed.':'Not answered yet.')}</div>`:''}
    <span class="flabel" style="margin-top:14px">Send to</span>${divChips(FHSEL.divs,ai)}</div>
    <div class="fh-actions"><button class="btn" data-fhgo="-1" ${FHI?'':'disabled'}>← Back</button><span class="grow"></span><button class="btn" data-fhgo="1">Skip →</button>${fhAll()?`<button class="btn" id="fhClear">No request needed</button><button class="btn primary" id="fhQueue" ${FHSEL.divs.length?'':'disabled'}>Queue for ${plural(FHSEL.divs.length,'division')}</button>`:''}</div>
   </article></div></div>`;
}
const BURDEN_LABEL={'high-dec':'↓↓↓ High Decrease','med-dec':'↓↓ Medium Decrease','low-dec':'↓ Low Decrease',none:'— No Impact','low-inc':'↑ Low Increase','med-inc':'↑↑ Medium Increase','high-inc':'↑↑↑ High Increase'};
function fhAnswerText(r){
  const a=r.answer||{};const x=[];
  if(a.any&&a.any.reg==='yes'&&a.any.burden)x.push(`burden ${esc(BURDEN_LABEL[a.any.burden]||a.any.burden)}`);
  if(a.fte&&a.fte.yes)x.push(`${plural(a.fte.list.length,'FTE')}`);
  const extra=x.length?` · ${x.join(' · ')}`:'';
  if(r.status==='impact') return a.on!=null?`<b>${money(+a.on||0)}</b> ongoing · <b>${money(+a.one||0)}</b> one-time${extra}${a.covers?` · ${esc(a.covers.slice(0,120))}`:''}`:`<b>${money(+a.amount)}</b> ${esc(a.kind||'')}${a.covers?` · ${esc(a.covers.slice(0,120))}`:''}`;
  if(r.status==='no_impact'&&extra) return `no fiscal impact${extra}`;
  return {queued:'queued',pending:`waiting since ${r.sent_at?fmtMD(new Date(r.sent_at)):'—'}`,no_impact:'no impact',wrong:`wrong section${r.answer.suggest?` → ${esc(r.answer.suggest==='unknown'?'not sure':divName(r.answer.suggest))}`:''}`,rerouted:'sent elsewhere',nocontact:'<span style="color:var(--maroon)">no contact</span>'}[r.status]||esc(r.status);
}
function fhList(cards,desc){
  const rows=fhSortCards(cards);
  return `<div class="card"><div class="fh-bar">${fhSortSel()}</div><p class="desc">${desc}</p>${rows.length?`<div class="fh-rows">${rows.map(c=>{const rs=reqsOf(c.id).filter(r=>r.status!=='rerouted');const tot=cardTotal(c.id);const last=rs.map(r=>r.last_reminded_at).filter(Boolean).sort().pop();const b=BYKEY[`${c.session}/${c.num}`];
    return `<div class="fh-row"><div><a class="billnum" href="${b?billHref(b):'#'}">${esc(shortNum(c.num))}</a> <span class="pill ink">${esc(c.version)}</span><div class="serif">${esc(c.title)}</div><div class="tiny muted">Routed by ${esc(c.poc===ME.user?'you':c.poc)}${c.sent_at?' · sent '+fmtLong(new Date(c.sent_at)):''}</div></div>
     <div class="fh-reqs">${rs.map(r=>`<div><span class="dot" style="--c:${msColor('divisions',r.division)}"></span> ${esc(divName(r.division))}: ${fhAnswerText(r)}</div>`).join('')}${tot?`<div class="fh-total ${tot>FH.threshold?'over':''}">Total ${money(tot)}${tot>FH.threshold?' · needs Appropriations':''}</div>`:''}</div>
     <div class="fh-rbtns">${rs.some(r=>r.status==='pending')&&fhAll()?`<button class="btn sm primary fh-bell" data-fhbell="${esc(c.id)}" title="Email a reminder now to every division that hasn’t answered${last?`; last reminder ${fmtLong(new Date(last))}`:''}" aria-label="Send a reminder for ${esc(shortNum(c.num))}">🔔 Remind</button>`:''}${last?`<span class="tiny muted">${esc(fhLastRem(rs))}</span>`:''}${c.status==='answered'&&fhAll()?`<label class="check tiny" style="margin:0"><input type="checkbox" data-fhfins="${esc(c.id)}" ${c.fins_done?'checked':''}><span>Entered in FiNS</span></label>`:c.fins_done?'<span class="pill pass tiny">Entered in FiNS</span>':''}${fhSee('log')?`<button class="btn sm" data-fhlog="${esc(c.id)}">History</button>`:''}</div></div>`}).join('')}</div>`:'<p class="empty">Nothing here.</p>'}</div>`;
}
// "Reminded Dec 4 by Jane Doe" / "Automatic reminder Dec 4"
function fhLastRem(rs){const r=rs.filter(x=>x.last_reminded_at).sort((a,b)=>b.last_reminded_at.localeCompare(a.last_reminded_at))[0];if(!r)return '';
  return r.last_reminder_kind==='auto'||(!r.last_reminder_kind&&r.last_reminder_by==='system')?`Automatic reminder ${fmtMD(new Date(r.last_reminded_at))}`:`Reminded ${fmtMD(new Date(r.last_reminded_at))}${r.last_reminder_by?' by '+pn(r.last_reminder_by):''}${r.last_reminder_kind==='manual-add'?' (extra)':''}`}
function fhAttention(cards){
  if(!cards.length) return `<div class="card"><p class="empty">Nothing needs attention.</p></div>`;
  return `<div class="card"><div class="fh-bar">${fhSortSel()}</div><p class="desc">A division said a bill was sent to the wrong place, or there’s nobody to email for a division. Confirm where it should go and send it on.</p><div class="fh-rows">${fhSortCards(cards).map(c=>{const rs=reqsOf(c.id).filter(r=>r.status==='wrong'||r.status==='nocontact');
    return rs.map(r=>{const sug=r.answer&&r.answer.suggest&&r.answer.suggest!=='unknown'?r.answer.suggest:'';
     return `<div class="fh-row attn"><div><b>${esc(shortNum(c.num))}</b> <span class="pill ink">${esc(c.version)}</span><div class="serif">${esc(c.title)}</div></div>
      <div>${r.status==='wrong'?`<div><b>${esc(divName(r.division))}</b> says it was sent to the wrong place${sug?` and should go to <b>${esc(divName(sug))}</b>`:''}.</div>${r.answer.note?`<div class="small">“${esc(r.answer.note)}”${r.answer.by?` (${esc(r.answer.by)})`:''}</div>`:''}`:`<div><b>${esc(divName(r.division))}</b> has nobody to email. <button class="linkbtn" data-fhview="settings">Add a contact</button>, then resend.</div>`}</div>
      ${fhAll()?`<div class="fh-rbtns"><select data-fhto="${esc(r.id)}" aria-label="Send to">${fhOpts([],sug||r.division)}</select><button class="btn sm primary" data-fhreroute="${esc(c.id)}|${esc(r.id)}">Send</button></div>`:'<div></div>'}</div>`}).join('')}).join('')}</div></div>`;
}
function median(a){if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y);const m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}
function fhBoard(){
  const by={};
  for(const r of FH.stats||[]){if(!r.sent_at)continue;const x=by[r.division]=by[r.division]||{h:[],n:0,ans:0,fast:0,wk:[]};x.n++;
    if(r.answered_at&&['no_impact','impact','wrong'].includes(r.status)){const h=(new Date(r.answered_at)-new Date(r.sent_at))/36e5;x.h.push(h);x.ans++;if(h<=24)x.fast++;if(Date.now()-new Date(r.answered_at)<7*864e5)x.wk.push(h)}}
  const rows=Object.entries(by).filter(([,x])=>x.ans).map(([d,x])=>({d,med:median(x.h),pct:Math.round(x.fast/x.n*100),ans:x.ans,n:x.n,wk:median(x.wk)})).sort((a,b)=>a.med-b.med);
  const hrs=h=>h<1?`${Math.max(1,Math.round(h*60))} min`:h<48?`${h.toFixed(h<10?1:0)} hrs`:`${(h/24).toFixed(1)} days`;
  const weekly=rows.filter(r=>r.wk!=null).sort((a,b)=>a.wk-b.wk)[0];
  const medals=['🥇','🥈','🥉'];
  // Department totals, so sections in the same department can cheer each other on.
  const dep={};for(const r of rows){const d=(divById(r.d)||{}).dept;if(!d)continue;(dep[d]=dep[d]||[]).push(r.med)}
  return `<div class="grid2" style="align-items:start"><div class="card"><h2>Fastest responders</h2><p class="desc">Ranked by typical (median) time from email to answer. Only the top of the board is shown.</p>
   ${weekly?`<div class="fh-weekly">🏆 <b>This week’s winner:</b> ${esc(divName(weekly.d))}, typically answering in ${hrs(weekly.wk)}</div>`:''}
   ${rows.length?`<ol class="fh-board">${rows.slice(0,8).map((r,i)=>`<li><span class="rk">${medals[i]||i+1}</span><span><b>${esc(divName(r.d))}</b><span class="tiny muted"> ${esc(deptName((divById(r.d)||{}).dept))}</span><div class="badges">${r.pct>=80?'<span class="bdg">Same-Day Swarm</span>':''}${r.ans>=10?'<span class="bdg">Busy Bee</span>':''}${r.med<2?'<span class="bdg">Lightning</span>':''}</div></span><span class="v">${hrs(r.med)}<span class="tiny muted">${r.pct}% within a day</span></span></li>`).join('')}</ol>`:'<p class="empty">The board fills in as divisions answer.</p>'}
   ${rows.length>8?`<p class="small muted">Everyone else: every answer moves you up. Keep it buzzing!</p>`:''}</div>
   <div class="card"><h2>By department</h2><p class="desc">Typical response time across each department’s divisions.</p>
   ${Object.keys(dep).length?Object.entries(dep).map(([d,l])=>({d,m:median(l)})).sort((a,b)=>a.m-b.m).map((x,i,a)=>`<div class="fh-dep"><span><b>${esc(deptName(x.d))}</b></span><div class="bar" style="--c:${deptColor(x.d)}"><i style="width:${Math.max(6,100-(x.m/Math.max(...a.map(y=>y.m))*85)).toFixed(0)}%"></i></div><span class="small">${hrs(x.m)}</span></div>`).join(''):'<p class="empty">No answers yet.</p>'}</div></div>`;
}
// ---------- staff list upload: a spreadsheet of staff emails and what each person covers
let FHSTAFF=null;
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
function fhStaffParse(rows){
  if(!rows.length)return {err:'That file is empty.'};
  const hdr=rows[0].map(x=>x.toLowerCase());const hasHdr=hdr.some(h=>/mail|name|cover|division|section|area|topic/.test(h));
  const body=hasHdr?rows.slice(1):rows;
  const col=re=>hdr.findIndex(h=>re.test(h));
  let ec=hasHdr?col(/mail/):-1;if(ec<0)ec=(body[0]||[]).findIndex(x=>/@/.test(x));
  if(ec<0)return {err:'No email column found. Include a column of email addresses.'};
  let nc=hasHdr?col(/name/):-1;let cc=hasHdr?col(/cover|division|section|area|topic|practice|responsib/):-1;const rc=hasHdr?col(/^role$|send|cc|copy/):-1;
  if(cc<0)cc=(body[0]||[]).findIndex((x,i)=>i!==ec&&i!==nc&&x);
  const people=body.map(r=>({email:(r[ec]||'').trim(),name:nc>=0?r[nc]||'':'',cover:cc>=0?r[cc]||'':'',role:rc>=0&&/cc|copy/i.test(r[rc])?'cc':'send'})).filter(p=>/@/.test(p.email)).map(p=>({...p,divs:fhMatchDivs(p.cover)}));
  return {people};
}
function fhStaffCard(){
  const P=FHSTAFF&&FHSTAFF.people;
  return `<div class="card"><h2>Staff list upload</h2><p class="desc">Upload a spreadsheet of staff with their email and what they cover (one row per person). Columns can be in any order; the site looks for an email column, a name column, a “covers” column (division names, separated by commas), and an optional Role column (Send or CC). You’ll see a preview before anything changes.</p>
   <div class="filters"><div class="field"><label for="fhStaffFile">Excel or CSV file</label><input type="file" id="fhStaffFile" accept=".xlsx,.xls,.csv,.txt"></div></div>
   ${FHSTAFF&&FHSTAFF.err?`<p class="small" style="color:var(--maroon)">${esc(FHSTAFF.err)}</p>`:''}
   ${P?`<p class="small"><b>${plural(P.length,'person')}</b> found · ${P.filter(p=>p.divs.length).length} matched to a division. Fix any row before adding.</p>
    <div class="tablewrap"><table class="compact"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Covers (from the sheet)</th><th>Gets requests for</th></tr></thead><tbody>${P.map((p,i)=>`<tr><td>${esc(p.name)}</td><td class="small">${esc(p.email)}</td><td><select data-fhsrole="${i}" aria-label="Role"><option value="send" ${p.role==='send'?'selected':''}>Send</option><option value="cc" ${p.role==='cc'?'selected':''}>CC</option></select></td><td class="small">${esc(p.cover)}</td><td>${p.divs.map(d=>`<span class="chip">${esc(divName(d))} <button type="button" class="linkbtn tiny" data-fhsrm="${i}|${esc(d)}" aria-label="Remove">✕</button></span>`).join(' ')}<select data-fhsadd="${i}" aria-label="Add a division"><option value="">${p.divs.length?'+ Add…':'Pick a division…'}</option>${fhOpts(p.divs)}</select></td></tr>`).join('')}</tbody></table></div>
    <p style="margin-top:10px"><button class="btn primary" id="fhStaffApply">Add these people to “Who gets requests” and save</button> <button class="btn" id="fhStaffCancel">Cancel</button></p>
    <p class="tiny muted">Adding keeps the addresses already listed for each division.</p>`:''}</div>`;
}
// Who gets a division's requests: Send people are on the To line and answer; CC people are copied.
function fhContact(id){
  // The one Executive entry starts from the older per-title Executive entries, merged, until someone saves it.
  if(id==='ex-executive'&&!(FH.contacts||{})[id]){const old=Object.keys(FH.contacts||{}).filter(k=>/^ex-/.test(k)&&k!=='ex-intern'&&k!=='ex-lead-intern').map(k=>fhContact(k));
    if(old.length){const m=l=>{const seen=new Set();return l.filter(x=>!seen.has(x.e)&&seen.add(x.e))};return {send:m(old.flatMap(o=>o.send)),cc:m(old.flatMap(o=>o.cc)),dir:m(old.flatMap(o=>o.dir))}}}
  const c=(FH.contacts||{})[id];if(!c)return {send:[],cc:[],dir:[]};return Array.isArray(c)?{send:c.map(e=>({e,n:''})),cc:[],dir:[]}:{send:c.send||[],cc:c.cc||[],dir:c.dir||[]}}
const fhPeopleStr=l=>(l||[]).map(x=>x.n?`${x.n} <${x.e}>`:x.e).join(', ');
const fhPeopleParse=t=>String(t||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean).map(x=>{const m=x.match(/^(.*?)\s*<([^>]+)>$/);return m?{n:m[1].replace(/^"|"$/g,''),e:m[2]}:{n:'',e:x}}).filter(x=>/@/.test(x.e));
let FHOUT=null;
function fhSettings(){
  if(!FHOUT){api('hive/outbox').then(j=>{FHOUT=j;route(true)}).catch(()=>{FHOUT={outbox:[]}})}
  const groups=fhGroups().map(d=>`<h4 style="margin:16px 0 4px">${esc(d.name)}</h4>${fhDivs().filter(x=>x.dept===d.id).map(x=>{const c=fhContact(x.id);const fb=(FH.sectionEmails||{})[x.id]||[];
    return `<div class="fh-contact2"><b>${esc(x.name)}</b><div class="field"><label for="ct-${x.id}" class="tiny">Send (To)</label><input id="ct-${x.id}" data-ct="${x.id}" value="${esc(fhPeopleStr(c.send))}" placeholder="${fb.length?esc('Using accounts in this section: '+fb.join(', ')):'Name <name@agutah.gov>, …'}"></div><div class="field"><label for="cc-${x.id}" class="tiny">CC</label><input id="cc-${x.id}" data-cc="${x.id}" value="${esc(fhPeopleStr(c.cc))}" placeholder="Copied on every request"></div><div class="field"><label for="dir-${x.id}" class="tiny">Division director</label><input id="dir-${x.id}" data-dir="${x.id}" value="${esc(fhPeopleStr(c.dir))}" placeholder="Copied on every email about this division"></div></div>`}).join('')}`).join('');
  return `<div class="grid2" style="align-items:start"><div class="card"><h2>Appropriations threshold</h2><p class="desc">When a bill’s estimated impact (all divisions added together) is more than this, it’s flagged as needing the Appropriations committee.</p>
    <form id="fhThr" class="filters"><div class="field"><label for="fhThrIn">Threshold (dollars)</label><input id="fhThrIn" inputmode="numeric" value="${FH.threshold}"></div><button class="btn primary">Save</button></form><p class="small muted">Default is $20,000.</p></div>
   <div class="card"><h2>Outbox</h2><p class="desc">${FH.mailReady?`Every email the site has sent, newest first${FH.mailVia==='outlook'?' (through Outlook)':FH.mailVia==='resend'?' (through Resend)':''}.`:'Email isn’t connected yet (IT needs to connect the office’s Outlook mailbox; see docs/IT-HANDOFF.md), so emails wait here. Open one to see exactly what a division would get, and use its links to test answering.'}</p>
    ${FHOUT&&FHOUT.outbox.length?`<div class="rows">${FHOUT.outbox.slice(0,30).map(m=>`<div class="row" style="grid-template-columns:110px minmax(0,1fr) auto"><span class="small">${fmtMD(new Date(m.at))} ${fmtTime(new Date(m.at))}</span><div class="what" style="font-size:14.5px">${esc(m.subject)}<span class="sub">to ${esc(m.to_addr)}</span></div><div class="r">${m.sent?'<span class="pill pass">Sent</span>':m.error?`<span class="pill warn" title="${esc(m.error)}">Failed</span>`:'<span class="pill muted">Waiting</span>'}<button class="btn sm" data-fhmail="${m.id}">Open</button></div></div>`).join('')}</div>`:'<p class="empty">No emails yet.</p>'}</div></div>
   ${fhStaffCard()}
   ${typeof hiveAdminHTML==='function'?hiveAdminHTML():''}
   <div class="card"><h2>Custom divisions</h2><p class="desc">For a team that isn’t on the office’s list: a task force, a working group, one person who handles a topic. Give it a name and the emails that get its requests. It shows up in the <b>+ Add a division</b> menu on every card, and divisions answer from the email the same way.</p>
    ${FH_CUSTOM.length?`<div class="rows">${FH_CUSTOM.map(d=>{const c=fhContact(d.id);return `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="what" style="font-size:14.5px">${esc(d.name)}<span class="sub">To: ${esc(fhPeopleStr(c.send)||'nobody yet')}${c.cc.length?' · CC: '+esc(fhPeopleStr(c.cc)):''}</span></div><div class="r"><button class="btn sm" data-fhcuedit="${esc(d.id)}">Edit</button><button class="btn sm" data-fhcudel="${esc(d.id)}">Remove</button></div></div>`}).join('')}</div>`:'<p class="empty">No custom divisions yet.</p>'}
    <form id="fhCuForm" class="fh-cuform"><input type="hidden" id="fhCuId" value=""><div class="field"><label for="fhCuName">Division name</label><input id="fhCuName" maxlength="80" placeholder="e.g. Opioid Settlement Team" required></div>
     <div class="field"><label for="fhCuSend">Send (To)</label><input id="fhCuSend" placeholder="Name &lt;name@agutah.gov&gt;, …" required></div>
     <div class="field"><label for="fhCuCc">CC <span class="tiny muted">(optional)</span></label><input id="fhCuCc" placeholder="Copied on every request"></div>
     <p><button class="btn primary" id="fhCuSave">Add custom division</button> <button type="button" class="btn" id="fhCuCancel" style="display:none">Cancel</button></p></form></div>
   <div class="card"><h2>Who gets requests</h2><p class="desc">For each division: <b>Send</b> people are on the To line and can answer; <b>CC</b> people are copied on the request and its reminders; the <b>Division director</b> is copied on every Hive email about that division (requests, reminders and re-sends). <b>Finance</b> (under Finance) gets an email whenever a division says a bill needs FTEs. Separate people with commas; “Name &lt;email&gt;” keeps their name. If Send is blank, requests go to approved accounts that work in that section.</p>${groups}<p><button class="btn primary" id="fhSaveCt">Save contacts</button></p></div>`;
}

// ---------- binding (called from app.js bind via the hook below)
function fhOpenDlg(html){let dlg=$('fhDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='fhDlg';document.body.appendChild(dlg)}dlg.innerHTML=html+'<div style="text-align:right;margin-top:12px"><button class="btn" id="fhDlgX">Close</button></div>';dlg.showModal();$('fhDlgX').onclick=()=>dlg.close()}
function fhBind(){
  if(!location.hash.startsWith('#hive')) return;
  app.querySelectorAll('[data-fhview]').forEach(b=>b.onclick=e=>{e.preventDefault();FHVIEW=b.dataset.fhview;FHOUT=null;route(true)});
  app.querySelectorAll('[data-fhf]').forEach(b=>b.onclick=()=>{FHFILTER=b.dataset.fhf;FHI=0;route(true)});
  on('fhCsv','onclick',fhCsvDlg);
  on('fhSort','onchange',e=>{FHSORT=e.target.value;lsSet('docket-fh-sort',FHSORT);FHI=0;FHSEL=null;route(true)});
  app.querySelectorAll('[data-fhgo]').forEach(b=>b.onclick=()=>{FHI+=+b.dataset.fhgo;FHSEL=null;route(true)});
  app.querySelectorAll('[data-fhrm]').forEach(b=>b.onclick=()=>{FHSEL.divs=FHSEL.divs.filter(d=>d!==b.dataset.fhrm);route(true)});
  on('fhAdd','onchange',e=>{if(e.target.value){FHSEL.divs.push(e.target.value);route(true)}});
  const cur=()=>{const l=inboxList();return l[Math.max(0,Math.min(FHI,l.length-1))]};
  on('fhQueue','onclick',async()=>{const x=cur();if(!x||!FHSEL.divs.length)return;await fhAct('hive/route',{id:x.fins?x.fins.id:cardId(x.b),title:x.b.title,divisions:FHSEL.divs,ai:x.ai,prev:x.prev?x.prev.id:'',pdf:x.fins&&x.fins.meta&&x.fins.meta.pdf&&!x.b.docs.length?x.fins.meta.pdf:billPdf(x.b)},`${shortNum(x.b.num)} queued for ${FHSEL.divs.map(divName).join(', ')}`);FHSEL=null});
  on('fhClear','onclick',async()=>{const x=cur();if(!x)return;await fhAct('hive/clear',{id:x.fins?x.fins.id:cardId(x.b),title:x.b.title,ai:x.ai},`${shortNum(x.b.num)}: no request needed`);FHSEL=null});
  on('fhSend','onclick',async()=>{const r=await fhAct('hive/flush',{});if(r)toast(r.sent?`Sent ${plural(r.sent,'email')} to ${plural(r.divisions,'division')}`:'Nothing could be sent: check that each division has a contact')});
  app.querySelectorAll('[data-fhbell]').forEach(b=>b.onclick=()=>{const id=b.dataset.fhbell;const c=(FH.cards||[]).find(x=>x.id===id);const waiting=reqsOf(id).filter(r=>r.status==='pending');const mode=lsGet('docket-remind-mode','replace');
    fhOpenDlg(`<h2>Send a reminder</h2><p class="small">${esc(shortNum(c?c.num:''))}: ${esc(c?c.title:'')}</p><p class="small">Goes to ${waiting.map(r=>`<b>${esc(divName(r.division))}</b>`).join(', ')||'nobody'} now, with each division’s director copied.</p>
     <fieldset class="fh-remind"><legend class="flabel">And the automatic reminder (every 24 hours)?</legend>
      <label class="check"><input type="radio" name="fhRm" value="replace" ${mode!=='add'?'checked':''}><span><b>Replace the next automatic reminder.</b> The 24-hour clock restarts now, so the next automatic one comes 24 hours from now.</span></label>
      <label class="check"><input type="radio" name="fhRm" value="add" ${mode==='add'?'checked':''}><span><b>Send this in addition.</b> The automatic reminders keep their schedule.</span></label></fieldset>
     <p><button class="btn primary" id="fhRmGo">Send reminder</button></p>`);
    $('fhRmGo').onclick=async()=>{const m=(document.querySelector('input[name=fhRm]:checked')||{}).value||'replace';lsSet('docket-remind-mode',m);$('fhDlg').close();const r=await fhAct('hive/remind',{id,mode:m});if(r)toast(r.reminded?`Reminder sent (${plural(r.reminded,'email')})`:'Everyone has already answered')}});
  app.querySelectorAll('[data-fhfins]').forEach(x=>x.onchange=()=>fhAct('hive/finsdone',{id:x.dataset.fhfins,done:x.checked},x.checked?'Marked entered in FiNS':'Unmarked'));
  app.querySelectorAll('[data-fhreroute]').forEach(b=>b.onclick=async()=>{const [id,from]=b.dataset.fhreroute.split('|');const sel=app.querySelector(`[data-fhto="${CSS.escape(from)}"]`);await fhAct('hive/reroute',{id,from,division:sel.value},`Queued for ${divName(sel.value)}`)});
  app.querySelectorAll('[data-fhlog]').forEach(b=>b.onclick=async()=>{try{const j=await api('hive/log?id='+encodeURIComponent(b.dataset.fhlog));fhOpenDlg(`<h2>History</h2><p class="small muted">${esc(b.dataset.fhlog.replace(/\//g,' · '))}</p><table class="compact"><tbody>${j.log.map(x=>`<tr><td style="white-space:nowrap">${fmtMDY(new Date(x.at))} ${fmtTime(new Date(x.at))}</td><td>${esc(pn(x.by))}</td><td>${esc(x.what)}</td></tr>`).join('')||'<tr><td>No history.</td></tr>'}</tbody></table>`)}catch(e){toast(e.message)}});
  app.querySelectorAll('[data-fhmiss]').forEach(b=>b.onclick=()=>{const miss=(FH.cards||[]).filter(c=>c.status!=='cleared'&&(c.ai.divs||[]).length&&(!c.kept_ai||reqsOf(c.id).some(r=>r.status==='wrong'||r.status==='rerouted')));
    fhOpenDlg(`<h2>Where the suggestion missed</h2>${miss.length?`<table class="compact"><thead><tr><th>Bill</th><th>Suggested</th><th>Sent to</th><th>Why</th></tr></thead><tbody>${miss.map(c=>`<tr><td>${esc(shortNum(c.num))}</td><td>${esc((c.ai.divs||[]).map(divName).join(', '))}</td><td>${esc((c.divisions||[]).map(divName).join(', '))}</td><td class="small">${!c.kept_ai?'POC changed it':'Division said wrong section'}</td></tr>`).join('')}</tbody></table>`:'<p>No misses yet.</p>'}`)});
  on('fhThr','onsubmit',async e=>{e.preventDefault();const v=+$('fhThrIn').value.replace(/[$,\s]/g,'');await fhAct('hive/threshold',{amount:v},`Threshold set to ${money(v)}`)});
  on('fhStaffFile','onchange',async e=>{const f=e.target.files[0];if(!f)return;try{FHSTAFF=fhStaffParse(await readSheetFile(f))}catch(err){FHSTAFF={err:err.message}}route(true)});
  app.querySelectorAll('[data-fhsrm]').forEach(b=>b.onclick=()=>{const [i,d]=b.dataset.fhsrm.split('|');const p=FHSTAFF.people[+i];p.divs=p.divs.filter(x=>x!==d);route(true)});
  app.querySelectorAll('[data-fhsadd]').forEach(sel=>sel.onchange=()=>{if(!sel.value)return;FHSTAFF.people[+sel.dataset.fhsadd].divs.push(sel.value);route(true)});
  on('fhStaffCancel','onclick',()=>{FHSTAFF=null;route(true)});
  app.querySelectorAll('[data-fhsrole]').forEach(sel=>sel.onchange=()=>{FHSTAFF.people[+sel.dataset.fhsrole].role=sel.value});
  on('fhStaffApply','onclick',async()=>{const c={};for(const d of fhDivs()){const x=fhContact(d.id);c[d.id]={send:x.send.slice(),cc:x.cc.slice(),dir:x.dir.slice()}}
    for(const p of FHSTAFF.people)for(const d of p.divs){const k=c[d]=c[d]||{send:[],cc:[]};const l=k[p.role||'send'];if(![...k.send,...k.cc].some(x=>x.e.toLowerCase()===p.email.toLowerCase()))l.push({n:p.name,e:p.email})}
    const n=FHSTAFF.people.filter(p=>p.divs.length).length;const r=await fhAct('hive/contacts',{contacts:c},`Added ${plural(n,'person','people')} to the contacts`);if(r)FHSTAFF=null;route(true)});
  on('fhCuForm','onsubmit',async e=>{e.preventDefault();const send=fhPeopleParse($('fhCuSend').value),cc=fhPeopleParse($('fhCuCc').value),id=$('fhCuId').value;
    if(!send.length){toast('Add at least one email address for Send');return}
    const r=await fhAct('hive/customdiv',{id,name:$('fhCuName').value,send,cc},id?'Custom division saved':`Added ${$('fhCuName').value.trim()}`);if(r)route(true)});
  app.querySelectorAll('[data-fhcuedit]').forEach(b=>b.onclick=()=>{const d=FH_CUSTOM.find(x=>x.id===b.dataset.fhcuedit);if(!d)return;const c=fhContact(d.id);
    $('fhCuId').value=d.id;$('fhCuName').value=d.name;$('fhCuSend').value=fhPeopleStr(c.send);$('fhCuCc').value=fhPeopleStr(c.cc);$('fhCuSave').textContent='Save changes';$('fhCuCancel').style.display='';$('fhCuName').focus()});
  on('fhCuCancel','onclick',()=>route(true));
  app.querySelectorAll('[data-fhcudel]').forEach(b=>b.onclick=async()=>{const d=FH_CUSTOM.find(x=>x.id===b.dataset.fhcudel);if(!d||!confirm(`Remove ${d.name}? Requests already sent keep their answers.`))return;await fhAct('hive/customdiv',{action:'delete',id:d.id},`Removed ${d.name}`)});
  on('fhSaveCt','onclick',async()=>{const c={};app.querySelectorAll('[data-ct]').forEach(i=>{const k=CSS.escape(i.dataset.ct);c[i.dataset.ct]={send:fhPeopleParse(i.value),cc:fhPeopleParse((app.querySelector(`[data-cc="${k}"]`)||{}).value),dir:fhPeopleParse((app.querySelector(`[data-dir="${k}"]`)||{}).value)}});await fhAct('hive/contacts',{contacts:c},'Contacts saved')});
  app.querySelectorAll('[data-fhmail]').forEach(b=>b.onclick=async()=>{try{const j=await api('hive/outbox-one?id='+b.dataset.fhmail);const m=j.mail;fhOpenDlg(`<h2 style="font-size:17px">${esc(m.subject)}</h2><p class="small muted">To ${esc(m.to_addr)} · ${fmtLong(new Date(m.at))}${m.error?` · <span style="color:var(--maroon)">${esc(m.error)}</span>`:''}</p><iframe sandbox="allow-popups allow-popups-to-escape-sandbox" style="width:100%;height:60vh;border:1px solid var(--line);border-radius:8px" srcdoc="${esc(m.html.replace(/<a /g,'<a target="_blank" '))}"></iframe>`)}catch(e){toast(e.message)}});
}
// keyboard shortcuts on the inbox card
document.addEventListener('keydown',e=>{
  if(!location.hash.startsWith('#hive')||FHVIEW!=='inbox'||document.querySelector('dialog[open]')||(typeof TS!=='undefined'&&TS))return;
  if(['INPUT','TEXTAREA','SELECT'].includes((e.target.tagName||''))||e.metaKey||e.ctrlKey||e.altKey)return;
  const click=id=>{const el=$(id);if(el&&!el.disabled){e.preventDefault();el.click()}};
  if(e.key==='Enter')click('fhQueue');else if(e.key==='n'||e.key==='N')click('fhClear');
  else if(e.key==='ArrowRight'){e.preventDefault();FHI++;FHSEL=null;route(true)}else if(e.key==='ArrowLeft'&&FHI>0){e.preventDefault();FHI--;FHSEL=null;route(true)}
});
// ---------- sending the queue: leaving the dashboard, closing the page, or 10 idle minutes
['click','keydown','pointermove','scroll'].forEach(ev=>document.addEventListener(ev,()=>{if(!location.hash.startsWith('#hive'))return;fhLastAct=Date.now();if(canHive()&&Date.now()-fhPingAt>60e3){fhPingAt=Date.now();api('hive/ping',{}).catch(()=>{})}},{passive:true}));
setInterval(()=>{if(FH&&ME&&queued().length&&Date.now()-fhLastAct>FH_IDLE_MS){fhLastAct=Date.now();fhAct('hive/flush',{}).then(r=>{if(r&&r.sent)toast(`You were away for 10 minutes, so your queued requests were emailed (${plural(r.sent,'email')}).`)})}},30e3);
let fhWasOn=location.hash.startsWith('#hive');
window.addEventListener('hashchange',()=>{const onNow=location.hash.startsWith('#hive');if(fhWasOn&&!onNow&&FH&&ME&&queued().length){fhAct('hive/flush',{}).then(r=>{if(r&&r.sent)toast(`Hive: emailed ${plural(r.divisions,'division')}`)})}fhWasOn=onNow});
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
   <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn primary" id="fhCsvGo">Download .csv</button><button type="button" class="btn" id="fhCsvX">Cancel</button></div></form>`;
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
      fhDownloadCsv(rows,`Hive responses ${f} to ${t}.csv`);dlg.close();toast(`Downloaded ${plural(rows.length,'response')}`);
    }catch(e){toast(e.message)}};
  dlg.showModal();
}
function fhDownloadCsv(rows,name){
  const q=v=>{v=v==null?'':String(v);return /[",\n\r]/.test(v)?`"${v.replace(/"/g,'""')}"`:v};
  const yn=v=>v==='yes'||v===true?'Yes':v==='no'||v===false?'No':'';
  const BURD={'high-dec':'High decrease','med-dec':'Medium decrease','low-dec':'Low decrease',none:'No impact','low-inc':'Low increase','med-inc':'Medium increase','high-inc':'High increase'};
  const amt=(s,c)=>s&&s.yes==='yes'&&s.amt?String(s.amt[c]||'').replace(/[$,\s]/g,''):'';
  const head=['Bill number','Version','Short title','Sponsor','Division','Who answered','Date sent','Date answered','Response','Fiscal impact','Changes regulatory burden','Burden level','Impact explanation',
    'State revenue','Revenue ongoing','Revenue one-time year 1','Revenue one-time year 2','Revenue one-time year 3','Revenue Code sections','Revenue explanation',
    'State expenditure','Expenditure ongoing','Expenditure one-time year 1','Expenditure one-time year 2','Expenditure one-time year 3','Expenditure Code sections','Expenditure explanation',
    'One-time years','New FTEs','Number of FTEs','FTE positions and work locations','Estimated cost ongoing','Estimated cost one-time','Comments','Reminders sent','Entered in FiNS'];
  const lines=[head.map(q).join(',')];
  for(const r of rows){
    const a=r.answer||{},F=a.form||{},any=F.any||a.any||{},rev=F.rev||{},exp=F.exp||{},b=BYKEY[`${UI.session}/${r.num}`];
    const resp=r.status==='wrong'?'Wrong section':r.status==='impact'?'Probable impact':'No impact';
    const form=r.status!=='wrong'&&!!F.any;
    const comments=r.status==='wrong'?[a.suggest&&a.suggest!=='unknown'?`Should go to ${divName(a.suggest)}`:a.suggest==='unknown'?'Not sure where it should go':'',a.note].filter(Boolean).join('. '):(a.notes||'');
    const est=a.estimate||null;
    const done=String(r.fins_done||'');
    lines.push([shortNum(r.num),r.version,(b&&b.title)||r.title,(b&&b.sponsor)||r.sponsor,divName(r.division),a.by||'',fhMT(r.sent_at),fhMT(r.answered_at),resp,
      form?yn(any.impact):r.status==='no_impact'?'No':'',form?yn(any.reg):'',form&&any.reg==='yes'?(BURD[any.burden]||any.burden||''):'',form&&any.reg==='yes'?any.why||'':'',
      form?yn(rev.yes):'',amt(rev,'on'),amt(rev,'y1'),amt(rev,'y2'),amt(rev,'y3'),rev.yes==='yes'?rev.secs||'':'',rev.yes==='yes'?rev.why||'':'',
      form?yn(exp.yes):'',amt(exp,'on'),amt(exp,'y1'),amt(exp,'y2'),amt(exp,'y3'),exp.yes==='yes'?exp.secs||'':'',exp.yes==='yes'?exp.why||'':'',
      (a.years||[]).join('; '),form?yn(a.fte&&a.fte.yes):'',a.fte&&a.fte.yes?(a.fte.list||[]).length:'',a.fteText||'',est?Math.round(est.on||0):'',est?Math.round(est.one||0):'',
      comments,r.reminders||0,done?`Yes (${fhMT(done.split('|')[0])}${done.split('|')[1]?', '+pn(done.split('|')[1]):''})`:'No'].map(q).join(','));
  }
  const blob=new Blob(['﻿'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(blob);
  const x=document.createElement('a');x.href=u;x.download=name;document.body.appendChild(x);x.click();x.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
