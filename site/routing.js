/* Departments, sections and automatic routing, for the whole site.
   Hive → Settings → Sections and their emails is the only list of departments and sections. It arrives with the account
   (SECTIONS, from lib/sections.js) and becomes CONFIG.departments and CONFIG.divisions, so every menu on the site shows
   exactly what's on it.
   Every bill gets its divisions from the Routing Table (Utah Code sections and keyword rules, the same matching the Hive's
   Inbox uses), and its departments from those. Someone can change a bill's by hand, and routing it in the Hive's Inbox sets
   it too; either one wins over the table from then on. "Use the Routing Table" puts it back.
   Assigned to starts as the people on the To line of the bill's divisions (never CC), until someone picks other people. */
'use strict';
let SECTIONS=null, SECSIG='', BASEDIVS=null, BASEDEPTS=null;
function applySections(s){
  if(!s||!s.list||!CONFIG)return false;
  const sig=JSON.stringify(s);if(sig===SECSIG)return false;SECSIG=sig;SECTIONS=s;
  if(!BASEDIVS){BASEDIVS=CONFIG.divisions.slice();BASEDEPTS=CONFIG.departments.slice()}
  CONFIG.departments=s.depts.map(d=>({...(BASEDEPTS.find(x=>x.id===d.id)||{}),designate:true,...d,...(s.list.some(x=>x.dept===d.id&&x.bills)?{}:{designate:false})}));
  CONFIG.divisions=s.list.map(x=>({keywords:[],codes:[],...(BASEDIVS.find(d=>d.id===x.id)||{}),...x,designate:x.bills}));
  AUTOC.clear();return true;
}
// Names for sections that aren't on the list anymore, so older answers and accounts still read properly.
const goneDiv=id=>(BASEDIVS||[]).find(d=>d.id===id)||(id==='of-office'?{id,name:'The office',dept:''}:null);
const secList=()=>SECTIONS?SECTIONS.list:[];
// Sections grouped by department for a menu: every one, or only the ones that get bills.
function secGroups(billsOnly){const l=secList().filter(x=>!billsOnly||x.bills);
  return [...CONFIG.departments.map(d=>[d.name,l.filter(x=>x.dept===d.id)]),['No department yet',l.filter(x=>!CONFIG.departments.some(d=>d.id===x.dept))]].filter(g=>g[1].length)}
const secOptions=(cur,billsOnly)=>{const g=secGroups(billsOnly),known=g.some(([,l])=>l.some(x=>x.id===cur));
  return g.map(([n,l])=>`<optgroup label="${esc(n)}">${l.map(x=>`<option value="${esc(x.id)}" ${cur===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')+(cur&&!known&&cur!=='other'?`<option value="${esc(cur)}" selected>${esc(divName(cur))} (no longer on the list)</option>`:'')};

// ---------- what the Routing Table says about a bill
const AUTOC=new Map();let AUTOSIG='';
const hpOf=b=>((TEXT[b.session]||{})[b.num]||[]).filter(p=>p[0]==='Highlighted provisions').map(p=>p[1].replace(/[\u0001\u0002]/g,'')).join(' ');
function autoRoute(b){
  const none={divs:[],codes:[],words:[]};if(!ME||!SECTIONS||typeof HiveAssess==='undefined')return none;
  const t=TEXTSTATE[b.session]||{},sig=SECSIG.length+'|'+(t.loaded||0);if(sig!==AUTOSIG){AUTOC.clear();AUTOSIG=sig}
  if(AUTOC.has(b.key))return AUTOC.get(b.key);
  const R=SECTIONS.routes||{},ok=d=>SECTIONS.list.some(x=>x.id===d&&x.bills),W=R.words||[];
  const c=HiveAssess.codeRoute(b,R.codes||[],ok),w=W.length?HiveAssess.wordHits(b,W,b.file?'':hpOf(b),!b.file&&W.some(r=>r.full)&&typeof fullText==='function'?fullText(b):''):[];
  const out={divs:[...new Set([...c.divs,...w.flatMap(x=>x.divs)])].filter(ok),codes:c.codes,words:w};AUTOC.set(b.key,out);return out;
}
// Set by hand or in the Hive's Inbox since this site started routing by itself (anything older gives way to the table).
const setMeta=(b,f)=>{const m=((off(b)||{}).meta||{})[f];return m&&m.at&&SECTIONS&&m.at>=SECTIONS.from?m:null};
const divsOf=b=>!ME?[]:setMeta(b,'divisions')||!SECTIONS?(off(b)||{}).divisions||[]:autoSeen(b)?autoRoute(b).divs:[];
const deptsFromDivs=l=>[...new Set(l.map(d=>(divById(d)||{}).dept).filter(Boolean))];
const deptsOf=b=>!ME?[]:setMeta(b,'departments')||!SECTIONS?(off(b)||{}).departments||[]:deptsFromDivs(divsOf(b));
const defaultAssign=b=>SECTIONS?[...new Set(divsOf(b).flatMap(d=>SECTIONS.to[d]||[]))]:[];
const assignSet=b=>{const o=off(b)||{};return !!((o.assignees||[]).length||(o.meta||{}).assignees)};
const assignOf=b=>!ME?[]:assignSet(b)?(off(b)||{}).assignees||[]:defaultAssign(b);
// An account limited to some departments, to its own bills or to a list sees automatic routing only on those.
function autoSeen(b){
  if(isAdmin()||P().scope==='all'||!P().scope)return true;const d=autoRoute(b).divs;
  if(P().scope==='departments')return deptsFromDivs(d).some(x=>(P().departments||[]).includes(x));
  if(P().scope==='assigned')return d.flatMap(x=>SECTIONS.to[x]||[]).some(isMeName);
  return (P().bills||[]).includes(b.key)}
const isMeName=a=>[ME.user,(ME.display||'').toLowerCase()].filter(Boolean).includes(String(a).toLowerCase());
// Why a bill has the divisions it has, in a line.
function routeWhy(b){
  const m=setMeta(b,'divisions');
  if(m)return `${m.src==='hive'?'Routed in the Hive':'Set'} by ${esc(m.by===ME.user?'you':pn(m.by))} · ${esc(fmtLong(new Date(m.at)))}`;
  const r=autoRoute(b);if(!r.divs.length)return b.file?'No keyword rule matches its title yet. Its Utah Code sections route it once it’s numbered.':'Nothing in the Routing Table matches this bill yet.';
  return `From the Routing Table: ${[...r.codes.slice(0,3).map(c=>`${/-/.test(c.c)?'':'Title '}${esc(c.c)}`),...r.words.slice(0,2).map(w=>`“${esc(w.hit)}”`)].join(', ')}`}
const isRouted=b=>!!(setMeta(b,'divisions')||setMeta(b,'departments'));
const autoBtn=(b,f)=>canEdit(f==='route'?'divisions':'assignees')&&(f==='route'?isRouted(b):assignSet(b)&&defaultAssign(b).length)?`<button type="button" class="linkbtn tiny" data-auto="${esc(b.key)}|${f}">${f==='route'?'Use the Routing Table':'Use the section’s people'}</button>`:'';
document.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-auto]');if(!t)return;e.preventDefault();const i=t.dataset.auto.lastIndexOf('|'),b=BYKEY[t.dataset.auto.slice(0,i)],f=t.dataset.auto.slice(i+1);if(!b)return;
  if(await saveBill(b,{auto:f}))toast(f==='route'?`${billLabel(b)}: back to the Routing Table`:`${billLabel(b)}: assigned to its sections’ people`);closeMS();route(true)});

