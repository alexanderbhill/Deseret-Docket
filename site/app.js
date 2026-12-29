/* Deseret Docket. One page, no build step. Bill data comes from data/*.json (rebuilt by the weekday
   update); the office's own information comes from /api, only for signed-in accounts allowed to see it. */
'use strict';

/* ===================== HELPERS ===================== */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_AP=['Jan.','Feb.','March','April','May','June','July','Aug.','Sept.','Oct.','Nov.','Dec.'];
const WD=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const pd=s=>{if(!s)return null;const m=String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);return m?new Date(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0)):null};
const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fmtMD=d=>`${d.getMonth()+1}/${d.getDate()}`;
const fmtMDY=d=>`${d.getMonth()+1}/${d.getDate()}/${d.getFullYear()}`;
const fmtLong=d=>`${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
function fmtTime(d){let h=d.getHours(),m=String(d.getMinutes()).padStart(2,'0');const ap=h>=12?'p.m.':'a.m.';h=h%12||12;return `${h}:${m} ${ap}`}
const fmtAP=d=>`${MONTHS_AP[d.getMonth()]} ${d.getDate()}, ${fmtTime(d)}`;
const TODAY=new Date();TODAY.setHours(0,0,0,0);
const todayStr=ymd(TODAY);
const money=(v,short)=>{if(v==null||isNaN(v))return '—';const a=Math.abs(v);let s;
  if(short&&a>=1e9)s='$'+(a/1e9).toFixed(a>=1e10?1:2)+'B';else if(short&&a>=1e6)s='$'+(a/1e6).toFixed(a>=1e8?0:1)+'M';else if(short&&a>=1e4)s='$'+Math.round(a/1e3)+'K';else s='$'+Math.round(a).toLocaleString();
  return (v<0?'−':'')+s};
const plural=(n,w,p)=>`${n.toLocaleString()} ${n===1?w:(p||w+'s')}`;
const shortNum=n=>{const m=String(n||'').match(/^([A-Z]+)0*(\d+)$/);return m?`${m[1]} ${m[2]}`:n};
const $=id=>document.getElementById(id);
const app=$('app');
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2800)}
const lsGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const BEE=`<svg viewBox="0 0 32 32" aria-hidden="true" class="bee"><g class="wings"><ellipse cx="13.2" cy="9.6" rx="4.4" ry="7.2" transform="rotate(-28 13.2 9.6)"/><ellipse cx="19" cy="10.2" rx="3.6" ry="6.2" transform="rotate(22 19 10.2)"/></g><path class="feelers" d="M5.4 15.4C4.6 12.6 3.2 11.4 1.6 11.2M7.2 14.6C7.4 11.8 8.4 10.4 9.8 9.8" fill="none"/><ellipse class="body" cx="16.6" cy="19.6" rx="10.2" ry="6.6"/><clipPath id="beeclip"><ellipse cx="16.6" cy="19.6" rx="10.2" ry="6.6"/></clipPath><path class="stripe" d="M12.3 13.5h3.1v12.2h-3.1zM18.4 13.1h3.1v13h-3.1z" clip-path="url(#beeclip)"/><path class="stripe" d="M26.6 18.6l4 1-4 1.2z"/><circle class="head" cx="6.3" cy="18.6" r="3.9"/><circle class="eye" cx="5.2" cy="17.8" r="0.9"/></svg>`;

/* ===================== DATA ===================== */
let INDEX=null, CONFIG=null, LEGS=null, BUDGET=null, WHERE=null;
const BILLS={}, FILES={}, BYKEY={}, TEXT={}, TEXTSTATE={}, TX={};
async function getJSON(p){const r=await fetch(p,{cache:'no-cache'});if(!r.ok)throw new Error(p+' '+r.status);return r.json()}
function toBill(session,r){return {key:`${session}/${r.n}`,session,num:r.n,file:false,title:r.t,sponsor:r.sp,floor:r.fl,spH:r.spH||(/^Rep\./.test(r.sp)?'H':/^Sen\./.test(r.sp)?'S':''),flH:r.flH||(/^Rep\./.test(r.fl||'')?'H':/^Sen\./.test(r.fl||'')?'S':''),spId:r.spId||'',flId:r.flId||'',version:r.ver,act:r.act,own:r.own,date:pd(r.date),description:r.gd,hist:r.hist||[],vers:r.vers||[],docs:r.docs||[],ag:r.ag||[],secs:r.secs||[],subj:r.subj||[],ch:r.ch||[],tx:r.tx||[],agm:r.agm||0,txc:r.txc,fn:r.fn||null,vd:r.vd||null,cmp:r.cmp||null,sug:r.sug||[],cj:!!r.cj,tid:r.tid||'',cosp:r.cosp||[],rc:r.rc||[],fa:r.fa||'',agd:r.agd||[]}}
function toFile(session,f){const seen=f.seen||'';return {key:`${session}/F-${f.tid}`,session,num:'',file:true,title:f.t,sponsor:f.sp,floor:'',spH:f.spH,flH:'',version:'',act:f.st||'In Process',own:'Bill drafting (not numbered yet)',date:pd(seen),description:'',hist:[],vers:[],docs:[],ag:[],secs:[],subj:[],ch:seen?[[seen,'New bill file',`Bill file opened: “${f.t}”.`]].concat(f.stCh?[[f.stCh,'Status',f.st]]:[]):[],tx:[],agm:0,fn:null,vd:null,cmp:null,sug:f.sug||[],cj:!!f.cj,tid:f.tid,cosp:[],rc:[],agd:[],seen}}
function loadTx(session,chunk){const k=session+'/'+chunk;if(!TX[k])TX[k]=getJSON(`data/${session}/tx-${chunk}.json`);return TX[k]}
async function loadSession(s){
  if(BILLS[s]) return;
  const meta=INDEX.sessions.find(x=>x.id===s)||{};
  const [rows,files]=await Promise.all([meta.count?getJSON(`data/${s}/bills.json`):[], getJSON(`data/${s}/files.json`).catch(()=>({files:[]}))]);
  BILLS[s]=rows.map(r=>toBill(s,r)); FILES[s]=(files.files||[]).map(f=>toFile(s,f));
  BILLS[s].forEach(b=>BYKEY[b.key]=b); FILES[s].forEach(b=>BYKEY[b.key]=b);
  TEXT[s]={}; TEXTSTATE[s]={loaded:0,total:meta.textFiles||0};
  for(let i=0;i<(meta.textFiles||0);i++){
    getJSON(`data/${s}/text-${i}.json`).then(chunk=>{Object.assign(TEXT[s],chunk);TEXTSTATE[s].loaded++;matchCache.clear();if(booted&&TEXTSTATE[s].loaded===TEXTSTATE[s].total)route(true)}).catch(()=>{TEXTSTATE[s].loaded++});
  }
}
const textReady=s=>{const t=TEXTSTATE[s];return !t||t.loaded>=t.total};
const allRows=s=>[...(BILLS[s]||[]),...(FILES[s]||[])];
const deptName=id=>(CONFIG.departments.find(d=>d.id===id)||{}).name||id;
const deptColor=id=>(CONFIG.departments.find(d=>d.id===id)||{}).color||'var(--muted)';
// Executive (and any department with "designate": false) is used for accounts, Hive and the org chart, never as a bill designation.
const billDepts=()=>CONFIG.departments.filter(d=>d.designate!==false);
// A division with "designate": false (Administration → Finance) is for accounts and Hive routing only, like Executive.
const billDivs=()=>{const ok=new Set(billDepts().map(d=>d.id));return CONFIG.divisions.filter(d=>ok.has(d.dept)&&d.designate!==false&&!d.hidden)};
// Admin → Office divisions: divisions an admin added (with ids that start od-) and ones taken off the lists. A hidden
// division keeps its name wherever it's already used; it just isn't offered.
let ORGDIVS={add:[],hide:[]},BASEDIVS=null;
function applyOrgDivs(o){ORGDIVS=o||{add:[],hide:[]};if(!CONFIG)return;if(!BASEDIVS)BASEDIVS=CONFIG.divisions.slice();const hide=new Set(ORGDIVS.hide||[]),have=new Set(BASEDIVS.map(d=>d.id)),depts=new Set(CONFIG.departments.map(d=>d.id));
  CONFIG.divisions=[...BASEDIVS.map(d=>hide.has(d.id)?{...d,hidden:true}:{...d,hidden:false}),...(ORGDIVS.add||[]).filter(d=>depts.has(d.dept)&&!have.has(d.id)).map(d=>({...d,keywords:[],codes:[],added:true,hidden:hide.has(d.id)}))]}
const ORG_FIXED=['ex-executive','ex-aide','ex-cdag','ex-der','ex-intern','ex-lead-intern'];
function adminOrgHTML(){
  const depts=CONFIG.departments;
  return `<div class="card" id="orgCard"><h2>Office divisions</h2><p class="desc">The sections people can list on their accounts (and that the Bills page offers). Add one a department is missing, or take one off the lists; anything already set to it keeps its name.</p>
   ${depts.map(d=>`<details class="org-dept" data-keep="org-${esc(d.id)}"><summary><span class="dot" style="--c:${d.color}"></span><b>${esc(d.name)}</b> <span class="tiny muted">${plural(CONFIG.divisions.filter(x=>x.dept===d.id&&!x.hidden).length,'division')}</span></summary>
    <div class="org-list">${CONFIG.divisions.filter(x=>x.dept===d.id).map(x=>`<div class="org-row ${x.hidden?'off':''}"><span>${esc(x.name)}${x.added?' <span class="pill muted">Added</span>':''}${x.hidden?' <span class="pill warn">Off the list</span>':''}</span><span class="org-act">${ORG_FIXED.includes(x.id)?'<span class="tiny muted">Built in</span>':x.hidden?`<button type="button" class="btn sm" data-org="show|${esc(x.id)}">Put back</button>`:`<button type="button" class="btn sm" data-org="hide|${esc(x.id)}">Take off the list</button>`}${x.added&&!ORG_FIXED.includes(x.id)?`<button type="button" class="btn sm danger" data-org="delete|${esc(x.id)}">Delete</button>`:''}</span></div>`).join('')}</div>
    <form class="org-add filters" data-orgdept="${esc(d.id)}"><div class="field grow"><label class="tiny" for="orgN-${esc(d.id)}">Add a division to ${esc(d.name)}</label><input id="orgN-${esc(d.id)}" maxlength="80" placeholder="Division name"></div><button class="btn sm primary">${ic('plus')}Add</button></form></details>`).join('')}</div>`;
}
// Hive custom divisions (added under Hive → Settings) are looked up here too.
let FH_CUSTOM=[];
// Permanent Hive sections (config.json → hiveSections): routing units that aren't divisions on the office's list.
const HIVE_PERM='hive-sections';let _HSECS=null;
const hiveSecs=()=>_HSECS||(CONFIG?(_HSECS=(((CONFIG.hiveSections||{}).divisions)||[]).map(d=>({id:d.id,name:d.name,dept:HIVE_PERM}))):[]);
const divById=id=>CONFIG.divisions.find(d=>d.id===id)||hiveSecs().find(d=>d.id===id)||FH_CUSTOM.find(d=>d.id===id);
const divName=id=>(divById(id)||{}).name||id;
const priName=id=>(CONFIG.priorities.find(p=>p.id===id)||{}).name||'';
const priColor=id=>(CONFIG.priorities.find(p=>p.id===id)||{}).color||'var(--muted)';
const posName=id=>((CONFIG.positions||[]).find(p=>p.id===id)||{}).name||'';
const posColor=id=>((CONFIG.positions||[]).find(p=>p.id===id)||{}).color||'var(--muted)';
const legById=id=>(LEGS||[]).find(l=>l.id===id);

/* ===================== ACCOUNT & OFFICE DATA ===================== */
// ME: null for guests. Guests see public bill information only, and nothing they change is saved.
let ME=null; const OFFICE={}; let PEOPLE=[], NAMES={}, officeSig='';
// A person's full name from their username ("jdoe" → "Jane Doe"). Anything that isn't a username shows as written.
const pn=u=>{if(!u)return '';const k=String(u).toLowerCase();return NAMES[k]||(ME&&k===ME.user&&ME.display)||String(u)};
const byPeople=(a,b)=>pn(a).localeCompare(pn(b));
const isAdmin=()=>ME&&ME.role==='admin';
// Session wrap-up shows from the last week of a session (and for a few months after), or when an admin turns it on.
function wrapVisible(){if(ME&&ME.flags&&ME.flags.wrap)return true;const now=Date.now();return Object.values((CONFIG&&CONFIG.sessions)||{}).some(x=>{const d=pd(x.sineDie);return d&&now>=d-7*864e5&&now<=d+120*864e5})}
// The Hive: admins, accounts with "Can open the Hive" (the Executive Team gets it automatically), and
// interns an admin has given some panels to look at (Admin → Edit). The Bills-page column alone doesn't count.
// The Apis tab: only the aide-de-camp (Executive → Aide-de-camp) has it. It opens /apis/, which checks again on the server (functions/apis; the pages are in site/apis).
const canApis=()=>!!ME&&!!(ME.perms&&ME.perms.apis);
const canHive=()=>!!ME&&(isAdmin()||!!(ME.perms&&ME.perms.hive)||(Array.isArray(ME.hivePanels)&&ME.hivePanels.some(p=>p!=='billcol')));
const canFnCol=()=>!!ME&&(isAdmin()||!!(ME.perms&&ME.perms.hive)||ME.hivePanels==='all'||!isInternSection(ME.section)||(Array.isArray(ME.hivePanels)&&ME.hivePanels.includes('billcol')));
const canOutreach=()=>!!ME&&(isAdmin()||!!(ME.perms&&ME.perms.outreach));
const canInterim=()=>!!ME&&(isAdmin()||!!(ME.perms&&(ME.perms.interim===undefined?ME.perms.outreach:ME.perms.interim)));
let ADMIN_PENDING=0;
const P=()=>ME?ME.perms:{edit:false,fields:[],seePriority:false,seeNotes:false,scope:'all'};
const canSee=f=>!!ME&&(f==='priority'?isAdmin()||P().seePriority:f==='note'?isAdmin()||P().seeNotes:true);
const canEdit=f=>!!ME&&(isAdmin()||(P().edit&&P().fields.includes(f)&&canSee(f)));
async function api(path,body){
  const opt=body?{method:'POST',headers:{'Content-Type':'application/json','X-Docket':'1'},body:JSON.stringify(body),credentials:'same-origin'}:{credentials:'same-origin',cache:'no-store'};
  const r=await fetch('/api/'+path,opt); const j=await r.json().catch(()=>({}));
  if(r.status===401&&ME){ME=null;toast('You were signed out. Sign in again to keep editing.');route()}
  if(!r.ok) throw new Error(j.error||('error '+r.status)); return j;
}
// The office row for a bill. A bill file's information follows it once it gets a number.
function off(b){const o=OFFICE[b.key];if(o)return o;if(!b.file&&b.tid){const f=OFFICE[`${b.session}/F-${b.tid}`];if(f)return f}return null}
const deptsOf=b=>(off(b)||{}).departments||[];
const divsOf=b=>(off(b)||{}).divisions||[];
const desigOf=b=>(off(b)||{}).designations||[];
// Outside committees' positions: { ULELC: {pos:'oppose', by, at, src}, ... }. A designation with no
// recorded position shows as "tagged".
const cposOf=b=>{const o=off(b)||{};const c={...(o.cpos||{})};for(const d of (o.designations||[]))if(!c[d])c[d]={pos:'tagged'};return c};
const desigName=id=>((CONFIG.designations||[]).find(d=>d.id===id)||{}).name||id;
const cposLabel=p=>p==='tagged'?'Tagged, no position yet':p==='hold'?'Hold':posName(p)||p;
function cposChips(b){const c=cposOf(b);const ks=(CONFIG.designations||[]).map(d=>d.id).filter(k=>c[k]);
  return ks.length?`<div class="cpos">${ks.map(k=>{const x=c[k];return `<span class="cp ${x.pos==='tagged'?'tg':''}" style="--c:${x.pos==='tagged'?'var(--line-2)':posColor(x.pos)}" title="${esc(((CONFIG.designations||[]).find(d=>d.id===k)||{}).full||k)}: ${esc(x.raw&&x.raw.toLowerCase()!==cposLabel(x.pos).toLowerCase()?`${x.raw} (${cposLabel(x.pos)})`:cposLabel(x.pos))}${x.src&&x.src!=='manual'?' (from '+esc(x.src)+')':''}${x.note?'\n'+esc(x.note):''}"><b>${esc(desigName(k))}</b>${x.pos==='tagged'?'':' '+esc(x.pos==='hold'?'Hold':posName(x.pos))}</span>`}).join('')}</div>`:''}
const priOf=b=>canSee('priority')?((off(b)||{}).priority||null):null;
const noteOf=b=>canSee('note')?((off(b)||{}).note||''):'';
const assignOf=b=>(off(b)||{}).assignees||[];
const posOf=b=>(off(b)||{}).position||null;
const agActOf=b=>(off(b)||{}).agAction||'';
const onOffice=b=>{const o=off(b);return !!o&&!!((o.departments||[]).length||(o.divisions||[]).length||(o.designations||[]).length||Object.keys(o.cpos||{}).length||(o.priority&&o.priority!=='notrelevant')||(o.assignees||[]).length||o.note||o.position||o.agAction)};
const mineAssigned=b=>!!ME&&assignOf(b).some(a=>[ME.user,(ME.display||'').toLowerCase()].includes(String(a).toLowerCase()));
async function pullOffice(soft){
  if(!ME) return;
  const wv=WATCHV;
  try{const st=await api('state');ME.people=st.people;PEOPLE=st.people||[];if(st.names)NAMES=st.names;
    if(wv!==WATCHV)st.watching=[...WATCHING]; // an eye was clicked while this was loading: keep what's on screen
    const sig=JSON.stringify([st.bills,st.watching]);
    if(sig!==officeSig){officeSig=sig;for(const k of Object.keys(OFFICE))delete OFFICE[k];Object.assign(OFFICE,st.bills||{});
      WATCHING=new Set(st.watching||[]);
      if(soft)route(true)}
    if(st.prefs&&st.prefs.cols&&!prefsLoaded){prefsLoaded=true;if(st.prefs.v===LAYOUT_VER){COLS={v:LAYOUT_VER,order:mergeCols(st.prefs.cols),hidden:st.prefs.hidden||[]};lsSet(colKey(),COLS);if(soft)route(true)}}
  }catch(e){if(soft)toast('Couldn’t refresh the office list: '+e.message)}
}
let prefsLoaded=false;
async function saveBill(b,patch){
  if(!ME){toast('Sign in to save office information. As a guest, nothing is saved.');return false}
  let key=b.key;
  // first change to a numbered bill whose information lives on its bill file: copy it over
  if(!OFFICE[b.key]&&off(b)){const o=off(b);patch={departments:o.departments,divisions:o.divisions,...(o.cpos&&Object.keys(o.cpos).length?{cpos:Object.fromEntries(Object.entries(o.cpos).map(([k,v])=>[k,v.pos]))}:{designations:o.designations}),assignees:o.assignees,position:o.position,agAction:o.agAction,...(canEdit('priority')?{priority:o.priority}:{}),...(canEdit('note')?{note:o.note}:{}),...patch};
    for(const f of Object.keys(patch))if(!canEdit(f))delete patch[f]}
  try{const r=await api('bill',{key,...patch});OFFICE[key]=r.row;officeSig='';return true}
  catch(e){toast(`Couldn’t save that (${e.message}).`);return false}
}

/* ===================== WATCHING ===================== */
// Each person's own list of bills to keep an eye on: the eye in the Watching column (and on the bill's page).
// Saved to their account. A bill file someone is watching stays watched once it gets a number.
let WATCHING=new Set(), WATCHV=0, WATCHQ=Promise.resolve();
const watchKeys=b=>[b.key,...(!b.file&&b.tid?[`${b.session}/F-${b.tid}`]:[])];
const isWatching=b=>!!ME&&watchKeys(b).some(k=>WATCHING.has(k));
const eyeTitle=(b,on)=>`${on?'Watching':'Watch'} ${b.num?shortNum(b.num):'this bill file'}`;
function eyeBtn(b,label){const on=isWatching(b);return `<button type="button" class="eyebtn ${on?'on':''} ${label?'btn sm':''}" data-watching="${esc(b.key)}" aria-pressed="${on}" ${label?'':`aria-label="${esc(eyeTitle(b,false))}"`} title="${on?'On your Watching list. Click to take it off.':'Click to add it to your Watching list.'}">${ic('eye')}${label?`<span>${on?'Watching':'Watch'}</span>`:''}</button>`}
function paintEyes(b){const on=isWatching(b);document.querySelectorAll(`[data-watching="${CSS.escape(b.key)}"]`).forEach(x=>{x.classList.toggle('on',on);x.setAttribute('aria-pressed',on);x.title=on?'On your Watching list. Click to take it off.':'Click to add it to your Watching list.';const s=x.querySelector('span');if(s)s.textContent=on?'Watching':'Watch'})}
// The eye changes at once and the row stays where it is; the table re-sorts the next time it's drawn. Saves go in order.
function toggleWatching(b){
  if(!ME)return;const on=!isWatching(b),keys=on?[b.key]:watchKeys(b).filter(k=>WATCHING.has(k));
  const apply=o=>{WATCHV++;keys.forEach(k=>o?WATCHING.add(k):WATCHING.delete(k));paintEyes(b)};
  apply(on);
  WATCHQ=WATCHQ.then(()=>api('watching',{keys,on})).then(()=>{WATCHV++}).catch(e=>{apply(!on);toast(`Couldn’t save that (${e.message}).`)});
}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-watching]');if(!t)return;e.preventDefault();const b=BYKEY[t.dataset.watching];if(b)toggleWatching(b)});

/* ===================== FIND: bill details, Utah Code sections and words in the bill text ===================== */
// Whole words in any capitalization, across line breaks; a plural or possessive counts ("firearm" finds "firearms").
function termRe(t){t=t.trim();const parts=t.split(/\s+/).map(p=>p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/['’]/g,"['’]"));return new RegExp((/^\w/.test(t)?'\\b':'')+parts.join('\\s+')+(/\w$/.test(t)?"(?:['’]s|e?s)?\\b":''),'i')}
const STRIP_ALL=/[\u0001\u0002]/g, CUT_STRUCK=/\u0001[^\u0002]*\u0002/g;
const matchCache=new Map(); let msig='';
const billNumQ=q=>{const m=q.toLowerCase().replace(/\./g,'').match(/^(hb|sb|hcr|scr|hjr|sjr|hr|sr)\s*0*(\d{1,4})$/);return m?m[1]+m[2].padStart(m[1].length===2&&m[1][1]==='b'?4:3,'0'):''};
// "13-11", "Title 13", "Title 13, Chapter 11", "Section 76-5-102(2)", "§ 76-5", "26B". A plain number ("101") isn't a Code search.
function codeQ(q){
  q=q.replace(/\btitle\s+(\w+)\s*,?\s*chapter\s+(\w+)/i,'$1-$2').replace(/[‐-–]/g,'-');
  const m=q.match(/^((?:utah code(?: ann\.?)?|u\.?\s?c\.?(?:\s?a\.?)?|code|sections?|sec\.?|§+|title|chapter)\s*)*((?:[hj]r)?\d+[a-z]?(?:-\d+[a-z]?(?:-\d+[a-z]?(?:\.\d+)?)?)?)(?:\([0-9a-z]+\))*$/i);
  return m&&(m[1]||m[2].includes('-')||/^\d+[a-z]$/i.test(m[2]))?m[2].toLowerCase():''}
const billDetails=b=>[agActOf(b),posName(posOf(b)),b.num,b.title,b.sponsor,b.floor,b.own,b.act,b.description,noteOf(b),deptsOf(b).map(deptName).join(' '),divsOf(b).map(divName).join(' '),desigOf(b).join(' '),assignOf(b).join(' '),assignOf(b).map(pn).join(' ')];
const billHay=b=>billDetails(b).join(' ').toLowerCase();
// What's in the Find box, as one or more searches. Commas mean "any of these", unless the whole thing is a name or title.
// One that uses a connector (search.js: &, /10, +s, %, enforc! …) has q, and is looked for in the bill as a whole.
let SRCH={sig:null,t:[]};
function searchTerms(){
  const q=(FLT.find||'').trim().replace(/\s+/g,' '),sig=q+'|'+UI.session+'|'+(BILLS[UI.session]||[]).length;if(SRCH.sig===sig)return SRCH.t;
  const one=!DocketSearch.hasOps(q)&&(!q.includes(',')||codeQ(q)||allRows(UI.session).some(b=>[b.title,b.sponsor,b.floor,b.own,b.description].join('\n').toLowerCase().includes(q.toLowerCase())));
  const t=(one?[q]:DocketSearch.split(q)).map(x=>x.trim()).filter(Boolean).map(raw=>{
    if(DocketSearch.hasOps(raw)){const c=DocketSearch.compile(raw);return {raw:c.raw,code:'',meta:'',re:c.re,q:c,err:c.err}}
    const num=billNumQ(raw),code=num?'':codeQ(raw),bare=raw.replace(/^["“]|["”]$/g,'').trim();
    return {raw:bare,code,meta:num||bare.toLowerCase(),re:!num&&!code&&/[a-z].*[a-z]/i.test(bare)?termRe(bare):null}});
  SRCH={sig,t};return t;
}
const detailHit=(b,T)=>{const h=billHay(b);return T.some(t=>t.q?whereHit(b,t)==='details':h.includes(t.meta))};
// Inside a search with connectors, a bill number or a section of Code means the bill itself, not words in it.
const codeKnown=b=>raw=>{const n=billNumQ(raw);if(n)return b.num.toLowerCase()===n;const c=codeQ(raw);return c?(b.secs||[]).some(s=>{s=s.toLowerCase();return s===c||s.startsWith(c+'-')}):undefined};
const billPool=b=>(b.file?null:TEXT[b.session]?.[b.num])||[['Title',b.title||'',''],['General description',b.description||'','']];
// A search with connectors, over the text with the bill's changes marked in it, then again without what it strikes out.
const qFind=(q,text,known)=>DocketSearch.find(q,text.replace(STRIP_ALL,''),known)||(/\u0001/.test(text)?DocketSearch.find(q,text.replace(CUT_STRUCK,' '),known):null);
// Where a search with connectors is met: 'details' (number, title, sponsor, Code section, office information), 'text' when
// it takes the bill text, or ''. The two count together, so "Smith & drone" can be a sponsor and a word in the bill.
function whereHit(b,t){
  if(!t.q.ast)return '';if(SRCH.sig!==msig){matchCache.clear();msig=SRCH.sig}
  const k='w|'+t.raw+'|'+b.key;if(matchCache.has(k))return matchCache.get(k);
  const known=codeKnown(b),sep=` ${DocketSearch.SEC} `,det=billDetails(b).filter(Boolean).join(sep),inDet=qFind(t.q,det,known);
  const w=inDet&&!t.q.not?'details':qFind(t.q,det+sep+DocketSearch.doc(billPool(b)).text,known)?(inDet?'details':'text'):'';
  matchCache.set(k,w);return w}
// The places in the bill text that meet it: each is one part of the bill, or the run of parts it takes to get from one word to the other.
function qPlaces(b,t,pool){
  if(!whereHit(b,t))return [];
  const known=codeKnown(b),out=new Map();
  const run=(clean,struck)=>{const parts=pool.map(p=>[p[0],clean(p[1])]),d=DocketSearch.doc(parts);let i=0;
    for(const [s,e] of DocketSearch.find(t.q,d.text,known)||[]){while(i+1<d.at.length&&d.at[i+1]<=s)i++;let j=i;while(j+1<d.at.length&&d.at[j+1]<e)j++;
      const k=i+'-'+j,o=out.get(k);if(o)o.struck=struck&&o.struck;else out.set(k,{term:t.raw,where:pool[i][0],raw:pool.slice(i,j+1).map(p=>p[1]).join(' '),inDef:pool[i][2].includes('d'),struck,t})}};
  run(x=>x.replace(STRIP_ALL,''),true);run(x=>x.replace(CUT_STRUCK,' '),false);return [...out.values()]}
// Every place in the bill that the Find box's words or Code sections turn up (words the bill strikes out count too).
function matchesFor(b){
  const T=searchTerms(); if(SRCH.sig!==msig){matchCache.clear();msig=SRCH.sig}
  if(!T.length||b.file) return [];
  if(matchCache.has(b.key)) return matchCache.get(b.key);
  const out=[], pool=billPool(b);
  for(const t of T){
    if(t.q){out.push(...qPlaces(b,t,pool));continue}
    if(t.code){for(const c of b.secs){const k=c.toLowerCase();if(k===t.code||k.startsWith(t.code+'-'))out.push({term:t.raw,where:'Section '+c,raw:`Amends, enacts, or repeals Section ${c}.`,code:c})}continue}
    if(!t.re) continue;
    for(const p of pool) if(t.re.test(p[1].replace(STRIP_ALL,''))) out.push({term:t.raw,where:p[0],raw:p[1],inDef:p[2].includes('d'),struck:!t.re.test(p[1].replace(CUT_STRUCK,' ')),t});
  }
  matchCache.set(b.key,out); return out;
}
// Passed or killed, read from the bill's last action and history.
function outcome(b){
  if(b.file) return /abandon|withdrawn/i.test(b.act)?{k:'dead',l:'Abandoned'}:null;
  const acts=[b.act,...b.hist.map(h=>h[1])].join(' | ');
  if(/vetoed/i.test(acts)&&!/override/i.test(acts)) return {k:'dead',l:'Vetoed'};
  if(/governor signed|became law|law without (the )?governor|signed by (the )?governor/i.test(acts)) return {k:'pass',l:'Passed · signed into law'};
  if(/to governor|enrolled bill to printing|enrolled bill returned|received enrolled/i.test(acts)) return {k:'pass',l:'Passed'};
  if(/(house|senate)\/ filed|\bfailed\b|strike enacting clause|tabled|not considered/i.test(b.act||'')) return {k:'dead',l:'Killed'};
  return null;
}
const changedToday=b=>b.ch.some(c=>c[0].slice(0,10)===todayStr);
function nextHearing(b){return b.ag.map(a=>({...a,d:pd(a.date)})).filter(a=>a.d&&a.d>=TODAY).sort((x,y)=>x.d-y.d)[0]}
function lastHearing(b){return b.ag.map(a=>({...a,d:pd(a.date)})).filter(a=>a.d).sort((x,y)=>y.d-x.d)[0]}
const soon=h=>(h.d-TODAY)/864e5<=3;
function committeeOf(b){const h=nextHearing(b)||lastHearing(b);if(h)return h.committee;if(/committee/i.test(b.own||''))return b.own;return ''}
function meetings(session,filter){
  const map=new Map();
  for(const b of (BILLS[session]||[]).filter(filter||(()=>true))) for(const a of b.ag){
    const k=a.id||a.date+a.committee; if(!map.has(k)) map.set(k,{...a,d:pd(a.date),bills:[]}); map.get(k).bills.push(b);
  }
  return [...map.values()];
}
function nextUpdate(){
  const slots=[[6,40],[12,40],[17,25],[19,40]]; const d=new Date();
  for(let i=0;i<8;i++){const day=new Date(d.getFullYear(),d.getMonth(),d.getDate()+i);if(day.getDay()===0||day.getDay()===6)continue;for(const [h,m] of slots){const t=new Date(day);t.setHours(h,m,0,0);if(t>d)return t}}
}

/* ===================== STATE (per browser, not office data) ===================== */
const UI=lsGet('docket-ui-v5',{session:null});
const saveUI=()=>lsSet('docket-ui-v5',UI);
// Deseret Docket shows the 2027 General Session unless someone switches to 2026 under Account → Session data.
const DEFAULT_SESSION='2027GS';
function defaultSession(){
  const yr=+new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',year:'numeric'}).format(new Date());
  const ss=INDEX.sessions, ids=ss.map(x=>x.id);
  if(ids.includes(DEFAULT_SESSION))return DEFAULT_SESSION;
  if(ids.includes(yr+'GS'))return yr+'GS';
  const past=ss.filter(x=>+x.id.slice(0,4)<=yr&&/GS$/.test(x.id)).sort((a,b)=>b.id.localeCompare(a.id))[0];
  return (past||ss.find(x=>x.count>0||x.files>0)||ss[0]).id}
// Remember a session someone chose: on their account when signed in, in this browser for guests.
function pickSession(id){UI.session=id;UI.picked=true;saveUI();if(ME){ME.prefs=ME.prefs||{};ME.prefs.session=id;api('prefs',{session:id}).catch(()=>{})}}
const sessName=id=>{const m=String(id||'').match(/^(\d{4})(GS|S(\d))$/);if(!m)return id;if(m[2]==='GS')return `${m[1]} General Session`;const n=['','First','Second','Third','Fourth','Fifth','Sixth'][+m[3]]||m[3];return `${m[1]} ${n} Special Session`};

/* ===================== COLUMNS ===================== */
const COLDEFS={
  position:{label:'Position',office:true}, num:{label:'Bill #'}, priority:{label:'Office priority',need:'priority'}, title:{label:'Title'}, summary:{label:'Summary'},
  departments:{label:'Department',office:true}, committee:{label:'Committee'}, house:{label:'House'}, senate:{label:'Senate'},
  action:{label:'Last action and location'}, fiscal:{label:'Fiscal impact'}, hearing:{label:'Next hearing'},
  designations:{label:'Association positions',office:true}, assignees:{label:'Assigned to',office:true}, notes:{label:'Notes',need:'note'},
  divisions:{label:'Division',office:true}, agAction:{label:'AG office action'}, sponsor:{label:'Sponsor'},
  fnstatus:{label:'Office fiscal note',office:true,fn:true}, watching:{label:'Watching',office:true},
};
// Bill number, then who's carrying it, then what it is and where it stands, then the office's columns
// (department next to its divisions), then money, timing and people.
const DEFAULT_ORDER=['num','sponsor','title','summary','watching','action','position','priority','departments','divisions','designations','fiscal','fnstatus','hearing','committee','assignees','notes','agAction','house','senate'];
const DEFAULT_HIDDEN=['house','senate'];
const LAYOUT_VER=2; // bump to move everyone onto a new default column order once
const colKey=()=>'docket-cols-v2:'+(ME?ME.user:'guest');
const mergeCols=o=>{o=(o||[]).filter(c=>COLDEFS[c]);for(const c of DEFAULT_ORDER)if(!o.includes(c)){const i=DEFAULT_ORDER.indexOf(c);o.splice(i?o.indexOf(DEFAULT_ORDER[i-1])+1:0,0,c)}return o} // a new column goes right after the one it follows by default;
let COLS={order:DEFAULT_ORDER.slice(),hidden:DEFAULT_HIDDEN.slice()};
function loadCols(){const c=lsGet(colKey(),null);COLS=c&&c.v===LAYOUT_VER?{v:LAYOUT_VER,order:mergeCols(c.order),hidden:c.hidden||[]}:{v:LAYOUT_VER,order:DEFAULT_ORDER.slice(),hidden:DEFAULT_HIDDEN.slice()}}
function saveCols(){COLS.v=LAYOUT_VER;lsSet(colKey(),COLS);if(ME)api('prefs',{cols:COLS.order,hidden:COLS.hidden,v:LAYOUT_VER}).catch(()=>{})}
const colAllowed=c=>{const d=COLDEFS[c];if(d.office&&!ME)return false;if(d.need&&!canSee(d.need))return false;if(d.fn&&!canFnCol())return false;return true};
const visibleCols=()=>COLS.order.filter(c=>colAllowed(c)&&!COLS.hidden.includes(c));

/* ===================== MULTI-SELECT DROPDOWNS ===================== */
// One component for departments, divisions, designations and people, in the table, on the bill page and in filters.
function msOptions(field,b){
  if(field==='departments') return billDepts().map(d=>({v:d.id,l:d.name,c:d.color}));
  if(field==='designations') return CONFIG.designations.map(d=>({v:d.id,l:d.name,t:d.full}));
  if(field==='assignees') return PEOPLE.slice().sort(byPeople).map(p=>({v:p,l:pn(p)}));
  if(field==='divisions'){
    const depts=b?deptsOf(b):FLT.dept;
    const list=depts&&depts.length?billDivs().filter(d=>depts.includes(d.dept)):(b?[]:billDivs());
    return list.map(d=>({v:d.id,l:d.name,g:deptName(d.dept),c:deptColor(d.dept)}));
  }
  if(field==='priority') return CONFIG.priorities.map(p=>({v:p.id,l:p.name,c:p.color}));
  return [];
}
function msLabel(field,v){if(field==='departments')return deptName(v);if(field==='divisions')return divName(v);if(field==='priority')return priName(v);if(field==='assignees')return pn(v);return v}
function msColor(field,v){if(field==='departments')return deptColor(v);if(field==='divisions'){const d=divById(v);return d?deptColor(d.dept):''}if(field==='priority')return priColor(v);return ''}
function msHTML(field,key,selected,editable,ph){
  const chips=selected.length?selected.map(v=>{const c=msColor(field,v);return `<span class="chip">${c?`<span class="dot" style="--c:${c}"></span>`:''}${esc(msLabel(field,v))}</span>`}).join(''):`<span class="ph">${esc(editable?(ph||'Choose…'):'—')}</span>`;
  return `<div class="ms ${editable?'':'ro'}" data-ms="${field}" data-key="${esc(key)}"><button type="button" ${editable?'aria-haspopup="true" aria-expanded="false"':'tabindex="-1" aria-disabled="true"'} aria-label="${esc(COLDEFS[field]?COLDEFS[field].label:field)}">${chips}</button></div>`;
}
let openMS=null;
// Popovers sit above everything (fixed), so a dropdown inside the scrolling table isn't cut off.
function placePop(pop,btn,alignRight){
  const r=btn.getBoundingClientRect(); pop.style.position='fixed';
  const w=Math.min(pop.offsetWidth||300,innerWidth-16);
  let left=alignRight?r.right-w:r.left; left=Math.max(8,Math.min(left,innerWidth-w-8));
  const below=innerHeight-r.bottom-12, above=r.top-12, h=Math.min(pop.scrollHeight,340);
  if(below<Math.min(h,220)&&above>below){pop.style.top='auto';pop.style.bottom=(innerHeight-r.top+4)+'px';pop.style.maxHeight=Math.min(340,above)+'px'}
  else{pop.style.bottom='auto';pop.style.top=(r.bottom+4)+'px';pop.style.maxHeight=Math.min(340,Math.max(160,below))+'px'}
  pop.style.left=left+'px';pop.style.right='auto';
}
window.addEventListener('scroll',()=>{if(openMS&&!openMS.pop.contains(document.activeElement))closeMS()},{passive:true});
document.addEventListener('scroll',e=>{if(openMS&&e.target!==openMS.pop&&!openMS.pop.contains(e.target)&&e.target!==document)closeMS()},true);
function closeMS(){if(openMS){openMS.pop.remove();openMS.btn.setAttribute('aria-expanded','false');const done=openMS.onClose;openMS=null;done&&done()}}
document.addEventListener('click',e=>{if(openMS&&!openMS.wrap.contains(e.target)&&!openMS.pop.contains(e.target))closeMS()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openMS){const b=openMS.btn;closeMS();b.focus()}});
function bindMS(root){
  root.querySelectorAll('.ms:not(.ro)>button').forEach(btn=>btn.onclick=e=>{
    e.stopPropagation();const wrap=btn.parentElement;if(openMS&&openMS.wrap===wrap){closeMS();return}closeMS();
    const field=wrap.dataset.ms,key=wrap.dataset.key;
    const isFilter=key.startsWith('flt:');
    const b=isFilter?null:BYKEY[key];
    let sel=isFilter?(FLT[key.slice(4)]||[]).slice():(field==='departments'?deptsOf(b):field==='divisions'?divsOf(b):field==='designations'?desigOf(b):assignOf(b)).slice();
    const opts=msOptions(field,b);
    const pop=document.createElement('div');pop.className='ms-pop';pop.setAttribute('role','group');
    let html='',lastG=null;
    if(field==='divisions'&&b&&!deptsOf(b).length) html+=`<div class="none">Choose a department first. The divisions in that department will show up here.</div>`;
    for(const o of opts){if(o.g&&o.g!==lastG){html+=`<div class="grp">${esc(o.g)}</div>`;lastG=o.g}
      html+=`<label title="${esc(o.t||'')}"><input type="checkbox" value="${esc(o.v)}" ${sel.includes(o.v)?'checked':''}>${o.c?`<span class="dot" style="--c:${o.c}"></span>`:''}${esc(o.l)}</label>`}
    if(!opts.length&&field==='assignees') html+=`<div class="none">No people yet. An admin can add names on the Admin page.</div>`;
    if(b&&field==='divisions'&&b.sug.length){const s=b.sug.filter(x=>!sel.includes(x));if(s.length)html+=`<div class="grp">Suggested from the bill text</div>`+s.map(x=>`<label><input type="checkbox" value="${esc(x)}" data-sugg="1"><span class="dot" style="--c:${msColor('divisions',x)}"></span>${esc(divName(x))} <span class="tiny muted">(${esc(deptName((divById(x)||{}).dept))})</span></label>`).join('')}
    html+=`<div class="foot"><button type="button" class="linkbtn small" data-clear>Clear</button><button type="button" class="btn sm" data-done>Done</button></div>`;
    pop.innerHTML=html;document.body.appendChild(pop);placePop(pop,btn);btn.setAttribute('aria-expanded','true');
    let dirty=false;
    pop.addEventListener('change',ev=>{const cb=ev.target;if(cb.type!=='checkbox')return;const v=cb.value;
      if(cb.checked){if(!sel.includes(v))sel.push(v)}else sel=sel.filter(x=>x!==v);
      pop.querySelectorAll(`input[value="${CSS.escape(v)}"]`).forEach(x=>x.checked=cb.checked);dirty=true;preview()});
    pop.querySelector('[data-clear]').onclick=()=>{sel=[];pop.querySelectorAll('input').forEach(x=>x.checked=false);dirty=true;preview()};
    pop.querySelector('[data-done]').onclick=()=>{const b2=btn;closeMS();b2.focus()};
    const preview=()=>{btn.innerHTML=sel.length?sel.map(v=>{const c=msColor(field,v);return `<span class="chip">${c?`<span class="dot" style="--c:${c}"></span>`:''}${esc(msLabel(field,v))}</span>`}).join(''):`<span class="ph">Choose…</span>`};
    openMS={wrap,btn,pop,onClose:async()=>{
      if(!dirty)return;
      if(isFilter){FLT[key.slice(4)]=sel;PAGE=1;route();return}
      const patch={[field]:sel};
      if(field==='divisions'){ // a suggested division from another department brings its department along
        const need=[...new Set(sel.map(x=>(divById(x)||{}).dept).filter(Boolean))].filter(d=>!deptsOf(b).includes(d));
        if(need.length&&canEdit('departments'))patch.departments=[...deptsOf(b),...need];
      }
      if(field==='departments'){const keep=divsOf(b).filter(x=>sel.includes((divById(x)||{}).dept));if(keep.length!==divsOf(b).length&&canEdit('divisions'))patch.divisions=keep}
      if(await saveBill(b,patch)){toast(`${b.num?shortNum(b.num):'Bill file'}: ${COLDEFS[field]?COLDEFS[field].label.toLowerCase():field} saved`)}
      route(true);
    }};
    const first=pop.querySelector('input');first&&first.focus();
  });
}

/* ===================== SHELL ===================== */
const billHref=b=>b.file?`#bill-${b.session}-F-${b.tid}`:`#bill-${b.session}-${b.num}`;
const billLabel=b=>b.file?'Bill file':shortNum(b.num);
function shell(active,inner,compact){
  const S=UI.session, bills=BILLS[S]||[], files=FILES[S]||[];
  const u=new Date(INDEX.updated), nu=nextUpdate();
  const tracked=ME?allRows(S).filter(onOffice):[];
  const changed=(ME?tracked:bills).filter(changedToday).length;
  let sum=`<b>${bills.length.toLocaleString()}</b> numbered bill${bills.length===1?'':'s'} in the ${esc(sessName(S))}`;
  if(files.length) sum+=` and <b>${files.length.toLocaleString()}</b> bill file${files.length===1?'':'s'} still waiting for a number`;
  sum+='. ';
  if(ME) sum+=`The office is tracking <b>${tracked.length.toLocaleString()}</b>; <b>${changed}</b> changed today.`;
  else if(changed) sum+=`<b>${changed}</b> changed today.`;
  const sched=`Live data from the Utah Legislature, rechecked weekdays at about 6:40 a.m., 12:40 p.m., 5:25 p.m. and 7:40 p.m.${nu?` Next check: ${ymd(nu)===todayStr?'today':WD[nu.getDay()]} at ${fmtTime(nu)}.`:''}`;
  const fine=ME?'':`You’re browsing as a guest: every bill, hearing, and budget figure here is public. <a href="/login?next=${encodeURIComponent('/'+location.hash)}">Sign in</a> to see the office’s departments, designations, and notes. Nothing you change as a guest is saved.`;
  const tabs=[...(canApis()?[['apis','Apis']]:[]),['updates','Updates'],['bills','Bills'],['budget','Budget']];const TABICON={apis:'apis',updates:'bell',bills:'list',budget:'chart',hive:'hive',waggle:'waggle',outreach:'users',interim:'calendar',postsession:'wrap',learn:'book',admin:'gear'};
  if(canHive()) tabs.push(['hive','Hive']);
  if(typeof canWaggle==='function'&&canWaggle()) tabs.push(['waggle','Waggle']);
  if(canOutreach()){const n=typeof outDueCount==='function'?outDueCount():0;tabs.push(['outreach',`Outreach${n?` <span class="badge" title="Follow-ups due">${n}</span>`:''}`])}
  if(canInterim()){const n=typeof intDueCount==='function'?intDueCount():0;tabs.push(['interim',`Interim${n?` <span class="badge" title="Needs you">${n}</span>`:''}`])}
  if(ME&&wrapVisible()) tabs.push(['postsession','Session wrap-up']);
  tabs.push(['learn','Learn']);
  if(isAdmin()) tabs.push(['admin',`Admin${ADMIN_PENDING?` <span class="badge">${ADMIN_PENDING}</span>`:''}`]);
  return `<header class="mast gut"><div class="wrap">
   <div class="mast-top"><a class="brand" href="#updates">${BEE}<h1>Deseret Docket</h1></a>
    <div class="who">
     <div class="helpwrap"><button type="button" class="helpbtn" id="helpBtn" aria-haspopup="true" aria-expanded="false">Help ▾</button></div>
     ${ME?`<a class="user" href="#account">${esc(ME.display||ME.user)}</a><a href="/logout" class="small">Sign out</a>`:`<span class="guest">Guest view</span><a class="btn sm" href="/login?next=${encodeURIComponent('/'+location.hash)}">Sign in</a>`}</div></div>
   <div class="mast-info">${compact?'':`<p class="summary">${sum}</p>`}<div class="live" tabindex="0" data-full="${esc(sched)}">Updated <b>${fmtAP(u)}</b></div></div>
   ${compact?'':`${fine?`<p class="fine">${fine}</p>`:''}`}
   <nav class="tabs" aria-label="Sections">${tabs.map(([h,l])=>`<a href="${h==='apis'?'/apis/':'#'+h}" class="${active===h?'on':''}" ${active===h?'aria-current="page"':''}>${typeof ic==='function'?ic(TABICON[h]):''}${l}</a>`).join('')}</nav>
  </div></header>${ME&&S!==defaultSession()?`<div class="sessbar gut"><div class="wrap">Viewing ${esc(sessName(S))} data. <a href="#account-session">Switch back in Account</a></div></div>`:''}${ME?'':`<div class="guestbar gut"><div class="wrap">You’re browsing as a guest: public bill information only, and nothing you change is saved. <a href="/login">Sign in</a> or <a href="/login#signup" data-signup>create an account</a> for full access.</div></div>`}<main class="gut"><div class="wrap">${typeof iconHeads==='function'?iconHeads(inner):inner}</div></main>${footerHTML()}`;
}

