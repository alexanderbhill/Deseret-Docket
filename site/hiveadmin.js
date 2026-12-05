/* The office fiscal note column on the Bills page (with the full story on hover); the admin-only cards under
   Hive → Settings (what interns can see, Finance's FY rates, the FiNS email intake); and Admin → Bill data → Import
   bill tracker. */
'use strict';

// ===================== Bills page: office fiscal note column =====================
let FNSUM={}, FNSUM_AT={};
function fnSumLoad(S,force){
  if(!ME||!canFnCol())return;
  if(!force&&FNSUM_AT[S]&&Date.now()-FNSUM_AT[S]<120e3)return;
  FNSUM_AT[S]=Date.now();
  api('hive/summary?session='+encodeURIComponent(S)).then(j=>{FNSUM[S]=j.bills||{};if(/^#(bills|bill-)/.test(location.hash)||location.hash===''||location.hash==='#')route(true)}).catch(()=>{FNSUM[S]=FNSUM[S]||{}});
}
// The newest card for a bill (each substitute is its own card).
function fnCardOf(b){const l=(FNSUM[b.session]||{})[b.num];if(!l||!l.length)return null;return l.slice().sort((x,y)=>(y.routed_at||y.created_at||'').localeCompare(x.routed_at||x.created_at||''))[0]}
// none: no fiscal note request · cleared: the office decided no request was needed · open: waiting on the office · done: answered
function fnStateOf(b){
  if(b.file)return 'none';
  if(FNSUM[b.session]===undefined){fnSumLoad(b.session);return 'none'}
  const c=fnCardOf(b);if(!c)return 'none';
  if(c.status==='cleared')return 'cleared';
  if(c.status==='answered')return 'done';
  return 'open';
}
const fnRank=b=>({open:0,done:1,cleared:2,none:3})[fnStateOf(b)];
function fnStatusCell(b){
  if(b.file)return '<span class="muted">—</span>';
  const st=fnStateOf(b);
  if(st==='none')return `<span class="fnst none" aria-label="No fiscal note request">—</span>`;
  const lab={open:'Not answered yet',done:'Answered',cleared:'No request needed'}[st];
  const icon={open:'✗',done:'✓',cleared:'○'}[st];
  return `<button type="button" class="fnst ${st}" data-fnhov="${esc(b.key)}" aria-label="Office fiscal note: ${lab}. Show the full history">${icon}<span class="sr">${lab}</span></button>`;
}
function fnStoryHTML(b){
  const l=((FNSUM[b.session]||{})[b.num]||[]).slice().sort((x,y)=>(x.routed_at||x.created_at||'').localeCompare(y.routed_at||y.created_at||''));
  if(!l.length)return '';
  const when=x=>x?`${fmtMD(new Date(x))} ${fmtTime(new Date(x))}`:'';
  const ans=r=>{const a=r.answer||{};
    if(r.status==='impact')return `<b>Probable impact</b>${a.amount?`: ${money(a.amount)}${a.kind?' '+esc(a.kind):''}`:''}${a.fte?` · ${plural(a.fte,'FTE')}`:''}${a.burden&&a.burden!=='none'?` · burden ${esc((typeof BURDEN_LABEL!=='undefined'&&BURDEN_LABEL[a.burden])||a.burden)}`:''}${a.covers?`<div class="fq">“${esc(a.covers.slice(0,240))}${a.covers.length>240?'…':''}”</div>`:''}${a.notes?`<div class="fq">Notes: ${esc(a.notes.slice(0,200))}</div>`:''}`;
    if(r.status==='no_impact')return `<b>No impact</b>${a.notes?`<div class="fq">${esc(a.notes.slice(0,200))}</div>`:''}`;
    if(r.status==='wrong')return `<b>Wrong section</b>${a.suggest?` → ${esc(a.suggest==='unknown'?'not sure':divName(a.suggest))}`:''}${a.note?`<div class="fq">“${esc(a.note.slice(0,200))}”</div>`:''}`;
    return {pending:'<span style="color:var(--maroon)">Waiting for an answer</span>',queued:'Queued, not sent yet',rerouted:'Sent elsewhere',nocontact:'<span style="color:var(--maroon)">Nobody to email</span>'}[r.status]||esc(r.status)};
  return l.map(c=>`<div class="fns-card"><div class="fns-h"><b>${esc(shortNum(c.num))}</b> <span class="pill ink">${esc(c.version)}</span> ${c.src==='fins'?'<span class="pill solid">FiNS email</span>':''} <span class="tiny muted">${c.status==='cleared'?'No request needed':c.status==='answered'?'All divisions answered':'Waiting on the office'}${c.fins_done?' · entered in FiNS':''}</span></div>
    <div class="tiny muted">${c.routed_at?`Routed by ${esc(pn(c.poc))} ${when(c.routed_at)}`:`Arrived ${when(c.created_at)}`}${c.sent_at?` · emailed ${when(c.sent_at)}`:''}</div>
    ${(c.reqs||[]).length?`<table class="fns-t"><tbody>${c.reqs.map(r=>`<tr><td><b>${esc(divName(r.division))}</b>${r.to.length?`<div class="tiny muted">To ${esc(r.to.join(', '))}${r.cc.length?` · CC ${esc(r.cc.join(', '))}`:''}</div>`:''}${r.sent_at?`<div class="tiny muted">Sent ${when(r.sent_at)}${r.reminders?` · ${plural(r.reminders,'reminder')}${r.last_reminded_at?`, last ${when(r.last_reminded_at)}${r.last_reminder_kind==='auto'?' (automatic)':r.last_reminder_by?' by '+esc(pn(r.last_reminder_by)):''}`:''}`:''}</div>`:''}</td>
      <td>${ans(r)}${r.answered_at?`<div class="tiny muted">${when(r.answered_at)}${r.answer&&r.answer.by?' · '+esc(r.answer.by):''}</div>`:''}</td></tr>`).join('')}</tbody></table>`:''}
    ${(c.log||[]).length?`<details class="tiny"><summary>History</summary>${c.log.map(x=>`<div>${when(x.at)} · ${esc(pn(x.by))}: ${esc(x.what)}</div>`).join('')}</details>`:''}</div>`).join('')
   +(canHive()?`<p class="tiny" style="margin:6px 0 0"><a href="#hive">Open the Hive</a></p>`:'');
}
// The hover card (hover, focus, or tap on a phone).
(()=>{let tip=null,pinned=false;const hide=()=>{if(tip){tip.remove();tip=null;pinned=false}};
  const show=(el,pin)=>{const [S,num]=el.dataset.fnhov.split('/');const b=(BILLS[S]||[]).find(x=>x.num===num);if(!b)return;const h=fnStoryHTML(b);if(!h)return;
    hide();tip=document.createElement('div');tip.className='fulltip fnstory';tip.setAttribute('role','dialog');tip.setAttribute('aria-label','Fiscal note history');tip.innerHTML=h;document.body.appendChild(tip);pinned=!!pin;
    const r=el.getBoundingClientRect(),w=Math.min(520,innerWidth-24);tip.style.width=w+'px';
    let x=Math.min(Math.max(12,r.left-8),innerWidth-w-12);let y=r.bottom+6;if(y+tip.offsetHeight>innerHeight-50)y=Math.max(12,r.top-tip.offsetHeight-6);
    tip.style.left=x+'px';tip.style.top=y+'px'};
  document.addEventListener('mouseover',e=>{if(pinned)return;const el=e.target.closest&&e.target.closest('[data-fnhov]');if(el)show(el);else if(tip&&!(e.target.closest&&e.target.closest('.fnstory')))hide()});
  document.addEventListener('click',e=>{const el=e.target.closest&&e.target.closest('[data-fnhov]');if(el){e.preventDefault();if(pinned&&tip)hide();else show(el,true)}else if(tip&&!(e.target.closest&&e.target.closest('.fnstory')))hide()});
  document.addEventListener('focusin',e=>{const el=e.target.closest&&e.target.closest('[data-fnhov]');if(el)show(el)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});addEventListener('hashchange',hide);addEventListener('scroll',()=>{if(!pinned)hide()},true);})();
setInterval(()=>{if(ME&&canFnCol()&&!document.hidden&&/^#bills/.test(location.hash))fnSumLoad(UI.session,true)},120e3);

// ===================== Admin-only settings =====================
let FHA={intern:null,rates:null,fins:null,imp:null};
const FN_PANEL_LABELS=[['inbox','Inbox cards (new bills and substitutes)'],['status','Response status: Waiting, Needs attention, Answered'],['board','Leaderboard'],['accuracy','Suggestion accuracy bar'],['approp','Appropriations list'],['log','Each card’s history'],['billcol','Office fiscal note column on the Bills page']];
// One at a time (and once more if a request fails), so a cold server isn't asked for four things at once.
async function fhaGet(path){try{return await api(path)}catch(e){try{return await api(path)}catch(e2){return {error:e2.message}}}}
function fhaLoad(){
  if(FHA.loading)return;FHA.loading=true;
  (async()=>{FHA.intern=await fhaGet('hive/intern');FHA.rates=await fhaGet('hive/rates');FHA.fins=await fhaGet('hive/fins');FHA.imp=await fhaGet('bills/import');FHA.loading=false;
    if(/^#(admin|hive)/.test(location.hash))route(true)})();
}
// Hive → Settings, for admins: interns' access, Finance's rates, and the FiNS email intake.
function hiveAdminHTML(){
  if(!isAdmin())return '';
  if(!FHA.intern){fhaLoad();return `<div class="card"><h2>Admin settings</h2><p>Loading…</p></div>`}
  return fhaInternCard()+fhaRatesCard()+fhaFinsCard();
}
// Admin → Bill data
function adminImportHTML(){
  if(!isAdmin())return '';
  if(!FHA.imp){fhaLoad();return `<div class="card"><h2>Import bill tracker</h2><p>Loading…</p></div>`}
  return fhaImportCard();
}

// ---- interns
function fhaInternCard(){
  const v=FHA.intern||{};if(v.error)return `<div class="card"><h2>Hive for interns</h2><p class="desc">${esc(v.error)}</p></div>`;
  const interns=((ADMIN&&ADMIN.users)||[]).filter(u=>!u.disabled&&isInternSection(u.section));
  const box=(name,sel,dis)=>FN_PANEL_LABELS.map(([k,l])=>`<label class="check"><input type="checkbox" data-fhip="${esc(name)}" value="${k}" ${sel.includes(k)?'checked':''} ${dis?'disabled':''}><span>${l}</span></label>`).join('');
  return `<div class="card" id="fhaIntern"><h2>Hive for interns <span class="pill muted tiny" style="vertical-align:3px">Admins</span></h2><p class="desc">The Executive Team (every Executive section except Intern and Lead Intern) gets the Hive automatically. Interns and the Lead Intern see only the parts you turn on here, and can look but not route, remind or change anything.</p>
   <span class="flabel">All interns</span><div class="fha-grid">${box('*',v.panels||[])}</div>
   ${interns.length?`<span class="flabel" style="margin-top:14px">Different for one person</span><div class="tablewrap" style="border:0"><table class="compact"><tbody>${interns.map(u=>{const own=Array.isArray((v.people||{})[u.username]);return `<tr><td style="white-space:nowrap"><b>${esc(u.name||u.username)}</b><div class="tiny muted">${esc(sectionName(u.section))}</div></td><td><label class="check"><input type="checkbox" data-fhiown="${esc(u.username)}" ${own?'checked':''}><span>Own settings</span></label><div class="fha-grid ${own?'':'hidden'}" data-fhibox="${esc(u.username)}">${box(u.username,own?v.people[u.username]:(v.panels||[]))}</div></td></tr>`}).join('')}</tbody></table></div>`:'<p class="small muted">No intern accounts yet.</p>'}
   <p><button class="btn primary" id="fhaInternSave">Save intern access</button></p></div>`;
}

// ---- Finance's rates
const RATE_CAT_LABEL=[['aag','AAG'],['investigator','Investigator'],['paralegal','Paralegal'],['legal-assistant','Legal Assistant'],['other','Other position'],['dedicated','Dedicated workspace'],['shared','Shared workspace'],['remote','Fully remote'],['each','Every FTE'],['','Skip this row']];
function rateCatGuess(n){n=String(n||'').toLowerCase();
  if(/\b(aag|assistant attorney general|attorney)\b/.test(n))return 'aag';if(/investigat/.test(n))return 'investigator';if(/paralegal/.test(n))return 'paralegal';if(/legal (assistant|secretary)|secretary/.test(n))return 'legal-assistant';
  if(/remote|telework/.test(n))return 'remote';if(/shared|hotel|hoteling|cubicle/.test(n))return 'shared';if(/dedicated|private office|own office|office space|workstation|furniture/.test(n))return 'dedicated';
  if(/laptop|computer|phone|equipment|software|license|training|every|per fte|all fte/.test(n))return 'each';return ''}
let RATEUP=null;
function rateParse(rows,file){
  const hi=rows.findIndex(r=>r.filter(x=>x&&isNaN(+String(x).replace(/[$,\s]/g,''))).length>=2);if(hi<0)return {err:'Couldn’t find a header row.'};
  const head=rows[hi];const role=head.map(h=>{const t=h.toLowerCase();return /one[- ]?time|setup|start[- ]?up|initial/.test(t)?'one':/salary|benefit|ongoing|annual|per year|rate|cost|amount/.test(t)?'on':/position|title|item|description|name|category|class/.test(t)?'name':'ignore'});
  if(!role.includes('name'))role[0]='name';
  return {file,head,role,body:rows.slice(hi+1),fy:'FY27',cats:{}};
}
function rateRows(){const R=RATEUP;const num=v=>+String(v||'').replace(/[$,\s()]/g,'')||0;
  return R.body.map((r,i)=>{const name=R.role.map((x,j)=>x==='name'?r[j]:'').filter(Boolean).join(' · ');const on=R.role.reduce((s,x,j)=>s+(x==='on'?num(r[j]):0),0),one=R.role.reduce((s,x,j)=>s+(x==='one'?num(r[j]):0),0);
    return {i,name,on:Math.round(on),one:Math.round(one),cat:R.cats[i]!==undefined?R.cats[i]:rateCatGuess(name)}}).filter(r=>r.name&&(r.on||r.one))}
function fhaRatesCard(){
  const v=FHA.rates||{};const cur=v.rates;
  const curHTML=cur?`<p class="small">In use: <b>${esc(cur.fy)}</b> rates${cur.file?` from ${esc(cur.file)}`:''}, uploaded ${fmtLong(new Date(cur.at))} by ${esc(pn(cur.by))} (${plural(cur.rows.length,'row')}).</p>
    <details class="small"><summary>See the rates in use</summary><table class="compact"><thead><tr><th>Row</th><th>Counts as</th><th style="text-align:right">Ongoing</th><th style="text-align:right">One-time</th></tr></thead><tbody>${cur.rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc((RATE_CAT_LABEL.find(c=>c[0]===r.cat)||[])[1]||r.cat)}</td><td style="text-align:right">${money(r.on)}</td><td style="text-align:right">${money(r.one)}</td></tr>`).join('')}</tbody></table></details>
    ${(v.history||[]).length?`<p class="tiny muted">Earlier uploads: ${v.history.map(h=>`${esc(h.fy)} (${fmtMD(new Date(h.at))}, ${esc(pn(h.by))})`).join(' · ')}</p>`:''}`:'<p class="small rev-banner">No rates uploaded yet. Until you upload Finance’s spreadsheet, divisions can mark FTEs but the form can’t estimate their cost.</p>';
  let up='';
  if(RATEUP&&RATEUP.err)up=`<p class="small" style="color:var(--maroon)">${esc(RATEUP.err)}</p>`;
  else if(RATEUP){const rows=rateRows();
    up=`<span class="flabel">What each column is</span><div class="tablewrap" style="border:0"><table class="compact"><thead><tr>${RATEUP.head.map(h=>`<th>${esc(h||'—')}</th>`).join('')}</tr></thead><tbody><tr>${RATEUP.head.map((h,j)=>`<td><select data-rtcol="${j}" aria-label="Column ${esc(h)}">${[['name','Row name'],['on','Ongoing $ (added up)'],['one','One-time $ (added up)'],['ignore','Ignore']].map(([k,l])=>`<option value="${k}" ${RATEUP.role[j]===k?'selected':''}>${l}</option>`).join('')}</select></td>`).join('')}</tr></tbody></table></div>
     <div class="filters"><div class="field"><label for="rtFy">Fiscal year</label><input id="rtFy" value="${esc(RATEUP.fy)}" style="max-width:110px"></div></div>
     <span class="flabel">Preview: tell the site what each row is a cost of</span><div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Row</th><th>Counts as</th><th style="text-align:right">Ongoing / FTE</th><th style="text-align:right">One-time / FTE</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.name)}</td><td><select data-rtcat="${r.i}" aria-label="What ${esc(r.name)} is">${RATE_CAT_LABEL.map(([k,l])=>`<option value="${k}" ${r.cat===k?'selected':''}>${l}</option>`).join('')}</select></td><td style="text-align:right">${money(r.on)}</td><td style="text-align:right">${money(r.one)}</td></tr>`).join('')||'<tr><td colspan="4">No rows with dollar amounts. Check the column choices above.</td></tr>'}</tbody></table></div>
     <p class="tiny muted">For each FTE a division adds, the estimate adds up the rows for its position, its work location, and every row marked “Every FTE.”</p>
     <p><button class="btn primary" id="rtSave" ${rows.some(r=>r.cat)?'':'disabled'}>Save these rates</button> <button class="btn" id="rtCancel">Cancel</button></p>`}
  return `<div class="card" id="fhaRates"><h2>Finance’s FTE rates</h2><p class="desc">Upload Finance’s rates spreadsheet (Excel or CSV). When a division marks FTEs on a fiscal note, the form uses these numbers to show the office’s estimated cost: salary and benefits for the position, workspace costs for where the employee will work, and anything every FTE needs.</p>
   ${curHTML}<div class="filters"><div class="field"><label for="rtFile">Rates spreadsheet</label><input type="file" id="rtFile" accept=".xlsx,.xls,.csv,.txt"></div></div>${up}</div>`;
}

// ---- FiNS email intake
function fhaFinsCard(){
  const v=FHA.fins||{};if(v.error)return `<div class="card"><h2>FiNS email intake</h2><p class="desc">${esc(v.error)}</p></div>`;
  const c=v.cfg||{};const log=v.log||[];
  const st={card:['pass','New card'],duplicate:['muted','Already in the Hive'],skipped:['muted','Skipped']};
  return `<div class="card" id="fhaFins"><h2>FiNS email intake <span class="pill warn" style="vertical-align:3px">Experiment</span></h2>
   <p class="desc">When FiNS emails the office that a bill’s fiscal note “is Now Public,” the bill goes straight into the Hive Inbox, without waiting for the next Legislature data update. The office’s FiNS notifications need to go to an Exchange shared mailbox that Deseret Docket can read (see the IT handoff document). Only “Fiscal Note is Now Public” emails are used; everything else is skipped.</p>
   ${v.connected?'':`<div class="small rev-banner"><b>Waiting on IT.</b> The site can’t read FiNS emails yet, so turning this on does nothing until these are done (all in the IT handoff, part 4):<ol style="margin:6px 0 0 18px;padding:0"><li>IT makes a shared Outlook mailbox for FiNS emails and lets Deseret Docket read it.</li><li>Whoever manages the office in FiNS points FiNS’s emails at that mailbox.</li><li>The mailbox address and the Microsoft app keys go into the site’s settings (FINS_MAILBOX, MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET).</li></ol>Until then, use <b>Try it with a pasted email</b> below to see what the site would read from a real FiNS email, and to put that bill in the Inbox by hand.</div>`}
   <dl class="kv"><dt>Mailbox</dt><dd>${v.connected?'<span class="pill pass">Connected</span>':'<span class="pill warn">Not connected yet</span>'}</dd>
    <dt>Checking</dt><dd>${c.on?'Every 15 minutes':'Off'}</dd><dt>Last check</dt><dd>${c.lastRun?fmtLong(new Date(c.lastRun))+' '+fmtTime(new Date(c.lastRun)):'Never'}${c.lastError?`<div class="small" style="color:var(--maroon)">${esc(c.lastError)}</div>`:''}</dd></dl>
   <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ${c.on?'':'primary'}" id="fiToggle">${c.on?'Turn off':'Turn on'}</button><button class="btn" id="fiCheck">Check the mailbox now</button></p>
   <details style="margin:10px 0"><summary class="small"><b>Try it with a pasted email</b></summary><p class="small muted">Paste a FiNS email’s subject and body to see what the site reads from it.</p>
    <div class="field"><label for="fiSubj">Subject</label><input id="fiSubj" placeholder="FiNS | FN: S.B. 28 Unnumbered Fiscal Note is Now Public" style="width:100%"></div>
    <div class="field"><label for="fiBody">Body</label><textarea id="fiBody" placeholder="S.B. 28, Road Jurisdiction Amendments by Harper, Wayne A. has been numbered…"></textarea></div>
    <label class="check"><input type="checkbox" id="fiCreate"><span>Also put it in the Hive Inbox</span></label><p><button class="btn" id="fiTest">Read it</button></p><div id="fiOut"></div></details>
   <span class="flabel">Emails read</span>${log.length?`<div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Received</th><th>Subject</th><th>What happened</th></tr></thead><tbody>${log.slice(0,40).map(x=>`<tr><td class="small" style="white-space:nowrap">${x.received?fmtMD(new Date(x.received))+' '+fmtTime(new Date(x.received)):''}</td><td class="small">${esc(x.subject)}</td><td class="small"><span class="pill ${(st[x.status]||['muted'])[0]}">${esc((st[x.status]||[0,x.status])[1])}</span>${x.num?` ${esc(shortNum(x.num))}`:''}${x.note?` <span class="muted">${esc(x.note)}</span>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">Nothing read yet.</p>'}</div>`;
}

// ---- Import the office's Excel bill tracker
const impFields=()=>[['ignore','Ignore'],['num','Bill #'],['position','Office position'],['departments','Department'],['divisions','Division'],['assignees','Assigned to'],['note','Notes'],['agAction','AG office action'],['priority','Office priority'],...((CONFIG&&CONFIG.designations)||[]).map(d=>[`cpos:${d.id}`,`Association position: ${d.name}`])];
let IMP=null;
const impNorm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9+]+/g,' ').trim();
function impGuess(h,saved){
  if(saved&&saved[h])return saved[h];
  const t=impNorm(h);
  for(const d of CONFIG.designations||[])if(t===impNorm(d.name)||t===impNorm(d.id))return `cpos:${d.id}`;
  if(/^bill( ?#| number| no)?$|^bill$|^number$/.test(t)||/^bill (num|#)/.test(t))return 'num';
  if(/position/.test(t))return 'position';if(/^dep(ar)?t/.test(t))return 'departments';if(/division|section/.test(t))return 'divisions';
  if(/assign|owner|lead attorney/.test(t))return 'assignees';if(/^notes?$|comment/.test(t))return 'note';if(/ag (office )?action|action item/.test(t))return 'agAction';if(/priority/.test(t))return 'priority';
  return 'ignore';
}
function impBillKey(v,S){const m=String(v||'').toUpperCase().replace(/\./g,'').match(/^\s*([HS])\s*(B|JR|CR|R)\s*0*(\d{1,4})\b/);return m?`${S}/${m[1]}${m[2]}${m[3].padStart(4,'0')}`:null}
const splitList=v=>String(v||'').split(/\s*[;,\n|]\s*/).map(x=>x.trim()).filter(Boolean);
function impParseVal(field,v){
  v=String(v||'').trim();if(!v)return {v:null};
  const pos=s=>{const t=impNorm(s);const p=(CONFIG.positions||[]).find(x=>impNorm(x.name)===t||x.id===t.replace(/ /g,'-'));return p?p.id:/^(tag|tagged)$/.test(t)?'tagged':/^hold$/.test(t)?'hold':null};
  if(field==='position'){const p=pos(v);return p&&p!=='tagged'&&p!=='hold'?{v:p}:{err:`unknown position “${v}”`}}
  if(field.startsWith('cpos:')){const p=pos(v)||(/^(x|yes|y|✓)$/i.test(v)?'tagged':null);return p?{v:p}:{err:`unknown position “${v}”`}}
  if(field==='priority'){const t=impNorm(v);const p=(CONFIG.priorities||[]).find(x=>impNorm(x.name)===t||x.id===t);return p?{v:p.id}:{err:`unknown priority “${v}”`}}
  if(field==='departments'){const out=[],bad=[];for(const x of splitList(v)){const d=billDepts().find(d=>impNorm(d.name)===impNorm(x)||d.id===impNorm(x));d?out.push(d.id):bad.push(x)}return bad.length?{v:out,err:`unknown department ${bad.map(x=>`“${x}”`).join(', ')}`}:{v:out}}
  if(field==='divisions'){const ok=new Set(billDivs().map(d=>d.id));const out=[],bad=[];for(const x of splitList(v)){const m=(typeof fhMatchDivs==='function'?fhMatchDivs(x):[]).filter(d=>ok.has(d));m.length?out.push(m[0]):bad.push(x)}return bad.length?{v:[...new Set(out)],err:`unknown division ${bad.map(x=>`“${x}”`).join(', ')}`}:{v:[...new Set(out)]}}
  if(field==='assignees'){const out=[],bad=[];for(const x of splitList(v)){const p=(PEOPLE||[]).find(n=>impNorm(n)===impNorm(x)||impNorm(pn(n))===impNorm(x));p?out.push(p):bad.push(x)}return bad.length?{v:out,err:`not in the people list: ${bad.map(x=>`“${x}”`).join(', ')}`}:{v:out}}
  return {v:v.slice(0,field==='note'?5000:3000)};
}
// The office's current value for a field, in the same shape the sheet gives.
function impCur(o,field){o=o||{};if(field.startsWith('cpos:')){const c=(o.cpos||{})[field.slice(5)];return c?c.pos:null}
  return {position:o.position||null,departments:o.departments||[],divisions:o.divisions||[],assignees:o.assignees||[],note:o.note||'',agAction:o.agAction||'',priority:o.priority||null}[field]}
const impEmpty=v=>v==null||v===''||(Array.isArray(v)&&!v.length);
const impSame=(a,b)=>Array.isArray(a)||Array.isArray(b)?JSON.stringify([...(a||[])].sort())===JSON.stringify([...(b||[])].sort()):(a||'')===(b||'');
function impAnalyze(){
  const S=UI.session;const have=new Set((BILLS[S]||[]).filter(b=>!b.file).map(b=>b.key));
  const numCol=IMP.map.indexOf('num');if(numCol<0)return [];
  return IMP.body.map((r,i)=>{
    const key=impBillKey(r[numCol],S);
    if(!key)return {i,raw:r[numCol],kind:'skip',note:'no bill number'};
    if(!have.has(key))return {i,key,raw:r[numCol],kind:'error',note:`${shortNum(key.split('/')[1])} isn’t a ${sessName(S)} bill`};
    const o=OFFICE[key];const diffs=[],errs=[];let conflict=false;
    IMP.map.forEach((f,j)=>{if(f==='ignore'||f==='num')return;const p=impParseVal(f,r[j]);if(p.err)errs.push(p.err);if(impEmpty(p.v))return;const cur=impCur(o,f);if(impSame(cur,p.v))return;const c=!impEmpty(cur);if(c)conflict=true;diffs.push({f,v:p.v,cur,c})});
    const kind=errs.length&&!diffs.length?'error':!diffs.length?'same':conflict?'conflict':!o?'new':'update';
    return {i,key,raw:r[numCol],kind,diffs,note:errs.join('; '),win:IMP.win[i]||'sheet'};
  });
}
const IMP_KIND={new:['pass','New'],update:['ink','Updates'],conflict:['warn','Conflict'],same:['muted','No change'],error:['warn','Error'],skip:['muted','Skipped']};
const impFmt=(f,v)=>v==null?'—':Array.isArray(v)?v.map(x=>f==='departments'?deptName(x):f==='divisions'?divName(x):pn(x)).join(', ')||'—':f==='position'||f.startsWith('cpos:')?(v==='tagged'?'Tagged':v==='hold'?'Hold':posName(v)||v):f==='priority'?priName(v)||v:String(v).slice(0,80);
function fhaImportCard(){
  const m=FHA.imp||{};let body='';
  if(IMP&&IMP.err)body=`<p class="small" style="color:var(--maroon)">${esc(IMP.err)}</p>`;
  else if(IMP){const rows=impAnalyze();const n=k=>rows.filter(r=>r.kind===k).length;
    body=`<span class="flabel">Match the columns <span class="tiny muted">(${esc(IMP.file)})</span></span><div class="tablewrap" style="border:0"><table class="compact"><thead><tr>${IMP.head.map(h=>`<th>${esc(h||'—')}</th>`).join('')}</tr></thead><tbody><tr>${IMP.head.map((h,j)=>`<td><select data-impcol="${j}" aria-label="Column ${esc(h)}">${impFields().map(([k,l])=>`<option value="${k}" ${IMP.map[j]===k?'selected':''}>${esc(l)}</option>`).join('')}</select></td>`).join('')}</tr></tbody></table></div>
     ${IMP.map.includes('num')?`<p class="small">${['new','update','conflict','same','error','skip'].filter(n).map(k=>`<span class="pill ${IMP_KIND[k][0]}">${IMP_KIND[k][1]}: ${n(k)}</span>`).join(' ')} <span class="tiny muted">Bills are matched in the ${esc(sessName(UI.session))}.</span></p>
     ${n('conflict')?`<p class="small"><b>Conflicts</b> are bills where Deseret Docket already has a different value. Pick which wins for each, or <button class="linkbtn" id="impAllSheet">let the sheet win for all</button> · <button class="linkbtn" id="impAllDD">keep Deseret Docket for all</button>.</p>`:''}
     <div class="tablewrap" style="border:0;max-height:420px;overflow:auto"><table class="compact"><thead><tr><th>Row</th><th>Bill</th><th>Result</th><th>Changes (Deseret Docket → sheet)</th><th></th></tr></thead><tbody>${rows.filter(r=>r.kind!=='skip').slice(0,400).map(r=>`<tr><td class="tiny">${r.i+1}</td><td>${esc(r.key?shortNum(r.key.split('/')[1]):r.raw)}</td><td><span class="pill ${IMP_KIND[r.kind][0]}">${IMP_KIND[r.kind][1]}</span></td>
       <td class="small">${(r.diffs||[]).map(d=>`<div>${esc((impFields().find(x=>x[0]===d.f)||[])[1]||d.f)}: ${d.c?`<s class="muted">${esc(impFmt(d.f,d.cur))}</s> → `:''}<b>${esc(impFmt(d.f,d.v))}</b></div>`).join('')}${r.note?`<div style="color:var(--maroon)">${esc(r.note)}</div>`:''}</td>
       <td>${r.kind==='conflict'?`<select data-impwin="${r.i}" aria-label="Which wins"><option value="sheet" ${r.win==='sheet'?'selected':''}>Sheet wins</option><option value="dd" ${r.win==='dd'?'selected':''}>Keep Deseret Docket</option></select>`:''}</td></tr>`).join('')}</tbody></table></div>
     <p><button class="btn primary" id="impGo" ${n('new')+n('update')+n('conflict')?'':'disabled'}>Import ${plural(n('new')+n('update')+n('conflict'),'bill')}</button> <button class="btn" id="impCancel">Cancel</button></p>`:'<p class="small rev-banner">Pick which column holds the bill number.</p>'}`;}
  return `<div class="card" id="fhaImport"><h2>Import bill tracker</h2><p class="desc">Move the office’s Excel bill tracker into Deseret Docket: upload the workbook (or a CSV), match its columns to Deseret Docket’s fields, check the preview, then import. Nothing changes until you press Import, and you can undo the last import. The column matches are remembered for next time.</p>
   ${m.undo?`<p class="small">Last import: ${plural(m.undo.n,'bill')}${m.undo.file?` from ${esc(m.undo.file)}`:''}, ${fmtLong(new Date(m.undo.at))} by ${esc(pn(m.undo.by))}. <button class="btn sm danger" id="impUndo">Undo it</button></p>`:''}
   <div class="filters"><div class="field"><label for="impFile">Bill tracker (Excel or CSV)</label><input type="file" id="impFile" accept=".xlsx,.xls,.csv,.txt"></div></div>${body}</div>`;
}

function fhAdminBind(){
  if(!/^#(admin|hive)/.test(location.hash)||!isAdmin())return;
  // interns
  app.querySelectorAll('[data-fhiown]').forEach(x=>x.onchange=()=>{const b=app.querySelector(`[data-fhibox="${CSS.escape(x.dataset.fhiown)}"]`);if(b)b.classList.toggle('hidden',!x.checked)});
  on('fhaInternSave','onclick',async()=>{const pick=n=>[...app.querySelectorAll(`[data-fhip="${CSS.escape(n)}"]`)].filter(x=>x.checked).map(x=>x.value);const people={};
    app.querySelectorAll('[data-fhiown]').forEach(x=>{if(x.checked)people[x.dataset.fhiown]=pick(x.dataset.fhiown)});
    try{FHA.intern=await api('hive/intern',{panels:pick('*'),people});toast('Intern access saved');route(true)}catch(e){toast(e.message)}});
  // rates
  on('rtFile','onchange',async e=>{const f=e.target.files[0];if(!f)return;try{RATEUP=rateParse(await readSheetFile(f),f.name)}catch(err){RATEUP={err:err.message}}route(true)});
  app.querySelectorAll('[data-rtcol]').forEach(s=>s.onchange=()=>{RATEUP.role[+s.dataset.rtcol]=s.value;route(true)});
  app.querySelectorAll('[data-rtcat]').forEach(s=>s.onchange=()=>{RATEUP.cats[+s.dataset.rtcat]=s.value;route(true)});
  on('rtFy','onchange',e=>{RATEUP.fy=e.target.value});
  on('rtCancel','onclick',()=>{RATEUP=null;route(true)});
  on('rtSave','onclick',async()=>{const rows=rateRows().filter(r=>r.cat);try{const j=await api('hive/rates',{fy:$('rtFy').value||'FY27',file:RATEUP.file,rows});FHA.rates={rates:j.rates,history:j.history};RATEUP=null;toast(`Saved ${plural(rows.length,'rate')}`);route(true)}catch(e){toast(e.message)}});
  // FiNS
  on('fiToggle','onclick',async()=>{try{const j=await api('hive/fins',{action:'toggle',on:!(FHA.fins.cfg||{}).on});FHA.fins.cfg=j.cfg;toast(j.cfg.on?'FiNS intake is on':'FiNS intake is off');route(true)}catch(e){toast(e.message)}});
  on('fiCheck','onclick',async()=>{try{const j=await api('hive/fins',{action:'check'});toast(j.error?j.error:`Checked: ${plural(j.seen||0,'email')}, ${plural(j.added||0,'new card')}`);FHA.fins=await api('hive/fins');if(typeof FH!=='undefined')FH=null;route(true)}catch(e){toast(e.message)}});
  on('fiTest','onclick',async()=>{try{const j=await api('hive/fins',{action:'test',subject:$('fiSubj').value,body:$('fiBody').value,create:$('fiCreate').checked});const p=j.parsed;
    $('fiOut').innerHTML=p?`<dl class="kv small"><dt>Bill</dt><dd>${esc(shortNum(p.num))} (${esc(sessName(p.session))})</dd><dt>Title</dt><dd>${esc(p.title||'—')}</dd><dt>Sponsor</dt><dd>${esc(p.sponsor||'—')}</dd><dt>Analyst</dt><dd>${esc(p.analyst||'—')}</dd><dt>Drafting attorney</dt><dd>${esc(p.attorney||'—')}</dd><dt>Bill page</dt><dd><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a></dd><dt>PDF</dt><dd>${esc(p.pdf)}</dd></dl>${j.made?`<p class="small"><b>${j.made.status==='card'?'Added to the Inbox.':'Not added: '+esc(j.made.note)}</b></p>`:''}`:'<p class="small" style="color:var(--maroon)">That isn’t a “Fiscal Note is Now Public” email, so the site would skip it.</p>';if(j.made&&j.made.status==='card'&&typeof FH!=='undefined')FH=null}catch(e){toast(e.message)}});
  // import
  on('impFile','onchange',async e=>{const f=e.target.files[0];if(!f)return;try{const rows=await readSheetFile(f);const sc=r=>r.filter(h=>h&&impGuess(h,(FHA.imp||{}).mapping)!=='ignore').length;let hi=0;rows.slice(0,8).forEach((r,i)=>{if(sc(r)>sc(rows[hi]))hi=i});const head=rows[hi]||[];
    IMP={file:f.name,head,body:rows.slice(hi+1),map:head.map(h=>impGuess(h,(FHA.imp||{}).mapping)),win:{}}}catch(err){IMP={err:err.message}}route(true)});
  app.querySelectorAll('[data-impcol]').forEach(s=>s.onchange=()=>{IMP.map[+s.dataset.impcol]=s.value;route(true)});
  app.querySelectorAll('[data-impwin]').forEach(s=>s.onchange=()=>{IMP.win[+s.dataset.impwin]=s.value});
  on('impAllSheet','onclick',()=>{impAnalyze().forEach(r=>{if(r.kind==='conflict')IMP.win[r.i]='sheet'});route(true)});
  on('impAllDD','onclick',()=>{impAnalyze().forEach(r=>{if(r.kind==='conflict')IMP.win[r.i]='dd'});route(true)});
  on('impCancel','onclick',()=>{IMP=null;route(true)});
  on('impGo','onclick',async()=>{const rows=[];
    for(const r of impAnalyze()){if(!['new','update','conflict'].includes(r.kind))continue;const ds=r.kind==='conflict'&&IMP.win[r.i]==='dd'?r.diffs.filter(d=>!d.c):r.diffs;if(!ds.length)continue;
      const patch={},cpos={};for(const d of ds){if(d.f.startsWith('cpos:'))cpos[d.f.slice(5)]=d.v;else patch[d.f]=d.v}
      if(Object.keys(cpos).length){const cur=Object.fromEntries(Object.entries((OFFICE[r.key]||{}).cpos||{}).map(([k,v])=>[k,v.pos]));patch.cpos={...cur,...cpos}}
      rows.push({key:r.key,patch})}
    if(!rows.length){toast('Nothing to import');return}
    if(!confirm(`Import ${plural(rows.length,'bill')} from ${IMP.file}? You can undo it afterward.`))return;
    const mapping=Object.fromEntries(IMP.head.map((h,j)=>[h,IMP.map[j]]).filter(([h])=>h));
    try{const j=await api('bills/import',{rows,file:IMP.file,mapping});toast(`Imported: ${j.changed} changed, ${j.same} already matched${j.errors.length?`, ${j.errors.length} couldn’t be saved`:''}`);if(j.errors.length)console.warn(j.errors);IMP=null;FHA.imp=await api('bills/import');await pullOffice(false);route(true)}catch(e){toast(e.message)}});
  on('impUndo','onclick',async()=>{if(!confirm('Undo the last bill tracker import? Every bill it changed goes back to what it was before.'))return;try{const j=await api('bills/import',{undo:true});toast(`Undone: ${plural(j.undone,'bill')}`);FHA.imp=await api('bills/import');await pullOffice(false);route(true)}catch(e){toast(e.message)}});
}