// ---------- notes: each one signed and dated by the site
const notesOf=b=>canSee('note')?((off(b)||{}).notes||[]):[];
const noteWho=n=>`${n.by?pn(n.by):'Earlier note'}${n.at?`, ${fmtMDY(new Date(n.at))} ${fmtTime(new Date(n.at))}`:''}`;
const noteOf=b=>notesOf(b).map(n=>`${n.t} (${noteWho(n)})`).join('\n');
function notesHTML(b,{edit=true,limit=0}={}){const l=notesOf(b).slice().reverse();
  return `<div class="notes">${(limit?l.slice(0,limit):l).map(n=>`<div class="note"><div class="note-t">${esc(n.t)}</div><div class="tiny muted">${esc(noteWho(n))}${edit&&canEdit('note')&&(isAdmin()||n.by===ME.user)?` · <button type="button" class="linkbtn tiny" data-delnote="${esc(b.key)}|${esc(n.id)}">Remove</button>`:''}</div></div>`).join('')}${limit&&l.length>limit?`<div class="tiny muted">and ${l.length-limit} more</div>`:''}</div>`}
document.addEventListener('click',async e=>{const t=e.target.closest&&e.target.closest('[data-delnote]');if(!t)return;e.preventDefault();const i=t.dataset.delnote.lastIndexOf('|'),b=BYKEY[t.dataset.delnote.slice(0,i)];if(!b||!confirm('Remove this note?'))return;
  if(await saveBill(b,{delNote:t.dataset.delnote.slice(i+1)})){toast('Note removed');const d=$('noteDlg');if(d&&d.open)d.close();route(true)}});
function noteDlg(b){
  let dlg=$('noteDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='noteDlg';document.body.appendChild(dlg)}
  dlg.innerHTML=`<form method="dialog"><h2>Notes on ${esc(billLabel(b))}</h2><p class="small muted">${esc(b.title)}</p><label class="flabel" for="dlgNote">Add a note</label><textarea id="dlgNote" style="min-height:90px" maxlength="5000"></textarea><p class="tiny muted">Your name and the time are added for you.</p><div style="display:flex;gap:10px;justify-content:flex-end;margin:8px 0 12px"><button type="button" class="btn" id="dlgCancel">Close</button><button class="btn primary" id="dlgSave">Add note</button></div>${notesHTML(b)}</form>`;
  dlg.showModal();$('dlgCancel').onclick=()=>dlg.close();
  $('dlgSave').onclick=async e=>{e.preventDefault();const v=$('dlgNote').value.trim();if(!v){$('dlgNote').focus();return}if(await saveBill(b,{addNote:v})){toast('Note added');dlg.close();route(true)}};
}