/* ===================== SPONSOR CARD ===================== */
// Hover (or tap) a sponsor's name: photo, district, and a button that starts an email to them with the
// bill number and title as the subject.
const SHE=new Set('Angela Ann Ariel Ashlee Candice Carol Cheryl Christine Emily Heidi Jen Jennifer Jill Karen Karianne Kathleen Katy Kristen Leah Lisa Luz Melissa Nicholeen Rosalba Sahara Sandra Stephanie Tiara Verona Jackie Tracy Hoang Susan Kirsten Marsha Kim Deidre Evelyn Wendy Celeste Suzanne Rebecca Elizabeth Mary Julie Amy Sarah Anna Laura Rachel Natalie Michelle Kelly Jessica Ashley Brittany Megan Lauren'.split(' '));
const pron=l=>{const o=(CONFIG.pronouns||{})[l&&l.id];const f=o||(l&&SHE.has((l.name||'').split(/\s+/)[0])?'she':'he');return f==='she'?{s:'she',o:'her',p:'her',S:'She',P:'Her'}:{s:'he',o:'him',p:'his',S:'He',P:'His'}};
const legPhoto=l=>l&&(l.image||(l.id?`https://le.utah.gov/images/legislator/${encodeURIComponent(l.id)}.jpg`:''));
const legEmail=l=>(l&&l.email)||'';
// The cities a district covers when it's in a city-heavy county (Salt Lake, Utah, Davis…); the counties for rural districts.
function legWhere(l){if(!l)return '';const w=WHERE&&WHERE[l.house]&&WHERE[l.house][String(l.district)];
  if(!w||!w.w||!w.w.length)return l.counties?`${l.counties} ${/,/.test(l.counties)?'counties':'County'}`:'';
  const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:a[0]||'';
  const whole=[],part=[];for(const x of w.w){const p=/^part of /.test(x),n=x.replace(/^part of /,'');if(whole.includes(n)||part.includes(n))continue;(p?part:whole).push(n)}
  const out=[];if(whole.length)out.push(list(whole.slice(0,6)));if(part.length)out.push(`part${part.length>1?'s':''} of ${list(part.slice(0,6))}`);
  return out.join(', plus ')}
function sponsorCardHTML(l,name,b,ctx){
  const nm=l?l.name:name.replace(/^(Rep|Sen)\.\s*/,'');
  const ttl=l?`${l.house==='H'?'Rep.':'Sen.'} ${nm}`:name;
  // ctx is for cards that aren't about a bill (a budget request): {subj, about}
  const subj=ctx?ctx.subj:`${b.file?'Bill file':shortNum(b.num)} – ${b.title}`;
  const mail=`mailto:${encodeURIComponent(legEmail(l))}?subject=${encodeURIComponent(subj)}`;
  const ini=nm.split(/\s+/).filter(w=>/^[A-Z]/.test(w)).map(w=>w[0]).filter((c,i,a)=>i===0||i===a.length-1).join('');
  return `<div class="hd">${l&&legPhoto(l)?`<img src="${esc(legPhoto(l))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph0',textContent:'${esc(ini)}'}))">`:`<span class="ph0">${esc(ini)}</span>`}
   <div><div class="nm">${esc(ttl)}</div>${l?`<div class="small muted">${l.house==='H'?'House':'Senate'} District ${esc(l.district)} · ${l.party==='R'?'Republican':l.party==='D'?'Democrat':esc(l.party||'')}</div>${legWhere(l)?`<div class="tiny muted">${esc(legWhere(l))}</div>`:''}`:''}</div></div>
   <a class="btn primary" href="${esc(mail)}">Email ${l&&l.house==='S'?'senator':l?'representative':'sponsor'} about ${esc(ctx?ctx.about:b.file?'this bill file':shortNum(b.num))}</a>
   ${l&&!legEmail(l)?'<div class="tiny muted" style="margin-top:6px">Their address will fill in after the next data update; for now, add it in your email app.</div>':''}
   ${l?`<a class="btn sm" href="#legislators-${esc(l.id)}" style="margin-top:6px">See ${pron(l).p} bills and profile</a>`:''}`;
}
let spTimer=null, spEl=null;
function closeSp(){clearTimeout(spTimer);if(spEl){spEl.remove();spEl=null}}
function openSp(t){
  closeSp();const b=BYKEY[t.dataset.spbill];const ctx=t.dataset.spsubj?{subj:t.dataset.spsubj,about:'this request'}:null;if(!b&&!ctx)return;
  const l=legFor(t.dataset.sp,t.dataset.spname);
  spEl=document.createElement('div');spEl.className='spcard';spEl.setAttribute('role','dialog');spEl.setAttribute('aria-label','Sponsor');
  spEl.innerHTML=sponsorCardHTML(l,t.dataset.spname,b,ctx);document.body.appendChild(spEl);
  const r=t.getBoundingClientRect();const w=280;let left=Math.max(8,Math.min(r.left,innerWidth-w-8));
  let top=r.bottom+6;if(top+spEl.offsetHeight>innerHeight-50)top=Math.max(8,r.top-spEl.offsetHeight-6);
  spEl.style.left=left+'px';spEl.style.top=top+'px';
  spEl.onmouseenter=()=>clearTimeout(spTimer);spEl.onmouseleave=()=>{spTimer=setTimeout(closeSp,250)};
}
document.addEventListener('mouseover',e=>{const t=e.target.closest&&e.target.closest('.spn');if(t){clearTimeout(spTimer);if(!spEl||spEl.dataset.for!==t.dataset.spname+t.dataset.spbill){spTimer=setTimeout(()=>{openSp(t);if(spEl)spEl.dataset.for=t.dataset.spname+t.dataset.spbill},180)}}});
document.addEventListener('mouseout',e=>{const t=e.target.closest&&e.target.closest('.spn');if(t){clearTimeout(spTimer);spTimer=setTimeout(closeSp,300)}});
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('.spn');if(t){e.preventDefault();openSp(t);if(spEl)spEl.dataset.for=t.dataset.spname+t.dataset.spbill;return}if(spEl&&!spEl.contains(e.target))closeSp()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSp();const t=e.target.closest&&e.target.closest('.spn');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openSp(t)}});
window.addEventListener('scroll',()=>{if(spEl)closeSp()},{passive:true});

/* ===================== FOOTER: WORK-PRODUCT NOTE AND SINE DIE ===================== */
function sessionCfg(){const ss=CONFIG.sessions||{};if(ss[UI.session])return [UI.session,ss[UI.session]];
  const now=Date.now();const list=Object.entries(ss).sort((a,b)=>a[1].start.localeCompare(b[1].start));
  return list.find(([,x])=>pd(x.sineDie)>=now)||list[list.length-1]||[null,null]}
function countdownParts(target){let ms=Math.max(0,target-Date.now());const d=Math.floor(ms/864e5);ms-=d*864e5;const h=Math.floor(ms/36e5);ms-=h*36e5;const m=Math.floor(ms/6e4);return {d,h,m}}
function sineDieText(){
  // Always counts down to the next sine die (the last night of the general session, 11:59 p.m.).
  const now=new Date();const list=Object.entries(CONFIG.sessions||{}).map(([k,x])=>[k,pd(x.sineDie)]).filter(([,d])=>d).sort((a,b)=>a[1]-b[1]);
  const nxt=list.find(([,d])=>d>now);
  if(!nxt){const last=list[list.length-1];return last?`<span class="lbl">The ${esc(sessName(last[0]))} adjourned sine die on ${fmtLong(last[1])}.</span>`:''}
  const p=countdownParts(nxt[1]);
  return `<span class="cd"><b>${p.d}</b>d <b>${p.h}</b>h <b>${p.m}</b>m</span><span class="lbl">until sine die · ${MONTHS[nxt[1].getMonth()]} ${nxt[1].getDate()} at ${fmtTime(nxt[1])}</span>`;
}
function footerHTML(){
  return `<div class="wp-note">Attorney Work Product / Attorney-Client Communication</div>
   <div class="sinedie" id="sineDie"><div id="sdBtn" class="sd-plain"><span id="sdTxt">${sineDieText()}</span></div></div>`;
}
setInterval(()=>{const t=$('sdTxt');if(t&&CONFIG)t.innerHTML=sineDieText()},30000);

/* ===================== CELLS ===================== */
function sponsorCell(b,house){
  if(b.spH===house) return `<span class="chief">${sponName(b.sponsor,b.spId,b,'Chief sponsor')}</span>`;
  if(b.flH===house&&b.floor) return sponName(b.floor,b.flId,b,'Floor sponsor');
  return '<span class="muted">—</span>';
}
// Chief sponsor (bold), with the floor sponsor underneath. Hovering a name opens the sponsor card.
function legFor(id,name){if(id){const l=legById(id);if(l)return l}if(!name||!LEGS)return null;return LEGS.find(l=>legMatchName(l,name))||null}
function sponName(name,id,b,role){
  if(!name) return '';
  const clean=name.replace(/^(Rep|Sen)\.\s*/,'').replace(/^(.+?),\s*(.+)$/,'$2 $1');
  return `<span class="spon"><span class="spn" tabindex="0" role="button" data-sp="${esc(id||'')}" data-spname="${esc(name)}" data-spbill="${esc(b.key)}">${esc(clean)}</span></span><span class="chief-tag">${role}</span>`;
}
function sponsorCol(b){
  if(!b.sponsor) return '<span class="muted">—</span>';
  return `<div class="chief">${sponName(b.sponsor,b.spId,b,(b.spH==='H'?'Rep.':'Sen.')+' · chief sponsor')}</div>${b.floor?`<div style="margin-top:4px">${sponName(b.floor,b.flId,b,(b.flH==='H'?'Rep.':'Sen.')+' · floor sponsor')}</div>`:''}`;
}
function fnCost(b){const f=b.fn;if(!f||!f.net)return null;return {on:-f.net[0],one:-f.net[1]}}
function fiscalCell(b){
  if(b.file) return '<span class="muted">—</span>';
  const f=b.fn; if(!f) return '<span class="sub">No fiscal note yet</span>';
  if(f.none) return '<span class="sub">No direct cost to the state</span>';
  const tiles=typeof fnaTiles==='function'?fnaTiles(b):'';
  const c=fnCost(b); const parts=[];
  if(c){if(c.on)parts.push(`${money(Math.abs(c.on))} ongoing`);if(c.one)parts.push(`${money(Math.abs(c.one))} one-time`)}
  const exp=(f.exp&&f.exp.tot)||[];
  if(!parts.length&&exp.some(x=>x)) return `<div>${esc(`${money(Math.max(...exp))} a year (all funds)`)}</div>${tiles}`;
  if(!parts.length) return `<span class="sub">No General Fund impact</span>${tiles}`;
  const isRev=c&&(c.on<0||c.one<0)&&!(c.on>0||c.one>0);
  return `<div>${parts.map(esc).join('<br>')}</div><div class="sub">${isRev?'Revenue to':'Cost to'} the General/Education Funds</div>${tiles}`;
}
function hearingCell(b){const h=nextHearing(b);if(!h)return '<span class="muted">—</span>';return `<span ${soon(h)?'class="pill new"':''}>${WD[h.d.getDay()].slice(0,3)} ${fmtMD(h.d)}</span><div class="sub">${fmtTime(h.d)}</div>`}
function tagsFor(b){const t=[];
  if(changedToday(b)) t.push('<span class="pill new">Changed today</span>');
  if(b.agm) t.push(typeof agTip==='function'?`<a class="pill solid tagx" href="${billHref(b)}" data-jump="${esc(b.key)}|hearings|discussed" data-full="${esc(agTip(b))}">${ic('scale')}AG mentioned</a>`:`<span class="pill solid">AG mentioned</span>`);
  if(b.vd&&b.vd.at&&b.vd.at.slice(0,10)>=ymd(new Date(Date.now()-3*864e5))) t.push('<span class="pill ink">New version</span>');
  const m=matchesFor(b);
  if(m.length){const cs=[...new Set(m.filter(x=>x.code).map(x=>x.code))],n=m.length-m.filter(x=>x.code).length;
    t.push(`<a class="pill muted tagx" href="${billHref(b)}" data-jump="${esc(b.key)}|text|search" data-full="${esc(m.slice(0,5).map(x=>x.code?x.raw:`${x.where}: ${snipText(x)}`).join('\n\n')+(m.length>5?`\n\nand ${m.length-5} more`:'')+'\n\nClick to see every place.')}">${ic('search')}${[cs.length?`Changes ${cs.slice(0,2).map(esc).join(', ')}${cs.length>2?` +${cs.length-2}`:''}`:'',n?`${n} in the text`:''].filter(Boolean).join(' · ')}</a>`)}
  if(typeof billExtraTags==='function'){const x=billExtraTags(b);if(x)t.push(x)}
  return t.length?`<div class="tags">${t.join('')}</div>`:''}
