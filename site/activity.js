/* Outreach → Activity log. The log writes itself: every save in Outreach, every Draft review step, every to-do checked off and
   every division that answers from its email adds one short line (lib/activity.js). */
'use strict';
const ACT={}; // tab → {rows, sig} | undefined while loading
const ACT_SRC={site:['','On the site'],email:['email','From a division’s email'],auto:['auto','Automatic'],'outlook-mail':['outlook','From Outlook email'],'outlook-cal':['outlook','From the Outlook calendar']};
const actSig=()=>{const l=Array.isArray(OUT)?OUT:[];let m='';for(const x of l)if((x.updated_at||'')>m)m=x.updated_at;return l.length+'|'+m};
// One bill's lines, for its page, for an account without the Outreach tab.
function actBill(key){const k='b|'+key;if(ACT[k]===undefined){ACT[k]={rows:null};api('activity?bill='+encodeURIComponent(key)).then(j=>{ACT[k]={rows:j.activity||[]};route(true)}).catch(()=>{ACT[k]={rows:[]}})}return ACT[k].rows}
function actLoad(tab){
  const sig=actSig(), c=ACT[tab];
  if(!c||(c.sig!==sig&&!c.loading)){ACT[tab]={rows:c&&c.rows||null,sig,loading:true};
    api('activity?limit=300'+(tab?'&tab='+tab:'')).then(j=>{ACT[tab]={rows:j.activity||[],sig};route(true)}).catch(e=>{ACT[tab]={rows:[],sig,error:e.message}})}
  return ACT[tab]&&ACT[tab].rows;
}
const actDay=iso=>{const d=new Date(iso);const t=ymd(d);return t===todayStr?'Today':t===ymd(new Date(Date.now()-864e5))?'Yesterday':`${WD[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`};
const actTime=iso=>new Date(iso).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
function actOpen(r){const it=(OUT||[]).find(x=>x.id===r.item);return it?it:null}
function actRow(r,compact){
  const src=ACT_SRC[r.src]||ACT_SRC.site, it=actOpen(r);
  const legs=(r.legs||[]).slice(0,4).map(id=>outLegChip(id)).join(''), bills=(r.bills||[]).slice(0,3).map(outBill).join(' ');
  const title=r.title&&!r.what.includes(r.title)?`<span class="act-t">${esc(r.title.length>90?r.title.slice(0,88)+'…':r.title)}</span>`:'';
  return `<div class="act-row">${outIc(r.kind)}<div class="act-main"><div><b>${esc(pn(r.by))}</b> ${esc(r.what.charAt(0).toLowerCase()+r.what.slice(1))}${src[0]?` <span class="act-src ${src[0]}" title="${esc(src[1])}">${src[0]==='outlook'?'Outlook':src[0]==='email'?'by email':'auto'}</span>`:''}</div>
    ${title||legs||bills?`<div class="act-sub">${title}${legs?`<span class="act-legs">${legs}</span>`:''}${bills?`<span>${bills}</span>`:''}</div>`:''}</div>
    <div class="act-r"><span class="tiny muted">${compact?actDay(r.at)+' · ':''}${actTime(r.at)}</span>${it?`<button type="button" class="linkbtn tiny" data-actopen="${esc(it.id)}">Open</button>`:''}</div></div>`;
}
function actFeed(rows,{limit=60,compact=false,empty='Nothing yet. Activity shows up here by itself as people use Outreach.'}={}){
  if(!rows)return '<p class="small muted">Loading the activity log…</p>';
  if(!rows.length)return `<p class="empty">${empty}</p>`;
  if(compact)return `<div class="act">${rows.slice(0,limit).map(r=>actRow(r,true)).join('')}</div>`;
  let out='',day='';for(const r of rows.slice(0,limit)){const d=actDay(r.at);if(d!==day){out+=`<div class="act-day">${esc(d)}</div>`;day=d}out+=actRow(r)}
  return `<div class="act">${out}</div>`;
}
let ACTF='';
function actPage(){
  const rows=actLoad(''), kinds=[['','Everything'],['meet','Conversations'],['ask','Asks'],['amend','Amendments'],['review','Drafts'],['testimony','Testimony'],['todo','To-dos'],['rumor','Rumored bills'],['wish','Wish list'],['interim','Study items']];
  const f=rows?rows.filter(r=>!ACTF||r.kind===ACTF):null, wk=rows?rows.filter(r=>Date.now()-new Date(r.at)<7*864e5):[];
  return `<div class="card"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div><h2>Activity log</h2><p class="desc">Who did what in Outreach, one line each, newest first. It writes itself as people log things, check off to-dos, and send drafts out, and when divisions answer from their email.</p></div>
     ${rows?`<div class="stat3 act-stats"><div><span>This week</span><b>${wk.length}</b></div><div><span>People</span><b>${new Set(wk.map(r=>r.by)).size}</b></div><div><span>Legislators</span><b>${new Set(wk.flatMap(r=>r.legs||[])).size}</b></div></div>`:''}</div>
    <div class="ol-filt" role="group" aria-label="Show">${kinds.map(([k,l])=>`<button type="button" data-actf="${k}" class="${ACTF===k?'on':''}" aria-pressed="${ACTF===k}">${k?ic(OUT_ICON[k]):ic('list')}${l}</button>`).join('')}</div>
    ${actFeed(f,{limit:200})}</div>`;
}

document.addEventListener('click',e=>{
  const a=e.target.closest&&e.target.closest('[data-actopen]');if(a){e.preventDefault();const it=(OUT||[]).find(x=>x.id===a.dataset.actopen);if(!it)return;
    if(it.kind==='review'&&typeof revOpen==='function')revOpen(it.id);else if(it.kind==='wish'&&typeof wishOpen==='function')wishOpen(it.id);else if(it.kind==='testimony'){const b=BYKEY[outKey(it.bill)];if(b){TESTOPEN=b.key;PENDJUMP={key:b.key,tab:'hearings',id:'testimony'};location.hash=billHref(b)}}else outDialog(it.kind,it);return}
  const f=e.target.closest&&e.target.closest('[data-actf]');if(f){ACTF=f.dataset.actf;route(true)}
});