function priCell(b){
  const p=priOf(b);
  if(canEdit('priority')) return `<select data-pri="${esc(b.key)}" aria-label="Office priority for ${esc(billLabel(b))}" style="min-height:32px;padding:3px 6px;font-size:13.5px"><option value="">—</option>${CONFIG.priorities.map(x=>`<option value="${x.id}" ${p===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`;
  return p?`<span class="pri" style="--c:${priColor(p)}">${esc(priName(p))}</span>`:'<span class="muted">—</span>';
}
function suggHTML(b){
  if(!canEdit('divisions')||divsOf(b).length||!b.sug.length) return '';
  return `<div class="sugg"><span class="tiny muted">Suggested:</span>${b.sug.map(x=>`<button type="button" data-sug="${esc(b.key)}|${esc(x)}" title="${esc(deptName((divById(x)||{}).dept))}">${esc(divName(x))}</button>`).join('')}</div>`;
}
const CELL={
  fnstatus:b=>typeof fnStatusCell==='function'?fnStatusCell(b):'',
  position:posCell,
  num:b=>b.file?`<a class="billnum" href="${billHref(b)}" style="font-size:14px">${esc(fileStatus(b))}</a><span class="filelabel">No number yet</span>`:`<a class="billnum" href="${billHref(b)}">${esc(billLabel(b))}</a>`,
  priority:priCell,
  title:b=>{const o=outcome(b);return `<div class="btitle"><a href="${billHref(b)}" class="tlink">${esc(b.title)}</a>${o?` <span class="pill ${o.k}">${esc(o.l)}</span>`:''}</div>${tagsFor(b)}`},
  summary:b=>b.file?'<span class="sub">The Legislature publishes only the title until a bill is numbered.</span>':`<div class="clamp${(b.description||'').length>160?' hasfull" tabindex="0" data-full="'+esc(b.description)+'"':'"'}>${esc(b.description||'—')}</div>`,
  departments:b=>msHTML('departments',b.key,deptsOf(b),canEdit('departments')),
  committee:b=>esc(committeeOf(b))||'<span class="muted">—</span>',
  house:b=>sponsorCell(b,'H'), senate:b=>sponsorCell(b,'S'), sponsor:sponsorCol,
  action:b=>`${typeof progMini==='function'?progMini(b):''}${esc(b.act||'—')}<div class="sub">${esc(b.own||'')}${b.date?', '+fmtMD(b.date):''}</div>`,
  fiscal:fiscalCell, hearing:hearingCell, watching:b=>eyeBtn(b),
  designations:b=>`${cposChips(b)||'<span class="muted">—</span>'}${canEdit('designations')?`<div><button type="button" class="linkbtn small" data-cpos="${esc(b.key)}">${Object.keys(cposOf(b)).length?'Edit':'Add'}</button></div>`:''}`,
  assignees:b=>msHTML('assignees',b.key,assignOf(b),canEdit('assignees'),'Assign…'),
  notes:b=>{const n=noteOf(b);return `${n?`<div class="clamp small">${esc(n)}</div>`:''}${canEdit('note')?`<button type="button" class="linkbtn small" data-note="${esc(b.key)}">${n?'Edit':'Add a note'}</button>`:(n?'':'<span class="muted">—</span>')}`},
  agAction:agActCell,
  divisions:b=>msHTML('divisions',b.key,divsOf(b),canEdit('divisions'),deptsOf(b).length?'Choose…':'Department first')+suggHTML(b),
};
const fileStatus=b=>{const s=(b.act||'').trim();if(!s||/^in process$/i.test(s))return 'File open';if(/abandon/i.test(s))return 'Abandoned';return s.replace(/\b\w/,c=>c.toUpperCase())};
function posCell(b){
  const p=posOf(b);
  if(canEdit('position')) return `<select data-pos="${esc(b.key)}" aria-label="Position on ${esc(billLabel(b))}" class="possel" style="--c:${p?posColor(p):'var(--field)'}"><option value="">—</option>${(CONFIG.positions||[]).map(x=>`<option value="${x.id}" ${p===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`;
  return p?`<span class="pos" style="--c:${posColor(p)}">${esc(posName(p))}</span>`:'<span class="muted">—</span>';
}
function agActCell(b){
  const t=agActOf(b), auto=b.agd||[];
  let h=t?`<div class="clamp small">${esc(t)}</div>`:'';
  if(!t&&auto.length) h+=`<div class="small clamp">${esc(auto[0][1])}</div><div class="sub">From the bill text${auto.length>1?` · ${auto.length} places`:''}</div>`;
  if(!t&&!auto.length) h+=`<span class="muted">—</span>`;
  if(canEdit('agAction')) h+=`<div><button type="button" class="linkbtn small" data-agact="${esc(b.key)}">${t?'Edit':'Write it up'}</button></div>`;
  return h;
}
const POS_RANK={'priority-oppose':0,oppose:1,'priority-support':2,support:3,neutral:4};
const PRI_RANK={high:0,priority:1,watching:2,notrelevant:4};
const SORTS={
  position:(a,b)=>(POS_RANK[posOf(a)]??9)-(POS_RANK[posOf(b)]??9),
  agAction:(a,b)=>((agActOf(a)||(a.agd.length?'~':''))?0:1)-((agActOf(b)||(b.agd.length?'~':''))?0:1)||b.agd.length-a.agd.length,
  num:(a,b)=>(a.file-b.file)||(a.num||a.title).localeCompare(b.num||b.title,undefined,{numeric:true}),
  priority:(a,b)=>(PRI_RANK[priOf(a)]??3)-(PRI_RANK[priOf(b)]??3),
  title:(a,b)=>a.title.localeCompare(b.title),
  summary:(a,b)=>(a.description||'').localeCompare(b.description||''),
  departments:(a,b)=>deptsOf(a).map(deptName).join().localeCompare(deptsOf(b).map(deptName).join())||(deptsOf(b).length-deptsOf(a).length),
  committee:(a,b)=>(committeeOf(a)||'~').localeCompare(committeeOf(b)||'~'),
  house:(a,b)=>sponKey(a,'H').localeCompare(sponKey(b,'H')),
  senate:(a,b)=>sponKey(a,'S').localeCompare(sponKey(b,'S')),
  sponsor:(a,b)=>(a.sponsor||'~').replace(/^(Rep|Sen)\.\s*/,'').localeCompare((b.sponsor||'~').replace(/^(Rep|Sen)\.\s*/,'')),
  action:(a,b)=>(b.date||0)-(a.date||0),
  watching:(a,b)=>isWatching(b)-isWatching(a),
  fiscal:(a,b)=>fnaKey(a).localeCompare(fnaKey(b))||costKey(b)-costKey(a), // OAG first, then the other agencies A to Z
  cost:(a,b)=>costKey(b)-costKey(a),
  hearing:(a,b)=>((nextHearing(a)||{}).d||9e15)-((nextHearing(b)||{}).d||9e15),
  designations:(a,b)=>desigOf(b).length-desigOf(a).length||desigOf(a).join().localeCompare(desigOf(b).join()),
  assignees:(a,b)=>(pn(assignOf(a)[0])||'~').localeCompare(pn(assignOf(b)[0])||'~'),
  notes:(a,b)=>(noteOf(a)?0:1)-(noteOf(b)?0:1),
  divisions:(a,b)=>(divsOf(a).map(divName)[0]||'~').localeCompare(divsOf(b).map(divName)[0]||'~'),
  fnstatus:(a,b)=>(typeof fnRank==='function'?fnRank(a)-fnRank(b):0),
};
const sponKey=(b,h)=>((b.spH===h?b.sponsor:b.flH===h?b.floor:'')||'~').replace(/^(Rep|Sen)\.\s*/,'');
const costKey=b=>{const c=fnCost(b);return c?Math.abs(c.on)+Math.abs(c.one):-1};

/* ===================== BILLS ===================== */
const FLT=lsGet('docket-flt-v5',null)||{show:null,dept:[],desig:[],pri:[],div:[],sponsor:'',find:'',sort:{col:'num',dir:1}};
FLT.pos=FLT.pos||'';
let PAGE=1;
const saveFLT=()=>lsSet('docket-flt-v5',FLT);
// The Bills page's filters, sort and page live in its address too (#bills?show=office&div=cv-tax&sort=title.1&page=2),
// so a filtered list can be shared and Back returns to the same view. Anything not in a shared link goes back to the default.
const BURL_LIST=['dept','div','desig','pri'], BURL_TEXT=['show','pos','find','nt','sponsor','sug'];
function billsURL(){const q=new URLSearchParams();
  for(const k of BURL_TEXT)if(FLT[k])q.set(k,FLT[k]);for(const k of BURL_LIST)if((FLT[k]||[]).length)q.set(k,FLT[k].join(','));
  const so=FLT.sort||{};if(so.col&&(so.col!=='num'||so.dir!==1))q.set('sort',`${so.col}.${so.dir}`);if(PAGE>1)q.set('page',PAGE);
  const s=q.toString();return '#bills'+(s?'?'+s:'')}
let BURL_LAST='';
function billsFromURL(qs){if(qs===BURL_LAST)return;BURL_LAST=qs;const q=new URLSearchParams(qs);
  for(const k of BURL_TEXT)FLT[k]=q.get(k)||(k==='show'?(typeof billDefault==='function'?billDefault():null):'');
  for(const k of BURL_LIST)FLT[k]=(q.get(k)||'').split(',').filter(Boolean);
  const [col,dir]=String(q.get('sort')||'num.1').split('.');FLT.sort={col:col||'num',dir:+dir===-1?-1:1};
  PAGE=Math.max(1,parseInt(q.get('page'),10)||1);saveFLT()}
function syncBillsURL(){const u=billsURL();if(location.hash!==u){BURL_LAST=u.slice(u.indexOf('?')+1);if(u==='#bills')BURL_LAST='';history.replaceState(history.state,'',u)}}
// Bills page default view. Every bill and bill file unless the person picked their own default (gear menu on the Bills
// page, saved to their account as the billView pref). Guests always get the default. Show starts there on every visit.
FLT.show=null;
const BILLVIEW_DEFAULT='all';
const myBillDiv=()=>{const s=ME&&ME.section;return s&&billDivs().some(d=>d.id===s)?s:''};
function billDefault(){const v=ME&&ME.prefs&&ME.prefs.billView;return v&&showOptions().some(o=>o[0]===v)?v:BILLVIEW_DEFAULT}
function billViewDlg(){
  if(!ME)return;let dlg=$('bvDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='bvDlg';document.body.appendChild(dlg)}
  const cur=billDefault(),S=UI.session;
  dlg.innerHTML=`<form method="dialog" style="min-width:min(440px,100%)"><h2 style="margin-top:0">${ic('gear')}Your Bills page settings</h2>
   <p class="desc">Pick what the Bills page shows when you open it. Only you see this choice; you can still switch <b>Show</b> any time.</p>
   <fieldset style="border:0;padding:0;margin:0"><legend class="flabel">Default view</legend>
   ${showOptions().map(([k,l,f])=>`<label class="check"><input type="radio" name="bvOpt" value="${esc(k)}" ${k===cur?'checked':''}><span>${esc(l)} <span class="tiny muted">(${allRows(S).filter(f).length.toLocaleString()} now)</span>${k===BILLVIEW_DEFAULT?' <span class="tiny muted">· default</span>':''}</span></label>`).join('')}</fieldset>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button type="button" class="btn primary" id="bvSave">Save</button><button type="button" class="btn" id="bvReset">Reset to default</button><span style="flex:1"></span><button type="button" class="btn" id="bvCancel">Cancel</button></div></form>`;
  const save=async v=>{try{await api('prefs',{billView:v||''});ME.prefs=ME.prefs||{};if(v)ME.prefs.billView=v;else delete ME.prefs.billView;FLT.show=billDefault();PAGE=1;saveFLT();dlg.close();toast(v?'Saved. The Bills page opens to this view.':'Reset. The Bills page opens to every bill and bill file.');route(true)}catch(e){toast(e.message)}};
  $('bvSave').onclick=()=>{const r=dlg.querySelector('input[name=bvOpt]:checked');save(r&&r.value!==BILLVIEW_DEFAULT?r.value:'')};
  $('bvReset').onclick=()=>save('');$('bvCancel').onclick=()=>dlg.close();
  dlg.showModal();
}
function showOptions(){
  const o=[];
  if(ME) o.push(['office','Office list',onOffice]);
  if(ME) o.push(['mine','Assigned to me',mineAssigned]);
  if(ME) o.push(['watching','Watching',isWatching]);
  if(myBillDiv()) o.push(['mydiv',`My division’s bills (${divName(myBillDiv())})`,b=>divWork(b,myBillDiv())]);
  o.push(['all','Every bill and bill file',()=>true],['numbered','Numbered bills',b=>!b.file],['files','Bill files (not numbered)',b=>b.file],
    ['changed','Changed today',changedToday],['week','Hearing in the next 7 days',b=>{const h=nextHearing(b);return h&&(h.d-TODAY)/864e5<7}],
    ['newver','New version in the last 7 days',b=>b.vd&&b.vd.at&&b.vd.at.slice(0,10)>=ymd(new Date(Date.now()-7*864e5))],
    ['fiscal','Has a cost in its fiscal note',b=>{const c=fnCost(b);return c&&(c.on>0||c.one>0)}],
    ...(ME&&canFnCol()&&typeof fnStateOf==='function'?[['fnopen','Office fiscal note: not answered yet',b=>fnStateOf(b)==='open'],['fndone','Office fiscal note: answered',b=>fnStateOf(b)==='done']]:[]),
    ['agm','AG mentioned in a hearing',b=>b.agm>0],['agduty','Gives the AG office something to do',b=>b.agd.length>0||!!agActOf(b)],['passed','Passed',b=>(outcome(b)||{}).k==='pass'],['killed','Killed',b=>(outcome(b)||{}).k==='dead'],['cj','Criminal justice related',b=>b.cj]);
  return o;
}
// A division's bills: the ones the office assigned to it, plus the ones the bill text suggests for it.
const divWork=(b,id)=>divsOf(b).includes(id)||(b.sug||[]).includes(id);
let FOUND={details:0,text:0};
function filteredBills(){
  const S=UI.session; const opts=showOptions();
  if(!FLT.show||!opts.find(o=>o[0]===FLT.show)) FLT.show=billDefault();
  const f=opts.find(o=>o[0]===FLT.show)[2];
  let rows=allRows(S).filter(f);
  if(ME&&FLT.show!=='office'&&FLT.show!=='mine'&&!isAdmin()&&P().scope!=='all'){} // limited accounts still see public bills
  if(FLT.dept.length) rows=rows.filter(b=>deptsOf(b).some(d=>FLT.dept.includes(d)));
  if(FLT.div.length) rows=rows.filter(b=>divsOf(b).some(d=>FLT.div.includes(d)));
  if(FLT.desig.length) rows=rows.filter(b=>desigOf(b).some(d=>FLT.desig.includes(d)));
  if(FLT.pos&&ME) rows=rows.filter(b=>(posOf(b)||'none')===FLT.pos);
  if(FLT.pri.length&&canSee('priority')) rows=rows.filter(b=>FLT.pri.includes(priOf(b)||'none'));
  if(FLT.sug) rows=rows.filter(b=>divWork(b,FLT.sug));
  if(FLT.sponsor){const id=FLT.sponsor;rows=rows.filter(b=>b.spId===id||b.flId===id||(legById(id)&&legMatchName(legById(id),b.sponsor)))}
  const T=searchTerms(); FOUND={details:0,text:0};
  // FLT.nt: leave out bills whose only match is a word in the bill text
  if(T.length) rows=rows.filter(b=>{if(detailHit(b,T)){FOUND.details++;return true}const m=matchesFor(b);if(m.some(x=>x.code)){FOUND.details++;return true}if(!m.length&&!T.some(t=>t.q&&whereHit(b,t)))return false;FOUND.text++;return !FLT.nt});
  const s=SORTS[FLT.sort.col]||SORTS.num; rows.sort((a,b)=>FLT.sort.dir*s(a,b)||SORTS.num(a,b));
  return rows;
}
// Sorting by a sponsor column groups the table under each legislator's name.
function billGroupOf(){const c=FLT.sort.col;if(c==='sponsor')return b=>b.sponsor||'';if(c==='house')return b=>b.spH==='H'?b.sponsor:b.flH==='H'?b.floor:'';if(c==='senate')return b=>b.spH==='S'?b.sponsor:b.flH==='S'?b.floor:'';return null}
const BILL_SORTS=[['num','Bill number'],['sponsor','Sponsor (grouped by legislator)'],['house','House sponsor (grouped)'],['senate','Senate sponsor (grouped)'],['action','Latest action'],['hearing','Next hearing'],['fiscal','Agency in the fiscal note (OAG first)'],['cost','Fiscal impact, largest first'],['title','Title']];
function legislatorFilter(){const S=UI.session,n={};for(const b of allRows(S))for(const id of new Set([b.spId,b.flId]))if(id)n[id]=(n[id]||0)+1;
  const L=(LEGS||[]).filter(l=>l.id).slice().sort((a,b)=>a.house.localeCompare(b.house)||(a.full||a.name).localeCompare(b.full||b.name));
  return `<div class="field"><label for="fLeg">${ic('user')}Legislator</label><select id="fLeg"><option value="">Anyone</option>${['H','S'].map(h=>`<optgroup label="${h==='H'?'House':'Senate'}">${L.filter(l=>l.house===h).map(l=>`<option value="${esc(l.id)}" ${FLT.sponsor===l.id?'selected':''}>${esc(l.full||l.name)}${n[l.id]?` (${n[l.id]})`:''}</option>`).join('')}</optgroup>`).join('')}</select></div>
   <div class="field"><label for="fSort">Sort by</label><select id="fSort">${[...BILL_SORTS,...(ME?[['watching','Watching first']]:[])].map(([k,l])=>`<option value="${k}" ${FLT.sort.col===k?'selected':''}>${l}</option>`).join('')}${FLT.sort.col==='watching'||BILL_SORTS.some(x=>x[0]===FLT.sort.col)?'':`<option selected value="${esc(FLT.sort.col)}">${esc((COLDEFS[FLT.sort.col]||{}).label||FLT.sort.col)}</option>`}</select></div>`}
function legMatchName(l,sp){if(!sp)return false;const last=(l.full||'').split(',')[0].trim();const house=l.house==='H'?'Rep.':'Sen.';return sp.startsWith(house)&&sp.includes(last+',')}
function billTable(rows,cols){
  return `<div class="tablewrap"><table class="bills"><thead><tr>${cols.map(c=>`<th class="c-${c} ${FLT.sort.col===c?'sorted':''}" draggable="true" data-col="${c}" aria-sort="${FLT.sort.col===c?(FLT.sort.dir>0?'ascending':'descending'):'none'}"><span class="h"><button class="sort" data-sort="${c}" title="Sort. Drag the heading to move the column.">${esc(COLDEFS[c].label)}${FLT.sort.col===c?(FLT.sort.dir>0?' ▲':' ▼'):''}</button></span></th>`).join('')}</tr></thead>
   <tbody>${(()=>{const g=billGroupOf();let last=null;return rows.map(b=>{let pre='';if(g){const k=g(b);if(k!==last){last=k;const n=rows.filter(x=>g(x)===k).length;pre=`<tr class="grp-row"><td colspan="${cols.length}"><span>${esc(k||'No sponsor listed')} <span class="tiny">${plural(n,'bill')} on this page</span></span></td></tr>`}}
     return pre+`<tr>${cols.map(c=>`<td class="c-${c}" data-l="${esc(COLDEFS[c].label)}">${CELL[c](b)}</td>`).join('')}</tr>`}).join('')})()}</tbody></table></div>`;
}
function colMenu(){
  const all=COLS.order.filter(colAllowed);
  return `<div class="colmenu ms" id="colMenu"><button type="button" class="btn" id="colBtn" aria-haspopup="true" aria-expanded="false" style="min-width:0">Columns</button></div>`;
}
// Bills → Settings (admins): the shared bill tracker workbook, importing the office's Excel tracker, outside
// associations' positions, and the Session wrap-up switch.
const billsNav=on=>isAdmin()?`<nav class="out-nav" aria-label="Bills" style="margin-bottom:14px"><a href="#bills" class="${on==='bills'?'on':''}" ${on==='bills'?'aria-current="page"':''}>Bills</a><a href="#bills-settings" class="${on==='settings'?'on':''}" ${on==='settings'?'aria-current="page"':''}>Settings</a></nav>`:'';
function pageBillSettings(){
  if(!isAdmin()) return shell('bills',`<div class="card"><h2>Admins only</h2></div>`);
  return shell('bills',`${billsNav('settings')}
   ${typeof adminTrackerHTML==='function'?adminTrackerHTML():''}
   ${typeof adminImportHTML==='function'?adminImportHTML():''}
   ${typeof adminExtraHTML==='function'?adminExtraHTML():''}`);
}
// Under the filters while something is in the Find box: how many matched where, with a way to leave the bill text out.
function findLine(){
  const T=searchTerms();if(!T.length)return '';
  const words=T.some(t=>t.re),wrong=T.filter(t=>t.err);
  if(wrong.length)return `<p class="small" id="findLine" role="alert" style="color:var(--maroon)">${wrong.map(t=>`<b>${esc(t.raw)}</b>: ${esc(t.err)}.`).join(' ')} <button type="button" class="linkbtn" data-searchtips>Search connectors</button></p>`;
  return `<p class="small" id="findLine">${T.map(t=>t.code?`Utah Code <b>${esc(t.code.toUpperCase().replace(/^(\d+(?:[A-Z](?=-|$))?)(.*)$/,(m,a,r)=>a+r.toLowerCase()))}</b>`:t.q?`<b>${esc(t.raw)}</b>`:`<b>“${esc(t.raw)}”</b>`).join(' or ')}: ${plural(FOUND.details,'bill')} by number, title, sponsor, Code section, or office information${words?`; ${FOUND.text.toLocaleString()} more only in the bill text${FOUND.text?`. <button type="button" class="linkbtn" id="findText">${FLT.nt?'Show those too':'Leave those out'}</button>`:''}`:''}</p>`;
}
function pageBills(){
  const S=UI.session; const rows=filteredBills(); const cols=visibleCols();
  const per=100,pages=Math.max(1,Math.ceil(rows.length/per)); PAGE=Math.min(PAGE,pages);
  const slice=rows.slice((PAGE-1)*per,PAGE*per);
  const opts=showOptions();
  const sp=FLT.sponsor&&legById(FLT.sponsor);
  return shell('bills',`${billsNav('bills')}<div class="card">
   <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><h2>Bills</h2>${ME?`<button type="button" class="btn sm" id="bvGear" title="Your Bills page settings: choose what the page shows when you open it" aria-label="Your Bills page settings">${ic('gear')}View settings</button>`:''}</div><p class="desc">${ME?`Set a bill’s department, division, and designations right in the table${canEdit('priority')?', along with its office priority':''}. Drag a column heading to move it, or use <b>Columns</b> to hide and reorder; your layout is saved to your account.`:`Every numbered bill and bill file in the ${esc(sessName(S))}. Drag a column heading to move it, or use <b>Columns</b> to hide and reorder.`} Bold sponsors are the chief sponsor; the other house’s name is the floor sponsor.</p>
   <form class="filters" id="billForm" onsubmit="return false">
    <div class="field"><label for="fShow">${ic('list')}Show</label><select id="fShow">${opts.map(([k,l,f])=>`<option value="${k}" ${k===FLT.show?'selected':''}>${esc(l)} (${allRows(S).filter(f).length.toLocaleString()})</option>`).join('')}</select></div>
    ${ME?`<div class="field"><label for="fPos">${ic('flag')}Position</label><select id="fPos"><option value="">Any</option>${(CONFIG.positions||[]).map(p=>`<option value="${p.id}" ${FLT.pos===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}<option value="none" ${FLT.pos==='none'?'selected':''}>No position</option></select></div>`:''}
    ${ME?`<div class="field"><span class="flabel">${ic('building')}Department</span>${msHTML('departments','flt:dept',FLT.dept,true,'Any')}</div>
    <div class="field"><span class="flabel">${ic('layers')}Division</span>${msHTML('divisions','flt:div',FLT.div,true,'Any')}</div>
    <div class="field"><span class="flabel">${ic('users')}Association</span>${msHTML('designations','flt:desig',FLT.desig,true,'Any')}</div>`:''}
    ${canSee('priority')?`<div class="field"><label for="fPri">${ic('priority')}Priority</label><select id="fPri"><option value="">Any</option>${CONFIG.priorities.map(p=>`<option value="${p.id}" ${FLT.pri[0]===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}<option value="none" ${FLT.pri[0]==='none'?'selected':''}>No priority</option></select></div>`:''}
    <div class="field grow"><span class="findlab"><label for="fFind">${ic('search')}Find</label><button type="button" class="linkbtn tiny" data-searchtips>Search connectors</button></span><input type="search" id="fFind" value="${esc(FLT.find)}" placeholder="HB 101, sponsor, 13-11, or attorney general /10 enforc!" title="Search by bill number, title, sponsor, committee or note; by Utah Code title, chapter or section (Title 13, 13-11, 76-5-102); or by any word or phrase in the bill text. Separate several with commas. Westlaw’s connectors work: &amp;, /10, /s, /p, %, enforc!"></div>
    ${legislatorFilter()}
    ${colMenu()}${typeof freezeMenu==='function'?freezeMenu():''}
    ${canCsv()?`<button type="button" class="btn" id="csvBtn" title="Download the bills shown as “${esc(trackerFile())}.xlsx”">${ic('download')}Download Excel file</button>`:''}
   </form>
   ${FLT.sug&&divById(FLT.sug)?`<p class="small">Showing bills for <b>${esc(divName(FLT.sug))}</b>: assigned to it by the office or suggested by the bill text. <button class="linkbtn" id="clearSug">Show all divisions</button></p>`:''}
   ${sp?`<p class="small">Showing bills sponsored by <b>${esc(sp.name)}</b> (${sp.house==='H'?'House':'Senate'} District ${esc(sp.district)}). <button class="linkbtn" id="clearSp">Show all sponsors</button></p>`:''}
   ${findLine()}
   <p class="small muted" style="margin:0 0 10px">${rows.length?`${((PAGE-1)*per+1).toLocaleString()}–${Math.min(PAGE*per,rows.length).toLocaleString()} of ${plural(rows.length,'bill')}`:''}${textReady(S)?'':` · Loading bill text (${TEXTSTATE[S].loaded} of ${TEXTSTATE[S].total})…`}</p>
   ${rows.length?billTable(slice,cols):`<p class="empty">${FLT.show==='office'?'Nothing on the office list yet. Switch <b>Show</b> to every bill and give a bill a department, division, designation, or priority to add it.':FLT.show==='watching'&&!FLT.find?'You aren’t watching any bills yet. Switch <b>Show</b> to every bill and click the eye next to one.':'No bills match.'}</p>`}
   ${pages>1?`<div class="pager">${PAGE>1?'<button class="btn sm" data-page="-1">Previous</button>':''}<span class="small">Page ${PAGE} of ${pages}</span>${PAGE<pages?'<button class="btn sm" data-page="1">Next</button>':''}</div>`:''}
  </div>`);
}

/* ===================== CSV (matches the office spreadsheet) ===================== */
function csvFor(rows){
  const q=v=>v;
  const office=!!ME;
  const head=[...(office?['Position']:[]),'Bill #','Status','Bill/Topic Title','Summary',...(office?['Department','Division']:[]),'Committee','House','Senate','Last Action and Location','Fiscal Impact',...(office?CONFIG.designations.map(d=>d.name):[]),...(office&&canSee('priority')?['Office Priority']:[]),...(office?['Assigned To']:[]),...(office&&canSee('note')?['Notes']:[]),'AG Office Action','Next Hearing','Link'];
  const spon=(b,h)=>b.spH===h?`${b.sponsor.replace(/^(Rep|Sen)\.\s*/,'')} (chief sponsor)`:b.flH===h?`${b.floor.replace(/^(Rep|Sen)\.\s*/,'')} (floor sponsor)`:'';
  const fis=b=>{if(b.file)return '';const f=b.fn;if(!f)return 'No fiscal note yet';if(f.none)return 'No direct cost to the state';const c=fnCost(b);const p=[];if(c&&c.on)p.push(`${money(Math.abs(c.on))} ongoing`);if(c&&c.one)p.push(`${money(Math.abs(c.one))} one-time`);return p.join('; ')||'No General Fund impact'};
  const lines=[];
  for(const b of rows){const h=nextHearing(b);
    lines.push([...(office?[posName(posOf(b))]:[]),b.file?fileStatus(b):shortNum(b.num),(outcome(b)||{}).l||'',b.title,b.description||'',...(office?[deptsOf(b).map(deptName).join('; '),divsOf(b).map(divName).join('; ')]:[]),committeeOf(b),spon(b,'H'),spon(b,'S'),`${b.act||''}${b.own?' — '+b.own:''}${b.date?' ('+fmtMDY(b.date)+')':''}`,fis(b),
      ...(office?CONFIG.designations.map(d=>{const x=cposOf(b)[d.id];return x?(x.pos==='tagged'?'X':posName(x.pos)):''}):[]),...(office&&canSee('priority')?[priName(priOf(b))]:[]),...(office?[assignOf(b).map(pn).join('; ')]:[]),...(office&&canSee('note')?[noteOf(b)]:[]),agActOf(b)||(b.agd.length?'From the bill text: '+b.agd.map(x=>x[1]).join(' | '):''),
      h?`${fmtMDY(h.d)} ${fmtTime(h.d)} ${h.committee}`:'',location.origin+'/'+billHref(b)])}
  return {head,rows:lines,foot:'Attorney Work Product / Attorney-Client Communication',sheet:`Draft ${UI.session} Bill Tracker`};
}
// Downloading the bill list as a spreadsheet: admins, and accounts an admin gives "Can download the bill list".
// Every file is named "Draft …" and ends with the work-product line.
const canCsv=()=>!!ME&&(isAdmin()||!!(ME.perms&&ME.perms.csv));
const trackerFile=()=>`Draft ${sessName(UI.session)} Bill Tracker ${ymd(new Date())}`;
function downloadCSV(rows,name){
  if(!canCsv())return;
  xlsxDownload(name,csvFor(rows));
  toast(`Downloaded ${plural(rows.length,'bill')}`);
}

/* ===================== UPDATES ===================== */
let updScope=null, SIDETAB='sheet';
const EM_DEFAULT=()=>({email:'',daily:true,time:'07:00',days:[1,2,3,4,5],scope:ME?'office':'all',words:'',bills:'',eve:true,eveTime:'16:00',wrap:true,wrapTime:'18:00',files:true,hive:true});
let EM=null, EMTOKEN=null, EMLOADED=null, MYSUB=null;
// Signed in: updates go to the email on the account (already checked when the account was approved), no confirmation.
function mySubLoad(){if(MYSUB===null&&ME){MYSUB=undefined;api('mysub').then(j=>{MYSUB=j;if(j.opts)EM=emFromApi({...j.opts,email:j.email});route(true)}).catch(()=>{MYSUB={email:ME.email||'',on:false}})}return MYSUB||null}
function emailForm(manage,mine){
  const e=EM; const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const signed=!!ME||(manage&&EMLOADED&&EMLOADED.linked);
  const tog=(id,on,title,line,timeId,time)=>`<div class="opt-block tog-row"><label class="switch"><input type="checkbox" id="${id}" ${on?'checked':''}><span class="slider" aria-hidden="true"></span><span><b>${title}</b> <span class="muted">${line}</span></span></label>${timeId?`<label class="tm"><span class="sr">${title} time</span><input type="time" id="${timeId}" value="${time}" step="900"></label>`:''}</div>`;
  return `<form id="emForm">
   ${mine?`<p>Updates go to <b>${esc(mine.email)}</b>, the email on your account.${mine.on?' <span class="pill pass">On</span>':' <span class="pill muted">Off</span>'} Change anything below and save; you can change it again any time.</p>`:manage?`<p>Settings for <b>${esc(EMLOADED.email)}</b>${EMLOADED.confirmed?'':' (not confirmed yet)'}.</p>`:`<div class="filters"><div class="field grow"><label for="emEmail">Email</label><input type="email" id="emEmail" required value="${esc(e.email)}" placeholder="you@example.gov" autocomplete="email"></div></div>`}
   ${tog('emDaily',e.daily,'Morning calendar.','This week’s hearings, new substitutes, and agenda changes.','emTime',e.time)}
   ${tog('emEve',e.eve,'Day-before heads-up.','Tomorrow’s hearings and floor calendar.','emEveTime',e.eveTime)}
   ${tog('emWrap',e.wrap,'End-of-day recap.','How today’s hearings and floor debates went.','emWrapTime',e.wrapTime)}
   ${tog('emFiles',e.files,'New bill files.','New bill requests as they’re opened.')}
   ${tog('emFiscal',e.fiscal,'Fiscal notes.','Add new and updated fiscal notes, with the cost.')}
   <div class="opt-block"><span class="flabel">Days</span><div class="daypick" role="group" aria-label="Days">${days.map((d,i)=>`<label><input type="checkbox" data-day="${i}" ${e.days.includes(i)?'checked':''}>${d}</label>`).join('')}</div></div>
   <div class="opt-block"><span class="flabel">Bills</span>
    <div class="seg wrapseg" role="radiogroup" aria-label="Which bills">
     <label><input type="radio" name="emScope" value="all" ${e.scope==='all'?'checked':''}><span>All</span></label>
     ${signed?`<label><input type="radio" name="emScope" value="office" ${e.scope==='office'?'checked':''}><span>Office list</span></label>
     <label><input type="radio" name="emScope" value="mine" ${e.scope==='mine'?'checked':''}><span>Assigned to me</span></label>`:''}
     <label><input type="radio" name="emScope" value="list" ${e.scope==='list'?'checked':''}><span>Ones I pick</span></label></div>
    <div class="row2" style="display:${e.scope==='list'?'flex':'none'};margin-left:0;margin-top:10px" id="emListRow"><input id="emBills" value="${esc(e.bills)}" placeholder="Bills: HB 20, SB 101" style="flex:1;min-width:180px" aria-label="Bills"><input id="emWords" value="${esc(e.words)}" placeholder="Or words: victim, attorney general /10 enforc!" style="flex:1;min-width:180px" aria-label="Words"><button type="button" class="linkbtn tiny" data-searchtips>Search connectors</button></div>
   </div>
   <p class="small muted">Emails link to the public bill pages and never include the office’s positions or notes.${manage||mine?'':' We’ll send one email first to confirm it’s you.'}</p>
   <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary">${mine?(mine.on?'Save':'Turn on email updates'):manage?'Save':'Sign up'}</button>${manage?'<button type="button" class="btn danger" id="emUnsub">Unsubscribe</button>':''}${mine&&mine.on?'<button type="button" class="btn danger" id="emOff">Turn off all email updates</button>':''}</div>
  </form>`;
}
function readEM(){
  const g=id=>$(id);
  return {email:g('emEmail')?g('emEmail').value.trim():EM.email,daily:g('emDaily').checked,time:g('emTime').value||'07:00',days:[...document.querySelectorAll('[data-day]')].filter(x=>x.checked).map(x=>+x.dataset.day),
    eve:g('emEve').checked,eveTime:g('emEveTime').value||'16:00',wrap:g('emWrap').checked,wrapTime:g('emWrapTime').value||'18:00',files:g('emFiles').checked,fiscal:g('emFiscal').checked,
    scope:(document.querySelector('input[name=emScope]:checked')||{}).value||'all',bills:g('emBills').value,words:g('emWords').value};
}
const emToApi=e=>({daily:e.daily,time:e.time,days:e.days,eve:e.eve,eveTime:e.eveTime,wrap:e.wrap,wrapTime:e.wrapTime,files:e.files,fiscal:e.fiscal,scope:e.scope,
  bills:e.bills.split(/[,;\s]+(?=[A-Za-z])/).map(s=>s.replace(/\s+/g,'')).filter(Boolean),words:DocketSearch.split(e.words)});
const emWordsErr=e=>e.scope==='list'?DocketSearch.split(e.words).map(w=>DocketSearch.compile(w).err).find(Boolean)||'':'';
const emFromApi=o=>({...EM_DEFAULT(),...o,bills:(o.bills||[]).map(shortNum).join(', '),words:(o.words||[]).join(', ')});
function updateRows(items){
  return `<div class="rows">${items.map(({b,c})=>`<div class="row"><a class="k" href="${billHref(b)}">${esc(billLabel(b))}</a>
   <div class="what">${esc(c[2])}<span class="sub">${esc(b.title)}${b.file?'':' · '+esc(b.sponsor)}</span></div>
   <div class="r">${priOf(b)?`<span class="pri" style="--c:${priColor(priOf(b))}">${esc(priName(priOf(b)))}</span>`:''}${c[1]==='AG mentioned'&&!b.file?`<a class="pill solid tagx" href="${billHref(b)}" data-jump="${esc(b.key)}|hearings|discussed" data-full="${esc(typeof agTip==='function'?agTip(b):c[2])}">${ic('scale')}AG mentioned</a>`:`<span class="pill ${c[1]==='New bill file'?'muted':'new'}">${ic(changeIcon(c[1]))}${esc(c[1])}</span>`}<span class="small muted">${fmtTime(pd(c[0]))}</span></div></div>`).join('')}</div>`;
}
function pageUpdates(){
  const S=UI.session; if(!updScope) updScope=ME?'office':'all';
  const pool=allRows(S).filter(b=>updScope==='office'?onOffice(b)&&priOf(b)!=='notrelevant':updScope==='mine'?mineAssigned(b):true);
  const items=pool.flatMap(b=>b.ch.filter(c=>c[0].slice(0,10)===todayStr&&c[1]!=='New bill file').map(c=>({b,c}))).sort((x,y)=>y.c[0].localeCompare(x.c[0]));
  const wkAgo=ymd(new Date(Date.now()-7*864e5));
  const newFiles=(FILES[S]||[]).filter(f=>(f.seen||'').slice(0,10)>=wkAgo).sort((a,b)=>b.seen.localeCompare(a.seen));
  if(!EM) EM=EM_DEFAULT();
  const seg=ME?`<div class="seg" role="group" aria-label="Whose bills">${[['office','Office list'],['mine','Assigned to me'],['all','All bills']].map(([k,l])=>`<button type="button" data-upd="${k}" class="${updScope===k?'on':''}" aria-pressed="${updScope===k}">${l}</button>`).join('')}</div>`:'';
  const csvRows=ME?allRows(S).filter(onOffice):allRows(S);
  return shell('updates',`
   <div class="card"><div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h2>Today’s updates</h2>
    <p class="desc">${items.length?`${plural(items.length,'change')} today, newest first. This list starts fresh at midnight; every bill’s page keeps its full history.`:`Nothing ${updScope==='all'?'':'on this list '}has changed yet today. This list starts fresh at midnight; every bill’s page keeps its full history.`}</p></div>${seg}</div>
    ${items.length?updateRows(items.slice(0,300)):''}${items.length>300?`<p class="small muted">Showing the newest 300.</p>`:''}</div>
   ${hearingsCard()}
   ${typeof updatesExtras==='function'?updatesExtras():''}
   ${(FILES[S]||[]).length?`<div class="card"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div style="flex:1;min-width:240px"><h2>New bill files</h2><p class="desc">${newFiles.length?'Bill requests opened in the last 7 days. ':'No new bill requests in the last 7 days. '}Until a bill is numbered, the Legislature publishes only its title and sponsor.</p></div>
    <a class="btn primary" href="#bills" data-goshow="files" data-goclear="1">${ic('table')}All ${(FILES[S]||[]).length.toLocaleString()} unnumbered bill files on the Bills tab</a></div>
    ${newFiles.length?`<details class="nf-drop" data-keep="newfiles"><summary class="btn">${ic('file')}Show the ${plural(newFiles.length,'new bill file')}</summary><div class="rows" style="margin-top:10px">${newFiles.slice(0,60).map(b=>`<div class="row"><a class="k" href="${billHref(b)}">${ic('file')}Bill file</a><div class="what">${esc(b.title)}<span class="sub">${esc(b.sponsor)} · ${esc(b.act)}</span></div><div class="r">${b.sug.slice(0,1).map(x=>`<span class="pill muted">${esc(divName(x))}</span>`).join('')}<span class="small muted">${fmtMD(pd(b.seen))}</span></div></div>`).join('')}</div>
    ${newFiles.length>60?`<p class="small"><a href="#bills" data-goshow="files" data-goclear="1">See all ${newFiles.length}</a></p>`:''}</details>`:''}</div>`:''}
   <div class="grid2" style="align-items:start">
    <div>${ME?`<div class="card"><h2>Get updates by email</h2><p class="desc">Turn on the emails you want and pick when they arrive. </p><p style="margin:4px 0 10px">${walkBtn('alerts')}</p>${(()=>{const m=mySubLoad();if(!m)return '<p class="small muted">Loading your email settings…</p>';if(!m.email)return '<p class="small">Your account doesn’t have an email yet. Add one under <a href="#account">Your account → Your profile</a>, then come back here.</p>';return emailForm(false,m)})()}</div>`:`<div class="card"><h2>Get updates by email</h2><p class="desc">Email alerts are for signed-in accounts. <a href="/login">Sign in</a> or ask for an account to choose yours. <button type="button" class="linkbtn demo-btn" data-demo="alerts">▶ See what the emails look like</button></p></div>`}
</div>
    <div>${(()=>{const dl=canCsv()?`<div class="trk-dl"><h3>${ic('download')}Download the tracker</h3><p class="small">The office list (${plural(csvRows.length,'bill')}) as <b>${esc(trackerFile())}.xlsx</b>, with the same columns as the office’s Excel tracker: bill, title, summary, department, division, committee, House and Senate sponsors, last action, fiscal impact, one column for each designation, office priority, assignments, and notes. Opens in Excel, Numbers, or Google Sheets; to download a filtered set, use the Bills tab.</p></div>`:'';const t=typeof trackerHTML==='function'?trackerHTML(dl):'';return t||(dl?`<div class="card trk-card">${dl}<div class="trk-btns"><button class="btn primary" id="csvAll">${ic('download')}Download Excel file</button></div></div>`:'')})()}
     ${typeof legNewsHTML==='function'?legNewsHTML():''}</div>
   </div>`);
}
function pageEmail(token){
  if(token==='invalid') return shell('updates',`<div class="card"><h2>That link didn’t work</h2><p class="desc">It may have expired or been used to unsubscribe. Sign up again on the <a href="#updates">Updates</a> tab.</p></div>`);
  if(token==='unsubscribed') return shell('updates',`<div class="card"><h2>You’re unsubscribed</h2><p class="desc">No more Deseret Docket emails will go to that address. You can sign up again any time on the <a href="#updates">Updates</a> tab.</p></div>`);
  if(EMTOKEN!==token){EMTOKEN=token;EMLOADED=null;fetch('/api/sub?t='+encodeURIComponent(token)).then(r=>r.json().then(j=>({ok:r.ok,j}))).then(({ok,j})=>{EMLOADED=ok?j:{error:j.error||'Not found'};if(ok)EM=emFromApi(j.opts);route(true)}).catch(()=>{EMLOADED={error:'The settings didn’t load.'};route(true)})}
  if(!EMLOADED) return shell('updates',`<div class="card"><p>Loading your email settings…</p></div>`);
  if(EMLOADED.error) return shell('updates',`<div class="card"><h2>That link didn’t work</h2><p class="desc">${esc(EMLOADED.error)}</p></div>`);
  return shell('updates',`<div class="card" style="max-width:760px"><h2>${EMLOADED.justConfirmed===false?'':'Your email settings'}</h2><p class="desc">${EMLOADED.confirmed?'You’re confirmed. Change anything below and save.':'Confirm from the email we sent, or save here.'}</p>${emailForm(true)}</div>`);
}

/* ===================== HEARINGS ===================== */
let hearScope=null;
function hearingsCard(){
  const S=UI.session; if(!hearScope) hearScope=ME?'office':'all';
  const filt=b=>hearScope==='office'?onOffice(b)&&priOf(b)!=='notrelevant':hearScope==='mine'?mineAssigned(b):hearScope==='watching'?isWatching(b):true;
  const hs=meetings(S,filt).filter(h=>h.d&&h.d>=TODAY).sort((a,b)=>a.d-b.d);
  // two office bills heard at the same time in different rooms need two people
  const conflicts=[];
  if(ME){const imp=b=>['high','priority'].includes(priOf(b))||(!canSee('priority')&&onOffice(b));
    const up=meetings(S,b=>onOffice(b)&&imp(b)).filter(h=>h.d&&h.d>=TODAY);
    for(let i=0;i<up.length;i++)for(let j=i+1;j<up.length;j++){const a=up[i],b=up[j];
      if(a.committee!==b.committee&&ymd(a.d)===ymd(b.d)&&Math.abs(a.d-b.d)<=90*60e3)conflicts.push([a,b])}}
  const seg=`<div class="seg" role="group" aria-label="Which bills">${[...(ME?[['office','Office list'],['mine','Assigned to me'],['watching','Watching']]:[]),['all','All bills']].map(([k,l])=>`<button type="button" data-hear="${k}" class="${hearScope===k?'on':''}" aria-pressed="${hearScope===k}">${l}</button>`).join('')}</div>`;
  let last=null;
  const body=hs.map(h=>{const d=ymd(h.d);const head=d!==last?`<h3 style="margin:22px 0 4px">${WD[h.d.getDay()]}, ${fmtLong(h.d)}</h3>`:'';last=d;
    return head+`<div class="hearing"><div class="when"><b>${fmtTime(h.d)}</b><span>${esc(h.place)}</span></div><div><h4>${comInfo(h.committee)}</h4>
     ${h.bills.map(b=>`<div class="hb"><a class="billnum" href="${billHref(b)}">${esc(shortNum(b.num))}</a><span class="serif">${esc(b.title)}</span>${priOf(b)?`<span class="pri" style="--c:${priColor(priOf(b))}">${esc(priName(priOf(b)))}</span>`:''}${assignOf(b).map(a=>`<span class="chip">${esc(pn(a))}</span>`).join('')}${b.agm?'<span class="pill solid">AG mentioned</span>':''}</div>`).join('')}
     <div class="hlinks">${h.url?`<a class="small" href="${esc(h.url)}" target="_blank" rel="noopener">Agenda on le.utah.gov</a>`:''}${calBtn(h,S)}</div></div></div>`}).join('');
  return `<div class="card" id="hearingsCard"><div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h2>Hearings</h2>
   <p class="desc">Committee agendas with these bills, soonest first. Meetings within three days are marked on the Bills tab.</p></div>${seg}</div>
   ${conflicts.length?conflicts.map(([a,b])=>`<div class="conflict"><b>Two at once:</b> ${a.bills.filter(onOffice).map(x=>esc(shortNum(x.num))).join(', ')} in ${esc(a.committee)} (${fmtTime(a.d)}) and ${b.bills.filter(onOffice).map(x=>esc(shortNum(x.num))).join(', ')} in ${esc(b.committee)} (${fmtTime(b.d)}) on ${WD[a.d.getDay()]}, ${fmtLong(a.d)}. ${[...new Set([...a.bills,...b.bills].flatMap(assignOf))].length?'Assigned: '+esc([...new Set([...a.bills,...b.bills].flatMap(assignOf))].join(', '))+'.':'Nobody is assigned yet.'}</div>`).join(''):''}
   ${hs.length?body:`<p class="empty">${meetings(S).some(h=>h.d&&h.d>=TODAY)?'No upcoming committee meetings for these bills.':'No upcoming committee meetings yet. They show up here as soon as the Legislature posts an agenda.'}</p>`}</div>`;
}

/* ===================== LEGISLATORS ===================== */
let legSort='total', legHouse='all';
// Who is sponsoring the most legislation: shown on Learn → Members and their bills.
function legRankHTML(){
  const S=UI.session; const rows=allRows(S);
  if(!LEGS) return `<div class="card"><p>Loading legislators…</p></div>`;
  const stats=LEGS.map(l=>{const chief=rows.filter(b=>!b.file&&(b.spId===l.id||(!b.spId&&legMatchName(l,b.sponsor))));const floor=rows.filter(b=>!b.file&&(b.flId===l.id||(!b.flId&&legMatchName(l,b.floor))));const files=rows.filter(b=>b.file&&legMatchName(l,b.sponsor));
    return {l,chief:chief.length,floor:floor.length,files:files.length,office:ME?[...chief,...floor,...files].filter(onOffice).length:0,total:chief.length+files.length}});
  let list=stats.filter(s=>legHouse==='all'||s.l.house===legHouse);
  const sorts={total:(a,b)=>b.total-a.total||b.floor-a.floor,floor:(a,b)=>b.floor-a.floor,files:(a,b)=>b.files-a.files,office:(a,b)=>b.office-a.office||b.total-a.total,name:(a,b)=>a.l.full.localeCompare(b.l.full),district:(a,b)=>a.l.house.localeCompare(b.l.house)||(+a.l.district)-(+b.l.district)};
  list.sort(sorts[legSort]||sorts.total);
  const max=Math.max(1,...list.map(s=>s.total));
  const ini=l=>esc((l.name||'').split(/\s+/).filter(w=>/^[A-Z]/.test(w)).map(w=>w[0]).filter((c,i,a)=>i===0||i===a.length-1).join(''));
  return `<div class="card" id="legRank"><h2>Who is sponsoring the most legislation</h2>
   <p class="desc">Every legislator this session. <b>Chief</b> counts numbered bills they’re the chief sponsor of plus their bill files that aren’t numbered yet. <b>Floor</b> counts bills they carry in the other house. Click a name for their profile, with their bills grouped by committee.</p>
   <div class="filters"><div class="field"><label for="legSort">Sort by</label><select id="legSort">${[['total','Most bills'],['floor','Most floor sponsorships'],['files','Most unnumbered bill files'],...(ME?[['office','Most on the office list']]:[]),['name','Name'],['district','House and district']].map(([k,l])=>`<option value="${k}" ${legSort===k?'selected':''}>${l}</option>`).join('')}</select></div>
    <div class="seg" role="group" aria-label="Chamber" style="align-self:flex-end">${[['all','Both'],['H','House'],['S','Senate']].map(([k,l])=>`<button type="button" data-leghouse="${k}" class="${legHouse===k?'on':''}">${l}</button>`).join('')}</div></div>
   <div class="leg head"><span></span><span>Legislator</span><span class="n">Chief</span><span class="n">Floor</span><span class="n hide-m">${ME?'Office list':'Bill files'}</span><span class="hide-m"></span></div>
   ${list.map(s=>`<div class="leg party-${s.l.party==='R'||s.l.party==='D'?s.l.party:'O'}"><a class="leg-ph" href="#legislators-${esc(s.l.id)}" tabindex="-1" aria-hidden="true"><img src="${esc(legPhoto(s.l))}" alt="" loading="lazy" onerror="this.outerHTML='<span class=&quot;ini&quot;>${ini(s.l)}</span>'"></a><div><div class="nm"><a href="#legislators-${esc(s.l.id)}">${esc(s.l.name)}</a></div><div class="sub"><span class="dot"></span> ${s.l.party==='R'?'Republican':s.l.party==='D'?'Democrat':esc(s.l.party||'')} · ${s.l.house==='H'?'House':'Senate'} District ${esc(s.l.district)}</div>${legWhere(s.l)?`<div class="sub tiny">${esc(legWhere(s.l))}</div>`:''}</div>
    <span class="n"><b>${s.total}</b>${s.files?`<div class="sub">${s.files} not numbered</div>`:''}</span><span class="n">${s.floor}</span><span class="n hide-m">${ME?s.office:s.files}</span><span class="hide-m"><div class="bar"><i style="width:${(s.total/max*100).toFixed(1)}%"></i></div></span></div>`).join('')}</div>`;
}

/* ===================== BUDGET ===================== */
const PAL=['var(--c1)','var(--c2)','var(--c3)','var(--c4)','var(--c5)','var(--c6)','var(--c7)','var(--c8)','var(--c9)','var(--c10)'];
function pieSVG(items,label){
  const tot=items.reduce((s,x)=>s+x.v,0)||1; let a=-Math.PI/2; const R=100,r=58,cx=110,cy=110;
  const arc=(a0,a1)=>{const big=a1-a0>Math.PI?1:0;const p=(ang,rad)=>[cx+rad*Math.cos(ang),cy+rad*Math.sin(ang)];const [x0,y0]=p(a0,R),[x1,y1]=p(a1,R),[x2,y2]=p(a1,r),[x3,y3]=p(a0,r);
    return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 ${big} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}A${r} ${r} 0 ${big} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}Z`};
  const paths=items.map((x,i)=>{const a0=a,a1=a+(x.v/tot)*Math.PI*2*(items.length===1?.9999:1);a=a1;return `<path d="${arc(a0,a1)}" fill="${x.c}" data-i="${i}" tabindex="0" data-tip="${esc(x.l)}" data-tipv="${esc(money(x.v))} · ${(x.v/tot*100).toFixed(1)}%${x.sub?' · '+esc(x.sub.slice(0,160)):''}" aria-label="${esc(x.l)}: ${money(x.v)} (${(x.v/tot*100).toFixed(1)}%)"></path>`}).join('');
  return `<svg viewBox="0 0 220 220" role="img" aria-label="${esc(label)}">${paths}<text x="110" y="104" text-anchor="middle" style="font:600 19px var(--sans);fill:var(--ink)">${money(tot,true)}</text><text x="110" y="126" text-anchor="middle" style="font:12px var(--sans);fill:var(--muted)">total</text></svg>`;
}
function pieBlock(id,items,label,note){
  items=items.filter(x=>x.v>0).sort((a,b)=>b.v-a.v);
  if(items.length>9){const rest=items.slice(8);items=items.slice(0,8).concat([{l:`${rest.length} others`,v:rest.reduce((s,x)=>s+x.v,0),sub:rest.map(x=>x.l).join(', ')}])}
  items.forEach((x,i)=>x.c=x.c||PAL[i%PAL.length]);
  const tot=items.reduce((s,x)=>s+x.v,0);
  if(!tot) return `<p class="empty">${esc(note||'Nothing to chart yet.')}</p>`;
  return `<div class="pie-wrap" id="${id}"><div class="pie">${pieSVG(items,label)}</div><div class="legend">${items.map((x,i)=>`<div class="li" data-i="${i}" style="--c:${x.c}"><span class="sw"></span><span>${esc(x.l)}${x.sub?`<div class="sub">${esc(x.sub.slice(0,140))}${x.sub.length>140?'…':''}</div>`:''}${x.n?`<div class="sub">${esc(x.n)}</div>`:''}</span><span class="v">${money(x.v,true)}</span><span class="p">${(x.v/tot*100).toFixed(1)}%</span></div>`).join('')}</div></div>${note?`<p class="small muted" style="margin-top:10px">${note}</p>`:''}`;
}
const SUB_MAP=[[/correction|court|judicial|public safety|attorney general|pardon|juvenile|criminal|police|highway patrol|victim|indigent|prosecut|sentencing/i,'Criminal Justice'],
  [/state board of education|school|public education|charter/i,'Public Education'],[/higher education|university|college|technical/i,'Higher Education'],
  [/health and human services|medicaid|human services|health/i,'Social Services'],[/natural resources|environmental quality|agriculture|water|wildlife|forestry|parks|lands|geological/i,'Natural Resources, Agriculture, and Environmental Quality'],
  [/transportation|udot|aviation/i,'Transportation and Infrastructure'],[/workforce|commerce|economic|tourism|cultural|heritage|housing|alcoholic|financial institutions|insurance/i,'Economic and Community Development'],
  [/government operations|tax commission|treasurer|auditor|elections|lieutenant governor|governor|legislat|capitol|technology services|finance/i,'General Government']];
function subOf(b){const hay=[...((b.fn&&b.fn.ag)||[]),b.title].join(' ');for(const [re,n] of SUB_MAP)if(re.test(hay))return n;return 'Not matched to a subcommittee'}
let budView={gen:'base',cj:'base',req:'sel',mtg:'sel',com:null}, reqAll=false;
// The fiscal-note agency that best matches one of the committee's agencies.
function agencyIn(b,rows){const hay=((b.fn&&b.fn.ag)||[]).join(' ').toLowerCase();if(!hay)return 'Agency not named';const words=t=>t.toLowerCase().replace(/department of|office of|the |utah |state /g,'').split(/[^a-z]+/).filter(w=>w.length>3);let best=null,score=0;for(const r of rows){const ws=words(r.t);const h=ws.filter(w=>hay.includes(w)).length/Math.max(1,ws.length);if(h>score){score=h;best=r.t}}return score>=0.5?best:'Other agencies'}
function budgetSession(){const ss=INDEX.sessions.filter(s=>s.count>0);const want=`${BUDGET&&BUDGET.fy||''}GS`;return (ss.find(s=>s.id===want)||ss[0]||{}).id}
function pageBudget(){
  if(!BUDGET){getJSON('data/budget.json').then(b=>{BUDGET=b;route(true)}).catch(()=>{BUDGET={error:true};route(true)});return shell('budget',`<div class="card"><p>Loading the budget…</p></div>`)}
  if(BUDGET.error||!BUDGET.subs) return shell('budget',`<div class="card"><h2>Budget</h2><p class="desc">The budget data hasn’t been built yet. It appears after the next weekday update.</p></div>`);
  const B=BUDGET, col=B.subs[0]?B.subs[0].v.length-1:6, hdr=(B.header||[])[col]||'Appropriation';
  const sess=`${B.fy}GS`; const S=(INDEX.sessions.find(x=>x.id===sess)||{}).count?sess:budgetSession();
  const hdrNice=hdr.replace(/^(\d{4}) Base Start$/,'FY$1 base budget').replace(/^(\d{4}) Appropriation$/,'FY$1 appropriation').replace(/^(\d{4}) Appropriated$/,'FY$1 appropriation');
  if(!BILLS[S]){loadSession(S).then(()=>route(true));return shell('budget',`<div class="card"><p>Loading fiscal notes…</p></div>`)}
  const fnBills=(BILLS[S]||[]).filter(b=>b.fn&&!b.fn.none&&fnCost(b));
  const costOf=b=>{const c=fnCost(b);return Math.max(0,c.on)+Math.max(0,c.one)};
  const costly=fnBills.filter(b=>costOf(b)>0);
  const total=B.subs.reduce((s,r)=>s+(r.v[col]||0),0);
  const fnTotal=costly.reduce((s,b)=>s+costOf(b),0);
  const genItems=budView.gen==='base'?B.subs.map(r=>({l:r.t,v:r.v[col]})):Object.entries(costly.reduce((m,b)=>{const k=subOf(b);m[k]=(m[k]||0)+costOf(b);return m},{})).map(([l,v])=>({l,v,n:`${costly.filter(b=>subOf(b)===l).length} bills`}));
  // the committee budget being looked at (Criminal Justice to start)
  if(budView.com==null||!B.subs.some(r=>String(r.id)===String(budView.com))) budView.com=String(B.cjId||(B.subs[0]||{}).id);
  const selSub=B.subs.find(r=>String(r.id)===String(budView.com))||{t:'Criminal Justice'}, selName=selSub.t;
  const selRows=((B.agencies||{})[budView.com])||(String(budView.com)===String(B.cjId)?B.cj:[]);
  const cjBase=selRows.map(r=>({l:r.t,v:r.v[col]}));
  const cjBills=(BILLS[S]||[]).filter(b=>b.fn&&subOf(b)===selName);
  const cjCostly=cjBills.filter(b=>!b.fn.none&&fnCost(b)&&costOf(b)>0);
  const cjItems=budView.cj==='base'?cjBase:Object.entries(cjCostly.reduce((m,b)=>{const k=agencyIn(b,selRows);m[k]=(m[k]||0)+costOf(b);return m},{})).map(([l,v])=>({l,v}));
  const cjTotal=selSub.v?selSub.v[col]||0:selRows.reduce((s,r)=>s+(r.v[col]||0),0);
  const comSel=`<select id="budCom" aria-label="Committee budget">${B.subs.map(r=>`<option value="${r.id}" ${String(r.id)===String(budView.com)?'selected':''}>${esc(r.t)}</option>`).join('')}</select>`;
  let reqs=(B.requests||[]).filter(r=>r.by), reqLabel=`${B.fy} General Session`;
  if(!reqs.length&&B.requestsPrev&&B.requestsPrev.length){reqs=B.requestsPrev;reqLabel=`${B.prevFy} General Session (this session’s requests aren’t posted yet)`}
  if(budView.req==='sel') reqs=reqs.filter(r=>r.sub===selName);
  const reqAmt=r=>Math.abs(r.req[0]||0)+Math.abs(r.req[1]||0);
  reqs=reqs.slice().sort((a,b)=>reqAmt(b)-reqAmt(a));
  const byLeg=Object.entries(reqs.reduce((m,r)=>{m[r.by]=m[r.by]||{n:0,v:0};m[r.by].n++;m[r.by].v+=reqAmt(r);return m},{})).sort((a,b)=>b[1].v-a[1].v);
  const mtgs=(B.meetings||[]).filter(m=>m.status==='ok'&&(budView.mtg!=='sel'||m.name.toLowerCase().includes(selName.toLowerCase().split(/[ ,]/)[0]))).slice(0,12);
  const vAtM=(m,vi,s)=>m.videos&&m.videos[vi]?`${m.videos[vi]}#t=${Math.max(0,Math.floor(s))}s`:m.page;
  const seg=(k,opts)=>`<div class="seg" role="group">${opts.map(([v,l])=>`<button type="button" data-bud="${k}|${v}" class="${budView[k]===v?'on':''}" aria-pressed="${budView[k]===v}">${l}</button>`).join('')}</div>`;
  const T=BUDTAB, tabs=[['overview','Overview','chart'],['committee','Committee budget','layers'],['requests','Requests','user'],['meetings','Appropriations meetings','mic'],...(isAdmin()?[['settings','Settings','gear']]:[])];
  const nav=`<nav class="billtabs budtabs" aria-label="Budget sections">${tabs.map(([k,l,i])=>`<button type="button" data-budtab="${k}" class="${T===k?'on':''}" aria-pressed="${T===k}">${ic(i)}${l}</button>`).join('')}<span class="grow"></span>${budJump(offReq_has(),talk_has(B))}${T!=='overview'?`<label class="budcom-l" for="budCom">Committee</label>${comSel}`:''}</nav>`;
  const P={};
  P.overview=`
   <div class="card bs" id="bs-bud-overview"><h2>How the budget is shaping up</h2>
    <p class="desc">The state budget from the Legislature’s Compendium of Budget Information (COBI), the costs in this session’s fiscal notes, the requests legislators have made, and what’s being said about money in appropriations meetings.</p>
    <div class="stat3 icstat"><div>${ic('chart')}<span>State budget, ${esc(hdrNice)}</span><b>${money(total,true)}</b></div><div>${ic('layers')}<span>${esc(selName)} share</span><b>${money(cjTotal,true)}</b></div><a class="stat-link" href="#bills" data-goshow="fiscal" data-gosess="${esc(S)}" data-full="See every ${esc(sessName(S))} bill whose fiscal note says it would cost the state money, on the Bills tab.">${ic('file')}<span>${esc(sessName(S))} fiscal notes with a cost${S!==sess?' (no '+B.fy+' bills numbered yet)':''}</span><b>${costly.length}</b><span class="tiny">See the bills →</span></a></div>
    <p class="small muted" style="margin:0">Budget figures are COBI’s operating and capital budgets plus expendable funds. A fiscal note “with a cost” asks for General, Income Tax, or Uniform School Fund money (ongoing or one-time) in its latest version; a fiscal note isn’t an appropriation.</p></div>
   <div class="card bs" id="bs-bud-general"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start"><div><h2>General budget</h2><p class="desc">${budView.gen==='base'?`By appropriations subcommittee, ${esc(hdrNice)}.`:`Fiscal-note costs by the subcommittee the agency belongs to.`}</p></div>${seg('gen',[['base','Budget'],['fn','Fiscal notes']])}</div>
     ${pieBlock('pieGen',genItems,'General budget',budView.gen==='fn'?'Matched to a subcommittee by the agency named in each fiscal note.':'')}</div>`;
  P.committee=`
    <div class="card bs" id="bs-bud-committee"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start"><div><h2>Committee budget</h2><p class="desc">${budView.cj==='base'?`${comInfo(selName)} agencies, ${esc(hdrNice)}.`:`Fiscal-note costs on bills in this committee’s area, by agency.`}</p></div>${seg('cj',[['base','Budget'],['fn','Fiscal notes']])}</div>
     ${pieBlock('pieCj',cjItems,selName+' budget')}</div>
   <div class="card bs" id="bs-bud-fn"><h2>${esc(selName)} fiscal notes</h2><p class="desc">Every ${esc(sessName(S))} bill with a fiscal note that falls under the ${esc(selName)} committee (${cjBills.length}), largest cost first. Bills are matched by the agency named in the fiscal note.</p>
    ${cjBills.length?`<div class="tablewrap"><table class="compact" style="min-width:760px"><thead><tr><th style="padding-left:12px">Bill</th><th>Title</th><th style="text-align:right">Ongoing</th><th style="text-align:right">One-time</th><th>Agency</th><th>Where it is</th></tr></thead><tbody>
     ${cjBills.slice().sort((a,b)=>(fnCost(b)?costOf(b):-1)-(fnCost(a)?costOf(a):-1)).map(b=>{const c=fnCost(b);return `<tr><td style="padding-left:12px"><a class="billnum" href="${billHref(b)}">${esc(shortNum(b.num))}</a></td><td class="serif">${esc(b.title)}</td><td style="text-align:right">${b.fn.none||!c?'—':money(Math.abs(c.on))}</td><td style="text-align:right">${b.fn.none||!c?'—':money(Math.abs(c.one))}</td><td class="small">${esc((b.fn.ag||[])[0]||'')}</td><td class="small">${esc(b.act)}</td></tr>`}).join('')}</tbody></table></div>`:`<p class="empty">No fiscal notes for this committee yet.</p>`}</div>`;
  const offReq=typeof budgetReqHTML==='function'?budgetReqHTML():'';
  P.requests=`${offReq?`<div class="bs" id="bs-bud-office">${offReq}</div>`:''}
   <div class="card bs" id="bs-bud-requests"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start"><div><h2>Legislator requests</h2><p class="desc">Requests for appropriation from the ${esc(reqLabel)}, with what the subcommittee prioritized and what was appropriated.</p></div>${seg('req',[['sel',selName],['all','All']])}</div>
    ${byLeg.length?`<div class="small" style="margin-bottom:12px"><b>Most requested:</b> ${byLeg.slice(0,6).map(([n,x])=>`<span class="spn" tabindex="0" role="button" data-sp="" data-spname="${esc(n)}" data-spsubj="Budget requests" data-spbill="">${esc(n)}</span> (${x.n}, ${money(x.v,true)})`).join(' · ')}</div>`:''}
    ${reqs.length?`${reqTable(reqs.slice(),reqAmt)}${reqs.length>25&&!reqAll?`<p><button class="btn sm" id="reqMore">Show all ${reqs.length}</button></p>`:''}`:`<p class="empty">No legislator requests posted yet.</p>`}</div>`;
  const tc=talkChart(B);
  P.meetings=`${tc?`<div class="bs" id="bs-bud-talk">${tc}</div>`:''}
   <div class="card bs" id="bs-bud-said"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start"><div><h2>What’s being said in appropriations meetings</h2><p class="desc">From the meeting recordings: the official timeline notes about requests, and each moment someone mentions a dollar amount. Captions are automatic and can be wrong; follow the time link to hear it.</p></div>${seg('mtg',[['sel',selName],['all','All subcommittees']])}</div>
    ${mtgs.length?mtgs.map((m,i)=>{const d=pd(m.date);return `<details class="disc" ${i===0?'open':''}><summary style="list-style:none;cursor:pointer"><div class="kicker">${d?fmtLong(d):''}</div><h4>${esc(m.name)}</h4><span class="small muted">${m.rfa.length?plural(m.rfa.length,'request')+' presented · ':''}${plural(m.money.length,'money mention')}</span></summary>
      <div class="links"><a href="${esc(m.page)}" target="_blank" rel="noopener">Meeting page</a>${m.agenda?`<a href="${esc(m.agenda)}" target="_blank" rel="noopener">Agenda</a>`:''}</div>
      ${m.rfa.length?`<div class="agbox" style="margin-bottom:10px"><b>Requests for appropriation</b><ul>${m.rfa.map(x=>`<li><a class="ts" href="${esc(vAtM(m,x[2],x[0]))}" target="_blank" rel="noopener">${clock(x[0])}</a><span>${esc(x[1])}</span></li>`).join('')}</ul></div>`:''}
      ${m.money.slice(0,40).map(x=>`<div class="money-moment"><a class="ts" href="${esc(vAtM(m,x[3],x[0]))}" target="_blank" rel="noopener">${clock(x[0])}</a><div>${x[1]?`<div class="ctx">${esc(x[1])}</div>`:''}${esc(x[2]).replace(/(\$\s?\d[\d,.]*\s*(?:million|billion|thousand)?|\b\d[\d,.]*\s+(?:million|billion)\b)/gi,'<mark>$1</mark>')}</div></div>`).join('')}</details>`}).join(''):`<p class="empty">No appropriations meeting transcripts yet.</p>`}</div>`;
  P.settings=typeof budgetSettingsHTML==='function'?budgetSettingsHTML():'';
  return shell('budget',`<div class="budpage">${nav}${P[T]||P.overview}</div>`);
}
let BUDTAB='overview';
const offReq_has=()=>typeof budgetReqHTML==='function'&&!!budgetReqHTML();
const talk_has=B=>!!talkChart(B);
// "Jump to…" for the Budget page: every section, grouped by tab.
function budJump(hasOff,hasTalk){
  const S=[['overview','Overview',[['bud-overview','How the budget is shaping up'],['bud-general','General budget']]],
    ['committee','Committee budget',[['bud-committee','Committee budget'],['bud-fn','Committee fiscal notes']]],
    ['requests','Requests',[...(hasOff?[['bud-office','Office budget request']]:[]),['bud-requests','Legislator requests']]],
    ['meetings','Appropriations meetings',[...(hasTalk?[['bud-talk','Where the money talk is']]:[]),['bud-said','What’s being said in meetings']]]];
  return `<label class="sr" for="budJump">Jump to a section</label><select id="budJump" class="billjump"><option value="">Jump to…</option>${S.map(([t,l,xs])=>`<optgroup label="${esc(l)}">${xs.map(([id,n])=>`<option value="${t}|${id}">${esc(n)}</option>`).join('')}</optgroup>`).join('')}</select>`;
}


// ---------- Money talk: how each subcommittee's meetings feel about the items in front of them.
// The weekday update splits each recording at its agenda items and counts warm words ("important",
// "support", "worthwhile") against balking ones ("that's a lot", "concerned", "can we afford"). It's a gauge
// from automatic captions, so every score comes with the quotes behind it.
const toneWord=x=>x>=0.35?'Warm':x<=-0.1?'Pushback':'Mixed';
const toneCls=x=>x>=0.35?'warm':x<=-0.1?'cool':'mixed';
function toneMeter(score,n,big){return `<span class="tone ${big?'big':''} ${toneCls(score)}" role="meter" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="${score}" aria-label="Tone: ${toneWord(score)}"><span class="tone-bar"><i style="left:${((score+1)*50).toFixed(0)}%"></i></span><span class="tone-l">${toneWord(score)}</span></span>`}
const subShort=n=>String(n||'').replace(/ Appropriations Subcommittee$/,'').replace(/ Appropriations Committee$/,'');
function toneItems(B,filt){
  const out=[];for(const m of (B.meetings||[]))if(m.status==='ok'&&(!filt||filt(m)))for(const t of (m.tone||[]))out.push({m,at:t[0],label:t[1],score:t[2],pos:t[3],neg:t[4],quotes:t[5]||[],vi:t[6]||0});
  return out}
// The tone of the meeting moment where a legislator's request was presented, if the recording shows it.
let TONEIDX=null;
function toneFor(r){
  if(!BUDGET||!BUDGET.meetings)return null;
  if(!TONEIDX){TONEIDX=toneItems(BUDGET)}
  const code=(r.code||'').replace(/^([HS])AR0*/,'$1AR');const words=(r.name||'').toLowerCase().replace(/\([^)]*\)/g,'').split(/[^a-z]+/).filter(w=>w.length>4);
  let best=null,sc=0;
  for(const t of TONEIDX){const L=t.label.toLowerCase();let h=0;
    if(code&&L.replace(/[\s.]/g,'').includes(code.toLowerCase()))h=1;else if(words.length){h=words.filter(w=>L.includes(w)).length/words.length;if(h<0.6)h=0}
    if(h>sc){sc=h;best=t}}
  return best}
function reqTone(r){const t=toneFor(r);if(!t)return r.txt?`<div class="sub${r.txt.length>180?' hasfull" tabindex="0" data-full="'+esc(r.txt)+'"':'"'}>${esc(r.txt.slice(0,180))}${r.txt.length>180?'…':''}</div>`:'';
  const q=t.quotes[0];
  return `<div class="sub">${r.txt?esc(r.txt.slice(0,140))+(r.txt.length>140?'…':''):''}</div><div class="reqtone" tabindex="0" data-full="${esc(`How the room sounded when this came up in ${subShort(t.m.name)} (${fmtLong(pd(t.m.date))}): ${t.pos} warm and ${t.neg} skeptical phrases.${q?' “'+q[1]+'”':''} Automatic captions; a rough gauge.`)}">${toneMeter(t.score,t.pos+t.neg)}</div>`}
const talkVid=(m,vi,sec)=>m.videos&&m.videos[vi]?`${m.videos[vi]}#t=${Math.max(0,Math.floor(sec))}s`:m.page;
function talkChart(B){
  const since=ymd(new Date(Date.now()-240*864e5));
  const ms=(B.meetings||[]).filter(m=>m.status==='ok'&&(m.date||'')>=since);
  if(!ms.length) return '';
  const selName=(B.subs.find(r=>String(r.id)===String(budView.com))||{}).t||'';
  const mine=m=>budView.mtg!=='sel'||m.name.toLowerCase().includes(selName.toLowerCase().split(/[ ,]/)[0]);
  const items=toneItems(B,m=>(m.date||'')>=since&&mine(m));
  const by={};
  for(const m of ms){const k=subShort(m.name);const x=by[k]=by[k]||{name:m.name,mt:0,n:0,rfa:0,p:0,q:0};x.mt++;x.n+=m.money.length;x.rfa+=m.rfa.length;for(const t of (m.tone||[])){x.p+=t[3];x.q+=t[4]}}
  const rows=Object.entries(by).sort((a,b)=>b[1].n-a[1].n);const max=Math.max(1,...rows.map(r=>r[1].n));
  const scrut=items.filter(t=>t.neg>=2&&t.score<0.35).sort((a,b)=>a.score-b.score||b.neg-a.neg).slice(0,8);
  const warm=items.filter(t=>t.pos>=3&&t.score>=0.35).sort((a,b)=>b.score-a.score||b.pos-a.pos).slice(0,5);
  // Compact rows: the item, where and when, and the meter. Hover, focus or click opens the quotes.
  const itemRow=t=>`<div class="talk-item tc" tabindex="0" role="button" aria-expanded="false"><div><div class="kicker">${comInfo(subShort(t.m.name))} · ${fmtMD(pd(t.m.date))}</div><b class="serif tc-l">${esc(t.label)}</b>
     <div class="tc-more">${t.quotes.slice(0,2).map(q=>`<div class="talk-q tq-${q[2]}"><a class="ts" href="${esc(talkVid(t.m,t.vi,q[0]))}" target="_blank" rel="noopener">${clock(q[0])}</a> “${esc(q[1])}”${q[3]?` <span class="tiny muted">(${esc(q[3])})</span>`:''}</div>`).join('')}<div class="tiny muted" style="margin-top:4px">${t.pos} warm · ${t.neg} skeptical phrases while this item was up · ${fmtLong(pd(t.m.date))}</div></div></div>
     <div class="talk-m">${toneMeter(t.score,t.pos+t.neg,true)}</div></div>`;
  return `<div class="card"><h2>Where the money talk is</h2><p class="desc">What appropriations meetings in the last eight months sound like. For each agenda item (an agency’s budget, a funding request), the transcript is scored for warm words (“important,” “worthwhile,” “support”) against balking ones (“that’s a lot,” “I’m concerned,” “can we afford it”). If a legislator balks at the Board of Pardons’ ask, that item’s meter drops. It comes from automatic captions, so it’s a rough gauge: read the quotes and follow the time links.</p>
   <div class="grid2" style="align-items:start;gap:22px">
    <div><h3>${ic('impact')} Getting pushback</h3>${scrut.length?scrut.map(itemRow).join(''):'<p class="empty">No item drew much pushback in these meetings.</p>'}</div>
    <div><h3>${ic('check')} Warm reception</h3>${warm.length?warm.map(itemRow).join(''):'<p class="empty">Nothing stood out as especially warm.</p>'}</div></div>
   <p class="tiny muted" style="margin-top:6px">Hover over or click an item to read what was said.</p>
   
   <h3 style="margin-top:22px">By subcommittee</h3><p class="small muted">Meetings, money mentions, and the overall tone. Hover a committee for its chairs.</p>
   ${rows.map(([k,x])=>`<div class="talk-row"><div class="small"><b>${comInfo(k)}</b><div class="sub">${plural(x.mt,'meeting')}${x.rfa?' · '+plural(x.rfa,'request'):''}</div></div><div class="bar" style="height:14px;--c:${/criminal/i.test(k)?'var(--c1)':'var(--c4)'}"><i style="width:${(x.n/max*100).toFixed(1)}%"></i></div><div class="small" style="text-align:right"><b>${x.n}</b> money mentions</div><div>${x.p+x.q>=3?toneMeter(Math.round((x.p-x.q)/(x.p+x.q)*100)/100,x.p+x.q):'<span class="tiny muted">Not enough talk</span>'}</div></div>`).join('')}</div>`;
}

// Bill text: the Legislature's XML file is for computers; the same text is posted as a PDF at the same address.
function docPdf(i){const m=/^(https:\/\/le\.utah\.gov\/Session\/\d{4}\/bills\/[a-z]+\/[A-Z0-9]+)\.xml$/i.exec(i[2]||'');return m?[String(i[0]).replace(/\s*XML$/i,' PDF'),i[1],m[1]+'.pdf']:i}
/* ===================== ACCOUNT ===================== */
function pageAccount(){
  if(!ME) return shell('',`<div class="card" style="max-width:640px"><h2>You’re browsing as a guest</h2><p class="desc">Guests can see every bill, hearing, legislator, and budget figure. <a href="/login">Sign in</a> to see and edit the office’s information.</p></div>`);
  const p=P();
  return shell('',`<div class="grid2"><div class="card"><h2>Your account</h2>
   <dl class="kv"><dt>Username</dt><dd>${esc(ME.user)}</dd><dt>Name</dt><dd>${esc(ME.display||'—')}</dd><dt>Role</dt><dd>${isAdmin()?'Admin: sees and changes everything, manages accounts':'Member'}</dd>
   ${isAdmin()?'':`<dt>Can change</dt><dd>${p.edit&&p.fields.length?esc(p.fields.map(f=>({position:'position',agAction:'AG office action',departments:'departments',divisions:'divisions',designations:'association positions',priority:'office priority',note:'notes',assignees:'assignments'}[f])).join(', ')):'Nothing (view only)'}</dd>
   <dt>Office priority</dt><dd>${p.seePriority?'Visible':'Hidden'}</dd><dt>Bills</dt><dd>${p.scope==='all'?'All bills':p.scope==='departments'?'Bills in '+esc(p.departments.map(deptName).join(', ')):p.scope==='assigned'?'Bills assigned to you':`${p.bills.length} chosen bills`}</dd>`}</dl>
   <p style="margin-top:18px"><a class="btn" href="/logout">Sign out</a></p></div>
   ${sessionCard()}
   ${typeof bdayRemAccountCard==='function'?bdayRemAccountCard():''}
   <div class="card" id="profileCard"><h2>Your profile</h2><p class="desc">${ME.display?'':'<b>Add your name.</b> '}Emails you send from Deseret Docket (draft reviews, language requests, reminders) go out under this name and title, and replies come straight to this email address. Testimony drafts use them too.</p>
    <form id="pfForm" class="grid2" style="gap:12px">
     <div class="field"><label for="pfFirst">First name</label><input id="pfFirst" value="${esc(ME.first||(ME.display||'').split(' ')[0]||'')}" autocomplete="given-name" required style="width:100%"></div>
     <div class="field"><label for="pfLast">Last name</label><input id="pfLast" value="${esc(ME.last||(ME.display||'').split(' ').slice(1).join(' ')||'')}" autocomplete="family-name" required style="width:100%"></div>
     <div class="field"><label for="pfEmail">Work email</label><input id="pfEmail" type="email" value="${esc(ME.email||'')}" autocomplete="email" placeholder="you@agutah.gov" style="width:100%"></div>
     <div class="field"><label for="pfSection">Section</label>${sectionSelect(ME.section||'').replace('id="uSection"','id="pfSection"')}</div>
     <div class="field"><label for="pfTitle">Job title</label><input id="pfTitle" value="${esc(ME.title||'')}" placeholder="e.g. Legislative Coordinator" style="width:100%"></div>
     <div class="field"><label for="pfPhone">Phone <span class="tiny muted">(optional)</span></label><input id="pfPhone" type="tel" value="${esc(ME.phone||'')}" autocomplete="tel" style="width:100%"></div>
     <div style="grid-column:1/-1"><button class="btn primary">Save profile</button></div></form></div>
   <div class="card"><h2>Change your password</h2>${ME.source==='db'?`<form id="pwForm"><div class="field" style="margin-bottom:10px"><label for="pwOld">Current password</label><input type="password" id="pwOld" autocomplete="current-password" required style="width:100%"></div>
    <div class="field" style="margin-bottom:10px"><label for="pwNew">New password (at least 10 characters)</label><input type="password" id="pwNew" autocomplete="new-password" minlength="10" required style="width:100%"></div><button class="btn primary">Change password</button></form>`
    :`<p class="desc">Your account is set in Cloudflare (the DOCKET_USERS setting). To change its password, make a new line with <code>make_password.py</code> and replace yours there.</p>`}</div></div>`);
}

// Account → Session data: which session's bills the whole site shows. 2027 is the default; the choice is saved to the account.
function sessionCard(){
  const ids=INDEX.sessions.map(s=>s.id).filter(id=>/^(2026|2027)GS$/.test(id)).sort().reverse();
  const S=UI.session;
  return `<div class="card" id="session"><h2>Session data</h2><p class="desc">Deseret Docket shows the <b>${esc(sessName(DEFAULT_SESSION))}</b> unless you switch. Your choice applies everywhere on the site (bills, hearings, the budget, the Hive) and is saved to your account.</p>
   <div class="seg" role="group" aria-label="Session data">${ids.map(id=>`<button type="button" data-acsess="${id}" class="${S===id?'on':''}" aria-pressed="${S===id}">${esc(id.slice(0,4))}${id===DEFAULT_SESSION?' <span class="tiny">(default)</span>':''}</button>`).join('')}</div>
   ${S!==DEFAULT_SESSION?`<p class="small" style="margin-top:10px">You’re viewing <b>${esc(sessName(S))}</b> data.</p>`:''}</div>`;
}
/* ===================== ADMIN ===================== */
let ADMIN=null;
const FIELD_LABEL={position:'Position',agAction:'AG office action',departments:'Departments',divisions:'Divisions',designations:'Association positions',priority:'Office priority',note:'Notes',assignees:'Assigned to'};
// Executive → Intern: the starting permissions for an intern. They see the office priority and notes, change only
// association positions and notes, and don't get the Hive, Outreach, Interim or the shared tracker. An admin can change any of it.
const INTERN_SECTION='ex-intern';
const INTERN_PERMS={edit:true,fields:['designations','note'],seePriority:true,seeNotes:true,hive:false,tracker:false,outreach:false,interim:false,waggle:false,scope:'all',departments:[],bills:[]};
// Executive → Lead Intern: the intern permissions plus Waggle (plans the interns' days, sends assignments, compiles reports).
const LEAD_INTERN_SECTION='ex-lead-intern';
const LEAD_INTERN_PERMS={...INTERN_PERMS,waggle:true};
const isInternSection=id=>id===INTERN_SECTION||id===LEAD_INTERN_SECTION;
// Executive → Chief Deputy Attorney General and Director of External Relations: access to everything, including Outreach.
const CDAG_SECTION='ex-cdag', DER_SECTION='ex-der';
// Executive → Aide-de-camp: the one person who gets the Apis tab (enforced on the server).
const AIDE_SECTION='ex-aide';
const isLeadershipSection=id=>id===CDAG_SECTION||id===DER_SECTION;
// Every Executive section except Intern and Lead Intern gets the Hive automatically (enforced on the server too).
// Parts of the Hive an account can look at without full access (interns, usually). Same keys as HIVE_PANELS on the server.
const HIVE_PART_LABELS=[['inbox','Inbox cards (new bills and substitutes)'],['status','Who has answered: Waiting, Needs attention, Answered'],['board','Leaderboard'],['accuracy','Suggestion accuracy'],['log','Each bill’s history'],['billcol','The office fiscal note column on the Bills page'],['finance','Finance: every Probable impact answer in full, the answered list and .csv, Entered in FiNS and Reviewed by Finance (automatic for the Finance section; no routing, reminders, settings or contact lists)']];
const isExecSection=id=>/^ex-/.test(id||'')&&!isInternSection(id);
const ALL_PERMS={edit:true,fields:Object.keys(FIELD_LABEL),seePriority:true,seeNotes:true,hive:true,csv:true,tracker:true,outreach:true,interim:true,waggle:true,scope:'all',departments:[],bills:[]};
const internPreset=id=>id===LEAD_INTERN_SECTION?LEAD_INTERN_PERMS:INTERN_PERMS;
function pageAdmin(){
  if(!isAdmin()) return shell('',`<div class="card"><h2>Admins only</h2></div>`);
  if(!ADMIN){Promise.all([api('users'),api('requests').catch(()=>({requests:[]})),api('invites').catch(()=>({invites:[]}))]).then(([j,r,v])=>{ADMIN=j;ADMIN.requests=r.requests||[];ADMIN.invites=v.invites||[];route(true)}).catch(e=>{ADMIN={error:e.message};route(true)});return shell('admin',`<div class="card"><p>Loading accounts…</p></div>`)}
  if(ADMIN.error) return shell('admin',`<div class="card"><h2>Accounts</h2><p class="desc">${esc(ADMIN.error)}</p></div>`);
  const scopeTxt=p=>p.scope==='all'?'All bills':p.scope==='departments'?esc(p.departments.map(deptName).join(', ')||'No departments'):p.scope==='assigned'?'Assigned to them':`${p.bills.length} chosen bills`;
  const reqs=ADMIN.requests||[];
  return shell('admin',`${typeof bdayAdminNotice==='function'?bdayAdminNotice():''}${reqs.length?`<div class="card" id="reqCard"><h2>Account requests (${reqs.length})</h2><p class="desc">People who asked for an account on the sign-in page. Approve to choose what they can see and change; they can sign in right away with the password they picked.</p>
   <div class="tablewrap" style="border:0"><table class="users"><thead><tr><th>Name</th><th>Email</th><th>Section</th><th>Username</th><th>Asked</th><th></th></tr></thead><tbody>
   ${reqs.map(r=>`<tr><td><b>${esc(r.first)} ${esc(r.last)}</b></td><td>${esc(r.email)}</td><td>${esc(sectionName(r.section))}</td><td>${esc(r.username)}</td><td class="small">${fmtLong(new Date(r.created_at))}</td>
    <td style="white-space:nowrap"><button class="btn sm primary" data-approve="${esc(r.id)}">Approve…</button> <button class="btn sm danger" data-deny="${esc(r.id)}">Deny</button></td></tr>`).join('')}</tbody></table></div></div>`:''}
   <div class="card"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div><h2>Accounts</h2><p class="desc">Admins see and change everything. Whoever’s section is <b>Executive → Aide-de-camp</b> gets the Apis tab automatically, and nobody else does. For everyone else, choose what they can change, whether they see the office priority and notes, and which bills they can see. By default new accounts can’t see priorities.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="inviteUser">${ic('mail')}Invite someone</button><button class="btn" id="addUser">Add an account</button></div></div>
   ${(ADMIN.invites||[]).length?`<div class="invites"><span class="flabel">Invitations waiting to be used</span>${ADMIN.invites.map(v=>`<div class="inv"><span>${ic('mail')}<b>${esc((v.first+' '+v.last).trim())}</b> · ${esc(v.email)}${v.section?' · '+esc(sectionName(v.section)):''} <span class="tiny muted">${v.role==='admin'?'Admin · ':''}sent by ${esc(v.created_by)}, link works until ${fmtMD(new Date(v.expires_at))}</span></span><span style="white-space:nowrap"><button class="btn sm" data-invdraft="${esc(v.token)}">Email again</button> <button class="btn sm danger" data-invrevoke="${esc(v.token)}">Cancel</button></span></div>`).join('')}</div>`:''}
   <div class="tablewrap" style="border:0"><table class="users" style="min-width:760px"><thead><tr><th>Name</th><th>Role</th><th>Can change</th><th>Priority</th><th>Hive</th><th>Bills</th><th></th></tr></thead><tbody>
   ${ADMIN.admins.map(a=>`<tr><td><b>${esc(a)}</b>${(ADMIN.adminPhones||{})[a]?`<div class="sub">${esc(ADMIN.adminPhones[a])}</div>`:''}${(ADMIN.adminSections||{})[a]?`<div class="sub">${esc(sectionName(ADMIN.adminSections[a]))}</div>`:''}</td><td>Admin</td><td>Everything</td><td>Visible</td><td>Yes</td><td>All bills</td><td class="small muted" style="white-space:nowrap">Set in Cloudflare <button class="btn sm" data-adminphone="${esc(a)}">Phone</button></td></tr>`).join('')}
   ${ADMIN.users.map(u=>`<tr style="${u.disabled?'opacity:.55':''}"><td><b>${esc(u.name||u.username)}</b>${u.disabled?' <span class="pill muted">Disabled</span>':''}<div class="sub">${u.title?esc(u.title)+' · ':''}${esc(u.email||'')}${u.section?' · '+esc(sectionName(u.section)):''}${u.phone?' · '+esc(u.phone):' · <span title="No phone number yet">no phone</span>'}</div></td><td>${u.role==='admin'?'Admin':'Member'}</td>
     <td class="small">${u.role==='admin'?'Everything':u.perms.edit&&u.perms.fields.length?esc(u.perms.fields.map(f=>FIELD_LABEL[f]).join(', ')):'View only'}</td><td>${u.role==='admin'||u.perms.seePriority?'Visible':'Hidden'}</td><td>${u.role==='admin'||u.perms.hive?'Yes':isExecSection(u.section)?'Yes <span class="tiny muted">(Executive)</span>':'No'}</td><td class="small">${u.role==='admin'?'All bills':scopeTxt(u.perms)}</td>
     <td style="white-space:nowrap"><button class="btn sm" data-edituser="${esc(u.username)}">Edit</button> <button class="btn sm" data-useract="${u.disabled?'enable':'disable'}|${esc(u.username)}">${u.disabled?'Enable':'Disable'}</button> <button class="btn sm danger" data-useract="delete|${esc(u.username)}">Delete</button></td></tr>`).join('')}
   </tbody></table></div></div>
   ${typeof adminEmailHTML==='function'?adminEmailHTML():''}
   ${adminOrgHTML()}
   <dialog id="userDlg"></dialog>`);
}
const sectionName=id=>id==='other'?'Other / not listed':divName(id)||id||'';
function sectionSelect(cur){return `<select id="uSection" style="width:100%"><option value="">—</option>${CONFIG.departments.map(d=>`<optgroup label="${esc(d.name)}">${CONFIG.divisions.filter(x=>x.dept===d.id&&(!x.hidden||x.id===cur)).map(x=>`<option value="${x.id}" ${cur===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}<option value="other" ${cur==='other'?'selected':''}>Other / not listed</option></select>`}
function userForm(u,req,inv){
  let p=u?(u.role==='admin'?{edit:true,fields:Object.keys(FIELD_LABEL),seePriority:true,seeNotes:true,hive:true,csv:true,tracker:true,outreach:true,interim:true,waggle:true,scope:'all',departments:[],bills:[]}:u.perms):{edit:true,fields:['position','departments','divisions','designations','note','assignees','agAction'],seePriority:false,seeNotes:true,hive:false,interim:false,scope:'all',departments:[],bills:[]};
  if(!u&&req&&isInternSection(req.section))p={...internPreset(req.section)};
  if((u&&isLeadershipSection(u.section))||(!u&&req&&isLeadershipSection(req.section)))p={...ALL_PERMS};
  if(req&&req.section&&!isInternSection(req.section)){const dv=divById(req.section);if(dv&&billDepts().some(d=>d.id===dv.dept)){p.scope='departments';p.departments=[dv.dept]}}
  const val=(k)=>esc(u?u[k]||'':req?(k==='username'?req.username:k==='name'?`${req.first} ${req.last}`:k==='email'?req.email:''):'');
  if(inv)return `<form id="userForm" method="dialog"><h2>${ic('mail')}Invite someone</h2><p class="small muted">Choose what they can see and change now. Next you’ll get an email draft with their sign-up link; they choose their own username and password.</p>
   <div class="grid2" style="gap:12px;margin:12px 0"><div class="field"><label for="iFirst">First name</label><input id="iFirst" required maxlength="40" style="width:100%"></div><div class="field"><label for="iLast">Last name</label><input id="iLast" maxlength="40" style="width:100%"></div>
    <div class="field"><label for="uEmail">Email</label><input id="uEmail" type="email" required style="width:100%" placeholder="name@agutah.gov"></div><div class="field"><label for="uSection">Section</label>${sectionSelect('')}</div></div>
   ${permsHTML(p)}<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button type="button" class="btn" id="userCancel">Cancel</button><button class="btn primary" id="userSave" value="save">Make the invitation</button></div></form>`;
  return `<form id="userForm" method="dialog"><h2>${req?'Approve '+esc(req.first+' '+req.last):u?'Edit '+esc(u.username):'Add an account'}</h2>
   ${req?`<p class="small muted">They chose their own password when they asked. Pick their permissions below; you can change them any time.</p>`:''}
   <div class="grid2" style="gap:12px;margin:12px 0"><div class="field"><label for="uName">Username</label><input id="uName" ${u||req?'readonly':''} value="${val('username')}" required pattern="[a-z0-9._\\-]{2,40}" style="width:100%" placeholder="e.g. jsmith"></div>
    <div class="field"><label for="uDisp">Full name</label><input id="uDisp" value="${val('name')}" style="width:100%" ${req?'readonly':''}></div>
    <div class="field"><label for="uEmail">Email</label><input id="uEmail" type="email" value="${val('email')}" style="width:100%" ${req?'readonly':''}></div>
    <div class="field"><label for="uSection">Section</label>${sectionSelect(u?u.section:req?req.section:'')}</div>
    <div class="field"><label for="uPhone">Phone <span class="tiny muted">(shows on Waggle’s Phone list)</span></label><input id="uPhone" type="tel" value="${esc(u?u.phone||'':req?req.phone||'':'')}" placeholder="(801) 555-0123" style="width:100%"></div>
    ${req?'':`<div class="field"><label for="uPw">${u?'New password (leave blank to keep)':'Starting password'}</label><div style="display:flex;gap:6px"><input id="uPw" type="text" autocomplete="off" ${u?'':'required'} minlength="10" style="flex:1;min-width:0"><button type="button" class="btn sm" id="genPw">Make one</button></div></div>`}</div>
   ${permsHTML(p,u)}
   <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button type="button" class="btn" id="userCancel">Cancel</button><button class="btn primary" id="userSave" value="save">Save</button></div></form>`;
}
function permsHTML(p,u){
  return `<span class="flabel">Role</span><label class="check"><input type="radio" name="uRole" value="member" ${!u||u.role!=='admin'?'checked':''}><span>Member, with the permissions below</span></label><label class="check"><input type="radio" name="uRole" value="admin" ${u&&u.role==='admin'?'checked':''}><span>Admin: sees and changes everything, manages accounts</span></label><p class="tiny muted" style="margin:2px 0 0">The Apis tab isn’t a role: it goes to whoever’s section is Executive → Aide-de-camp.</p>
   <div id="permBox"><hr style="margin:14px 0"><p class="small rev-banner" id="internNote" ${isInternSection(u?u.section:'')?'':'hidden'} style="margin:0 0 10px">${ic('user')} <b>Intern.</b> Interns start out able to see the office priority, add notes, set association positions, see their Waggle assignments, and write reports. Nothing else: no Hive, Outreach, Interim, or shared tracker. The <b>Lead Intern</b> also runs Waggle. Change anything below if needed.</p><span class="flabel">Can change</span>
    <label class="check"><input type="checkbox" id="pEdit" ${p.edit?'checked':''}><span>Can edit office information</span></label>
    <div class="daypick" style="margin:4px 0 10px 26px">${Object.entries(FIELD_LABEL).map(([f,l])=>`<label><input type="checkbox" data-pf="${f}" ${p.fields.includes(f)?'checked':''}>${l}</label>`).join('')}</div>
    <label class="check"><input type="checkbox" id="pPri" ${p.seePriority?'checked':''}><span>Can see the office priority</span></label>
    <label class="check"><input type="checkbox" id="pNotes" ${p.seeNotes?'checked':''}><span>Can see notes</span></label>
    <label class="check"><input type="checkbox" id="pHive" ${p.hive?'checked':''}><span>Can open the Hive (fiscal note dashboard)<span class="tiny muted"> · automatic for the Executive Team</span></span></label>
    <div id="pHivePartsBox" class="perm-sub" ${p.hive?'hidden':''}><span class="tiny muted">Without full Hive access, they can still look at (but not change):</span>${HIVE_PART_LABELS.map(([k,l])=>`<label class="check"><input type="checkbox" data-hp="${k}" ${(p.hivePanels||[]).includes(k)?'checked':''}><span>${l}</span></label>`).join('')}</div>
    <label class="check"><input type="checkbox" id="pCsv" ${p.csv?'checked':''}><span>Can download the bill list as an Excel file</span></label>
    <label class="check"><input type="checkbox" id="pOutreach" ${p.outreach?'checked':''}><span>Can use Outreach (meetings with legislators, asks, testimony, amendments, draft review)</span></label>
    <label class="check"><input type="checkbox" id="pInterim" ${(p.interim===undefined?p.outreach:p.interim)?'checked':''}><span>Can use Interim (wish list, rumor bills, interim study items)</span></label>
    <label class="check"><input type="checkbox" id="pTracker" ${p.tracker?'checked':''}><span>Can see the shared bill tracker workbook (link and preview on the Updates page)</span></label>
    <label class="check"><input type="checkbox" id="pWaggle" ${p.waggle?'checked':''}><span>Runs Waggle: plans the interns’ committee and floor assignments, sends them, and compiles their reports (the lead intern)</span></label>
    <span class="flabel" style="margin-top:10px">Bills they can see the office’s information for</span>
    <label class="check"><input type="radio" name="pScope" value="all" ${p.scope==='all'?'checked':''}><span>All bills</span></label>
    <label class="check"><input type="radio" name="pScope" value="departments" ${p.scope==='departments'?'checked':''}><span>Only bills in these departments</span></label>
    <div class="daypick" style="margin:0 0 6px 26px">${billDepts().map(d=>`<label><input type="checkbox" data-pd="${d.id}" ${p.departments.includes(d.id)?'checked':''}>${esc(d.name)}</label>`).join('')}</div>
    <label class="check"><input type="radio" name="pScope" value="assigned" ${p.scope==='assigned'?'checked':''}><span>Only bills assigned to them</span></label>
    <label class="check"><input type="radio" name="pScope" value="bills" ${p.scope==='bills'?'checked':''}><span>Only these bills (${esc(sessName(UI.session))})</span></label>
    <textarea id="pBills" style="min-height:60px;margin-left:26px;width:calc(100% - 26px)" placeholder="HB 20, SB 101">${esc(p.bills.filter(k=>k.startsWith(UI.session+'/')).map(k=>shortNum(k.split('/')[1])).join(', '))}</textarea></div>`;
}
function openUserDlg(u,req,inv){
  const dlg=$('userDlg');dlg.innerHTML=userForm(u,req,inv);dlg.showModal();
  const sync=()=>{$('permBox').style.display=document.querySelector('input[name=uRole]:checked').value!=='member'?'none':''};sync();
  dlg.querySelectorAll('input[name=uRole]').forEach(r=>r.onchange=sync);
  // Choosing Executive → Intern as the section sets the intern permissions (the admin can still change them).
  const applyPerms=q=>{$('pEdit').checked=q.edit;dlg.querySelectorAll('[data-pf]').forEach(x=>x.checked=q.fields.includes(x.dataset.pf));$('pPri').checked=q.seePriority;$('pNotes').checked=q.seeNotes;$('pHive').checked=q.hive;if($('pCsv'))$('pCsv').checked=!!q.csv;dlg.querySelectorAll('[data-hp]').forEach(x=>x.checked=(q.hivePanels||[]).includes(x.dataset.hp));if($('pHivePartsBox'))$('pHivePartsBox').hidden=!!q.hive;$('pOutreach').checked=q.outreach;$('pInterim').checked=q.interim;$('pTracker').checked=q.tracker;if($('pWaggle'))$('pWaggle').checked=!!q.waggle;const r=dlg.querySelector(`input[name=pScope][value=${q.scope}]`);if(r)r.checked=true};
  if($('uSection'))$('uSection').addEventListener('change',e=>{if(isLeadershipSection(e.target.value)){applyPerms(ALL_PERMS);toast(`${sectionName(e.target.value)}: access to everything, including Outreach.`)}});
  if($('uSection'))$('uSection').addEventListener('change',e=>{if(e.target.value!==AIDE_SECTION)return;const cur=((ME&&ME.staff)||[]).find(s=>s.section===AIDE_SECTION&&s.u!==(u&&u.username));toast(`Aide-de-camp: gets the Apis tab${cur?`. Saving moves it from ${cur.name}`:''}.`)});
  if($('pHive'))$('pHive').addEventListener('change',e=>{$('pHivePartsBox').hidden=e.target.checked});
  if($('uSection'))$('uSection').addEventListener('change',e=>{if(isExecSection(e.target.value)&&$('pHive')&&!$('pHive').checked){$('pHive').checked=true;if(e.target.value!==AIDE_SECTION)toast('The Executive Team gets the Hive automatically.')}});
  if($('uSection'))$('uSection').addEventListener('change',e=>{const yes=isInternSection(e.target.value);$('internNote').hidden=!yes;if(yes){applyPerms(internPreset(e.target.value));const m=dlg.querySelector('input[name=uRole][value=member]');if(m){m.checked=true;sync()}toast(e.target.value===LEAD_INTERN_SECTION?'Lead Intern permissions applied (intern access plus Waggle).':'Intern permissions applied. Change anything you need.')}});
  if($('genPw'))$('genPw').onclick=()=>{const a='abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';$('uPw').value=[...crypto.getRandomValues(new Uint8Array(14))].map(x=>a[x%a.length]).join('')};
  $('userCancel').onclick=()=>dlg.close();
  $('userForm').onsubmit=async e=>{e.preventDefault();
    const toKey=s=>{const m=s.trim().toUpperCase().replace(/\./g,'').match(/^([A-Z]{2,4})\s*0*(\d{1,4})$/);return m?`${UI.session}/${m[1]}${m[2].padStart(4,'0')}`:null};
    const keepOther=u&&u.perms?u.perms.bills.filter(k=>!k.startsWith(UI.session+'/')):[];
    const perms={edit:$('pEdit').checked,fields:[...dlg.querySelectorAll('[data-pf]')].filter(x=>x.checked).map(x=>x.dataset.pf),seePriority:$('pPri').checked,seeNotes:$('pNotes').checked,hive:$('pHive').checked,hivePanels:[...dlg.querySelectorAll('[data-hp]')].filter(x=>x.checked).map(x=>x.dataset.hp),csv:!!($('pCsv')&&$('pCsv').checked),tracker:$('pTracker').checked,waggle:!!($('pWaggle')&&$('pWaggle').checked),outreach:$('pOutreach').checked,interim:$('pInterim').checked,
        scope:document.querySelector('input[name=pScope]:checked').value,departments:[...dlg.querySelectorAll('[data-pd]')].filter(x=>x.checked).map(x=>x.dataset.pd),bills:[...keepOther,...$('pBills').value.split(/[,;\n]+/).map(toKey).filter(Boolean)]};
    if(inv){const b={first:$('iFirst').value.trim(),last:$('iLast').value.trim(),email:$('uEmail').value.trim(),section:$('uSection').value,role:document.querySelector('input[name=uRole]:checked').value,perms};
      try{const j=await api('invites',b);dlg.close();ADMIN=null;route(true);setTimeout(()=>inviteDraft({...b,token:j.token,expires_at:j.expires}),50)}catch(err){toast(err.message)}return}
    const body={action:req?'approve':'save',id:req?req.id:undefined,username:$('uName').value.trim().toLowerCase(),name:$('uDisp').value.trim(),email:$('uEmail').value.trim(),section:$('uSection').value,password:$('uPw')?$('uPw').value:'',phone:$('uPhone')?$('uPhone').value:undefined,role:document.querySelector('input[name=uRole]:checked').value,
      perms:{edit:$('pEdit').checked,fields:[...dlg.querySelectorAll('[data-pf]')].filter(x=>x.checked).map(x=>x.dataset.pf),seePriority:$('pPri').checked,seeNotes:$('pNotes').checked,hive:$('pHive').checked,hivePanels:[...dlg.querySelectorAll('[data-hp]')].filter(x=>x.checked).map(x=>x.dataset.hp),csv:!!($('pCsv')&&$('pCsv').checked),tracker:$('pTracker').checked,waggle:!!($('pWaggle')&&$('pWaggle').checked),outreach:$('pOutreach').checked,interim:$('pInterim').checked,
        scope:document.querySelector('input[name=pScope]:checked').value,departments:[...dlg.querySelectorAll('[data-pd]')].filter(x=>x.checked).map(x=>x.dataset.pd),bills:[...keepOther,...$('pBills').value.split(/[,;\n]+/).map(toKey).filter(Boolean)]}};
    try{await api(req?'requests':'users',body);dlg.close();toast(req?`Approved. ${body.name} can sign in as ${body.username}.`:body.password?`Saved. Give ${body.username} their password: ${body.password}`:'Saved');ADMIN=null;route(true)}catch(err){toast(err.message)}};
}

/* ===================== BILL PAGE ===================== */
const clock=s=>{s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`};
const vAt=(t,sec)=>t.video?`${t.video}#t=${Math.max(0,Math.floor(sec))}s`:t.page;
const AG_JS=/\b(?:(?:assistant|deputy|chief deputy|solicitor)\s+)?attorney\s*-?\s*general(?:'s)?(?:\s+office)?\b|\bAG'?s\s+office\b|\bA\.G\.(?=\s)|\bsolicitor\s+general\b|\boffice\s+of\s+the\s+attorney\b/gi;
const markAG=t=>esc(t).replace(AG_JS,m=>`<mark>${m}</mark>`);
function markTerms(t){const T=searchTerms().filter(x=>x.re);if(!T.length)return esc(t);let out='',i=0;for(const m of String(t).matchAll(new RegExp(T.map(x=>`(?:${x.re.source})`).join('|'),'gi'))){if(!m[0])continue;out+=esc(t.slice(i,m.index))+`<mark>${esc(m[0])}</mark>`;i=m.index+m[0].length}return out+esc(t.slice(i))}
// The part of a place in the bill worth showing, and the words in it to mark: [from, to, [[start, end], …]].
function hitWindow(x,plain,pad){
  const all=[...plain.matchAll(new RegExp(x.t.re.source,'gi'))].filter(m=>m[0]).map(m=>[m.index,m.index+m[0].length]);if(!all.length)return null;
  let [s,e]=all[0];if(x.t.q){const l=DocketSearch.find(x.t.q,plain);if(l&&l.length)[s,e]=l.reduce((a,b)=>b[1]-b[0]<a[1]-a[0]?b:a)}
  const a=Math.max(0,s-pad),z=Math.min(plain.length,e+pad);return [a,z,x.t.q?all.filter(m=>m[0]>=a&&m[1]<=z):[[s,e]]]}
function snipText(x){const p=x.raw.replace(STRIP_ALL,'').replace(/\s+/g,' '),w=hitWindow(x,p,60);if(!w)return p.slice(0,140);return (w[0]?'…':'')+p.slice(w[0],w[1])+(w[1]<p.length?'…':'')}
function snippet(x){
  const raw=x.raw,plain=raw.replace(STRIP_ALL,''),w=hitWindow(x,plain,80);if(!w)return esc(plain.slice(0,160));
  const [a,z,marks]=w,map=[];for(let i=0;i<raw.length;i++){if(raw[i]!=='\u0001'&&raw[i]!=='\u0002')map.push(i)}
  const rz=z<plain.length?map[z]:raw.length;
  const render=s=>{let out='',st=false;for(const ch of s){if(ch==='\u0001'){if(!st){out+='<s class="struck">';st=true}}else if(ch==='\u0002'){if(st){out+='</s>';st=false}}else out+=esc(ch)}return out+(st?'</s>':'')};
  // Each stretch is drawn on its own, so a stretch that starts inside struck text says so.
  const piece=(i,j)=>{const before=raw.slice(0,i);return render((before.lastIndexOf('\u0001')>before.lastIndexOf('\u0002')?'\u0001':'')+raw.slice(i,j))};
  let out='',at=map[a];for(const [s,e] of marks){const ms=map[s],me=map[e-1]+1;out+=piece(at,ms)+'<mark>'+piece(ms,me)+'</mark>';at=me}
  return (a>0?'…':'')+out+piece(at,rz)+(z<plain.length?'…':'');
}
// Search connectors: what the Find box, the Hive's keyword rules and the email word list understand.
function searchTips(){
  let d=$('tipsDlg');if(!d){d=document.createElement('dialog');d.id='tipsDlg';document.body.appendChild(d)}
  const rows=[['attorney general','That phrase. Quotation marks are optional.'],['drone, unmanned aircraft','Either one. OR in capitals does the same.'],
   ['enforc!','Any ending: enforce, enforced, enforcement. A star works too: enforc*'],['withdr*w','A star inside a word is any one letter: withdraw, withdrew'],['#damage','That word without its plural'],
   ['attorney general /10 enforc!','Within 10 words of each other, in either order (1 to 255)'],['attorney general +10 enforc!','Within 10 words, in that order'],
   ['attorney general /s penalty','In the same sentence. +s keeps the order.'],['attorney general /p penalty','In the same numbered subsection, such as (1) and everything under it. +p keeps the order.'],
   ['drone & privacy','Both, anywhere in the bill. AND in capitals does the same.'],['drone % toy','The first without the second. BUT NOT in capitals does the same.'],
   ['attorney general /10 (enforc! OR prosecut!)','Parentheses group words']];
  d.innerHTML=`<form method="dialog"><h2 style="margin-top:0">Search connectors</h2><p class="desc">These are Westlaw’s, and they work in Find on the Bills page, the Hive’s keyword rules and the word list for email updates.</p>
   <table class="compact"><thead><tr><th>Type</th><th>To find</th></tr></thead><tbody>${rows.map(([k,t])=>`<tr><td><b>${esc(k)}</b></td><td>${esc(t)}</td></tr>`).join('')}</tbody></table>
   <p class="small"><b>Different from Westlaw:</b> a space means a phrase, not “or.” AND, OR and NOT only count in capitals, so “fish and game” is a phrase.</p>
   <p class="small muted">With several connectors, the closest ones go first: OR, then + and / with a number, /s, /p, &amp;, and % last. A comma outside parentheses starts a separate search. Email updates look at a bill’s title and summary only.</p>
   <p><button class="btn primary">Close</button></p></form>`;
  d.showModal();
}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-searchtips]');if(t){e.preventDefault();searchTips()}});
function changesCard(b){
  const vd=b.vd, cmp=b.cmp; if(!vd&&!cmp) return '';
  const terms=searchTerms().filter(x=>x.re).map(x=>x.re);
  const items=(vd&&vd.items||[]).map(it=>({it,hit:terms.some(re=>re.test(it[2])||re.test(it[3]))})).sort((a,b)=>b.hit-a.hit);
  const one=({it,hit})=>`<div class="vd ${hit?'hit':''}"><div class="w">${esc(it[0])} · ${it[1]==='add'?'Added':it[1]==='del'?'Removed':'Changed'}${hit?' · <span style="color:var(--link)">matches your search</span>':''}</div>${it[2]?`<div class="old">${markTerms(it[2])}</div>`:''}${it[3]?`<div class="new">${markTerms(it[3])}</div>`:''}</div>`;
  const d=vd&&pd(vd.at);
  const ss=typeof subSummary==='function'?subSummary(b):null;
  return `<div class="changes-card"><div class="kicker">Latest text changes</div><h3>${vd?`${esc(vd.from)} → ${esc(vd.to)}`:esc(cmp[0])}</h3>
   ${ss?`<div class="chsum">${ic('spark')}<div><b>What changed</b><p>${ss.html?ss.txt:esc(ss.txt)}</p></div></div>`:''}
   <div class="chdl">${vd?`<button type="button" class="dlbig" data-chdoc="${esc(b.key)}">${ic('file')}<span><b>Download the changes</b><small>Word document: summary first, then every change with struck and added text</small></span></button>`:''}${cmp?`<a class="dlbig alt" href="${esc(cmp[2])}" target="_blank" rel="noopener">${ic('external')}<span><b>Official comparison PDF</b><small>${esc(cmp[0])}${pd(cmp[1])?', '+fmtLong(pd(cmp[1])):''}</small></span></a>`:''}</div>
   ${vd?`<p class="small muted" style="margin:0 0 6px">${plural(vd.n,'section')} changed${d?' · '+fmtLong(d):''}. Struck text in red, new text in green${terms.length?'; sections with the words you searched for come first':''}.</p>${items.slice(0,6).map(one).join('')}${items.length>6?`<details><summary class="small" style="cursor:pointer;color:var(--link);margin-top:8px">Show ${items.length-6} more</summary>${items.slice(6).map(one).join('')}</details>`:''}${vd.n>items.length?`<p class="small muted">Showing ${items.length} of ${vd.n}. The comparison PDF has everything.</p>`:''}`:''}</div>`;
}
function discussionSection(b){
  const list=b.tx.slice().sort((x,y)=>(y.date||'').localeCompare(x.date||'')||(y.t0||0)-(x.t0||0));
  const intro=`<p class="small muted">From the Legislature’s committee and floor recordings. Notes come from the official meeting timeline; transcripts are automatic captions and can contain errors. Mentions of the Attorney General are flagged.</p>`;
  if(!list.length) return `<section><h2>What was discussed</h2>${intro}<p class="small muted">No committee or floor discussion recorded yet.</p></section>`;
  return `<section><h2>What was discussed</h2>${intro}${list.map(t=>{const d=pd(t.date);const mins=t.t1&&t.t0!=null?Math.max(1,Math.round((t.t1-t.t0)/60)):null;
    const status=t.status==='ok'?`${mins?mins+' min · ':''}${(t.words||0).toLocaleString()} words transcribed`:t.status==='nocap'?'Video found; captions aren’t ready yet.':'The meeting video doesn’t mark where this bill came up yet.';
    return `<div class="disc ${t.ag&&t.ag.length?'hasag':''}"><div class="kicker">${t.kind==='floor'?'Floor debate':'Committee hearing'} · ${d?fmtLong(d):''}</div><h4>${esc(t.label)}</h4>${t.item?`<div class="small">${esc(t.item)}</div>`:''}<div class="small muted">${status}</div>
    <div class="links">${t.t0!=null&&t.video?`<a href="${esc(vAt(t,t.t0))}" target="_blank" rel="noopener">Watch from ${clock(t.t0)}</a>`:''}<a href="${esc(t.page)}" target="_blank" rel="noopener">Meeting page</a><button type="button" class="linkbtn hshare" data-hs-bill="${esc(`${billLabel(b)} – ${b.title}`)}" data-hs-com="${esc(t.label)}" data-hs-date="${d?esc(fmtLong(d)):''}" data-hs-url="${esc(t.t0!=null&&t.video?vAt(t,t.t0):t.page)}" aria-label="Copy a summary of this ${t.kind==='floor'?'floor debate':'hearing'} to share">${ic('share')}Share</button></div>
    ${t.ag&&t.ag.length?`<div class="agbox"><b>Attorney General mentioned (${t.ag.length})</b><ul>${t.ag.map(a=>`<li><a class="ts" href="${esc(vAt(t,a[0]))}" target="_blank" rel="noopener">${clock(a[0])}</a><span>${markAG(a[1])}</span></li>`).join('')}</ul></div>`:''}
    ${t.notes&&t.notes.length?`<ul>${t.notes.map(n=>`<li><a class="ts" href="${esc(vAt(t,n[0]))}" target="_blank" rel="noopener">${clock(n[0])}</a><span>${esc(n[2])}</span></li>`).join('')}</ul>`:''}
    ${t.status==='ok'&&b.txc!=null?`<details data-tx="${esc(b.session)}|${b.txc}|${esc(b.num)}|${esc(t.key)}"><summary>Read the transcript</summary><div class="tx">Loading…</div></details>`:''}</div>`}).join('')}</section>`;
}
// Base budget and appropriations bills: a pie of where the money goes, from COBI (the Legislature's budget
// data), for the subcommittee area the bill funds. Hover a slice to see what it is.
const isBudgetBill=b=>!b.file&&/\bBase Budget\b|Appropriations Act|Supplemental Appropriations|Bond Authorization/i.test(b.title||'');
function budgetPieSection(b){
  if(!isBudgetBill(b))return '';
  if(!BUDGET){getJSON('data/budget.json').then(x=>{BUDGET=x;route(true)}).catch(()=>{BUDGET={error:true}});return `<section><h2>Where the money goes</h2><p class="small muted">Loading the budget…</p></section>`}
  if(BUDGET.error||!BUDGET.subs)return '';
  const B=BUDGET,col=B.subs[0]?B.subs[0].v.length-1:6,hdr=((B.header||[])[col]||'').replace(/^(\d{4}) Base Start$/,'FY$1 base budget').replace(/^(\d{4}) Appropriat\w+$/,'FY$1 appropriation');
  const area=(b.title.match(/^(.+?) Base Budget/)||[])[1]||'';
  const sub=area?B.subs.find(r=>r.t.toLowerCase()===area.toLowerCase())||(/national guard|legislature/i.test(area)?B.subs.find(r=>/executive appropriations/i.test(r.t)):null):null;
  let items,title,note;
  if(sub){
    const ags=(B.agencies||{})[String(sub.id)]||[];const tot=ags.reduce((t,r)=>t+(r.v[col]||0),0);
    const top=ags.slice().sort((x,y)=>(y.v[col]||0)-(x.v[col]||0))[0];
    // one department carrying almost all of it (Social Services is all Health and Human Services): show its line items instead
    if(ags.length<=4&&top&&tot&&(top.v[col]||0)/tot>0.8&&(B.lines||{})[String(top.id)]){items=B.lines[String(top.id)].map(r=>({l:r.t,v:r.v[col]}));title=`${top.t}, by line item`}
    else{items=ags.map(r=>({l:r.t,v:r.v[col]}));title=`${sub.t}, by agency`}
    note=`From COBI, the Legislature’s budget data: the ${esc(sub.t)} subcommittee’s area, ${esc(hdr)}. The base budget bill funds this area; supplemental bills later in the session add to it.`;
  }else{items=B.subs.map(r=>({l:r.t,v:r.v[col]}));title='The whole state budget, by subcommittee';note=`From COBI, ${esc(hdr)}. This bill adds to or adjusts these amounts; the pie shows the budget it builds on.`}
  return `<section><h2>Where the money goes</h2><p class="desc" style="margin-bottom:10px">${esc(title)}. Hover a slice to see what it is.</p>${pieBlock('pieBill',items,title,note)}<p class="small"><a href="#budget">Open the Budget tab</a> for the rest of the budget.</p></section>`;
}
function fiscalSection(b){
  const f=b.fn; if(b.file) return '';
  if(!f) return `<section><h2>Fiscal note</h2><p class="small muted">No fiscal note posted yet.</p></section>`;
  const c=fnCost(b);const fy=(f.exp&&f.exp.fy)||[];
  return `<section><h2>Fiscal note</h2>${f.none?'<p>Enactment likely won’t result in direct, measurable costs to the state.</p>':''}
   ${c?`<div class="fn"><div><span>General/Education Funds, ongoing</span><b>${money(-f.net[0])}</b></div><div><span>One-time</span><b>${money(-f.net[1])}</b></div><div><span>${fy.length?'Total spending '+esc(fy[0]):'Total'}</span><b>${f.exp&&f.exp.tot?money(f.exp.tot[0]):money(-f.net[2])}</b></div></div><p class="small muted" style="margin:0">Positive numbers are costs; negative numbers are savings or new revenue.</p>`:''}
   ${f.exp&&f.exp.txt?`<p class="serif">${esc(f.exp.txt)}</p>`:''}${f.rev&&f.rev.txt?`<p class="serif">${esc(f.rev.txt)}</p>`:''}
   ${f.local?`<p class="small"><b>Local government:</b> ${esc(f.local)}</p>`:''}${f.ind?`<p class="small"><b>Individuals and businesses:</b> ${esc(f.ind)}</p>`:''}
   <p class="small"><a href="${esc(f.u)}" target="_blank" rel="noopener">Read the full fiscal note</a>${f.d?` · ${esc(f.d)}`:''}${b.fa?` · Analyst ${esc(b.fa)}`:''}</p></section>`;
}
// The bill page's two write-in boxes are the same text as the Bills table's Notes and AG office action columns, the
// Excel download and the shared workbook. They save on their own when someone clicks away. A save that fails keeps
// the text in the box (NOTEDRAFT) until it goes through.
const NOTEBOX={agAction:{id:'agActIn',col:'agAction',max:3000,of:agActOf},note:{id:'noteIn',col:'notes',max:5000,of:noteOf}};
const NOTEDRAFT={};
const noteText=(b,f)=>NOTEDRAFT[b.key+'|'+f]??NOTEBOX[f].of(b);
const sheetLine=(b,f)=>`<p class="tiny muted sheetline">${ic('table')}<span>This is the <b>${esc(COLDEFS[NOTEBOX[f].col].label)}</b> column on the <a href="#bills" data-tocol="${NOTEBOX[f].col}|${esc(b.key)}">Bills spreadsheet</a>, the Excel download, and the shared workbook.${canEdit(f)?' It saves when you click away.':''} <span id="${NOTEBOX[f].id}St" role="status">${(b.key+'|'+f) in NOTEDRAFT?'<b>Not saved yet.</b>':''}</span></span></p>`;
async function saveNoteBox(b,f){
  const el=$(NOTEBOX[f].id);if(!el||el.readOnly)return;const k=b.key+'|'+f,v=el.value.trim(),say=h=>{const s=$(NOTEBOX[f].id+'St');if(s&&BYKEY[curKey()]===b)s.innerHTML=h};
  if(v===NOTEBOX[f].of(b).trim()){delete NOTEDRAFT[k];say('Saved.');return}
  if(NOTEDRAFT[k]===v&&NOTEBOX[f].busy)return;
  NOTEDRAFT[k]=v;NOTEBOX[f].busy=true;say('Saving…');
  const ok=await saveBill(b,{[f]:v});NOTEBOX[f].busy=false;
  if(ok&&NOTEDRAFT[k]===v)delete NOTEDRAFT[k];
  say(ok?'Saved.':'<b>Not saved yet.</b>');
}
// "Bills spreadsheet" under a note box: the table with just this bill, scrolled to that column.
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-tocol]');if(!a)return;const i=a.dataset.tocol.indexOf('|'),col=a.dataset.tocol.slice(0,i),b=BYKEY[a.dataset.tocol.slice(i+1)];if(!b)return;
  Object.assign(FLT,{show:'all',find:b.file?b.title:shortNum(b.num),nt:'1',dept:[],div:[],desig:[],pri:[],pos:'',sponsor:'',sug:''});PAGE=1;saveFLT();BILLSPOS=null;
  if(COLS.hidden.includes(col)){COLS.hidden=COLS.hidden.filter(c=>c!==col);saveCols()}
  setTimeout(()=>{const td=document.querySelector(`#app td.c-${col}`),w=td&&td.closest('.tablewrap');if(!td)return;w.scrollLeft+=td.getBoundingClientRect().right-w.getBoundingClientRect().right+24;td.scrollIntoView({block:'nearest'});td.classList.add('flash');setTimeout(()=>td.classList.remove('flash'),1800)},250)});
function agSection(b){
  if(b.file&&!agActOf(b)&&!canEdit('agAction')) return '';
  const t=agActOf(b), auto=b.agd||[], meta=(off(b)||{}).meta||{};
  const fnAG=b.fn&&(b.fn.ag||[]).some(a=>/attorney general/i.test(a));
  return `<section><h2>What the AG office will have to do</h2>
   ${ME?(canEdit('agAction')?`<textarea id="agActIn" placeholder="What the office will need to do if this passes: new duties, cases, rules, reports, staffing…" maxlength="3000">${esc(noteText(b,'agAction'))}</textarea>${sheetLine(b,'agAction')}<div style="display:flex;gap:10px;align-items:center;margin-top:8px"><button class="btn primary" id="saveAg">Save</button>${meta.agAction&&meta.agAction.by?`<span class="tiny muted">Last edited by ${esc(meta.agAction.by===ME.user?'you':pn(meta.agAction.by))}</span>`:''}</div>`:(t?`<p class="serif">${esc(t)}</p>`:'<p class="small muted">The office hasn’t written this up yet.</p>')+sheetLine(b,'agAction')):''}
   ${auto.length?`<p class="small muted" style="margin:14px 0 6px">Where the bill text gives the Attorney General a role (current version, struck language left out):</p><ul class="small" style="padding-left:18px;margin:0">${auto.map(x=>`<li style="margin-bottom:6px"><b>${esc(x[0])}:</b> ${markAG(x[1])}</li>`).join('')}</ul>`:(b.file?'':'<p class="small muted" style="margin-top:10px">The bill text doesn’t mention the Attorney General.</p>')}
   ${fnAG?`<p class="small" style="margin-top:8px">The fiscal note names the Attorney General’s office; see the cost below.</p>`:''}</section>`;
}
function officePanel(b){
  if(!ME) return `<aside class="side"><h3>Office information</h3><p class="small muted">Departments, divisions, designations, and notes are for signed-in staff. <a href="/login?next=${encodeURIComponent('/'+location.hash)}">Sign in</a> to see them.</p>${b.sug.length?`<div class="sidegroup"><span class="flabel">Likely divisions, from the bill text</span>${b.sug.map(x=>`<div class="small">${esc(divName(x))} <span class="muted">(${esc(deptName((divById(x)||{}).dept))})</span></div>`).join('')}</div>`:''}</aside>`;
  const o=off(b)||{}, meta=o.meta||{};
  const by=f=>meta[f]&&meta[f].by?`<div class="tiny muted" style="margin-top:3px">Set by ${esc(meta[f].by===ME.user?'you':pn(meta[f].by))}${meta[f].at?' · '+fmtLong(new Date(meta[f].at)):''}</div>`:'';
  const p=priOf(b);
  const pos=posOf(b);
  return `<aside class="side"><h3>Office information</h3><div class="tiny muted">Shared with the office${isAdmin()||P().scope==='all'?'':' (your account sees some bills)'}.</div>
   <div class="sidegroup"><span class="flabel">${ic('flag')}Position</span>${[['','No position','var(--line-2)'],...(CONFIG.positions||[]).map(x=>[x.id,x.name,x.color])].map(([v,l,c])=>`<label class="radio ${(pos||'')===v?'sel':''}" style="--c:${c}"><input type="radio" name="pos" value="${v}" ${(pos||'')===v?'checked':''} ${canEdit('position')?'':'disabled'}><span class="dot"></span>${esc(l)}</label>`).join('')}${by('position')}</div>
   <div class="sidegroup"><span class="flabel">${ic('building')}Department</span>${msHTML('departments',b.key,deptsOf(b),canEdit('departments'))}${by('departments')}</div>
   <div class="sidegroup"><span class="flabel">${ic('layers')}Division</span>${msHTML('divisions',b.key,divsOf(b),canEdit('divisions'),deptsOf(b).length?'Choose…':'Department first')}${suggHTML(b)}${by('divisions')}</div>
   <div class="sidegroup"><span class="flabel">${ic('users')}Association positions</span>${(CONFIG.designations||[]).map(d=>{const x=cposOf(b)[d.id];return `<div class="cprow"><label for="cp-${d.id}" title="${esc(d.full)}">${esc(d.name)}</label><select id="cp-${d.id}" data-cpsel="${d.id}" ${canEdit('designations')?'':'disabled'} style="--c:${x&&x.pos!=='tagged'?posColor(x.pos):'var(--line-2)'}"><option value="">—</option><option value="tagged" ${x&&x.pos==='tagged'?'selected':''}>Tagged, no position yet</option><option value="hold" ${x&&x.pos==='hold'?'selected':''}>Hold</option>${(CONFIG.positions||[]).map(p=>`<option value="${p.id}" ${x&&x.pos===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></div>`}).join('')}${by('designations')}</div>
   ${canSee('priority')?`<div class="sidegroup"><span class="flabel">${ic('priority')}Office priority</span>${[['','No priority','var(--line-2)'],...CONFIG.priorities.map(x=>[x.id,x.name,x.color])].map(([v,l,c])=>`<label class="radio ${(p||'')===v?'sel':''}" style="--c:${c}"><input type="radio" name="pri" value="${v}" ${(p||'')===v?'checked':''} ${canEdit('priority')?'':'disabled'}><span class="dot"></span>${esc(l)}</label>`).join('')}${by('priority')}</div>`:''}
   <div class="sidegroup"><span class="flabel">${ic('user')}Assigned to</span>${msHTML('assignees',b.key,assignOf(b),canEdit('assignees'),'Assign…')}${by('assignees')}</div>
   ${canSee('note')?`<div class="sidegroup"><label class="flabel" for="noteIn">${ic('pencil')}Notes</label><textarea id="noteIn" maxlength="5000" ${canEdit('note')?'':'readonly'}>${esc(noteText(b,'note'))}</textarea>${sheetLine(b,'note')}${by('note')}${canEdit('note')?'<button class="btn primary" id="saveNote" style="margin-top:8px">Save note</button>':''}</div>`:''}
   <details class="sidegroup" id="teamLog" data-key="${esc(OFFICE[b.key]||!b.tid?b.key:`${b.session}/F-${b.tid}`)}"><summary class="small" style="cursor:pointer;color:var(--link)">Office history</summary><div class="small muted" id="teamLogBody">Loading…</div></details></aside>`;
}
function pageBill(session,num){
  const key=`${session}/${num}`; const b=BYKEY[key];
  if(!b){if(!BILLS[session]){loadSession(session).then(()=>route(true));return shell('bills','<div class="card"><p>Loading…</p></div>')}return shell('bills',`<div class="card"><h2>Not found</h2><p class="desc">No bill ${esc(num)} in the ${esc(sessName(session))}.</p></div>`)}
  const m=matchesFor(b); const hs=b.ag.map(a=>({...a,d:pd(a.date)})).filter(a=>a.d).sort((x,y)=>y.d-x.d); const yr=session.slice(0,4);
  const sp=h=>{const s=sponsorCell(b,h);return s};
  return shell('bills',`<a class="crumb" href="#bills">← Bills</a>
   <div class="billhead"><div class="no">${b.file?esc(fileStatus(b))+' (no bill number yet)':esc(shortNum(b.num))} · ${esc(sessName(session))}</div><h2>${esc(b.title)}${outcome(b)?` <span class="pill ${outcome(b).k}" style="font-size:15px;vertical-align:middle">${esc(outcome(b).l)}</span>`:''}</h2>
    <div class="sponsors"><div><span class="l">House</span>${sp('H')}</div><div><span class="l">Senate</span>${sp('S')}</div>${b.cosp.length?`<div><span class="l">Cosponsors</span>${esc(b.cosp.join(', '))}</div>`:''}</div>
    <div class="where"><span class="muted">Where it is now</span><span class="now">${esc(b.own)}</span><span>${esc(b.act)}${b.date?', '+fmtMDY(b.date):''}</span></div>
    ${b.file?'':`<a class="small" href="https://le.utah.gov/~${yr}/bills/static/${esc(b.num)}.html" target="_blank" rel="noopener">Open on le.utah.gov</a>`}${ME?` <span class="bh-eye">${eyeBtn(b,true)}</span>`:''}
    ${typeof progressHTML==='function'?progressHTML(b)+glanceHTML(b):''}</div>
   ${b.file?`<div class="detail"><div>${billSecs(b,m,hs).filter(x=>x.t==='overview'||x.t==='hearings').map(x=>x.h).join('')}</div>${officePanel(b)}</div>`:(()=>{
     const secs=billSecs(b,m,hs);const tab=BILLTAB_KEY===b.key?BILLTAB:'overview';
     const nav=billTabsNav(b,secs.map(x=>[x.t,x.id,x.l]));
     const body=secs.filter(x=>x.t===(BILLTAB||'overview')).map(x=>x.h).join('')||'<p class="small muted">Nothing here yet.</p>';
     return `${nav}<div class="detail"><div>${body}</div>${officePanel(b)}</div>`})()}`,true);
}
// Every section of the bill page, with the tab it lives on, for the tabs and the "Jump to" menu.
function billSecs(b,m,hs){
  const X=typeof billExtraParts==='function'?billExtraParts(b):{};const out=[];
  const add=(t,id,l,h)=>{if(h)out.push({t,id,l,h:h.includes(`id="bs-${id}"`)?h:`<div id="bs-${id}" class="bs">${h}</div>`})};
  add('overview','budgetpie','Where the money goes',budgetPieSection(b));
  add('overview','plain','In plain English',X.plain);
  add('overview','mav','Said at media availabilities',typeof mavBillHTML==='function'?mavBillHTML(b):'');
  add('overview','version','What this version does',X.version);
  add('overview','summary','Summary',`<section><h2>Summary</h2><p class="serif" style="font-size:17px">${esc(b.description||(b.file?'The Legislature publishes only the title and sponsor of a bill file until it gets a number.':'No summary yet.'))}</p>${b.subj.length?`<p class="small muted">Subjects: ${esc(b.subj.join(', '))}</p>`:''}${b.rc.length?`<p class="small muted">Recommended by ${esc(b.rc.join(', '))}</p>`:''}</section>`);
  add('overview','ag','What the AG office will have to do',agSection(b));
  add('overview','fiscal','Fiscal note',fiscalSection(b));
  add('overview','changed','What has changed',`<section><h2>What has changed</h2>${b.ch.length?`<table class="compact"><tbody>${b.ch.slice().reverse().slice(0,12).map(x=>{const d=pd(x[0]);return `<tr><td style="white-space:nowrap">${d?fmtMDY(d)+' '+fmtTime(d):''}</td><td><b>${esc(x[1])}</b>: ${esc(x[2])}</td></tr>`}).join('')}</tbody></table>${b.ch.length>12?`<p class="small muted">Showing the latest 12 of ${b.ch.length}.</p>`:''}`:'<p class="small muted">No changes recorded since Deseret Docket started tracking this bill.</p>'}</section>`);
  if(b.file){add('overview','review','Draft review',typeof outBillHTML==='function'?outBillHTML(b):'');return out}
  add('hearings','hearings','Committee hearings',`<section><h2>Committee hearings</h2>${hs.length?hs.map(h=>`<div class="card tight hcard" style="margin-bottom:8px"><div><b>${comInfo(h.committee)}</b><div class="small">${WD[h.d.getDay()]}, ${fmtLong(h.d)} · ${fmtTime(h.d)} · ${esc(h.place)}${h.url?` · <a href="${esc(h.url)}" target="_blank" rel="noopener">Agenda</a>`:''}</div></div>${h.d>=TODAY?calBtn(h,b.session):''}</div>`).join(''):'<p class="small muted">Not on any committee agenda yet.</p>'}</section>`);
  add('hearings','floor','Floor calendar',X.floor);
  add('hearings','discussed','What was discussed',discussionSection(b));
  add('hearings','testimony','Testimony and outreach',typeof outBillHTML==='function'?outBillHTML(b):'');
  add('text','textchanges','Latest text changes',changesCard(b));
  add('text','search','Where your search appears',m.length?`<section><h2>Where your search appears</h2><p class="small muted">${plural(m.length,'place')} in ${esc(b.version||'the bill')} for ${searchTerms().map(t=>t.q?`<b>${esc(t.raw)}</b>`:`“${esc(t.raw)}”`).join(' or ')}, from the Find box on the Bills page.</p><div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Term</th><th>Where</th><th>Text</th></tr></thead><tbody>${m.slice(0,200).map(x=>`<tr><td><b>${esc(x.term)}</b>${x.inDef?' <span class="pill muted">definition</span>':''}${x.struck?' <span class="pill warn">struck</span>':''}</td><td>${esc(x.where)}</td><td>${x.code?esc(x.raw):snippet(x)}</td></tr>`).join('')}</tbody></table></div></section>`:'');
  add('text','collisions','Bill collisions',X.collisions);
  add('text','docs','Documents',`<section class="docs"><h2>Documents</h2>${b.docs.map(g=>`<b>${esc(g[0])}</b><ul>${g[1].map(i=>{i=docPdf(i);const d=pd(i[1]);return `<li><a href="${esc(i[2])}" target="_blank" rel="noopener">${esc(i[0])}</a>${d?', '+MONTHS[d.getMonth()]+' '+d.getDate():''}</li>`}).join('')}</ul>`).join('')||'<p class="small muted">None yet.</p>'}</section>`);
  add('history','status','Status and actions',`<section><h2>Status and actions</h2><div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Date</th><th>Action</th><th>Location</th><th>Vote</th></tr></thead><tbody>${b.hist.map(h=>{const d=pd(h[0]);return `<tr><td>${d?fmtMDY(d):''}</td><td>${esc(h[1])}</td><td>${esc(h[2])}</td><td>${esc(h[3])}</td></tr>`}).join('')}</tbody></table></div></section>`);
  if(typeof billTabBody==='function'){
    const keep=BILLTAB;BILLTAB='history';const hh=billTabBody(b);BILLTAB='media';const mm=billTabBody(b);BILLTAB=keep;
    const i=hh.indexOf('<section id="bs-votes"');
    add('history','runbefore','Has this bill run before?',i>0?hh.slice(0,i):hh);
    if(i>0)add('history','votes','Votes',hh.slice(i));
    add('media','news','News and sentiment',mm);
  }
  return out;
}

/* ===================== ROUTER ===================== */
let booted=false;
const KEEPOPEN=new Set();
const typingIn=el=>!!el&&(el.tagName==='TEXTAREA'||el.isContentEditable||(el.tagName==='INPUT'&&!/^(checkbox|radio|button|submit|reset|file|range|color|image)$/i.test(el.type||'')));
// A changed menu, checkbox or radio gives up focus, so the page can redraw with the change at once.
document.addEventListener('change',e=>{const t=e.target;if(t&&(t.tagName==='SELECT'||(t.tagName==='INPUT'&&/^(checkbox|radio)$/i.test(t.type||''))))t.blur()},true);
function route(soft){
  if(!INDEX) return;
  // A quiet refresh waits while someone is typing (so their text isn't lost) or has a dialog open. Menus, checkboxes
  // and buttons don't hold it up: picking a sort or ticking a box shows its result right away.
  if(soft&&(openMS||(typingIn(document.activeElement)&&app.contains(document.activeElement))||document.querySelector('dialog[open]'))) return;
  closeMS();
  const rawH=location.hash.slice(1), qi=rawH.indexOf('?');
  const h=decodeURIComponent(qi<0?rawH:rawH.slice(0,qi))||'updates'; const parts=h.split('-'); const view=parts[0];
  if(view==='bills'&&!parts[1]&&qi>=0)billsFromURL(rawH.slice(qi+1));
  const y=scrollY; let html;
  if(view==='updates') html=pageUpdates();
  else if(view==='bills'){if(parts[1]==='settings'){html=pageBillSettings()}else{if(parts[1]&&showOptions().some(o=>o[0]===parts[1])){Object.assign(FLT,{show:parts[1],find:'',dept:[],div:[],desig:[],pri:[],pos:'',sponsor:'',sug:'',nt:''});PAGE=1;saveFLT();location.replace('#bills');return}html=pageBills()}}
  else if(view==='hearings'){location.replace('#updates');return}
  else if(view==='legislators'){const id=parts.slice(1).join('-');if(!id){location.replace('#learn-members');return}html=pageLearn('members',typeof legProfile==='function'?legProfile(id):'')}
  else if(view==='budget') html=pageBudget();
  else if(view==='features') html=pageFeatures();
  else if(view==='about') html=pageAbout();
  else if(view==='watchlist'){location.replace(ME?'#bills-watching':'#bills');return}
  else if(view==='account') html=pageAccount();
  else if(view==='admin') html=pageAdmin();
  else if(view==='email') html=pageEmail(parts.slice(1).join('-'));
  else if(view==='hive') html=pageHive(parts.slice(1).join('-'));
  else if(view==='waggle') html=typeof pageWaggle==='function'?pageWaggle(parts.slice(1).join('-')):shell('',`<div class="card"><h2>Not found</h2></div>`);
  else if(view==='outreach'){const sub=parts.slice(1).join('-');if(/^(wish|interim)$/.test(sub)){location.replace(sub==='wish'?'#interim-wish':'#interim-study');return}html=typeof pageOutreach==='function'?pageOutreach(sub):shell('',`<div class="card"><h2>Not found</h2></div>`)}
  else if(view==='interim') html=typeof pageInterim==='function'?pageInterim(parts.slice(1).join('-')):shell('',`<div class="card"><h2>Not found</h2></div>`);
  else if(view==='learn') html=pageLearn(parts.slice(1).join('-'));
  else if(view==='postsession') html=pageWrap(parts.slice(1).join('-'));
  else if(view==='packet') html=pagePacket(parts[1],parts.slice(2).join('-'));
  else if(view==='bill') html=pageBill(parts[1],parts.slice(2).join('-'));
  else html=shell('',`<div class="card"><h2>Not found</h2></div>`);
  app.innerHTML=html; bind();
  if(view==='bills'&&!parts[1])syncBillsURL();
  // Fold-outs marked data-keep stay open (or closed) when the page redraws.
  app.querySelectorAll('details[data-keep]').forEach(d=>{if(KEEPOPEN.has(d.dataset.keep))d.open=true;d.addEventListener('toggle',()=>{d.open?KEEPOPEN.add(d.dataset.keep):KEEPOPEN.delete(d.dataset.keep)})});
  if(soft) scrollTo(0,y);
  const titles={features:'What Deseret Docket does',about:'About',hive:'Hive',waggle:'Waggle',outreach:'Outreach',interim:'Interim',learn:'Learn the Legislature',postsession:'Session wrap-up',packet:'Prep packet',updates:'Updates',bills:'Bills',hearings:'Hearings',legislators:'Legislators',budget:'Budget',account:'Account',admin:'Admin',email:'Email settings',bill:view==='bill'?(parts[2]==='F'?'Bill file':shortNum(parts.slice(2).join('-'))):''};
  document.title=(titles[view]?titles[view]+' · ':'')+'Deseret Docket';
}
const on=(id,ev,fn)=>{const el=$(id);if(el)el[ev]=fn};
function bind(){
  bindMS(app);

  app.querySelectorAll('[data-acsess]').forEach(b=>b.onclick=async()=>{if(b.dataset.acsess===UI.session)return;pickSession(b.dataset.acsess);PAGE=1;await loadSession(UI.session);if(typeof FH!=='undefined')FH=null;toast(`Now showing ${sessName(UI.session)} data`);route()});
  if(location.hash==='#account-session'){const el=$('session');if(el)el.scrollIntoView({block:'start'})}
  // bills
  on('fShow','onchange',e=>{FLT.show=e.target.value;PAGE=1;saveFLT();route()});
  on('bvGear','onclick',billViewDlg);
  on('fLeg','onchange',e=>{FLT.sponsor=e.target.value;PAGE=1;saveFLT();route()});
  on('fSort','onchange',e=>{FLT.sort={col:e.target.value,dir:1};PAGE=1;saveFLT();route()});
  on('fPri','onchange',e=>{FLT.pri=e.target.value?[e.target.value]:[];PAGE=1;saveFLT();route()});
  const ff=$('fFind'); if(ff){ff.onchange=()=>{FLT.find=ff.value;FLT.nt='';PAGE=1;saveFLT();route()};ff.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ff.blur()}}}
  on('findText','onclick',()=>{FLT.nt=FLT.nt?'':'1';PAGE=1;saveFLT();route(true)});
  on('clearSp','onclick',()=>{FLT.sponsor='';saveFLT();route()});
  on('clearSug','onclick',()=>{FLT.sug='';saveFLT();route()});
  on('csvBtn','onclick',()=>{if(canCsv())downloadCSV(filteredBills(),trackerFile()+'.xlsx')});
  on('csvAll','onclick',()=>{if(canCsv())downloadCSV(ME?allRows(UI.session).filter(onOffice).sort(SORTS.num):allRows(UI.session).sort(SORTS.num),trackerFile()+'.xlsx')});
  app.querySelectorAll('[data-sort]').forEach(btn=>btn.onclick=()=>{const c=btn.dataset.sort;FLT.sort=FLT.sort.col===c?{col:c,dir:-FLT.sort.dir}:{col:c,dir:1};saveFLT();route(true)});
  app.querySelectorAll('[data-page]').forEach(btn=>btn.onclick=()=>{PAGE+=+btn.dataset.page;route();scrollTo(0,0)});
  // drag a column heading to move it
  let dragCol=null;
  app.querySelectorAll('th[data-col]').forEach(th=>{
    th.addEventListener('dragstart',e=>{dragCol=th.dataset.col;th.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragCol)});
    th.addEventListener('dragend',()=>{th.classList.remove('dragging');app.querySelectorAll('th.drag-over').forEach(x=>x.classList.remove('drag-over'))});
    th.addEventListener('dragover',e=>{if(!dragCol)return;e.preventDefault();th.classList.add('drag-over')});
    th.addEventListener('dragleave',()=>th.classList.remove('drag-over'));
    th.addEventListener('drop',e=>{e.preventDefault();const to=th.dataset.col;if(!dragCol||dragCol===to)return;const o=COLS.order.filter(c=>c!==dragCol);o.splice(o.indexOf(to),0,dragCol);COLS.order=o;saveCols();dragCol=null;route(true)});
  });
  on('colBtn','onclick',e=>{e.stopPropagation();const wrap=$('colMenu');if(openMS&&openMS.wrap===wrap){closeMS();return}closeMS();
    const pop=document.createElement('div');pop.className='ms-pop';
    const draw=()=>{const all=COLS.order.filter(colAllowed);pop.innerHTML=`<div class="grp">Show and order columns</div>${all.map((c,i)=>`<div class="colrow"><label><input type="checkbox" data-colshow="${c}" ${COLS.hidden.includes(c)?'':'checked'} ${c==='num'?'disabled':''}> ${esc(COLDEFS[c].label)}</label><button type="button" data-colmv="${c}|-1" aria-label="Move ${esc(COLDEFS[c].label)} left" ${i===0?'disabled':''}>↑</button><button type="button" data-colmv="${c}|1" aria-label="Move ${esc(COLDEFS[c].label)} right" ${i===all.length-1?'disabled':''}>↓</button></div>`).join('')}<div class="foot"><button type="button" class="linkbtn small" data-colreset>Reset to default</button><button type="button" class="btn sm" data-done>Done</button></div>`};
    draw();document.body.appendChild(pop);placePop(pop,$('colBtn'),true);$('colBtn').setAttribute('aria-expanded','true');let dirty=false;
    pop.onclick=ev=>{ev.stopPropagation();const t=ev.target;
      if(t.dataset.colmv){const [c,d]=t.dataset.colmv.split('|');const all=COLS.order.filter(colAllowed);const i=all.indexOf(c),j=i+(+d);if(j<0||j>=all.length)return;const other=all[j];const o=COLS.order.slice();const a=o.indexOf(c),b2=o.indexOf(other);[o[a],o[b2]]=[o[b2],o[a]];COLS.order=o;dirty=true;draw()}
      else if(t.dataset.colreset!==undefined){COLS={v:LAYOUT_VER,order:DEFAULT_ORDER.slice(),hidden:DEFAULT_HIDDEN.slice()};dirty=true;draw()}
      else if(t.dataset.done!==undefined){closeMS()}};
    pop.onchange=ev=>{const c=ev.target.dataset.colshow;if(!c)return;COLS.hidden=ev.target.checked?COLS.hidden.filter(x=>x!==c):[...COLS.hidden,c];dirty=true};
    openMS={wrap,btn:$('colBtn'),pop,onClose:()=>{if(dirty){saveCols();route(true)}}};
  });
  on('fPos','onchange',e=>{FLT.pos=e.target.value;PAGE=1;saveFLT();route()});
  app.querySelectorAll('select[data-pos]').forEach(s=>s.onchange=async()=>{const b=BYKEY[s.dataset.pos];if(await saveBill(b,{position:s.value||null}))toast(`${billLabel(b)}: ${s.value?posName(s.value):'position cleared'}`);s.blur();route(true)});
  app.querySelectorAll('input[name=pos]').forEach(r=>r.onchange=async()=>{const b=BYKEY[curKey()];if(await saveBill(b,{position:r.value||null}))toast('Position saved');route(true)});
  app.querySelectorAll('select[data-cpsel]').forEach(sel=>sel.onchange=async()=>{const b=BYKEY[curKey()];if(await saveBill(b,{cpos:{[sel.dataset.cpsel]:sel.value||null}}))toast(`${desigName(sel.dataset.cpsel)}: ${sel.value?cposLabel(sel.value):'cleared'}`);route(true)});
  app.querySelectorAll('[data-cpos]').forEach(btn=>btn.onclick=()=>{const b=BYKEY[btn.dataset.cpos];let dlg=$('noteDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='noteDlg';document.body.appendChild(dlg)}const c=cposOf(b);
    dlg.innerHTML=`<form method="dialog"><h2>Association positions: ${esc(billLabel(b))}</h2><p class="small muted">${esc(b.title)}</p>${(CONFIG.designations||[]).map(d=>`<div class="cprow"><label for="dcp-${d.id}" title="${esc(d.full)}"><b>${esc(d.name)}</b> <span class="tiny muted">${esc(d.full)}</span></label><select id="dcp-${d.id}" data-dcp="${d.id}"><option value="">—</option><option value="tagged" ${c[d.id]&&c[d.id].pos==='tagged'?'selected':''}>Tagged, no position yet</option>${(CONFIG.positions||[]).map(p=>`<option value="${p.id}" ${c[d.id]&&c[d.id].pos===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></div>`).join('')}<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px"><button type="button" class="btn" id="dlgCancel">Cancel</button><button class="btn primary" id="dlgSave">Save</button></div></form>`;
    dlg.showModal();$('dlgCancel').onclick=()=>dlg.close();$('dlgSave').onclick=async e=>{e.preventDefault();const patch={};dlg.querySelectorAll('[data-dcp]').forEach(s=>{const was=(c[s.dataset.dcp]||{}).pos||'';if(s.value!==was)patch[s.dataset.dcp]=s.value||null});if(!Object.keys(patch).length){dlg.close();return}if(await saveBill(b,{cpos:patch})){toast('Association positions saved');dlg.close();route(true)}}});
  for(const [f,btn] of [['agAction','saveAg'],['note','saveNote']]){const el=$(NOTEBOX[f].id);if(!el)continue;const b=BYKEY[curKey()];el.onchange=()=>saveNoteBox(b,f);on(btn,'onclick',()=>saveNoteBox(b,f))}
  app.querySelectorAll('[data-agact]').forEach(btn=>btn.onclick=()=>{const b=BYKEY[btn.dataset.agact];let dlg=$('noteDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='noteDlg';document.body.appendChild(dlg)}
    dlg.innerHTML=`<form method="dialog"><h2>AG office action: ${esc(billLabel(b))}</h2><p class="small muted">${esc(b.title)}</p>${b.agd.length?`<p class="small muted">From the bill text: ${esc(b.agd[0][1].slice(0,240))}${b.agd.length>1?' (and '+(b.agd.length-1)+' more)':''}</p>`:''}<textarea id="dlgNote" style="min-height:140px" placeholder="What the office will need to do if this passes">${esc(agActOf(b))}</textarea><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px"><button type="button" class="btn" id="dlgCancel">Cancel</button><button class="btn primary" id="dlgSave">Save</button></div></form>`;
    dlg.showModal();$('dlgCancel').onclick=()=>dlg.close();$('dlgSave').onclick=async e=>{e.preventDefault();if(await saveBill(b,{agAction:$('dlgNote').value.trim()})){toast('Saved');dlg.close();route(true)}}});
  app.querySelectorAll('select[data-pri]').forEach(s=>s.onchange=async()=>{const b=BYKEY[s.dataset.pri];if(await saveBill(b,{priority:s.value||null}))toast(`${billLabel(b)}: priority ${s.value?'set to '+priName(s.value):'cleared'}`);s.blur();route(true)});
  app.querySelectorAll('[data-sug]').forEach(btn=>btn.onclick=async()=>{const [k,dv]=btn.dataset.sug.split('|');const b=BYKEY[k];const d=(divById(dv)||{}).dept;const patch={divisions:[...divsOf(b),dv]};if(d&&!deptsOf(b).includes(d)&&canEdit('departments'))patch.departments=[...deptsOf(b),d];if(await saveBill(b,patch))toast(`${billLabel(b)}: added to ${divName(dv)}`);route(true)});
  app.querySelectorAll('[data-note]').forEach(btn=>btn.onclick=()=>{const b=BYKEY[btn.dataset.note];let dlg=$('noteDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='noteDlg';document.body.appendChild(dlg)}
    dlg.innerHTML=`<form method="dialog"><h2>Note for ${esc(billLabel(b))}</h2><p class="small muted">${esc(b.title)}</p><textarea id="dlgNote" style="min-height:140px">${esc(noteOf(b))}</textarea><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px"><button type="button" class="btn" id="dlgCancel">Cancel</button><button class="btn primary" id="dlgSave">Save note</button></div></form>`;
    dlg.showModal();$('dlgCancel').onclick=()=>dlg.close();$('dlgSave').onclick=async e=>{e.preventDefault();const v=$('dlgNote').value.trim();if(await saveBill(b,{note:v})){toast('Note saved');dlg.close();route(true)}}});
  app.querySelectorAll('[data-goshow]').forEach(a=>a.onclick=async()=>{FLT.show=a.dataset.goshow;FLT.find='';if(a.dataset.goclear)Object.assign(FLT,{dept:[],div:[],desig:[],pri:[],pos:'',sponsor:'',sug:''});PAGE=1;saveFLT();if(a.dataset.gosess&&a.dataset.gosess!==UI.session){UI.session=a.dataset.gosess;saveUI();await loadSession(UI.session);route()}});
  // updates and email
  app.querySelectorAll('[data-upd]').forEach(b=>b.onclick=()=>{updScope=b.dataset.upd;route(true)});
  app.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>{SIDETAB=b.dataset.side;route(true)});
  app.querySelectorAll('[data-org]').forEach(b=>b.onclick=async()=>{const [action,id]=b.dataset.org.split('|');const d=divById(id);
    if(action==='delete'&&!confirm(`Delete ${d?d.name:'this division'}? This can't be undone.`))return;b.disabled=true;
    try{const j=await api('orgdivs',{action,id});applyOrgDivs(j.orgDivs);toast(action==='hide'?`${d.name} is off the list`:action==='show'?`${d.name} is back on the list`:'Deleted');route(true)}catch(e){toast(e.message);b.disabled=false}});
  app.querySelectorAll('form[data-orgdept]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const i=f.querySelector('input');const name=i.value.trim();if(!name)return;
    try{const j=await api('orgdivs',{action:'add',dept:f.dataset.orgdept,name});applyOrgDivs(j.orgDivs);toast(`Added ${name}`);i.value='';route(true)}catch(err){toast(err.message)}});
  app.querySelectorAll('input[name=emScope]').forEach(r=>r.onchange=()=>{$('emListRow').style.display=r.value==='list'&&r.checked?'flex':'none'});
  on('emForm','onsubmit',async e=>{e.preventDefault();EM=readEM();const wrong=emWordsErr(EM);if(wrong){toast(`Words: ${wrong}.`);$('emWords').focus();return}const btn=e.target.querySelector('button.primary');btn.disabled=true;
    try{if(EMTOKEN&&location.hash.startsWith('#email-')){const r=await fetch('/api/sub',{method:'POST',headers:{'Content-Type':'application/json','X-Docket':'1'},body:JSON.stringify({t:EMTOKEN,opts:emToApi(EM)})});const j=await r.json();if(!r.ok)throw new Error(j.error);toast('Email settings saved')}
      else if(ME&&MYSUB&&MYSUB.email){const j=await api('mysub',{opts:emToApi(EM)});const was=MYSUB.on;MYSUB={...MYSUB,on:true};toast(was?'Email settings saved':`Email updates are on. They’ll go to ${j.email}.`);route(true)}
      else{const j=await api('subscribe',{email:EM.email,opts:emToApi(EM)});toast(j.wait?'We just sent a confirmation. Check your inbox (and spam folder).':`Check ${EM.email} for a confirmation link.`)}}
    catch(err){toast(err.message)}finally{btn.disabled=false}});
  on('emOff','onclick',async()=>{if(!confirm('Turn off all Deseret Docket email updates? You can turn them back on any time.'))return;try{await api('mysub',{off:true});MYSUB={...MYSUB,on:false};toast('Email updates are off');route(true)}catch(e){toast(e.message)}});
  on('emUnsub','onclick',async()=>{if(!confirm('Stop all Deseret Docket emails to this address?'))return;await fetch('/api/sub',{method:'POST',headers:{'Content-Type':'application/json','X-Docket':'1'},body:JSON.stringify({t:EMTOKEN,action:'delete'})});EMTOKEN=null;location.hash='#email-unsubscribed'});
  // hearings, legislators, budget
  app.querySelectorAll('[data-hear]').forEach(b=>b.onclick=()=>{hearScope=b.dataset.hear;route(true)});
  on('legSort','onchange',e=>{legSort=e.target.value;e.target.blur();route()});
  app.querySelectorAll('[data-leghouse]').forEach(b=>b.onclick=()=>{legHouse=b.dataset.leghouse;route(true)});
  app.querySelectorAll('[data-sponsor]').forEach(a=>a.onclick=()=>{FLT.sponsor=a.dataset.sponsor;FLT.show='all';PAGE=1;saveFLT()});
  on('reqMore','onclick',()=>{reqAll=true;route(true)});
  app.querySelectorAll('[data-budtab]').forEach(b=>b.onclick=()=>{BUDTAB=b.dataset.budtab;route(true);scrollTo(0,0)});
  on('budJump','onchange',e=>{const [t,id]=e.target.value.split('|');if(!t)return;e.target.blur();BUDTAB=t;route();
    const go=f=>{const el=document.getElementById('bs-'+id);if(!el)return;const r=el.getBoundingClientRect();if(Math.abs(r.top-12)>30)scrollTo(0,scrollY+r.top-12);if(f){el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1600)}};
    setTimeout(()=>go(true),60);setTimeout(()=>go(),600)});
  app.querySelectorAll('[data-bud]').forEach(b=>b.onclick=()=>{const [k,v]=b.dataset.bud.split('|');budView[k]=v;route(true)});
  on('budCom','onchange',e=>{budView.com=e.target.value;reqAll=false;e.target.blur();route()});
  app.querySelectorAll('.pie-wrap').forEach(w=>{w.querySelectorAll('.li').forEach(li=>{li.onmouseenter=()=>{const p=w.querySelector(`path[data-i="${li.dataset.i}"]`);p&&p.classList.add('hl')};li.onmouseleave=()=>w.querySelectorAll('path.hl').forEach(p=>p.classList.remove('hl'))})});
  // account and admin
  on('pfForm','onsubmit',async e=>{e.preventDefault();try{const j=await api('profile',{first:$('pfFirst').value,last:$('pfLast').value,email:$('pfEmail').value,section:$('pfSection').value,title:$('pfTitle').value,phone:$('pfPhone').value});
    Object.assign(ME,{display:j.display,email:j.email,section:j.section,first:j.first,last:j.last,title:j.title,phone:j.phone});ME.perms={...ME.perms,apis:!!j.apis};toast('Profile saved');route(true)}catch(err){toast(err.message)}});
  on('pwForm','onsubmit',async e=>{e.preventDefault();try{await api('password',{old:$('pwOld').value,new:$('pwNew').value});toast('Password changed. Sign in again with the new one.');setTimeout(()=>location.href='/login',1500)}catch(err){toast(err.message)}});
  on('addUser','onclick',()=>openUserDlg(null));
  app.querySelectorAll('[data-approve]').forEach(b=>b.onclick=()=>openUserDlg(null,ADMIN.requests.find(r=>r.id===b.dataset.approve)));
  app.querySelectorAll('[data-deny]').forEach(b=>b.onclick=async()=>{const r=ADMIN.requests.find(x=>x.id===b.dataset.deny);if(!confirm(`Deny ${r.first} ${r.last}'s request? They won't be able to sign in.`))return;try{await api('requests',{action:'deny',id:r.id});toast('Request denied');ADMIN=null;route(true)}catch(e){toast(e.message)}});
  app.querySelectorAll('[data-edituser]').forEach(b=>b.onclick=()=>openUserDlg(ADMIN.users.find(u=>u.username===b.dataset.edituser)));
  if(typeof adminEmailBind==='function')adminEmailBind();
  app.querySelectorAll('[data-adminphone]').forEach(b=>b.onclick=async()=>{const u=b.dataset.adminphone;const v=prompt(`Phone number for ${u} (leave blank to remove)`,(ADMIN.adminPhones||{})[u]||'');if(v===null)return;
    try{const j=await api('users',{action:'phone',username:u,phone:v});const st=(ME.staff||[]).find(x=>x.u===u);if(st)st.phone=j.phone;toast('Phone saved');ADMIN=null;route(true)}catch(err){toast(err.message)}});
  app.querySelectorAll('[data-useract]').forEach(b=>b.onclick=async()=>{const [action,username]=b.dataset.useract.split('|');if(action==='delete'&&!confirm(`Delete the account ${username}? They’ll be signed out and can’t sign in again.`))return;
    try{await api('users',{action,username});toast(action==='delete'?'Account deleted':action==='disable'?'Account disabled':'Account enabled');ADMIN=null;route(true)}catch(err){toast(err.message)}});
  // bill page
  app.querySelectorAll('input[name=pri]').forEach(r=>r.onchange=async()=>{const b=BYKEY[curKey()];if(await saveBill(b,{priority:r.value||null}))toast('Priority saved');route(true)});
  app.querySelectorAll('details[data-tx]').forEach(dt=>dt.addEventListener('toggle',async()=>{
    if(!dt.open||dt.dataset.done) return; dt.dataset.done=1;
    const [sess,chunk,num,key]=dt.dataset.tx.split('|'); const box=dt.querySelector('.tx');
    try{const c=await loadTx(sess,chunk);const lines=(c[num]||{})[key]||[];const b=BYKEY[sess+'/'+num];const t=b.tx.find(x=>x.key===key);
      box.innerHTML=lines.length?lines.map(l=>`<p><a class="ts" href="${esc(vAt(t,l[0]))}" target="_blank" rel="noopener">${clock(l[0])}</a><span>${markAG(l[1])}</span></p>`).join(''):'<p>No transcript text.</p>'}
    catch(e){box.textContent='The transcript didn’t load. Close and reopen to try again.';delete dt.dataset.done}}));
  const tl=$('teamLog'); if(tl) tl.addEventListener('toggle',async()=>{if(!tl.open||tl.dataset.done)return;tl.dataset.done=1;
    const nice=w=>{const [f,v]=w.split(':');if(f==='agAction')return v==='edited'?'edited the AG office action':'cleared the AG office action';if(f==='position')return v==='none'?'cleared the position':'set the position to '+posName(v);if(f==='note')return v==='edited'?'edited the note':'cleared the note';
      const lab={departments:'departments',divisions:'divisions',designations:'designations',assignees:'assignments',priority:'priority',division:'division',flag:'flag'}[f]||f;
      const val=(v||'').split(',').filter(Boolean).map(x=>f==='departments'||f==='division'?deptName(x):f==='divisions'?divName(x):f==='priority'||f==='flag'?priName(x)||x:x).join(', ');
      return v==='none'?`cleared ${lab}`:`set ${lab} to ${val}`};
    try{const r=await api('log?key='+encodeURIComponent(tl.dataset.key));$('teamLogBody').innerHTML=r.log.length?'<ul style="padding-left:18px;margin:6px 0">'+r.log.map(x=>`<li>${esc(x.by===ME.user?'You':pn(x.by))} ${esc(nice(x.what))} · ${fmtLong(new Date(x.at))}</li>`).join('')+'</ul>':'No changes yet.'}
    catch(e){$('teamLogBody').textContent='History didn’t load.';delete tl.dataset.done}});
  // page modules in their own files
  ['fhBind','fhAdminBind','learnBind','wrapBind','billExtraBind','adminExtraBind','legisBind','trackerBind','hearShareBind','agkBind','outBind','wishBind','intBind','meetBind','internsBind','beeBind','tablesBind','aboutBind'].forEach(n=>{if(typeof window[n]==='function')window[n]()});
}
const curKey=()=>{const p=decodeURIComponent(location.hash.slice(1)).split('-');return p[1]+'/'+p.slice(2).join('-')};
let lastPull=0;
// Coming back to the Bills list (from a bill, say) puts you where you were, down the page and across the table.
let BILLSPOS=null;
window.addEventListener('hashchange',e=>{let old='';try{old=new URL(e.oldURL).hash}catch(_){}
  if(/^#bills(\?|$)/.test(old)){const w=document.querySelector('#app .tablewrap');BILLSPOS={y:scrollY,x:w?w.scrollLeft:0}}});
window.addEventListener('hashchange',()=>{route();if(/^#bills(\?|$)/.test(location.hash)&&BILLSPOS){const p=BILLSPOS;scrollTo(0,p.y);requestAnimationFrame(()=>requestAnimationFrame(()=>{scrollTo(0,p.y);const w=document.querySelector('#app .tablewrap');if(w)w.scrollLeft=p.x}))}else scrollTo(0,0);if(ME&&Date.now()-lastPull>10000){lastPull=Date.now();pullOffice(true)}});

/* ===================== START ===================== */
(async()=>{
  try{
    const meP=fetch('/api/me',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():{user:null}).catch(()=>({user:null}));
    [INDEX,CONFIG]=await Promise.all([getJSON('data/index.json'),getJSON('config.json')]);
    const me=await meP;
    if(me&&me.user){ME={user:me.user,display:me.display,email:me.email||'',first:me.first||'',last:me.last||'',title:me.title||'',phone:me.phone||'',role:me.role,perms:me.perms,hivePanels:me.hivePanels||[],source:me.source,people:me.people,section:me.section||'',prefs:me.prefs||{},flags:me.flags||{},tracker:me.tracker||null,staff:me.staff||[]};PEOPLE=me.people||[];NAMES=me.names||{};applyOrgDivs(me.orgDivs)}
    loadCols();
    Promise.all([getJSON('data/legislators.json'),getJSON('geo/where.json').catch(()=>null)]).then(([l,w])=>{WHERE=w;LEGS=l;if(booted&&/^#(legislators|learn|outreach-birthdays)/.test(location.hash))route(true)}).catch(()=>{LEGS=[]});
    const ids=INDEX.sessions.map(s=>s.id);
    // A session someone picked themselves (saved to their account, or this browser for guests) wins;
    // otherwise this calendar year's general session: 2026 through Dec. 31, 2027 from Jan. 1.
    const picked=ME?(ME.prefs||{}).session:''; // guests always see the default (2027) session
    UI.session=picked&&ids.includes(picked)?picked:defaultSession();saveUI();
    const off=ME?pullOffice(false):null;
    await loadSession(UI.session);
    if(ME){await off;setInterval(()=>pullOffice(true),60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pullOffice(true)})}
    booted=true; route();
    if(isAdmin())api('requests').then(r=>{ADMIN_PENDING=(r.requests||[]).length;if(ADMIN_PENDING)route(true)}).catch(()=>{});
    if(typeof maybeStartTour==='function')maybeStartTour();
  }catch(e){
    app.innerHTML=`<main class="gut"><div class="wrap"><h2 style="margin-top:40px">Couldn’t load bill data</h2><p class="lede">The data files didn’t load (${esc(e.message)}). Reload the page to try again.</p></div></main>`;
  }
})();

// Hover (or focus) a shortened summary to read all of it.
(()=>{let tip=null;const hide=()=>{if(tip){tip.remove();tip=null}};
  const show=el=>{hide();tip=document.createElement('div');tip.className='fulltip';tip.textContent=el.dataset.full;document.body.appendChild(tip);
    const r=el.getBoundingClientRect(),w=Math.min(460,innerWidth-24);tip.style.width=w+'px';
    let x=Math.min(Math.max(12,r.left-8),innerWidth-w-12);let y=r.bottom+6;if(y+tip.offsetHeight>innerHeight-50)y=Math.max(12,r.top-tip.offsetHeight-6);
    tip.style.left=x+'px';tip.style.top=y+'px'};
  document.addEventListener('mouseover',e=>{const el=e.target.closest&&e.target.closest('[data-full]');if(el)show(el);else if(!(e.target.closest&&e.target.closest('.fulltip')))hide()});
  document.addEventListener('focusin',e=>{const el=e.target.closest&&e.target.closest('[data-full]');if(el)show(el)});
  document.addEventListener('focusout',hide);addEventListener('scroll',hide,true);addEventListener('hashchange',hide);})();

// The email an admin sends with an invitation link. No email service yet, so it opens as a draft in their mail app.
function inviteDraft(v){
  const link=`${location.origin}/login?invite=${v.token}`;
  const who=(ME.display||ME.user);
  const subject='Your Deseret Docket account';
  const body=`Hi ${v.first},\n\nI've set up access for you on Deseret Docket, the office's tracker for bills in the Utah Legislature. Use this link to choose your username and password. Your permissions are already set, so you can start right away:\n\n${link}\n\nThe link works until ${fmtLong(new Date(v.expires_at))} and can be used once.\n\nThanks,\n${who}`;
  const q=`subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const dlg=$('userDlg');
  dlg.innerHTML=`<form method="dialog" class="invdraft"><h2>${ic('mail')}Send the invitation to ${esc(v.first)}</h2>
   <p class="small muted">Email isn’t connected yet, so open this as a draft in your own mail and press send. Anyone with the link can create this account, so send it only to ${esc(v.email)}.</p>
   <div class="invbtns"><a class="btn primary" href="mailto:${encodeURIComponent(v.email)}?${q}">${ic('mail')}Open draft in Outlook</a><a class="btn" href="https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(v.email)}&${q}" target="_blank" rel="noopener">${ic('external')}Outlook on the web</a><button type="button" class="btn" id="invCopy">Copy the email</button><button type="button" class="btn" id="invLink">Copy just the link</button></div>
   <div class="invprev"><div><b>To:</b> ${esc(v.email)}</div><div><b>Subject:</b> ${esc(subject)}</div><pre>${esc(body)}</pre></div>
   <div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn" id="invDone">Done</button></div></form>`;
  if(!dlg.open)dlg.showModal();
  const copy=(t,m)=>navigator.clipboard.writeText(t).then(()=>toast(m)).catch(()=>toast('Copy didn’t work. Select the text and copy it.'));
  $('invCopy').onclick=()=>copy(`To: ${v.email}\nSubject: ${subject}\n\n${body}`,'Email copied');
  $('invLink').onclick=()=>copy(link,'Link copied');
  $('invDone').onclick=()=>dlg.close();
}
document.addEventListener('click',async e=>{
  const t=e.target.closest&&e.target.closest('#inviteUser,[data-invdraft],[data-invrevoke]');if(!t)return;
  if(t.id==='inviteUser')return openUserDlg(null,null,true);
  if(t.dataset.invdraft){const v=(ADMIN.invites||[]).find(x=>x.token===t.dataset.invdraft);if(v)inviteDraft(v);return}
  if(t.dataset.invrevoke){if(!confirm('Cancel this invitation? The link will stop working.'))return;try{await api('invites',{revoke:t.dataset.invrevoke});ADMIN=null;route(true);toast('Invitation canceled')}catch(err){toast(err.message)}}
});

// Download a bill's latest text changes as a Word document: summary at the top, then each change.
function changesDoc(b){
  const vd=b.vd;if(!vd)return;const ss=typeof subSummary==='function'?subSummary(b):null;
  const strip=t=>String(t||'').replace(/[\u0001\u0002]/g,'');
  const sum=ss?(ss.html?ss.txt.replace(/<[^>]+>/g,''):ss.txt):'';
  const secs=[...new Set(vd.items.map(i=>i[0]))];
  const hp=vd.items.find(i=>i[0]==='Highlighted provisions');
  const kind=k=>k==='add'?'Added':k==='del'?'Removed':'Changed';
  const d=pd(vd.at);
  const html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(shortNum(b.num))} changes</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#222}h1{font-size:18pt;color:#002147;margin:0 0 4pt}h2{font-size:13pt;color:#002147;border-bottom:1px solid #c9d3dc;padding-bottom:3pt;margin:18pt 0 6pt}h3{font-size:11pt;margin:12pt 0 4pt;color:#3c5a78}
.meta{color:#5b6672;font-size:10pt}.box{background:#f3f7fa;border-left:4pt solid #e9d8a6;padding:8pt 10pt;margin:10pt 0}.old{color:#9b1c2e;text-decoration:line-through}.new{color:#1f6b35;text-decoration:underline}.lbl{font-size:9pt;color:#5b6672;text-transform:uppercase;letter-spacing:.5pt}
p{margin:3pt 0 6pt}.foot{color:#8a929b;font-size:8.5pt;margin-top:24pt;text-align:center}</style></head><body>
<h1>${esc(shortNum(b.num))}: ${esc(b.title)}</h1>
<p class="meta">${esc(b.sponsor)} · ${esc(sessName(b.session))} · Changes from <b>${esc(vd.from)}</b> to <b>${esc(vd.to)}</b>${d?' · '+esc(fmtLong(d)):''}</p>
<h2>Summary of the changes</h2>
<div class="box"><p><b>${esc(sum||`${vd.to} changes ${plural(vd.n,'section')}.`)}</b></p>
<p>${plural(vd.n,'section')} changed: ${vd.items.filter(i=>i[1]==='add').length} added, ${vd.items.filter(i=>i[1]==='del').length} removed, ${vd.items.filter(i=>i[1]!=='add'&&i[1]!=='del').length} rewritten.</p>
<p><b>Where:</b> ${esc(secs.slice(0,30).join('; '))}${secs.length>30?'…':''}</p></div>
${hp&&hp[3]?`<h3>The bill’s highlighted provisions now say</h3><p>${esc(strip(hp[3]))}</p>`:''}
<h2>Every change</h2>
<p class="meta">Removed text is <span class="old">struck through in red</span>; new text is <span class="new">underlined in green</span>.</p>
${vd.items.map(it=>`<h3>${esc(it[0])} · ${kind(it[1])}</h3>${it[2]?`<p class="lbl">Before</p><p class="old">${esc(strip(it[2]))}</p>`:''}${it[3]?`<p class="lbl">After</p><p class="new">${esc(strip(it[3]))}</p>`:''}`).join('')}
${vd.n>vd.items.length?`<p class="meta">This shows ${vd.items.length} of ${vd.n} changes. The official comparison PDF has all of them.</p>`:''}
${b.cmp?`<p>Official comparison: <a href="${esc(b.cmp[2])}">${esc(b.cmp[2])}</a></p>`:''}
<p>Bill text: <a href="https://le.utah.gov/~${esc(b.session.slice(0,4))}/bills/static/${esc(b.num)}.html">le.utah.gov</a></p>
<p class="foot">Attorney Work Product / Attorney-Client Communication · Made by Deseret Docket</p></body></html>`;
  const blob=new Blob(['﻿',html],{type:'application/msword'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${shortNum(b.num).replace(/\s+/g,'')} ${vd.from} to ${vd.to} changes.doc`.replace(/[\\/:*?"<>|]+/g,'-');
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-chdoc]');if(t){const b=BYKEY[t.dataset.chdoc];if(b)changesDoc(b)}});

// ---------- Add a hearing to Outlook or Google Calendar: committee as the title, the room as the location,
// and the agenda's bills in the description, with the office's tracked bills marked.
const calKey=h=>h.id||(h.date+h.committee);
function calBtn(h,session){return `<button type="button" class="btn sm calbtn" data-cal="${esc(session)}|${esc(calKey(h))}">${ic('calendar')}Add to calendar</button>`}
function calEvent(session,key){
  const h=meetings(session).find(x=>calKey(x)===key);if(!h||!h.d)return null;
  const start=h.d, end=new Date(start.getTime()+2*3600e3);
  const tracked=b=>ME&&onOffice(b)&&priOf(b)!=='notrelevant';
  const bills=h.bills.slice().sort((a,b)=>tracked(b)-tracked(a)||a.num.localeCompare(b.num,undefined,{numeric:true}));
  const loc=h.place?`${h.place}, Utah State Capitol Complex, Salt Lake City, UT`:'Utah State Capitol Complex, Salt Lake City, UT';
  const nT=bills.filter(tracked).length;
  const line=b=>`${tracked(b)?'★ ':'   '}${shortNum(b.num)} ${b.title} (${b.sponsor.replace(/^(Rep|Sen)\.\s*/,'')})`;
  const head=`${h.committee}\n${WD[start.getDay()]}, ${fmtLong(start)} at ${fmtTime(start)}${h.place?' · '+h.place:''}`;
  const text=`${head}\n\nBills on the agenda${nT?` (★ = on the office’s list, ${nT} of ${bills.length})`:''}:\n${bills.map(line).join('\n')}\n\n${h.url?`Full agenda: ${h.url}\n`:''}Bill details: ${location.origin}/#bills\n\nThe end time is an estimate; committee meetings often run long or short.`;
  const html=`<b>${comInfo(h.committee)}</b><br>${esc(WD[start.getDay()])}, ${esc(fmtLong(start))} at ${esc(fmtTime(start))}${h.place?' · '+esc(h.place):''}<br><br><b>Bills on the agenda</b>${nT?` (★ = on the office’s list)`:''}:<br>${bills.map(b=>tracked(b)?`<b>★ ${esc(shortNum(b.num))} ${esc(b.title)}</b> (${esc(b.sponsor.replace(/^(Rep|Sen)\.\s*/,''))})`:`${esc(shortNum(b.num))} ${esc(b.title)} (${esc(b.sponsor.replace(/^(Rep|Sen)\.\s*/,''))})`).join('<br>')}<br><br>${h.url?`<a href="${esc(h.url)}">Full agenda</a><br>`:''}<i>The end time is an estimate.</i>`;
  return {title:h.committee,start,end,location:loc,text,html};
}
const calUTC=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
function calLinks(ev){
  const google=`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${calUTC(ev.start)}/${calUTC(ev.end)}&location=${encodeURIComponent(ev.location)}&details=${encodeURIComponent(ev.html)}`;
  const outlook=`https://outlook.office.com/calendar/0/deeplink/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&subject=${encodeURIComponent(ev.title)}&startdt=${encodeURIComponent(ev.start.toISOString())}&enddt=${encodeURIComponent(ev.end.toISOString())}&location=${encodeURIComponent(ev.location)}&body=${encodeURIComponent(ev.text)}`;
  return {google,outlook};
}
function calICS(ev){
  const e=s=>String(s).replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1');
  const fold=l=>{const out=[];while(l.length>74){out.push(l.slice(0,74));l=' '+l.slice(74)}out.push(l);return out.join('\r\n')};
  const uid=`${calUTC(ev.start)}-${ev.title.replace(/\W+/g,'').slice(0,40)}@deseret-docket`;
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Deseret Docket//Hearings//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT',`UID:${uid}`,`DTSTAMP:${calUTC(new Date())}`,`DTSTART:${calUTC(ev.start)}`,`DTEND:${calUTC(ev.end)}`,`SUMMARY:${e(ev.title)}`,`LOCATION:${e(ev.location)}`,`DESCRIPTION:${e(ev.text)}`,'BEGIN:VALARM','TRIGGER:-PT30M','ACTION:DISPLAY',`DESCRIPTION:${e(ev.title)}`,'END:VALARM','END:VEVENT','END:VCALENDAR'];
  const blob=new Blob([lines.map(fold).join('\r\n')+'\r\n'],{type:'text/calendar'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${ev.title.replace(/[\\/:*?"<>|]+/g,'-')} ${ymd(ev.start)}.ics`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
document.addEventListener('click',e=>{
  const open=document.querySelector('.calmenu');
  const b=e.target.closest&&e.target.closest('[data-cal]');
  if(open&&!open.contains(e.target)){open.remove();if(!b)return}
  if(!b)return;
  const [session,key]=b.dataset.cal.split('|');const ev=calEvent(session,key);if(!ev){toast('That hearing isn’t on the calendar anymore.');return}
  const L=calLinks(ev);const m=document.createElement('div');m.className='calmenu';m.setAttribute('role','menu');
  m.innerHTML=`<a role="menuitem" href="${L.outlook}" target="_blank" rel="noopener">${ic('mail')}Outlook on the web</a><button type="button" role="menuitem" data-calics>${ic('calendar')}Outlook app or Apple Calendar (.ics)</button><a role="menuitem" href="${L.google}" target="_blank" rel="noopener">${ic('calendar')}Google Calendar</a><div class="tiny muted" style="padding:6px 10px 2px">Adds the committee, room, and agenda. ★ marks bills on the office’s list.</div>`;
  document.body.appendChild(m);const r=b.getBoundingClientRect();m.style.top=(r.bottom+6+scrollY)+'px';m.style.left=Math.max(8,Math.min(r.left+scrollX,innerWidth-m.offsetWidth-8))+'px';
  m.querySelector('[data-calics]').onclick=()=>{calICS(ev);m.remove()};
  m.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>setTimeout(()=>m.remove(),50)));
});

// ---------- Legislator requests table: click a heading to sort, drag a heading to move the column (saved in this browser)
const REQCOLDEFS={by:'Requested by',name:'Request',agency:'Agency',req:'Requested',pri:'Prioritized',app:'Appropriated'};
let REQCOLS=lsGet('docket-reqcols',Object.keys(REQCOLDEFS)).filter(c=>REQCOLDEFS[c]);Object.keys(REQCOLDEFS).forEach(c=>{if(!REQCOLS.includes(c))REQCOLS.push(c)});
let REQSORT=lsGet('docket-reqsort',{col:'req',dir:-1});
// The request's own page on COBI (the Legislature's budget site), with the full description on hover.
function reqFy(r){return (BUDGET&&BUDGET.requestsPrev||[]).includes(r)?BUDGET.prevFy:(BUDGET&&BUDGET.fy)}
function reqLink(r){const nm=r.name.replace(/\s*\([HS]AR\d+\)\s*$/,'');const u=r.k?`https://cobi.utah.gov/${reqFy(r)}/1/issues/${r.k}`:'';
  const tip=[r.code?r.code.replace(/^([HS])AR0*/,(m,h)=>h+'.A.R. '):'',r.heard?'Heard: '+r.heard.replace(/\s+/g,' '):'',r.txt||'','Opens the request on cobi.utah.gov'].filter(Boolean).join(' · ');
  return u?`<a class="serif reqlink" href="${esc(u)}" target="_blank" rel="noopener" data-full="${esc(tip)}">${esc(nm)}</a>`:`<span class="serif">${esc(nm)}</span>`}
function reqTable(reqs,reqAmt){
  const amt=(x)=>Math.abs((x||[])[0]||0)+Math.abs((x||[])[1]||0);
  const key={by:r=>r.by||'',name:r=>r.name||'',agency:r=>(r.agency||'')+' '+(r.sub||''),req:r=>reqAmt(r),pri:r=>amt(r.pri),app:r=>amt(r.app)};
  const k=key[REQSORT.col]||key.req;
  reqs.sort((a,b)=>{const x=k(a),y=k(b);return (typeof x==='number'?x-y:String(x).localeCompare(String(y)))*REQSORT.dir});
  const num=c=>['req','pri','app'].includes(c);
  const cell={by:r=>`<td class="rq-by"><span class="spn" tabindex="0" role="button" data-sp="" data-spname="${esc(r.by)}" data-spsubj="${esc('Budget request: '+r.name.replace(/\s*\([HS]AR\d+\)\s*$/,''))}" data-spbill="">${esc(r.by)}</span></td>`,
    name:r=>`<td>${reqLink(r)}${reqTone(r)}</td>`,
    agency:r=>`<td class="small">${esc(r.agency)}<div class="sub">${comInfo(r.sub)}</div></td>`,
    req:r=>`<td class="n">${money(reqAmt(r))}<div class="sub">${r.req[0]?'ongoing':'one-time'}</div></td>`,
    pri:r=>`<td class="n">${money(amt(r.pri))}</td>`,app:r=>`<td class="n">${money(amt(r.app))}</td>`};
  return `<p class="tiny muted" style="margin:0 0 6px">Click a heading to sort. Drag a heading to move the column.</p><div class="tablewrap"><table class="compact reqtbl" style="min-width:900px"><thead><tr>${REQCOLS.map(c=>`<th draggable="true" data-rqcol="${c}" class="${num(c)?'n':''} ${REQSORT.col===c?'sorted':''}" aria-sort="${REQSORT.col===c?(REQSORT.dir>0?'ascending':'descending'):'none'}"><button type="button" class="sort" data-rqsort="${c}">${REQCOLDEFS[c]}${REQSORT.col===c?(REQSORT.dir>0?' ▲':' ▼'):''}</button></th>`).join('')}</tr></thead>
   <tbody>${reqs.slice(0,reqAll?400:25).map(r=>`<tr>${REQCOLS.map(c=>cell[c](r)).join('')}</tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-rqsort]');if(!b)return;const c=b.dataset.rqsort;REQSORT=REQSORT.col===c?{col:c,dir:-REQSORT.dir}:{col:c,dir:['req','pri','app'].includes(c)?-1:1};lsSet('docket-reqsort',REQSORT);route(true)});
let RQDRAG=null;
document.addEventListener('dragstart',e=>{const th=e.target.closest&&e.target.closest('th[data-rqcol]');if(!th)return;RQDRAG=th.dataset.rqcol;th.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',RQDRAG)});
document.addEventListener('dragover',e=>{const th=e.target.closest&&e.target.closest('th[data-rqcol]');if(th&&RQDRAG){e.preventDefault();document.querySelectorAll('th.dropto').forEach(x=>x.classList.remove('dropto'));th.classList.add('dropto')}});
document.addEventListener('drop',e=>{const th=e.target.closest&&e.target.closest('th[data-rqcol]');if(!th||!RQDRAG)return;e.preventDefault();const to=th.dataset.rqcol;if(to!==RQDRAG){const a=REQCOLS.filter(c=>c!==RQDRAG);a.splice(a.indexOf(to)+(REQCOLS.indexOf(RQDRAG)<REQCOLS.indexOf(to)?1:0),0,RQDRAG);REQCOLS=a;lsSet('docket-reqcols',REQCOLS)}RQDRAG=null;route(true)});
document.addEventListener('dragend',()=>{RQDRAG=null;document.querySelectorAll('th.dragging,th.dropto').forEach(x=>x.classList.remove('dragging','dropto'))});

// Budget → "Where the money talk is": click (or Enter) opens or closes an item's quotes. Hover opens it too (CSS).
document.addEventListener('click',e=>{const t=e.target.closest('.talk-item.tc');if(!t||e.target.closest('a'))return;const o=t.classList.toggle('open');t.setAttribute('aria-expanded',o)});
document.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const t=e.target.closest&&e.target.closest('.talk-item.tc');if(!t||e.target!==t)return;e.preventDefault();t.click()});
