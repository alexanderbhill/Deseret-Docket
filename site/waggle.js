/* Waggle: the lead intern's daily plan for the interns.
   The lead intern (Executive → Lead Intern, or anyone with Admin → Edit → "Runs Waggle", and every admin):
     Plan a day: picks the session day, sees every committee agenda by morning and afternoon with ⚑ flags on the
       items likely to matter to the AG's office (flags can be added or removed), chooses which meetings get an
       intern, picks interns from the dropdowns or presses Auto-rotate, sets floor time (House or Senate for each
       intern) and who covers the media availability, then sends each intern an email with their day.
     Reports: every report as it comes in, who wrote it, and what's still missing; submits the compilation to the Chief
       Deputy Attorney General, the Director of External Relations, and anyone else picked under Settings.
   Interns (Executive → Intern): see their assignments and write one report per assignment. The report starts
   filled in from the agenda, the committee's actions and votes, the transcript (with any mention of the AG's
   office) and, for a media availability, its summary and what was said about each bill. They correct it, check
   off each part and add their own notes.
   Rotation: Auto-rotate spreads interns across committees they've covered least, keeps their House and Senate
   time even, and switches chambers between morning and afternoon when it can. Earlier days come from saved plans.
   Server side: lib/waggle.js and /api/waggle/…; tables waggle_days and waggle_reports; settings key `waggle`. */
'use strict';
let BL=null, BEEDAY='', BEEPLAN=null, BEEHIST=null, BEESAVE=null, BEEREP={}, BEEREPORT=null, BEESTATE='';
const BEE_SLOTN={am:'Morning',pm:'Afternoon',floor:'Floor time',media:'Media availability',extra:'Other'};
const canWaggle=()=>!!ME&&(isAdmin()||!!(ME.perms&&ME.perms.waggle)||isInternSection(ME.section||''));
const beeLead=()=>!!ME&&(isAdmin()||!!(ME.perms&&ME.perms.waggle));
const beeChamber=c=>/^House\b/i.test(c||'')?'H':/^Senate\b/i.test(c||'')?'S':'J';
const BEE_CH={H:'House',S:'Senate',J:'Joint'};
const beeChPill=c=>`<span class="pill ${c==='H'?'ink':c==='S'?'solid':'muted'} bee-ch">${BEE_CH[c]||c}</span>`;
const beeDayLabel=day=>{const d=pd(day);return d?`${WD[d.getDay()]}, ${MONTHS_AP[d.getMonth()]} ${d.getDate()}`:day};
const beeName=u=>{const i=(BL&&BL.interns||[]).find(x=>x.username===u);return i?i.name:pn(u)};
const beeInterns=()=>(BL&&BL.interns)||[];
// A person's phone number (from their account), as a tap-to-call link, or '' when there isn't one.
const beePhoneOf=u=>{const i=beeInterns().find(x=>x.username===u);const s=typeof staffBy==='function'?staffBy(u):null;return (i&&i.phone)||(s&&s.phone)||''};
const beeTel=(u,cls='small')=>{const p=beePhoneOf(u);return p?`<a class="${cls} bee-tel" href="${esc(telLink(p))}">${ic('phone')}${esc(p)}</a>`:''};
function beeLoad(){if(BL===null&&ME){BL=undefined;api('waggle'+(BEEDAY?'?day='+BEEDAY:'')).then(j=>{BL=j;route(true)}).catch(e=>{BL={error:e.message}});}return BL||null}

// ---------- which items are flagged, and why
function beeAuto(b){
  const why=[],o=off(b)||{};
  const pri=o.priority;
  if(o.position)why.push(`Office position: ${posName(o.position)}`);
  if(pri&&pri!=='notrelevant'&&canSee('priority'))why.push(`Office priority: ${priName(pri)}`);
  const dv=(o.divisions||[]).map(divName),dp=(o.departments||[]).map(deptName);
  if(dv.length||dp.length)why.push(`Assigned to ${(dv.length?dv:dp).join(', ')}`);
  if((o.assignees||[]).length)why.push(`Tracked by ${o.assignees.map(pn).join(', ')}`);
  const cp=Object.keys(o.cpos||{}).concat(o.designations||[]);if(cp.length)why.push(`${[...new Set(cp)].map(desigName).join(', ')} position`);
  if(o.agAction)why.push(`AG action: ${o.agAction}`);
  const strong=why.length>0;
  if(pri==='notrelevant'&&!strong)return [];
  if(b.fn&&/attorney general/i.test(JSON.stringify(b.fn)))why.push('The fiscal note names the Attorney General’s Office');
  const txt=TEXT[b.session]&&TEXT[b.session][b.num];
  if(txt&&txt.some(p=>{AG_JS.lastIndex=0;return AG_JS.test(p[1])}))why.push('The bill text mentions the Attorney General');
  AG_JS.lastIndex=0;
  if((b.tx||[]).some(t=>(t.ag||[]).length))why.push('The AG’s office came up in an earlier hearing');
  return why;
}
// A meeting's items: auto flags plus the lead's own, minus the ones she turned off.
function beeItems(m,pm){
  return m.bills.slice().sort((a,c)=>a.num.localeCompare(c.num)).map(b=>{const why=beeAuto(b),manual=pm&&pm.flags.includes(b.key),removed=pm&&pm.unflags.includes(b.key);
    return {b,why:manual&&!why.length?['Flagged by hand']:why,auto:why.length>0,on:removed?false:manual||why.length>0}});
}
function beeMeetings(day){
  return meetings(UI.session).filter(m=>m.d&&ymd(m.d)===day).sort((a,c)=>a.d-c.d||a.committee.localeCompare(c.committee))
    .map(m=>({...m,chamber:beeChamber(m.committee),slot:m.d.getHours()<12?'am':'pm',time:fmtTime(m.d)}));
}
function beeDays(){const s=new Set(meetings(UI.session).filter(m=>m.d).map(m=>ymd(m.d)));return [...s].sort()}
function beeDefaultDay(){
  const t=new Date(TODAY);t.setDate(t.getDate()+1);const tm=ymd(t);const ds=beeDays();
  return ds.find(d=>d>=tm)||tm;
}

// ---------- the working plan
function beeBlank(day){return {session:UI.session,mtgs:[],floor:{on:true,time:'',when:'between',who:{}},media:{who:[],time:'',note:'',house:{who:[],time:''},senate:{who:[],time:''}},events:beeCfgEvents(),topDog:'',dayType:null,off:[],note:''}}
// The events every new day plan starts with (Waggle → Settings → Day plan events): lunch, specialty meetings, anything else.
const BEE_EV_DEFAULT=[{id:'lunch',name:'Lunch',time:'12:00 p.m.',kind:'lunch'},{id:'swap',name:'SWAP',time:'',kind:'specialty'},{id:'ulelc',name:'ULELC',time:'',kind:'specialty'}];
const beeCfgEvents=()=>((BL&&BL.cfg&&BL.cfg.events)||BEE_EV_DEFAULT).map(e=>({...e,who:[],note:''}));
const beeMedia=p=>{const m=p.media=p.media||{who:[],time:'',note:''};m.house=m.house||{who:[],time:''};m.senate=m.senate||{who:[],time:''};
  // Older plans only had who: count them on the House unless they're already somewhere.
  return m};
const beeMediaSync=p=>{const m=beeMedia(p);m.who=[...new Set([...m.who.filter(u=>m.legacy&&m.legacy.includes(u)),...m.house.who,...m.senate.who])];m.on=m.who.length>0||m.on};
// Everything an intern is on that day, for Top Dog and "already assigned" checks.
function beeStrip(p,u){p.mtgs.forEach(m=>m.who=m.who.filter(v=>v!==u));delete p.floor.who[u];const m=beeMedia(p);m.house.who=m.house.who.filter(v=>v!==u);m.senate.who=m.senate.who.filter(v=>v!==u);m.who=m.who.filter(v=>v!==u);(p.events||[]).forEach(e=>e.who=e.who.filter(v=>v!==u))}
// Meetings in the plan follow the day's agendas: new meetings appear, saved choices are kept.
function beePlanFor(day){
  const saved=BL&&BL.day&&BL.day.day===day?BL.day.plan:null;
  const p=saved?JSON.parse(JSON.stringify(saved)):beeBlank(day);
  beeMedia(p);p.media.legacy=p.media.who.filter(u=>!p.media.house.who.includes(u)&&!p.media.senate.who.includes(u)); // older plans: who, with no chamber
  if(!Array.isArray(p.events))p.events=beeCfgEvents();p.topDog=p.topDog||'';
  const byId=new Map(p.mtgs.map(m=>[m.id,m]));const out=[];
  for(const m of beeMeetings(day)){const id=String(m.id||ymd(m.d)+m.committee);const cur=byId.get(id);
    const base={id,committee:m.committee,chamber:m.chamber,slot:m.slot,date:m.date,time:m.time,place:m.place||'',url:m.url||'',items:m.bills.length};
    if(cur){out.push({...cur,...base});byId.delete(id)}
    else{const pm={...base,cover:false,who:[],flags:[],unflags:[]};pm.cover=beeItems(m,pm).some(x=>x.on);out.push(pm)}}
  for(const m of byId.values()){if(m.manual)out.push(m); // added by the lead intern (Today's meetings)
    else if(m.cover&&m.who.length)out.push({...m,gone:true})} // kept so an assignment that was sent isn't lost
  p.mtgs=out;p.session=p.session||UI.session;
  return p;
}
const beeMtg=id=>BEEPLAN.mtgs.find(m=>m.id===id);
// ---------- Today's meetings: the le.utah.gov calendar fills the day in by itself; the lead intern adds anything it's
// missing (a meeting not posted yet, a task force, a briefing) and sets how many there are. Added meetings save with the
// plan, show up in the morning or afternoon list by their time, and can be assigned like any other.
const beeMin=t=>{const m=String(t||'').match(/(\d{1,2})(?::(\d{2}))?\s*([ap])?/i);if(!m)return 9999;let h=+m[1]%12;if(m[3]&&/p/i.test(m[3]))h+=12;else if(!m[3]&&h<7)h+=12;return h*60+(+m[2]||0)};
const beeHM=t=>{const n=beeMin(t);return n===9999?'':String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
const beeFmtHM=v=>{if(!/^\d{2}:\d{2}$/.test(v||''))return '';let [h,m]=v.split(':').map(Number);const ap=h>=12?'p.m.':'a.m.';h=h%12||12;return `${h}:${String(m).padStart(2,'0')} ${ap}`};
function beeManCard(day,mtgs){
  const man=BEEPLAN.mtgs.filter(m=>m.manual);const named=man.filter(m=>m.committee).length;
  const row=m=>`<div class="bee-man"><div class="field"><label class="tiny" for="bm-n-${esc(m.id)}">Meeting or committee</label><input id="bm-n-${esc(m.id)}" data-beeman="${esc(m.id)}|committee" value="${esc(m.committee)}" maxlength="120" placeholder="e.g. Senate Judiciary"></div>
    <div class="field"><label class="tiny" for="bm-t-${esc(m.id)}">Time</label><input type="time" id="bm-t-${esc(m.id)}" data-beeman="${esc(m.id)}|time" value="${esc(beeHM(m.time))}" step="300"></div>
    <div class="field"><label class="tiny" for="bm-c-${esc(m.id)}">Chamber</label><select id="bm-c-${esc(m.id)}" data-beeman="${esc(m.id)}|chamber">${['H','S','J'].map(c=>`<option value="${c}" ${m.chamber===c?'selected':''}>${BEE_CH[c]}</option>`).join('')}</select></div>
    <div class="field"><label class="tiny" for="bm-p-${esc(m.id)}">Room</label><input id="bm-p-${esc(m.id)}" data-beeman="${esc(m.id)}|place" value="${esc(m.place)}" maxlength="120" placeholder="e.g. 210 Senate Bldg"></div>
    <div class="field"><label class="tiny" for="bm-u-${esc(m.id)}">Agenda link <span class="muted">(optional)</span></label><input id="bm-u-${esc(m.id)}" data-beeman="${esc(m.id)}|url" value="${esc(m.url)}" placeholder="https://…"></div>
    <button type="button" class="btn sm" data-beemanrm="${esc(m.id)}" aria-label="Remove this meeting">Remove</button></div>`;
  return `<div class="card"><h2>${ic('clipboard','h')}Today’s meetings</h2><p class="desc">${mtgs.length?`<b>${plural(mtgs.length,'committee meeting')}</b> came in from le.utah.gov for this day.`:'le.utah.gov doesn’t list any committee meetings for this day yet.'} ${named?`You added <b>${named}</b>, so the day has <b>${plural(mtgs.length+named,'meeting')}</b>.`:'Add any that are missing here.'} Added meetings go in the morning or afternoon list by their time.</p>
   ${man.length?man.map(row).join(''):''}
   <div class="filters" style="align-items:end"><div class="field"><label for="beeManN">How many to add</label><input type="number" id="beeManN" min="1" max="20" value="${man.length||mtgs.length?1:Math.max(1,Math.min(8,beeInterns().length||3))}" style="width:90px"></div><button type="button" class="btn primary" id="beeManAdd">+ Add ${man.length||mtgs.length?'meetings':'the day’s meetings'}</button></div></div>`;
}
const beeSrc=id=>beeMeetings(BEEDAY).find(m=>String(m.id||ymd(m.d)+m.committee)===id);
function beeFx(pm){const m=beeSrc(pm.id);if(!m)return pm.fx||[];return beeItems(m,pm).filter(x=>x.on).map(x=>({key:x.b.key,num:x.b.num,title:x.b.title,why:x.why.join('; '),sponsor:(x.b.sponsor||'').replace(/^(Rep|Sen)\.\s*/,'')}))}
function beeForSave(){const p=JSON.parse(JSON.stringify(BEEPLAN));p.mtgs=p.mtgs.map(m=>({...m,fx:beeFx(m)}));return p}
function beeDirty(){BEESTATE='Saving…';clearTimeout(BEESAVE);BEESAVE=setTimeout(beeSaveNow,900);const s=$('beeState');if(s)s.textContent=BEESTATE}
async function beeSaveNow(){clearTimeout(BEESAVE);BEESAVE=null;if(!BEEPLAN||!BEEDAY)return;
  try{const j=await api('waggle/plan',{day:BEEDAY,plan:beeForSave(),base:BL.day&&BL.day.at||''});BL.day=j.day;BEESTATE='Saved '+fmtTime(new Date());}catch(e){BEESTATE='Couldn’t save: '+e.message;if(/swap or hand-off/.test(e.message)){toast(e.message);BL.day=undefined;BEEPLAN=null;BEESWDAY={};route(true)}}
  const s=$('beeState');if(s)s.textContent=BEESTATE}

// ---------- rotation
// Tallies from earlier days: committees each intern has covered, House/Senate time, and the last few days' committees.
function beeTally(hist,plan,upto){
  const T={};const t=u=>T[u]||(T[u]={comm:{},recent:{},H:0,S:0,fH:0,fS:0,n:0,media:0,ev:{},lastFloor:''});
  (hist||[]).slice().reverse().forEach((d,i,all)=>{const recent=all.length-i<=3;
    for(const m of d.mtgs)for(const u of m.who){const x=t(u);x.comm[m.committee]=(x.comm[m.committee]||0)+1;if(recent)x.recent[m.committee]=1;if(m.chamber!=='J')x[m.chamber]++;x.n++}
    for(const [u,c] of Object.entries(d.floor||{})){const x=t(u);x[c]++;x['f'+c]++;x.lastFloor=c}
    for(const u of d.media||[])t(u).media++;
    for(const e of d.events||[])for(const u of e.who){const x=t(u);x.ev[e.id]=(x.ev[e.id]||0)+1}});
  if(plan){for(const m of plan.mtgs)if(m.cover&&(!upto||upto(m)))for(const u of m.who){const x=t(u);x.comm[m.committee]=(x.comm[m.committee]||0)+1;if(m.chamber!=='J')x[m.chamber]++;x.n++}}
  return {T,t};
}
function beeRotate(){
  const P=BEEPLAN, avail=beeInterns().map(i=>i.username).filter(u=>!P.off.includes(u)&&u!==P.topDog);
  const REQ=beeReqMap(BEEDAY);
  if(!avail.length){toast('No interns are registered yet. An admin can add accounts in Executive → Intern.');return}
  for(const m of P.mtgs)if(!m.gone)m.who=[];
  const {T,t}=beeTally(BEEHIST);avail.forEach(t);
  const amCh={};
  const flaggedN=pm=>{const m=beeSrc(pm.id);return m?beeItems(m,pm).filter(x=>x.on).length:0};
  for(const slot of ['am','pm']){
    let ms=P.mtgs.filter(m=>m.cover&&!m.gone&&m.slot===slot).sort((a,c)=>flaggedN(c)-flaggedN(a));
    const free=new Set(avail);
    // Requests count when they don't throw off the balance: the intern hasn't covered this committee more than the
    // least-covered intern available, and isn't ahead on that chamber.
    const minComm=m=>Math.min(...avail.map(u=>T[u].comm[m.committee]||0));
    const cost=(u,m)=>{const x=T[u];let c=6*(x.comm[m.committee]||0)+(x.recent[m.committee]?3:0)+0.4*x.n;
      if((REQ[u]||[]).includes(m.id)&&(x.comm[m.committee]||0)<=minComm(m)&&(m.chamber==='J'||x[m.chamber]<=x[m.chamber==='H'?'S':'H']+1))c-=8;
      if(m.chamber==='H')c+=2*Math.max(0,x.H-x.S)-0.5*Math.max(0,x.S-x.H);
      if(m.chamber==='S')c+=2*Math.max(0,x.S-x.H)-0.5*Math.max(0,x.H-x.S);
      if(slot==='pm'&&amCh[u]&&m.chamber!=='J')c+=amCh[u]===m.chamber?3:-1;
      return c};
    const take=(u,m)=>{m.who.push(u);free.delete(u);const x=T[u];x.comm[m.committee]=(x.comm[m.committee]||0)+1;if(m.chamber!=='J'){x[m.chamber]++;if(slot==='am')amCh[u]=m.chamber}x.n++};
    // One intern per meeting first (busiest agendas first), then any extra interns double up on the busiest meetings.
    for(let round=0;round<3&&free.size;round++){
      const open=ms.filter(m=>m.who.length===round);if(!open.length)break;
      if(round>0&&!$('beeDouble')?.checked)break;
      while(free.size&&open.some(m=>m.who.length===round)){
        let best=null;for(const m of open)if(m.who.length===round)for(const u of free){const c=cost(u,m)-flaggedN(m)*0.2;if(!best||c<best.c-1e-9||(Math.abs(c-best.c)<1e-9&&beeName(u)<beeName(best.u)))best={u,m,c}}
        if(!best)break;take(best.u,best.m);
      }
    }
  }
  // Floor time: each intern to the chamber they've had less of; both chambers covered when there are two or more.
  if(P.floor.on){P.floor.who={};
    for(const u of avail){const x=T[u];P.floor.who[u]=x.fH<x.fS?'H':x.fS<x.fH?'S':x.H<x.S?'H':x.S<x.H?'S':(x.lastFloor==='H'?'S':x.lastFloor==='S'?'H':(amCh[u]==='H'?'S':'H'));x[P.floor.who[u]]++;x['f'+P.floor.who[u]]++}
    const vals=Object.values(P.floor.who);
    if(avail.length>1&&new Set(vals).size===1){const c=vals[0],o=c==='H'?'S':'H';const u=avail.slice().sort((a,b)=>(T[b][c]-T[b][o])-(T[a][c]-T[a][o]))[0];P.floor.who[u]=o}
  }
  // Media availability: whoever has covered it least, if one is being covered.
  const M=beeMedia(P);
  for(const [c,x] of [['H',M.house],['S',M.senate]])if(x.on||x.who.length){const pick=avail.filter(u=>!(c==='S'&&M.house.who.includes(u))).sort((a,b)=>T[a].media-T[b].media||T[a].n-T[b].n||beeName(a).localeCompare(beeName(b)))[0];if(pick){x.who=[pick];T[pick].media++}}
  M.legacy=[];beeMediaSync(P);
  // Specialty meetings and other events with someone on them: whoever has had that event least.
  for(const e of P.events||[])if(e.kind!=='lunch'&&e.who.length){const n=e.who.length;e.who=avail.slice().sort((a,b)=>((T[a].ev||{})[e.id]||0)-((T[b].ev||{})[e.id]||0)||T[a].n-T[b].n).slice(0,n);e.who.forEach(u=>{const x=T[u];x.ev=x.ev||{};x.ev[e.id]=(x.ev[e.id]||0)+1})}
  beeDirty();route(true);toast('Rotated. Change any dropdown to adjust.');
}

// ---------- page
const BEE_TABS=()=>{const g=typeof isInternMe==='function'&&(isInternMe()||isAdmin())?[['guide','Intern guide']]:[];return beeLead()?[...g,['plan','Plan a day'],['reports','Reports'],['mine','My assignments'],['media','Media availabilities'],['phones','Phone list'],['settings','Settings']]:[...g,['mine','My assignments'],['media','Media availabilities'],['phones','Phone list']]};
// Every Waggle tab has an icon, like the rest of the site.
const BEE_TABIC={guide:'book',plan:'calendar',reports:'file',mine:'user',media:'mic',phones:'phone',settings:'gear'};
function pageWaggle(sub){
  if(!canWaggle())return shell('',`<div class="card"><h2>Waggle</h2><p class="desc">Waggle is for interns. Ask an admin to set your section to Executive → Intern.</p></div>`);
  const B=beeLoad();
  if(!B)return shell('waggle','<div class="card"><p>Loading…</p></div>');
  if(B.error)return shell('waggle',`<div class="card"><h2>Waggle</h2><p class="desc">${esc(B.error)}</p></div>`);
  const m=String(sub||'').match(/^(plan|reports|report|mine|settings|media|guide|phones)(?:-(\d{4}-\d{2}-\d{2}))?(?:-([a-z]+))?$/);
  let view=m?m[1]:(beeLead()?'plan':'mine');const day=m&&m[2]||'';
  if(!beeLead()&&['plan','reports','settings'].includes(view))view='mine';
  const tab=view==='report'?'mine':view;
  const head=`<div class="card bee-head"><div class="bee-top"><div><h2 class="bee-title"><img src="brand/waggle.svg" alt="" width="40" height="40" class="waggle-logo">Waggle</h2><p class="desc">${beeLead()?`Plan where interns go each day and compile their reports for ${typeof whoIs==='function'?whoIs('ex-cdag')+' and '+whoIs('ex-der'):'the Chief Deputy Attorney General and the Director of External Relations'}.`:'Your committee, floor, and media assignments, and the reports you write after each one.'} What’s a waggle? <a href="https://www.youtube.com/watch?v=_lqNlE3ywQs" target="_blank" rel="noopener" style="white-space:nowrap">Watch the video ${ic('external')}</a></p></div></div>
   <p style="margin:6px 0 0">${walkBtn('waggle')}</p>
   ${view==='guide'||typeof igBanner!=='function'?'':igBanner()}
   <nav class="out-nav" aria-label="Waggle">${BEE_TABS().map(([k,l])=>`<a href="#waggle-${k}" class="${tab===k?'on':''}" ${tab===k?'aria-current="page"':''}>${ic(BEE_TABIC[k]||'list')}${l}</a>`).join('')}</nav></div>`;
  let body='';
  if(view==='plan')body=beePlanPage(day);
  else if(view==='reports')body=beeReportsPage(day);
  else if(view==='report')body=beeReportPage(day,m[3]);
  else if(view==='settings')body=beeSettingsPage();
  else if(view==='phones')body=beePhonesPage();
  else if(view==='guide')body=typeof beeGuidePage==='function'?beeGuidePage():'';
  else if(view==='media')body=`<div class="card">${typeof mavHTML==='function'?mavHTML():''}</div>`;
  else body=beeMinePage();
  return shell('waggle',head+body);
}

// ---------- Plan a day
function beePlanPage(day){
  if(!day){location.replace('#waggle-plan-'+beeDefaultDay());return '<div class="card"><p>Loading…</p></div>'}
  if(BEEDAY!==day){BEEDAY=day;BEEPLAN=null;BEEHIST=null;BL.day=undefined}
  if(BL.day===undefined||BL.day==='loading'){if(BL.day===undefined){BL.day='loading';api('waggle?day='+day).then(j=>{BL={...BL,...j,day:j.day||null};BEEPLAN=null;route(true)}).catch(e=>{BL.day=null;toast(e.message);route(true)})}return '<div class="card"><p>Loading the day…</p></div>'}
  if(BEEHIST===null){BEEHIST=[];api('waggle/history?day='+day).then(j=>{BEEHIST=j.days||[];route(true)}).catch(()=>{})}
  if(!BEEPLAN)BEEPLAN=beePlanFor(day);
  beeReqLoad(day);
  const P=BEEPLAN, ints=beeInterns(), avail=ints.filter(i=>!P.off.includes(i.username));
  const days=beeDays(), up=days.filter(d=>d>=todayStr).slice(0,8);
  const sent=(BL.day&&BL.day.sent)||{};const sentN=Object.keys(sent).length;
  const mtgs=beeMeetings(day);
  const picker=`<div class="card"><div class="bee-daybar"><div class="field"><label for="beeDayIn">Day</label><input type="date" id="beeDayIn" value="${esc(day)}"></div>
    <div class="bee-chips">${up.length?up.map(d=>`<a href="#waggle-plan-${d}" class="chip ${d===day?'on':''}">${esc(beeDayLabel(d))}</a>`).join(''):`<span class="small muted">No committee meetings are on the ${esc(sessName(UI.session))} calendar after today.${days.length?' To practice, pick a past day:':''}</span>${days.length?`<select id="beeDayPick" aria-label="Past meeting days"><option value="">Pick a day…</option>${days.slice().reverse().map(d=>`<option value="${d}" ${d===day?'selected':''}>${esc(beeDayLabel(d))}, ${d.slice(0,4)}</option>`).join('')}</select>`:''}`}</div></div>
   <div class="bee-status"><span><b>${esc(beeDayLabel(day))}</b> · ${plural(mtgs.length,'committee meeting')} · ${P.mtgs.filter(m=>m.cover).length} covered</span>
    <span class="small muted" id="beeState">${esc(BEESTATE||(BL.day?`Saved by ${pn(BL.day.by)} ${fmtAP(new Date(BL.day.at))}`:'Not saved yet'))}</span>
    ${sentN?`<span class="pill pass">${ic('check')}Sent to ${plural(sentN,'intern')}</span>`:''}</div>
   <div class="bee-actions"><button class="btn primary" id="beeRotate">${ic('repeat')}Auto-rotate</button><label class="check sm"><input type="checkbox" id="beeDouble" checked><span>Double up when there are more interns than meetings</span></label>
    <span style="flex:1"></span><button class="btn" id="beeSave">Save</button><button class="btn primary" id="beeSend">${ic('mail')}${sentN?'Send again':'Send assignments'}</button></div>
   ${ints.length?`<div class="bee-ints"><span class="flabel">Interns in today</span>${ints.map(i=>`<label class="chip ${P.off.includes(i.username)?'':'on'}"><input type="checkbox" data-beein="${esc(i.username)}" ${P.off.includes(i.username)?'':'checked'}> ${esc(i.name)}${i.lead?' <span class="tiny">(lead)</span>':''}${i.email?'':` <span class="tiny" title="No email on this account, so the assignment email can’t go out">${ic('alert')}no email</span>`}${i.phone?'':` <span class="tiny" title="No phone number on this account. Add one on Waggle → Phone list (admins) or Your account → Your profile.">${ic('alert')}no phone</span>`}</label>`).join('')}</div>`
     :`<p class="small rev-banner">${ic('user')} No interns are registered yet. Accounts with the section <b>Executive → Intern</b> show up here.</p>`}</div>`;
  const slot=s=>{const list=P.mtgs.filter(m=>m.slot===s&&(!m.manual||m.committee)).sort((a,c)=>beeMin(a.time)-beeMin(c.time));
    return `<div class="card"><h2>${s==='am'?ic('sun','h')+'Morning committees':ic('sunset','h')+'Afternoon committees'}</h2>${list.length?`<p class="desc">Check <b>Send an intern</b> on the meetings worth covering (meetings with a flag start out checked). Click a flag to add or remove it.</p>${list.map(m=>beeMtgCard(m,avail)).join('')}`:'<p class="empty">No committee meetings.</p>'}</div>`};
  const fl=P.floor;
  // Interns always go to floor time, so there's no switch for it.
  fl.on=true;
  const floor=`<div class="card"><h2>${ic('capitol','h')}Floor time</h2><div class="bee-floorbar">
    <div class="field"><label for="beeFloorT">Time</label><input id="beeFloorT" value="${esc(fl.time)}" placeholder="11:00 a.m." style="width:120px"></div>
    <div class="field"><label for="beeFloorW">When</label><select id="beeFloorW">${[['before','Before the committees'],['between','Between morning and afternoon'],['after','After the committees']].map(([v,l])=>`<option value="${v}" ${fl.when===v?'selected':''}>${l}</option>`).join('')}</select></div></div>
    ${fl.on?`<div class="bee-floor">${avail.map(i=>`<div class="bee-frow"><span>${esc(i.name)}</span><span class="seg">${['H','S',''].map(c=>`<label><input type="radio" name="bf-${esc(i.username)}" data-beefl="${esc(i.username)}" value="${c}" ${(fl.who[i.username]||'')===c?'checked':''}>${c?BEE_CH[c]:'None'}</label>`).join('')}</span></div>`).join('')||'<p class="small muted">No interns in today.</p>'}</div>`:''}</div>`;
  const note=`<div class="card"><h2>Note to the interns</h2><textarea id="beeNote" placeholder="Optional: shows at the top of everyone’s email (dress code, a hearing to watch closely, where to meet…)">${esc(P.note)}</textarea></div>`;
  return picker+beeManCard(day,mtgs)+beeDayOnHill(day)+beeTopDogCard(ints)+beeWhoTable(avail,sent)+slot('am')+floor+beeLunchCard(avail)+slot('pm')+beeEventsCard(avail)+note+beeSwapsLead(day)+beeFairness(ints,avail);
}
// Day on the Hill: that day's events in the Rotunda (from site/config.json → sessions → dayOnTheHill, updated each
// year). Events listed in several rooms count when one is the Rotunda; weekly events are left out. Hidden on days with none.
function beeHillEvents(day){
  const l=(((CONFIG.sessions||{})[UI.session]||{}).dayOnTheHill)||[];
  return l.filter(e=>e&&e.date===day&&!e.weekly&&/\brotunda\b/i.test(e.location||''));
}
function beeDayOnHill(day){
  const l=beeHillEvents(day);if(!l.length)return '';
  return `<div class="card bee-hill"><h2>${ic('capitol','h')}Day on the Hill</h2><p class="desc">${l.length===1?'An event':`${l.length} events`} in the Rotunda today. Expect crowds and noise on the way to committee rooms and the floor.</p>
   <ul class="bee-hill-l">${l.map(e=>`<li><b>${esc(e.event)}</b><span class="small muted">${esc(e.time||'')}${e.location?` · ${esc(e.location)}`:''}</span></li>`).join('')}</ul></div>`;
}
function beeMtgCard(m,avail){
  const src=beeSrc(m.id);const items=src?beeItems(src,m):[];const nf=items.filter(x=>x.on).length;
  const sel=(u,i)=>`<select data-beewho="${esc(m.id)}" data-i="${i}" aria-label="Intern for ${esc(m.committee)}"><option value="">— nobody —</option>${avail.map(x=>`<option value="${esc(x.username)}" ${u===x.username?'selected':''}>${esc(x.name)}${beeBusy(x.username,m)?' (already assigned)':''}</option>`).join('')}${u&&!avail.some(x=>x.username===u)?`<option value="${esc(u)}" selected>${esc(beeName(u))}</option>`:''}</select>`;
  return `<div class="bee-mtg ${m.cover?'on':''}"><div class="bee-mh"><label class="check"><input type="checkbox" data-beecov="${esc(m.id)}" ${m.cover?'checked':''}><span>Send an intern</span></label>
     <div class="bee-mt"><b>${esc(m.time)} · ${esc(m.committee)}</b> ${beeChPill(m.chamber)} ${nf?`<span class="pill warn">${ic('flag')}${nf}</span>`:''}${m.gone?' <span class="pill muted">No longer on the calendar</span>':''}
      <div class="small muted">${m.place?ic('pin')+esc(m.place)+' · ':''}${plural(m.items||items.length,'item')} on the agenda${m.url?` · <a href="${esc(m.url)}" target="_blank" rel="noopener">Agenda</a>`:''}</div>
      ${(()=>{const rq=beeReqFor(BEEDAY,m.id);return rq.length?`<div class="small bee-reqd">${ic('hand')}Requested by ${rq.map(r=>`<b>${esc(beeName(r.username))}</b>${r.note?` <span class="muted">(“${esc(r.note)}”)</span>`:''}`).join(', ')}</div>`:''})()}</div>
     ${m.cover?`<div class="bee-who">${(m.who.length?m.who:['']).map(sel).join('')}${m.who.length?`<button type="button" class="linkbtn tiny" data-beeadd="${esc(m.id)}">+ another</button>`:''}</div>`:''}</div>
    ${items.length?`<details class="bee-ag" ${m.cover?'open':''}><summary class="small">Agenda items${nf?` (${nf} flagged)`:''}</summary><div class="bee-items">${items.map(x=>`<div class="bee-it ${x.on?'flag':''}"><button type="button" class="bee-flag" data-beeflag="${esc(m.id)}|${esc(x.b.key)}" aria-pressed="${x.on}" title="${x.on?'Remove the flag':'Flag this for the office'}">${ic('flag')}</button>
      <div><a class="billnum" href="${billHref(x.b)}">${esc(billLabel(x.b))}</a> <span class="serif">${esc(x.b.title)}</span> <span class="tiny muted">${esc((x.b.sponsor||'').replace(/^(Rep|Sen)\.\s*/,''))}</span>${x.why.length?`<div class="tiny bee-why">${esc(x.why.join(' · '))}${x.on?'':' (flag removed)'}</div>`:''}</div></div>`).join('')}</div></details>`:''}</div>`;
}
const beeBusy=(u,m)=>BEEPLAN.mtgs.some(o=>o!==m&&o.cover&&o.slot===m.slot&&o.who.includes(u))||BEEPLAN.topDog===u;
function beeWhoTable(avail,sent){
  if(!avail.length)return '';
  const P=BEEPLAN;
  const cell=(u,s)=>P.mtgs.filter(m=>m.cover&&m.slot===s&&m.who.includes(u)).map(m=>`${esc(m.committee.replace(/ Committee$/,''))} ${beeChPill(m.chamber)}`).join('<br>')||'<span class="muted">—</span>';
  return `<div class="card"><h2>Who goes where</h2><div class="tablewrap" style="border:0"><table class="compact bee-who-t"><thead><tr><th>Intern</th><th>Morning</th><th>Floor</th><th>Afternoon</th><th>Media</th><th>Other</th><th>Email</th></tr></thead><tbody>
   ${avail.map(i=>{const M=beeMedia(P);const mc=[M.house.who.includes(i.username)?'H':'',M.senate.who.includes(i.username)?'S':''].filter(Boolean);return `<tr><td><b>${esc(i.name)}</b>${beeDog(i.username)}${i.phone?`<div>${beeTel(i.username,'tiny')}</div>`:''}</td><td>${cell(i.username,'am')}</td><td>${P.floor.on&&P.floor.who[i.username]?beeChPill(P.floor.who[i.username]):'<span class="muted">—</span>'}</td><td>${cell(i.username,'pm')}</td><td>${mc.length?mc.map(c=>ic('mic')+beeChPill(c)).join(' '):M.who.includes(i.username)?ic('mic'):''}</td><td class="small">${(P.events||[]).filter(e=>e.kind!=='lunch'&&e.who.includes(i.username)).map(e=>esc(e.name)).join(', ')}</td>
    <td class="small">${sent[i.username]?`${ic('check')}Sent ${fmtAP(new Date(sent[i.username]))} <button type="button" class="linkbtn tiny" data-beeone="${esc(i.username)}">Resend</button>`:`<button type="button" class="linkbtn tiny" data-beeone="${esc(i.username)}">Send just this one</button>`}</td></tr>`}).join('')}</tbody></table></div></div>`;
}
// Only the lead intern and accounts that run Waggle see this (the server gives the history to nobody else either).
function beeFairness(ints,avail){
  if(!beeLead())return '';
  if(!ints.length||!BEEHIST)return '';
  const P=BEEPLAN;const {T,t}=beeTally(BEEHIST,P);ints.forEach(i=>t(i.username));
  for(const [u,c] of Object.entries(P.floor.on?P.floor.who:{}))if(T[u]){T[u][c]++;T[u]['f'+c]++}
  const M=beeMedia(P);for(const u of M.who)if(T[u])T[u].media++;
  for(const e of P.events||[])for(const u of e.who)if(T[u])T[u].ev[e.id]=(T[u].ev[e.id]||0)+1;
  // Who's due: for each committee on today's plan, whoever available has covered it least.
  const due=P.mtgs.filter(m=>m.cover&&!m.gone).map(m=>{const l=(avail||[]).map(i=>i.username);if(!l.length)return null;const lo=Math.min(...l.map(u=>T[u].comm[m.committee]||0));
    return `<li><b>${esc(m.committee.replace(/ Committee$/,''))}</b>: ${l.filter(u=>(T[u].comm[m.committee]||0)===lo).map(u=>esc(beeName(u))).join(', ')} <span class="tiny muted">(${lo===0?'never covered it':`covered it ${plural(lo,'time')}`})</span></li>`}).filter(Boolean);
  const fl=ints.map(i=>T[i.username].fH+T[i.username].fS),floLo=Math.min(...fl);
  const comms=[...new Set(ints.flatMap(i=>Object.keys(T[i.username].comm)))].sort();
  const evs=[...new Set([...(P.events||[]).filter(e=>e.kind!=='lunch').map(e=>e.id),...ints.flatMap(i=>Object.keys(T[i.username].ev))])].filter(id=>id!=='lunch');
  const evName=id=>((P.events||[]).find(e=>e.id===id)||((BL.cfg&&BL.cfg.events)||[]).find(e=>e.id===id)||{name:id}).name;
  return `<div class="card"><details open><summary><b>Fairness: who’s had what</b> <span class="small muted">· what each intern actually covered on saved days (after hand changes, swaps and hand-offs), plus this plan</span></summary>
   <div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Intern</th><th>House floor</th><th>Senate floor</th><th>House (all)</th><th>Senate (all)</th><th>Committee meetings</th><th>Different committees</th><th>Media</th>${evs.map(id=>`<th>${esc(evName(id))}</th>`).join('')}</tr></thead><tbody>
   ${ints.map(i=>{const x=T[i.username];const d=Math.abs(x.H-x.S);const fd=x.fH+x.fS===floLo&&fl.some(v=>v>floLo);return `<tr><td>${esc(i.name)}${P.topDog===i.username?` <span class="pill solid" title="Top Dog for the Day">${ic('star')}Top Dog</span>`:''}</td><td>${x.fH}</td><td>${x.fS}${fd?' <span class="pill pass" title="Fewest floor times so far">due</span>':''}</td><td>${x.H}</td><td>${x.S}${d>1?` <span class="pill warn" title="House and Senate time are ${d} apart">±${d}</span>`:''}</td><td>${x.n}</td><td>${Object.keys(x.comm).length}</td><td>${x.media}</td>${evs.map(id=>`<td>${x.ev[id]||0}</td>`).join('')}</tr>`}).join('')}</tbody></table></div>
   ${due.length?`<h3 style="margin-top:14px">Who’s due for today’s committees</h3><ul class="small">${due.join('')}</ul>`:''}
   ${comms.length?`<details><summary class="small">Each committee, intern by intern</summary><div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Committee</th>${ints.map(i=>`<th>${esc(i.name.split(' ')[0])}</th>`).join('')}</tr></thead><tbody>${comms.map(c=>{const v=ints.map(i=>T[i.username].comm[c]||0),lo=Math.min(...v),hi=Math.max(...v);return `<tr><td>${esc(c.replace(/ Committee$/,''))}</td>${v.map(n=>`<td${hi>lo&&n===lo?' class="bee-due"':''}>${n}</td>`).join('')}</tr>`}).join('')}</tbody></table></div><p class="tiny muted">Shaded: fewest for that committee.</p></details>`:''}
   <p class="tiny muted">Auto-rotate evens these out: it favors committees an intern hasn’t covered, the chamber and floor time they’ve had less of, and requests that don’t throw the balance off. Any hand change, swap or hand-off is counted once the plan is saved, so the next rotation balances it back.</p></details></div>`;
}

// ---------- Phone list: everyone with an account, with their phone numbers. Admins can add or fix any number here.
function beePhonesPage(){
  const all=(typeof OFFSTAFF==='function'?OFFSTAFF():[]).map(s=>({...s,phone:beePhoneOf(s.u)||s.phone}));
  const grp=[['Leadership',x=>isLeadershipSection(x.section)],['Interns',x=>isInternSection(x.section)],['Everyone else',()=>true]];
  const used=new Set();const adm=isAdmin();
  const row=s=>`<tr><td>${staffChip(s)}${s.section==='ex-lead-intern'?' <span class="pill muted">Lead intern</span>':''}</td><td class="small muted">${esc(s.title||sectionName(s.section)||'')}</td>
    <td>${adm?`<form class="bee-phform" data-phu="${esc(s.u)}"><label class="sr" for="ph-${esc(s.u)}">Phone for ${esc(s.name)}</label><input id="ph-${esc(s.u)}" type="tel" value="${esc(s.phone||'')}" placeholder="Add a number"><button class="btn sm">Save</button></form>`:s.phone?`<a href="${esc(telLink(s.phone))}">${esc(s.phone)}</a>`:'<span class="muted small">Not added yet</span>'}</td>
    <td class="small">${s.email?`<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`:''}</td>
    <td>${s.phone||s.email?`<button type="button" class="btn sm" data-vcf="${esc(s.u)}" title="Download a contact card your phone or Outlook can open">${ic('user')}Add to contacts</button>`:''}</td></tr>`;
  const body=grp.map(([t,f])=>{const l=all.filter(x=>!used.has(x.u)&&f(x)).sort((a,b)=>(b.section==='ex-lead-intern')-(a.section==='ex-lead-intern')||a.name.localeCompare(b.name));l.forEach(x=>used.add(x.u));
    return l.length?`<tbody><tr class="bee-phgrp"><th colspan="5">${esc(t)}</th></tr>${l.map(row).join('')}</tbody>`:''}).join('');
  return `<div class="card"><h2>${ic('phone','h')}Phone list</h2><p class="desc">Everyone with an account. ${adm?'As an admin you can add or fix anyone’s number here; people':'People'} add their own under Your account → Your profile. <b>Add to contacts</b> saves one person to your phone or Outlook; <b>Add everyone</b> saves the whole list at once.</p>
   ${all.some(x=>x.phone||x.email)?`<p><button type="button" class="btn" data-vcf="*">${ic('download')}Add everyone to contacts</button></p>`:''}${body?`<div class="tablewrap" style="border:0"><table class="compact bee-phones"><colgroup><col class="c-n"><col class="c-t"><col class="c-p"><col class="c-e"><col class="c-a"></colgroup><thead><tr><th>Name</th><th>Title</th><th>Phone</th><th>Email</th><th></th></tr></thead>${body}</table></div>`:'<p class="empty">No accounts yet.</p>'}</div>`;
}
// Contact cards (vCard 3.0): one person, or everyone on the Phone list. Phones and Outlook open .vcf files directly.
function beeVcard(list){
  const v=x=>String(x||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1');
  return list.filter(s=>s.phone||s.email).map(s=>{const parts=String(s.name||'').trim().split(/\s+/);const last=parts.length>1?parts.pop():'';
    return ['BEGIN:VCARD','VERSION:3.0',`N:${v(last)};${v(parts.join(' '))};;;`,`FN:${v(s.name)}`,'ORG:Utah Attorney General’s Office',...(s.title||s.section?[`TITLE:${v(s.title||sectionName(s.section))}`]:[]),...(s.phone?[`TEL;TYPE=CELL:${v(s.phone)}`]:[]),...(s.email?[`EMAIL;TYPE=WORK:${v(s.email)}`]:[]),'END:VCARD'].join('\r\n')}).join('\r\n');
}
function beeVcfDownload(who){
  const all=(typeof OFFSTAFF==='function'?OFFSTAFF():[]).map(s=>({...s,phone:beePhoneOf(s.u)||s.phone}));
  const list=who==='*'?all:all.filter(s=>s.u===who);if(!list.length)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([beeVcard(list)],{type:'text/vcard'}));
  a.download=who==='*'?'Deseret Docket contacts.vcf':`${String(list[0].name||'contact').replace(/[^A-Za-z0-9 ._-]/g,'')}.vcf`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}

// ---------- My assignments (interns, and the lead if she's going too)
let BEEMINEAT=0;
// Interns without a phone number on their account get asked for one at the top of My assignments.
function beeAskPhone(){return ME&&!ME.phone&&isInternSection(ME.section||'')?`<div class="card bee-askph"><h2>${ic('phone')}Add your phone number</h2><p class="desc">The lead intern and office staff use the Phone list to reach you during the session.</p>
  <form id="beeMyPh" class="bee-phform"><label class="sr" for="beeMyPhIn">Your phone number</label><input id="beeMyPhIn" type="tel" autocomplete="tel" placeholder="(801) 555-0123" required><button class="btn primary">Save</button></form></div>`:''}
function beeMinePage(){return beeAskPhone()+beeReqCard()+beeSwapsMine()+beeMineBody()}
function beeMineBody(){
  if(Date.now()-BEEMINEAT>60000){BEEMINEAT=Date.now();api('waggle').then(j=>{const ch=JSON.stringify(j.mine)!==JSON.stringify(BL.mine);BL.mine=j.mine;if(ch){BEEREP={};route(true)}}).catch(()=>{})}
  const mine=(BL.mine||[]).slice().sort((a,b)=>a.day<b.day?1:-1);
  if(!mine.length)return `<div class="card"><h2>My assignments</h2><p class="empty">Nothing yet. When the lead intern sends tomorrow’s assignments, they show up here and in your email.</p></div>`;
  const up=mine.filter(d=>d.day>=todayStr).reverse(), past=mine.filter(d=>d.day<todayStr);
  for(const d of mine)if(!BEEREP[d.day]){BEEREP[d.day]={loading:1};api('waggle/reports?day='+d.day).then(j=>{BEEREP[d.day]=j;route(true)}).catch(()=>{BEEREP[d.day]={reports:[]}})}
  const dayCard=d=>{const reps=(BEEREP[d.day]&&BEEREP[d.day].reports)||[];
    return `<div class="card"><h2>${d.day===todayStr?'Today · ':''}${esc(beeDayLabel(d.day))}</h2>${d.note?`<p class="small rev-banner" style="white-space:pre-wrap">${esc(d.note)}</p>`:''}
     ${d.sched.map(x=>{const r=reps.find(r=>r.slot===x.slot);
       return `<div class="bee-mtg on bee-${x.kind}"><div class="bee-mh"><div class="bee-mt"><b>${esc(x.time||'')}${x.time?' · ':''}${esc(x.committee)}</b> ${x.chamber?beeChPill(x.chamber):''}
         <div class="small muted">${x.place?ic('pin')+esc(x.place):''}${x.url?` · <a href="${esc(x.url)}" target="_blank" rel="noopener">Agenda</a>`:''}${x.partners&&x.partners.length?` · with ${x.partners.map(u=>esc(beeName(u))+(beePhoneOf(u)?` (${beeTel(u,'')})`:'')).join(', ')}`:''}</div>
         ${x.note?`<div class="small">${esc(x.note)}</div>`:''}</div>
         <div class="bee-mbtns">${x.noReport?'':`<a class="btn ${r&&r.status==='submitted'?'':'primary'}" href="#waggle-report-${d.day}-${x.slot}">${r?r.status==='submitted'?`${ic('check')}Report sent · edit`:'Finish report':'Write report'}</a>`}${x.ref&&d.day>=todayStr?`<button type="button" class="btn sm" data-beeswap="${esc(d.day)}|${esc(JSON.stringify(x.ref))}|${esc(x.committee)}">${ic('repeat')}Swap or hand off</button>`:''}</div></div>
        ${(x.fx||[]).length?`<div class="bee-items">${x.fx.map(f=>{const b=BYKEY[f.key];return `<div class="bee-it flag"><span class="bee-flag" aria-hidden="true">${ic('flag')}</span><div>${b?`<a class="billnum" href="${billHref(b)}">${esc(billLabel(b))}</a>`:esc(shortNum(f.num))} <span class="serif">${esc(f.title)}</span>${f.why?`<div class="tiny bee-why">${esc(f.why)}</div>`:''}</div></div>`}).join('')}</div>`:''}</div>`}).join('')}</div>`};
  return (up.length?up.map(dayCard).join(''):'<div class="card"><p class="empty">No upcoming assignments.</p></div>')+(past.length?`<h3 class="learn-sec">Earlier</h3>${past.map(dayCard).join('')}`:'');
}

// ---------- the report: filled in from the agenda, the actions, the transcript and the media availability
function beeSchedItem(day,slot){const d=(BL.mine||[]).find(x=>x.day===day);return d?d.sched.find(x=>x.slot===slot):null}
const beeCut=(s,n=260)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n).replace(/\s+\S*$/,'')+'…':s};
async function beeTxLines(b,t){try{const c=await loadTx(b.session,b.txc);return ((c[b.num]||{})[t.key])||[]}catch{return []}}
async function beeAutofill(day,x){
  if(x.kind==='media')return beeMediaAutofill(day,x);
  const items=[];let over='';
  if(x.kind==='committee'){
    const src=meetings(UI.session).find(m=>m.d&&ymd(m.d)===day&&m.committee===x.committee);
    const bills=src?src.bills.slice().sort((a,c)=>a.num.localeCompare(c.num)):[];
    const flagged=new Set((x.fx||[]).map(f=>f.key));const outs=[];
    for(const b of bills){const parts=[];
      if(b.description)parts.push(`What it does: ${b.description}`);
      parts.push(`Sponsor: ${(b.sponsor||'').replace(/^(Rep|Sen)\.\s*/,'')}.`);
      const acts=b.hist.filter(h=>(h[0]||'').slice(0,10)===day&&/^(House|Senate) Comm\b/i.test(h[1]||''));
      if(acts.length){parts.push(`Committee action: ${acts.map(h=>h[1]+(h[3]?` (${h[3]})`:'')).join('; ')}.`);outs.push(`${shortNum(b.num)}: ${acts[acts.length-1][1].replace(/^(House|Senate) Comm - /,'')}${acts[acts.length-1][3]?' '+acts[acts.length-1][3]:''}`)}
      const t=(b.tx||[]).find(t=>t.kind==='committee'&&(t.date||'').slice(0,10)===day&&t.label===x.committee);
      if(t){const n=(t.notes||[]).map(z=>z[2]).filter(Boolean);if(n.length)parts.push(`From the minutes: ${n.join(' ')}`);
        if((t.ag||[]).length)parts.push(`The AG’s office came up: “${beeCut(t.ag[0][1],220)}” (${clock(t.ag[0][0])} in the video).`);
        else{const lines=await beeTxLines(b,t);const ag=lines.find(l=>{AG_JS.lastIndex=0;return AG_JS.test(l[1])});AG_JS.lastIndex=0;if(ag)parts.push(`The AG’s office came up: “${beeCut(ag[1],220)}” (${clock(ag[0])}).`)}
        if(t.video)parts.push(`Video from ${clock(t.t0)}: ${vAt(t,t.t0)}`)}
      else parts.push('Transcript not posted yet. It usually appears after the evening data update; press “Refresh from the agenda and transcript” then.');
      items.push({key:b.key,num:b.num,title:b.title,flag:flagged.has(b.key),auto:parts.join('\n'),ok:false,note:''});
    }
    over=`${x.committee} met ${beeDayLabel(day)} at ${x.time}${x.place?' in '+x.place:''}. ${plural(bills.length,'item')} on the agenda${flagged.size?`, ${flagged.size} flagged for the office`:''}.${outs.length?' Outcomes: '+outs.join('; ')+'.':''}`;
  } else if(x.kind==='floor'){
    const ch=x.chamber==='H'?'House':'Senate';
    const bills=(BILLS[UI.session]||[]).filter(b=>b.hist.some(h=>(h[0]||'').slice(0,10)===day&&(h[1]||'').startsWith(ch+'/')&&/reading|passed|fail|circled|concur|amend|substitut|motion/i.test(h[1]||'')));
    for(const b of bills){const acts=b.hist.filter(h=>(h[0]||'').slice(0,10)===day&&(h[1]||'').startsWith(ch+'/'));const parts=[`Floor action: ${acts.map(h=>h[1].replace(ch+'/ ','')+(h[3]?` (${h[3]})`:'')).join('; ')}.`];
      if(b.description)parts.push(`What it does: ${b.description}`);
      const t=(b.tx||[]).find(t=>t.kind==='floor'&&(t.date||'').slice(0,10)===day&&(t.label||'').startsWith(ch));
      if(t){if((t.ag||[]).length)parts.push(`The AG’s office came up: “${beeCut(t.ag[0][1],220)}”.`);if(t.video)parts.push(`Video from ${clock(t.t0)}: ${vAt(t,t.t0)}`)}
      items.push({key:b.key,num:b.num,title:b.title,flag:beeAuto(b).length>0,auto:parts.join('\n'),ok:false,note:''})}
    items.sort((a,c)=>(c.flag-a.flag)||a.num.localeCompare(c.num));
    over=`${ch} floor time, ${beeDayLabel(day)}. ${bills.length?`${plural(bills.length,'bill')} came up on the floor${items.filter(i=>i.flag).length?`, ${items.filter(i=>i.flag).length} the office is tracking`:''}.`:'No floor actions are in the data yet; they appear with the next data update.'}`;
  }
  items.sort((a,c)=>(c.flag-a.flag));
  return {overview:over,items};
}
// What legislators said about each bill at a media availability: the transcript lines that name the bill.
// Indexed once per load of the media availabilities, so bill tables stay fast.
const MAV_RE=/\b(H\.?\s?J\.?\s?R|S\.?\s?J\.?\s?R|H\.?\s?C\.?\s?R|S\.?\s?C\.?\s?R|H\.?\s?B|S\.?\s?B|H\.?\s?R|S\.?\s?R|(?:House|Senate)\s+(?:Joint\s+|Concurrent\s+)?(?:Bill|Resolution))\.?\s*(?:No\.?\s*|number\s+)?(\d{1,4})\b/gi;
const mavPrefix=p=>{p=p.replace(/[\s.]/g,'').toUpperCase();if(/^[A-Z]{2,3}$/.test(p))return p;
  return (p.startsWith('HOUSE')?'H':'S')+(p.includes('JOINT')?'J':p.includes('CONCURRENT')?'C':'')+(p.endsWith('BILL')?'B':'R')};
const mavNum=(pre,n)=>pre+String(n).padStart(4,'0');
let MAVIDX={src:null,m:{}};
function mavIndex(){
  const V=typeof loadMAV==='function'?loadMAV():null;if(!V||!V.items)return {};
  if(MAVIDX.src===V)return MAVIDX.m;const m={};
  for(const x of V.items){const yr=x.date?String(x.date).slice(0,4):'';const seen={};
    const add=(num,hit)=>{const k=yr+'/'+num;const e=seen[k]||(seen[k]={x,hits:[]});if(!m[k])m[k]=[];if(!m[k].includes(e))m[k].push(e);if(hit&&e.hits.length<3)e.hits.push(hit)};
    const tr=x.transcript||[];
    for(let i=0;i<tr.length;i++){MAV_RE.lastIndex=0;let r;const got=new Set();while((r=MAV_RE.exec(tr[i][1]||''))){const num=mavNum(mavPrefix(r[1]),r[2]);if(got.has(num))continue;got.add(num);
      const t=tr[i][0];const q=(x.quotes||[]).filter(q=>Math.abs((q.t||0)-t)<=60).sort((a,c)=>Math.abs(a.t-t)-Math.abs(c.t-t))[0];
      add(num,{t,who:q&&q.who&&q.who!=='Unclear'?q.who:'',text:beeCut(tr[i][1]+' '+((tr[i+1]||[])[1]||''),240)})}}
    for(const n of (x.bills||[])){const r=String(n).replace(/[\s.]/g,'').toUpperCase().match(/^([A-Z]+)(\d+)$/);if(r)add(mavNum(r[1],r[2]),null)}}
  MAVIDX={src:V,m};return m;
}
function mavMentions(b){if(!b||b.file)return [];return mavIndex()[b.session.slice(0,4)+'/'+b.num]||[]}
async function beeMediaAutofill(day){
  const V=typeof loadMAV==='function'?loadMAV():null;
  const list=(V&&V.items||[]).filter(x=>x.date&&ymd(new Date(x.date))===day);
  if(!list.length)return {overview:`No media availability for ${beeDayLabel(day)} has been analyzed yet. Recordings are picked up from Facebook about every 30 minutes on session weekdays, or an admin can paste the link on the Media availabilities page. Press “Refresh” once it’s there.`,items:[],mref:''};
  const items=[];
  for(const x of list){
    for(const n of (x.bills||[])){const num=String(n).replace(/[\s.]/g,'').toUpperCase().replace(/^([A-Z]+)(\d+)$/,(m,a,d)=>a+d.padStart(4,'0'));const b=BYKEY[`${UI.session}/${num}`];
      const mm=(mavIndex()[day.slice(0,4)+'/'+num]||[]).find(z=>z.x===x);
      items.push({key:b?b.key:'',num,title:b?b.title:String(n),flag:b?beeAuto(b).length>0:false,auto:[(mm&&mm.hits.length?mm.hits.map(h=>`${clock(h.t)}${h.who?' '+h.who:''}: “${h.text}”`).join('\n'):'Named in the summary; no transcript line found.'),`Watch: ${x.url}`].join('\n'),ok:false,note:''})}}
  const over=list.map(x=>`${x.label}${x.mins?` (${x.mins} min)`:''}: ${x.summary||''}${(x.topics||[]).length?`\nTopics: ${x.topics.join(', ')}`:''}${(x.quotes||[]).length?`\nNotable: ${x.quotes.slice(0,4).map(q=>`${q.who&&q.who!=='Unclear'?q.who+': ':''}“${beeCut(q.text,140)}”`).join(' ')}`:''}`).join('\n\n');
  return {overview:over,items:items.sort((a,c)=>c.flag-a.flag),mref:list[0].url};
}
function beeReportPage(day,slot){
  const x=beeSchedItem(day,slot);
  if(!x)return `<div class="card"><h2>Report</h2><p class="empty">That assignment isn’t in your list. <a href="#waggle-mine">Back to your assignments</a></p></div>`;
  if(x.kind==='media'&&typeof loadMAV==='function'&&!loadMAV())return '<div class="card"><p>Loading the media availabilities…</p></div>';
  const key=day+'|'+slot;
  if(!BEEREP[day]||BEEREP[day].loading){if(!BEEREP[day]){BEEREP[day]={loading:1};api('waggle/reports?day='+day).then(j=>{BEEREP[day]=j;route(true)}).catch(()=>{BEEREP[day]={reports:[]};route(true)})}return '<div class="card"><p>Loading…</p></div>'}
  if(!BEEREPORT||BEEREPORT.key!==key){
    const saved=(BEEREP[day].reports||[]).find(r=>r.slot===slot);
    if(saved){BEEREPORT={key,day,slot,status:saved.status,data:saved.data,at:saved.updated_at}}
    else{BEEREPORT={key,day,slot,status:'new',data:null,loading:1};
      beeAutofill(day,x).then(a=>{BEEREPORT.data={kind:x.kind,ref:{committee:x.committee,chamber:x.chamber||'',time:x.time||'',place:x.place||'',url:x.url||a.mref||'',mtg:x.id||''},overview:a.overview,overviewOk:false,items:a.items,notes:'',follow:''};BEEREPORT.loading=0;route(true)})}
  }
  const R=BEEREPORT;if(R.loading||!R.data)return '<div class="card"><p>Filling in your report from the agenda and transcript…</p></div>';
  const d=R.data;const left=d.items.filter(i=>!i.ok).length+(d.overview&&!d.overviewOk?1:0);
  return `<div class="card"><p class="small"><a href="#waggle-mine">← My assignments</a></p><h2>${esc(d.ref.committee)} <span class="small muted">· ${esc(beeDayLabel(day))}</span></h2>
    <p class="small muted">${esc([d.ref.time,d.ref.place].filter(Boolean).join(' · '))}${d.ref.url?` · <a href="${esc(d.ref.url)}" target="_blank" rel="noopener">${d.kind==='media'?'Watch':'Agenda'}</a>`:''} · ${R.status==='submitted'?`<span class="pill pass">${ic('check')}Submitted to the lead intern</span>`:R.status==='draft'?'Draft saved':'Not saved yet'}</p>
    <p class="desc">This is filled in from ${d.kind==='media'?'the media availability’s summary and transcript':'the agenda, the committee’s actions, and the transcript'}. Fix anything that’s wrong, check off each part, and add what only you saw: tone, testimony, side conversations, anything the office should know.</p>
    <div class="bee-actions"><button class="btn" id="beeRefill">${ic('repeat')}Refresh from the ${d.kind==='media'?'media availability':'agenda and transcript'}</button></div></div>
   ${d.overview?`<div class="card"><div class="bee-sec ${d.overviewOk?'ok':''}" style="border-top:0;padding-top:0"><div class="bee-sech"><h3>Overview</h3><label class="check"><input type="checkbox" data-beeok="ov" ${d.overviewOk?'checked':''}><span>Checked</span></label></div><textarea data-beef="overview" rows="${Math.min(12,3+Math.ceil(d.overview.length/110))}">${esc(d.overview)}</textarea></div></div>`:''}
   ${d.items.length?`<div class="card"><h3>${d.kind==='media'?'Bills that came up':d.kind==='floor'?'Bills on the floor':'Agenda items'}</h3>${d.items.map((it,i)=>{const b=it.key&&BYKEY[it.key];return `<div class="bee-sec ${it.ok?'ok':''} ${it.flag?'flag':''}"><div class="bee-sech"><div>${it.flag?`<span class="bee-flag on" aria-label="Flagged">${ic('flag')}</span> `:''}${b?`<a class="billnum" href="${billHref(b)}">${esc(billLabel(b))}</a>`:`<b>${esc(shortNum(it.num))}</b>`} <span class="serif">${esc(it.title)}</span></div><label class="check"><input type="checkbox" data-beeok="${i}" ${it.ok?'checked':''}><span>Checked</span></label></div>
      <textarea data-beef="auto" data-i="${i}" rows="${Math.min(10,2+Math.ceil(it.auto.length/110))}">${esc(it.auto)}</textarea>
      <textarea data-beef="note" data-i="${i}" rows="2" placeholder="Your notes on ${esc(shortNum(it.num)||'this')} (optional)">${esc(it.note)}</textarea></div>`}).join('')}</div>`:''}
   <div class="card"><div class="field"><label for="beeNotes">Your notes${d.kind==='committee'?' on the meeting':d.kind==='floor'?' on floor time':''}</label><textarea id="beeNotes" data-beef="notes" rows="4" placeholder="Who testified, how the committee leaned, questions members asked, anything said about the AG’s office…">${esc(d.notes)}</textarea></div>
    <div class="field"><label for="beeFollow">Anything the office should follow up on?</label><textarea id="beeFollow" data-beef="follow" rows="2" placeholder="Optional">${esc(d.follow)}</textarea></div>
    <div class="bee-actions"><button class="btn" id="beeRepSave">Save draft</button><button class="btn primary" id="beeRepSend" ${left?'aria-disabled="true"':''}>${ic('mail')}${R.status==='submitted'?'Submit the update':'Submit report'}</button>${left?`<span class="small muted">${plural(left,'part')} left to check</span>`:''}</div></div>`;
}
async function beeRepSave(submit,quiet){const R=BEEREPORT;if(!R||!R.data)return;R.dirty=0;
  try{const j=await api('waggle/report',{day:R.day,slot:R.slot,title:R.data.ref.committee,data:R.data,status:submit?'submitted':'draft'});R.status=j.report.status;
    const L=BEEREP[R.day]&&BEEREP[R.day].reports;if(L){const i=L.findIndex(r=>r.slot===R.slot);if(i>=0)L[i]=j.report;else L.push(j.report)}
    if(!quiet){toast(submit?'Submitted to the lead intern':'Draft saved');route(true)}}catch(e){toast(e.message)}}

// ---------- Reports (the lead intern)
function beeReportsPage(day){
  if(!day){location.replace('#waggle-reports-'+(BEEDAY&&BEEDAY<=todayStr?BEEDAY:todayStr));return '<div class="card"><p>Loading…</p></div>'}
  if(!BEEREP[day]||BEEREP[day].loading){if(!BEEREP[day]){BEEREP[day]={loading:1};api('waggle/reports?day='+day).then(j=>{BEEREP[day]=j;route(true)}).catch(e=>{BEEREP[day]={reports:[],error:e.message};route(true)})}return '<div class="card"><p>Loading…</p></div>'}
  const R=BEEREP[day];
  if(R.plan===undefined){R.plan=null;api('waggle?day='+day).then(j=>{R.plan=j.day?j.day.plan:false;if(j.cfg)BL.cfg=j.cfg;route(true)}).catch(()=>{R.plan=false})}
  const reps=R.reports||[],names=R.names||{},plan=R.plan||null;
  const who=u=>names[u]||beeName(u);
  const exp=[];if(plan){for(const i of beeInterns()){for(const m of plan.mtgs)if(m.cover&&m.who.includes(i.username))exp.push({u:i.username,slot:m.slot,t:m.committee});
    if(plan.floor.on&&plan.floor.who[i.username])exp.push({u:i.username,slot:'floor',t:BEE_CH[plan.floor.who[i.username]]+' floor time'});if((plan.media.who||[]).includes(i.username))exp.push({u:i.username,slot:'media',t:'Media availability'})}}
  const sub=reps.filter(r=>r.status==='submitted');const cfg=BL.cfg||{};const dl=R.delivered||{};
  const status=exp.length?`<div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Intern</th><th>Assignment</th><th>Report</th></tr></thead><tbody>${exp.map(e=>{const r=reps.find(r=>r.username===e.u&&r.slot===e.slot);return `<tr><td>${esc(who(e.u))}${beePhoneOf(e.u)?`<div>${beeTel(e.u,'tiny')}</div>`:''}</td><td>${e.slot==='media'?'Media availability':`${esc(BEE_SLOTN[e.slot])}: ${esc(e.t)}`}</td><td>${r?r.status==='submitted'?`<span class="pill pass">${ic('check')}In ${fmtAP(new Date(r.submitted_at))}</span>`:'<span class="pill muted">Draft</span>':'<span class="muted">Not started</span>'}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="small muted">No plan was sent for this day, so there’s no list of expected reports. Any report an intern sends in still shows below.</p>';
  const one=r=>{const d=r.data;return `<div class="bee-rep"><div class="bee-reph"><div><b>${esc(d.ref.committee||r.title)}</b> ${d.ref.chamber&&BEE_CH[d.ref.chamber]?beeChPill(d.ref.chamber):''}<div class="small muted">By <b>${esc(who(r.username))}</b> · ${r.status==='submitted'?'sent in '+fmtAP(new Date(r.submitted_at)):'draft, not sent in yet'}${d.ref.url?` · <a href="${esc(d.ref.url)}" target="_blank" rel="noopener">${d.kind==='media'?'Watch':'Agenda'}</a>`:''}</div></div></div>
    ${d.overview?`<p class="bee-pre">${esc(d.overview)}</p>`:''}
    ${d.items.length?`<div class="bee-items">${d.items.map(it=>{const b=it.key&&BYKEY[it.key];return `<div class="bee-it ${it.flag?'flag':''}">${it.flag?`<span class="bee-flag on" aria-hidden="true">${ic('flag')}</span>`:'<span class="bee-flag" aria-hidden="true"></span>'}<div>${b?`<a class="billnum" href="${billHref(b)}">${esc(billLabel(b))}</a>`:`<b>${esc(shortNum(it.num))}</b>`} <span class="serif">${esc(it.title)}</span><div class="small bee-pre">${esc(it.auto)}</div>${it.note?`<div class="small bee-inote"><b>${esc(who(r.username).split(' ')[0])}:</b> ${esc(it.note)}</div>`:''}</div></div>`}).join('')}</div>`:''}
    ${d.notes?`<p class="small"><b>Notes:</b> ${esc(d.notes)}</p>`:''}${d.follow?`<p class="small" style="color:var(--red)"><b>Follow up:</b> ${esc(d.follow)}</p>`:''}</div>`};
  const order={am:0,floor:1,pm:2,media:3,extra:4};
  return `<div class="card"><div class="bee-daybar"><div class="field"><label for="beeRepDay">Day</label><input type="date" id="beeRepDay" value="${esc(day)}"></div><button class="btn" id="beeRepRefresh">${ic('repeat')}Refresh</button><span class="small muted">${plural(sub.length,'report')} in${reps.length>sub.length?`, ${reps.length-sub.length} still drafts`:''}. Checks for new ones every minute while this page is open.</span></div>${status}</div>
   <div class="card"><h2>Submit report</h2>${dl.at?`<p class="small"><span class="pill pass">${ic('check')}Submitted</span> ${fmtAP(new Date(dl.at))} by ${esc(pn(dl.by))} to ${esc((dl.to||[]).join(', '))} (${plural(dl.count||0,'report')})</p>`:''}
    ${(cfg.recipients||[]).length?`<span class="flabel">Goes to</span><div class="daypick">${cfg.recipients.map(r=>`<label><input type="checkbox" data-beeto="${esc(r.email)}" checked>${staffBy(r.username)?staffChip(staffBy(r.username)):esc(r.name||r.email)}</label>`).join('')}</div><p class="tiny muted">Change who’s on this list under <a href="#waggle-settings">Settings</a>.</p>`:`<p class="small rev-banner">Nobody to send it to yet. The Chief Deputy Attorney General and the Director of External Relations are on the list by default once their accounts have those sections and an email; pick or uncheck people under <a href="#waggle-settings">Settings</a>.</p>`}
    <div class="field"><label for="beeDelNote">Note at the top (optional)</label><textarea id="beeDelNote" rows="2" placeholder="Anything you want to call out"></textarea></div>
    <div class="bee-actions"><button class="btn" id="beePreview">Preview the email</button><button class="btn primary" id="beeDeliver" ${sub.length?'':'disabled'}>${ic('mail')}Submit report</button><span class="small muted">${plural(sub.length,'intern report')} in the compilation</span></div><div id="beePrevBox"></div></div>
   <div class="card"><h2>The reports</h2>${reps.length?reps.slice().sort((a,b)=>order[a.slot]-order[b.slot]).map(one).join(''):'<p class="empty">No reports yet. They appear here as interns send them in.</p>'}</div>`;
}

// ---------- Settings
function beeSettingsPage(){
  const c=BL.cfg||{};const accts=c.accounts||[];const to=new Set(c.to||[]);const skip=new Set(c.skip||[]);
  const lbl=a=>`${esc(a.name)}${a.section?` <span class="tiny muted">${esc(sectionName(a.section))}</span>`:''}`;
  const isLead=a=>typeof isLeadershipSection==='function'&&isLeadershipSection(a.section);
  const on=a=>isLead(a)?!skip.has(a.username):to.has(a.username);
  return `<div class="card"><h2>Who gets the compiled reports</h2><p class="desc">The lead intern submits each day’s reports to these people from the Reports page. Whoever is listed as Chief Deputy Attorney General and Director of External Relations is on the list by default; uncheck them if they shouldn’t get it, and pick anyone else with an account.</p>
   <details class="ms" id="beeTo"><summary><span id="beeToSum">${esc(accts.filter(on).map(a=>a.name).join(', ')||'Pick people…')}</span></summary>
    <div class="ms-list">${accts.length?accts.map(a=>`<label class="check"><input type="checkbox" data-beetou="${esc(a.username)}" data-lead="${isLead(a)?1:''}" ${on(a)?'checked':''}><span>${lbl(a)}${isLead(a)?' <span class="pill muted">Default</span>':''}</span></label>`).join(''):'<p class="small muted">No accounts with an email address yet.</p>'}</div></details>
   <p class="tiny muted">Only accounts with an email address are listed. People set their email under Your account → Your profile.</p></div>
   ${beeEvSettings(c)}
   <div class="card"><h2>Where interns watch floor time</h2><p class="desc">Floor times change every day, so each day’s plan has its own.</p><div class="grid2" style="gap:12px"><div class="field"><label for="beeCfH">Where interns watch the House</label><input id="beeCfH" value="${esc((c.rooms||{}).H||'')}"></div><div class="field"><label for="beeCfS">Where interns watch the Senate</label><input id="beeCfS" value="${esc((c.rooms||{}).S||'')}"></div></div>
    <p><button class="btn primary" id="beeCfSave">Save settings</button></p></div>${isAdmin()&&typeof adminInternsHTML==='function'?adminInternsHTML():''}`;
}

// ---------- events
function beeBind(){
  if(!location.hash.startsWith('#waggle'))return;
  app.querySelectorAll('[data-vcf]').forEach(b=>b.onclick=()=>beeVcfDownload(b.dataset.vcf));
  const go=d=>{if(/^\d{4}-\d{2}-\d{2}$/.test(d))location.hash='#waggle-plan-'+d};
  on('beeDayIn','onchange',e=>go(e.target.value));on('beeDayPick','onchange',e=>go(e.target.value));
  on('beeRotate','onclick',()=>{const n=BEEPLAN.mtgs.filter(m=>m.cover&&m.who.length&&!m.gone).length;if(n&&!confirm('Auto-rotate replaces the interns you’ve picked for this day. Go ahead?'))return;beeRotate()});
  on('beeSave','onclick',()=>beeSaveNow().then(()=>toast(BEESTATE)));
  const send=async only=>{await beeSaveNow();
    const ints=beeInterns().filter(i=>!only||i.username===only);const p=BEEPLAN;const has=u=>p.mtgs.some(m=>m.cover&&m.who.includes(u))||(p.floor.on&&p.floor.who[u])||beeMedia(p).who.includes(u)||(p.events||[]).some(e=>e.who.includes(u))||p.topDog===u;
    const go2=ints.filter(i=>has(i.username));if(!go2.length){toast('Nobody has an assignment yet.');return}
    const unc=p.mtgs.filter(m=>m.cover&&!m.who.length&&!m.gone);
    if(!confirm(`Email ${go2.map(i=>i.name).join(', ')} their assignments for ${beeDayLabel(BEEDAY)}?${unc.length?`\n\n${plural(unc.length,'covered meeting')} still ha${unc.length===1?'s':'ve'} nobody: ${unc.map(m=>m.committee).join(', ')}.`:''}`))return;
    try{const j=await api('waggle/send',{day:BEEDAY,plan:beeForSave(),only:only?[only]:null});BL.day=j.day;BEEMINEAT=0;const bad=j.results.filter(r=>r.error&&!/^Resend/.test(r.error));
      toast(`Sent to ${plural(j.results.filter(r=>!r.error||/^Resend/.test(r.error)).length,'intern')}${bad.length?`. Not sent: ${bad.map(r=>r.name+' ('+r.error+')').join(', ')}`:''}`);route(true)}catch(e){toast(e.message)}};
  on('beeSend','onclick',()=>send(null));
  app.querySelectorAll('[data-beeone]').forEach(b=>b.onclick=()=>send(b.dataset.beeone));
  app.querySelectorAll('[data-beein]').forEach(x=>x.onchange=()=>{const u=x.dataset.beein;BEEPLAN.off=x.checked?BEEPLAN.off.filter(v=>v!==u):[...BEEPLAN.off,u];if(!x.checked){BEEPLAN.mtgs.forEach(m=>m.who=m.who.filter(v=>v!==u));delete BEEPLAN.floor.who[u];BEEPLAN.media.who=BEEPLAN.media.who.filter(v=>v!==u);beeStrip(BEEPLAN,u);if(BEEPLAN.topDog===u)BEEPLAN.topDog=''}beeDirty();x.blur();route(true)});
  app.querySelectorAll('[data-beecov]').forEach(x=>x.onchange=()=>{const m=beeMtg(x.dataset.beecov);m.cover=x.checked;if(!m.cover)m.who=[];beeDirty();x.blur();route(true)});
  app.querySelectorAll('[data-beewho]').forEach(x=>x.onchange=()=>{const m=beeMtg(x.dataset.beewho);const i=+x.dataset.i;const w=m.who.slice();if(x.value)w[i]=x.value;else w.splice(i,1);m.who=[...new Set(w.filter(Boolean))];
    if(x.value)for(const o of BEEPLAN.mtgs)if(o!==m&&o.slot===m.slot&&o.who.includes(x.value)){o.who=o.who.filter(v=>v!==x.value);toast(`${beeName(x.value)} moved from ${o.committee}`)}
    beeDirty();x.blur();route(true)});
  app.querySelectorAll('[data-beeadd]').forEach(b=>b.onclick=()=>{const m=beeMtg(b.dataset.beeadd);const u=beeInterns().find(i=>!BEEPLAN.off.includes(i.username)&&!m.who.includes(i.username)&&!beeBusy(i.username,m));if(!u){toast('Everyone in today already has a meeting at that time.');return}m.who.push(u.username);beeDirty();route(true)});
  app.querySelectorAll('[data-beeflag]').forEach(b=>b.onclick=()=>{const [id,key]=b.dataset.beeflag.split('|');const m=beeMtg(id);const on=b.getAttribute('aria-pressed')==='true';const src=beeSrc(id);const bill=src&&src.bills.find(x=>x.key===key);const auto=bill&&beeAuto(bill).length>0;
    m.flags=m.flags.filter(k=>k!==key);m.unflags=m.unflags.filter(k=>k!==key);if(on){if(auto)m.unflags.push(key)}else if(!auto)m.flags.push(key);beeDirty();route(true)});
  on('beeFloorT','onchange',e=>{BEEPLAN.floor.time=e.target.value.trim();beeDirty()});
  on('beeFloorW','onchange',e=>{BEEPLAN.floor.when=e.target.value;beeDirty()});
  app.querySelectorAll('[data-beefl]').forEach(x=>x.onchange=()=>{if(x.value)BEEPLAN.floor.who[x.dataset.beefl]=x.value;else delete BEEPLAN.floor.who[x.dataset.beefl];beeDirty();x.blur();route(true)});
  on('beeMediaN','onchange',e=>{BEEPLAN.media.note=e.target.value.trim();beeDirty()});
  // media availabilities under lunch
  const mch=c=>c==='H'?beeMedia(BEEPLAN).house:beeMedia(BEEPLAN).senate;
  app.querySelectorAll('[data-beemon]').forEach(x=>x.onchange=()=>{const m=mch(x.dataset.beemon);m.on=x.checked;if(!x.checked)m.who=[];beeMediaSync(BEEPLAN);beeDirty();route(true)});
  app.querySelectorAll('[data-beemt]').forEach(x=>x.onchange=()=>{mch(x.dataset.beemt).time=x.value.trim();beeDirty()});
  app.querySelectorAll('[data-beemw]').forEach(x=>x.onchange=()=>{const [c,u]=x.dataset.beemw.split('|');const m=mch(c);m.who=x.checked?[...new Set([...m.who,u])]:m.who.filter(v=>v!==u);beeMediaSync(BEEPLAN);beeDirty();route(true)});
  on('beeMLegacy','onclick',()=>{BEEPLAN.media.legacy=[];beeMediaSync(BEEPLAN);beeDirty();route(true)});
  // events (lunch, specialty meetings, the lead intern's own)
  const ev=id=>(BEEPLAN.events||[]).find(e=>e.id===id);
  app.querySelectorAll('[data-beeevt]').forEach(x=>x.onchange=()=>{const e=ev(x.dataset.beeevt);if(e){e.time=x.value.trim();beeDirty()}});
  app.querySelectorAll('[data-beeevn]').forEach(x=>x.onchange=()=>{const e=ev(x.dataset.beeevn);if(e&&x.value.trim()){e.name=x.value.trim();beeDirty()}});
  app.querySelectorAll('[data-beeevnote]').forEach(x=>x.onchange=()=>{const e=ev(x.dataset.beeevnote);if(e){e.note=x.value.trim();beeDirty()}});
  app.querySelectorAll('[data-beeevw]').forEach(x=>x.onchange=()=>{const [id,u]=x.dataset.beeevw.split('|');const e=ev(id);if(!e)return;e.who=x.checked?[...new Set([...e.who,u])]:e.who.filter(v=>v!==u);beeDirty();route(true)});
  app.querySelectorAll('[data-beeevx]').forEach(b=>b.onclick=()=>{const e=ev(b.dataset.beeevx);if(!e)return;if(e.who.length&&!confirm(`Remove ${e.name} from this day? ${e.who.map(beeName).join(', ')} will come off it.`))return;BEEPLAN.events=BEEPLAN.events.filter(x=>x!==e);beeDirty();route(true)});
  on('beeEvAdd','onchange',e=>{const v=e.target.value;if(!v)return;let n;
    if(v==='__new'){const name=(prompt('Name of the event for this day:')||'').trim();if(!name){e.target.value='';return}let id=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)||'event';while(ev(id))id+='-2';n={id,name,time:'',kind:'custom',who:[],note:''}}
    else{const c=((BL.cfg&&BL.cfg.events)||BEE_EV_DEFAULT).find(x=>x.id===v);if(!c)return;n={...c,who:[],note:''}}
    BEEPLAN.events=[...(BEEPLAN.events||[]),n];beeDirty();route(true)});
  // Top Dog
  on('beeTopDog','onchange',e=>{const u=e.target.value;BEEPLAN.topDog=u;if(u){beeStrip(BEEPLAN,u);toast(`${beeName(u)} is Top Dog and came off every other assignment today. Add them back anywhere by hand.`)}beeDirty();route(true)});
  // day types
  app.querySelectorAll('[data-beedt]').forEach(b=>b.onclick=()=>{const ms=beeMeetings(BEEDAY);const sg=beeSuggest(ms);beeApplyType(b.dataset.beedt,sg.why,ms)});
  on('beeDtPick','onchange',e=>{if(!e.target.value)return;const ms=beeMeetings(BEEDAY);beeApplyType(e.target.value,e.target.value===beeSuggest(ms).type?beeSuggest(ms).why:'Picked by the lead intern',ms)});
  on('beeDtScratch','onclick',()=>{if(!confirm('Start this day from scratch? Every assignment on it is cleared; the meetings stay listed.'))return;beeApplyType('',' ',beeMeetings(BEEDAY),true)});
  on('beeDtAck','onclick',()=>{if(BEEPLAN.dayType){BEEPLAN.dayType.sig=beeSig(beeMeetings(BEEDAY));beeDirty();route(true)}});
  // committee requests (interns) and swaps
  app.querySelectorAll('[data-beereq]').forEach(x=>x.onchange=()=>x.closest('label').classList.toggle('on',x.checked));
  on('beeReqSave','onclick',async e=>{const day=e.target.dataset.day;const mtgs=[...app.querySelectorAll('[data-beereq]')].filter(x=>x.checked).map(x=>x.dataset.beereq);
    try{await api('waggle/request',{day,mtgs,note:($('beeReqNote')||{}).value||''});delete BEEREQ[day];toast(mtgs.length?'Request sent to the lead intern':'Request withdrawn');route(true)}catch(err){toast(err.message)}});
  app.querySelectorAll('[data-beeswap]').forEach(b=>b.onclick=()=>{const v=b.dataset.beeswap;const i=v.indexOf('|'),j=v.lastIndexOf('|');beeSwapDlg(v.slice(0,i),JSON.parse(v.slice(i+1,j)),v.slice(j+1))});
  on('beeNote','onchange',e=>{BEEPLAN.note=e.target.value;beeDirty()});
  on('beeManAdd','onclick',()=>{const n=Math.max(1,Math.min(20,parseInt(($('beeManN')||{}).value,10)||1));
    for(let i=0;i<n;i++)BEEPLAN.mtgs.push({id:'man-'+Date.now().toString(36)+i,manual:true,committee:'',chamber:'J',slot:'am',date:BEEDAY,time:'',place:'',url:'',items:0,cover:false,who:[],flags:[],unflags:[]});
    route(true);const f=app.querySelector('[data-beeman$="|committee"][value=""]');if(f)f.focus()});
  app.querySelectorAll('[data-beeman]').forEach(x=>x.onchange=()=>{const [id,k]=x.dataset.beeman.split('|');const m=beeMtg(id);if(!m)return;const was=m.committee;
    if(k==='time'){m.time=beeFmtHM(x.value);m.slot=beeMin(m.time)<12*60?'am':'pm'}
    else if(k==='url'){const v=x.value.trim();if(v&&!/^https:\/\//.test(v)){toast('Agenda links start with https://');return}m.url=v}
    else m[k]=x.value.trim();
    if(k==='committee'){if(m.committee&&!was)m.cover=true;if(m.chamber==='J'){const c=beeChamber(m.committee);if(c!=='J')m.chamber=c}}
    beeDirty();route(true)});
  app.querySelectorAll('[data-beemanrm]').forEach(b=>b.onclick=()=>{const m=beeMtg(b.dataset.beemanrm);if(!m)return;if(m.who.length&&!confirm(`Remove ${m.committee||'this meeting'}? ${m.who.length===1?'Its intern':'Its interns'} will lose the assignment.`))return;BEEPLAN.mtgs=BEEPLAN.mtgs.filter(x=>x!==m);beeDirty();route(true)});
  // report editor
  if(BEEREPORT&&BEEREPORT.data){const d=BEEREPORT.data;
    app.querySelectorAll('[data-beeok]').forEach(x=>x.onchange=()=>{if(x.dataset.beeok==='ov')d.overviewOk=x.checked;else d.items[+x.dataset.beeok].ok=x.checked;x.closest('.bee-sec')&&x.closest('.bee-sec').classList.toggle('ok',x.checked);
      const left=d.items.filter(i=>!i.ok).length+(d.overview&&!d.overviewOk?1:0);const s=$('beeRepSend');if(s){if(left)s.setAttribute('aria-disabled','true');else s.removeAttribute('aria-disabled')}});
    app.querySelectorAll('[data-beef]').forEach(x=>x.oninput=()=>{const f=x.dataset.beef;if(x.dataset.i!==undefined)d.items[+x.dataset.i][f]=x.value;else d[f]=x.value;BEEREPORT.dirty=1;clearTimeout(beeBind.t);beeBind.t=setTimeout(()=>{if(BEEREPORT&&BEEREPORT.status!=='submitted')beeRepSave(false,true)},4000)});
    on('beeRepSave','onclick',()=>beeRepSave(false));
    on('beeRepSend','onclick',()=>{const left=d.items.filter(i=>!i.ok).length+(d.overview&&!d.overviewOk?1:0);if(left){toast(`Check off ${plural(left,'part')} first.`);return}beeRepSave(true)});
    on('beeRefill','onclick',async()=>{const x=beeSchedItem(BEEREPORT.day,BEEREPORT.slot);if(!x)return;if(!confirm('Refresh the filled-in parts? Your notes are kept; the filled-in text and check marks are redone.'))return;
      const a=await beeAutofill(BEEREPORT.day,x);const old=new Map(d.items.map(i=>[i.key||i.num,i]));d.overview=a.overview;d.overviewOk=false;d.items=a.items.map(i=>({...i,note:(old.get(i.key||i.num)||{}).note||''}));if(a.mref)d.ref.url=a.mref;route(true);toast('Refreshed')});
  }
  // reports
  on('beeRepDay','onchange',e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))location.hash='#waggle-reports-'+e.target.value});
  const refresh=()=>{const m=location.hash.match(/^#waggle-reports-(\d{4}-\d{2}-\d{2})/);if(!m)return;const keep=BEEREP[m[1]]&&BEEREP[m[1]].plan;api('waggle/reports?day='+m[1]).then(j=>{BEEREP[m[1]]={...j,plan:keep};route(true)}).catch(()=>{})};
  on('beeRepRefresh','onclick',refresh);
  clearInterval(beeBind.iv);if(/^#waggle-reports-/.test(location.hash))beeBind.iv=setInterval(()=>{if(!document.hidden&&!document.querySelector('dialog[open]')&&!(document.activeElement&&['INPUT','TEXTAREA'].includes(document.activeElement.tagName)))refresh()},60000);
  const rday=()=>(location.hash.match(/^#waggle-reports-(\d{4}-\d{2}-\d{2})/)||[])[1];
  on('beePreview','onclick',async()=>{try{const j=await api(`waggle/preview?day=${rday()}&note=${encodeURIComponent(($('beeDelNote')||{}).value||'')}`);const box=$('beePrevBox');box.innerHTML=`<iframe class="bee-prev" title="Email preview" sandbox></iframe>`;box.querySelector('iframe').srcdoc=j.html}catch(e){toast(e.message)}});
  on('beeDeliver','onclick',async()=>{const to=[...app.querySelectorAll('[data-beeto]')].filter(x=>x.checked).map(x=>x.dataset.beeto);if(!to.length){toast('Pick who gets it.');return}
    if(!confirm(`Submit the compiled reports for ${beeDayLabel(rday())} to ${to.join(', ')}?`))return;
    try{const j=await api('waggle/deliver',{day:rday(),to,note:($('beeDelNote')||{}).value||''});BEEREP[rday()].delivered=j.delivered;toast(j.results.some(r=>r.sent)?'Submitted':'Saved to the Outbox (email isn’t connected yet)');route(true)}catch(e){toast(e.message)}});
  // settings
  const beeBoxes=()=>[...app.querySelectorAll('[data-beetou]')];
  const beeTo=()=>beeBoxes().filter(x=>x.checked&&!x.dataset.lead).map(x=>x.dataset.beetou);
  const beeSkip=()=>beeBoxes().filter(x=>!x.checked&&x.dataset.lead).map(x=>x.dataset.beetou);
  // Phone numbers: an admin fixing anyone's (Phone list), or an intern adding their own (My assignments).
  const setLocalPhone=(u,phone)=>{const st=(ME&&ME.staff||[]).find(x=>x.u===u);if(st)st.phone=phone;const it=beeInterns().find(x=>x.username===u);if(it)it.phone=phone;if(ME&&ME.user===u)ME.phone=phone};
  app.querySelectorAll('form[data-phu]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const u=f.dataset.phu;try{const j=await api('users',{action:'phone',username:u,phone:f.querySelector('input').value});setLocalPhone(u,j.phone);toast(j.phone?'Phone saved':'Phone removed');route(true)}catch(err){toast(err.message)}});
  on('beeMyPh','onsubmit',async e=>{e.preventDefault();try{const j=await api('profile/phone',{phone:$('beeMyPhIn').value});setLocalPhone(ME.user,j.phone);toast('Thanks! Your number is saved.');route(true)}catch(err){toast(err.message)}});
  app.querySelectorAll('[data-beetou]').forEach(x=>x.onchange=async()=>{const s=$('beeToSum');if(s)s.textContent=[...app.querySelectorAll('[data-beetou]')].filter(y=>y.checked).map(y=>y.closest('label').querySelector('span').childNodes[0].textContent.trim()).join(', ')||'Pick people…';
    try{const j=await api('waggle/settings',{to:beeTo(),skip:beeSkip()});BL.cfg=j.cfg;toast('Saved')}catch(e){toast(e.message)}});
  on('beeCfSave','onclick',async()=>{
    try{const j=await api('waggle/settings',{to:beeTo(),skip:beeSkip(),rooms:{H:$('beeCfH').value,S:$('beeCfS').value}});BL.cfg=j.cfg;toast('Settings saved');route(true)}catch(e){toast(e.message)}});
}
// Don't lose the plan when someone leaves the page right after a change.
addEventListener('beforeunload',()=>{if(BEESAVE&&BEEPLAN&&BEEDAY){try{fetch('/api/waggle/plan',{method:'POST',keepalive:true,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Docket':'1'},body:JSON.stringify({day:BEEDAY,plan:beeForSave()})})}catch{}}});
addEventListener('hashchange',()=>{if(BEESAVE)beeSaveNow();
  if(BEEREPORT&&!location.hash.startsWith('#waggle-report-'+BEEREPORT.day+'-'+BEEREPORT.slot)){if(BEEREPORT.dirty&&BEEREPORT.status!=='submitted'){clearTimeout(beeBind.t);beeRepSave(false,true)}BEEREPORT=null}});

// ---------- bill pages: what was said about the bill at a media availability
function mavBillHTML(b){
  const mm=mavMentions(b);if(!mm.length)return '';
  return `<section id="bs-mav"><h2>${ic('mic','h')}Said at media availabilities</h2>${mm.map(({x,hits})=>`<div class="bee-mav"><div class="small"><b>${esc(x.label)}</b>${x.date?' · '+esc(fmtLong(new Date(x.date))):''} · <a href="${esc(x.url)}" target="_blank" rel="noopener">Watch the media availability</a></div>
   ${hits.length?hits.map(h=>`<p class="small" style="margin:4px 0"><span class="ts">${clock(h.t)}</span> ${h.who?`<b>${esc(h.who)}:</b> `:''}“${esc(h.text)}”</p>`).join(''):'<p class="small muted" style="margin:4px 0">Named in the summary; no exact line found in the automatic transcript.</p>'}</div>`).join('')}
   <p class="tiny muted">From the automatic transcript; names come from context and can be wrong. Times are minutes into the video.</p></section>`;
}
function mavTag(b){const mm=mavMentions(b);if(!mm.length)return '';const h=mm[0].hits[0];
  return `<a class="pill ink tagx" href="${billHref(b)}" data-jump="${esc(b.key)}|overview|mav" data-full="${esc(`Came up at ${plural(mm.length,'media availability','media availabilities')}`+(h?`:\n“${h.text}”${h.who?' (' +h.who+')':''}\n${mm[0].x.label}`:'')+'\n\nClick to read it and watch.')}">${ic('mic')}Media avail.</a>`}

// ---------- the walk-through ("See how Waggle works"): a mock-up built from a real agenda; nothing is saved or sent
function beeDemoMeeting(){
  for(const s of [UI.session,...Object.keys(BILLS)]){const ms=meetings(s).filter(m=>m.d&&m.bills.length>=3&&/^(House|Senate)/.test(m.committee));
    if(ms.length){const withAG=ms.find(m=>m.bills.some(b=>b.agm));return withAG||ms[0]}}
  return null;
}
// Who gets the day's reports: whoever holds these two positions, by name when they have accounts.
const demoLead=()=>[['ex-cdag','the Chief Deputy Attorney General'],['ex-der','the Director of External Relations']].map(([k,t])=>{const n=((typeof staffIn==='function'&&staffIn(k)[0])||{}).name;return n?`<b>${esc(n)}</b>`:t}).join(' and ');
function waggleDemo(){
  const me=ME&&(ME.display||ME.user)||'Jamie (lead intern)';
  const m=beeDemoMeeting();
  const com=m?m.committee:'House Judiciary Committee', ch=beeChamber(com), other=ch==='H'?'Senate':'House';
  const tm=m?fmtTime(m.d):'8:00 a.m.', room=m?m.place||'Capitol':'20 House Building';
  const amFirst=!m||m.d.getHours()<12, tm2=amFirst?'2:00 p.m.':'8:00 a.m.', com2=`${other} Natural Resources Committee`;
  const bills=m?m.bills.slice().sort((a,c)=>(c.agm?1:0)-(a.agm?1:0)||a.num.localeCompare(c.num)).slice(0,4):[];
  const bl=bills.length?bills:[{num:'HB0101',title:'Crime Victim Restitution Amendments',sponsor:'Rep. Example',description:'This bill changes when restitution is paid.'}];
  const fl=bl.slice(0,2), why=['Office position: Support · Assigned to Criminal Appeals','The bill text mentions the Attorney General'];
  const ints=beeInterns().filter(i=>!i.lead).map(i=>i.name);const names=(ints.length>=3?ints:['Ann Avery','Ben Brooks','Cara Cole','Dev Diaz']).slice(0,4);
  const n0=names[0].split(' ')[0];
  const row=(b,i,on)=>`<div class="bee-it ${on?'flag':''}"><span class="bee-flag ${on?'on':''}" style="${on?'':'border-color:var(--line-2)'}">${ic('flag')}</span><div><b class="billnum">${esc(shortNum(b.num))}</b> <span class="serif">${esc(b.title)}</span> <span class="tiny muted">${esc((b.sponsor||'').replace(/^(Rep|Sen)\.\s*/,''))}</span>${on?`<div class="tiny bee-why">${esc(why[i]||why[0])}</div>`:''}</div></div>`;
  const card=(t,c,who,flags,cover)=>`<div class="bee-mtg ${cover?'on':''}" style="margin:8px 0"><div class="bee-mh"><label class="check"><input type="checkbox" ${cover?'checked':''} disabled><span>Send an intern</span></label><div class="bee-mt"><b>${esc(t)}</b> ${beeChPill(c)} ${flags?`<span class="pill warn">${ic('flag')}${flags}</span>`:''}<div class="small muted">${ic('pin')}${esc(room)} · Agenda</div></div>${cover?`<div class="bee-who"><select disabled><option>${esc(who||'— nobody —')}</option></select></div>`:''}</div></div>`;
  const box=(c,inner)=>`<div style="border:1px solid #dbe3ea;border-left:4px solid ${c};border-radius:6px;padding:8px 12px;margin:8px 0;background:#fff">${inner}</div>`;
  const mA=box('#3c5a78',`<b style="color:#002147">${esc(tm)} · ${esc(com)}</b><div>Room: ${esc(room)}</div><div style="color:#2e4d6d;text-decoration:underline">Open the agenda</div><div style="margin-top:6px"><b style="color:#78081c">Flagged for the office (${fl.length})</b><ul style="margin:4px 0 0;padding-left:20px">${fl.map((b,i)=>`<li><b style="color:#2e4d6d">${esc(shortNum(b.num))}</b> ${esc(b.title)}<div style="color:#5b6672;font-size:12px">${esc(why[i])}</div></li>`).join('')}</ul></div>`);
  const mF=box('#e9d8a6',`<b style="color:#002147">11:00 a.m. · ${other} floor time</b><div>Room: ${other} chamber, Capitol 3rd floor</div>`);
  const mB=box('#3c5a78',`<b style="color:#002147">${esc(tm2)} · ${esc(com2)}</b><div>Room: Capitol</div><div style="color:#5b6672;font-size:12px">Nothing on this agenda is flagged; note anything that touches the office.</div>`);
  const mail=`<div style="font:14px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333"><div style="background:#002147;color:#fff;padding:10px 14px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Waggle · Deseret Docket</div>
    <div style="padding:6px 14px 14px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px"><p style="font-size:16px;color:#002147;font-weight:700;margin:10px 0 4px">Your assignments for tomorrow</p><p>Hi ${esc(n0)}, here’s where you’re headed.</p>
    ${amFirst?mA+mF+mB:mB+mF+mA}
    <span style="display:inline-block;padding:8px 12px;border-radius:6px;background:#002147;color:#fff;font-weight:600">Open Waggle</span></div></div>`;
  const b0=fl[0];
  const auto=`What it does: ${beeCut(b0.description||'A short summary of the bill.',150)}\nSponsor: ${(b0.sponsor||'').replace(/^(Rep|Sen)\.\s*/,'')}.\nCommittee action: ${ch==='H'?'House':'Senate'} Comm - Favorable Recommendation (8-2-1).\nFrom the minutes: The sponsor presented the bill. A deputy from the AG’s office spoke in favor. Motion to pass favorably.`;
  return [
   ['What Waggle is for','The lead intern and the interns',`<p>Waggle sends interns where the office needs eyes: the committee meetings with bills that matter, floor time in each chamber, and the leaders’ media availabilities. Then it gathers what they saw into one email for ${demoLead()}.</p>
     <div class="od-grid">${[['calendar','Plan a day','The lead intern picks meetings and interns'],['flag','Flags','Agenda items likely to affect the office'],['repeat','Auto-rotate','Fair turns across committees and chambers'],['mail','Assignments','Each intern gets their day by email'],['pencil','Reports','Filled in from the agenda and transcript'],['send','Compile','One email to leadership']].map(([i,t,d])=>`<div class="od-tile"><span>${ic(i)}</span><b>${t}</b><span class="tiny muted">${d}</span></div>`).join('')}</div>`],
   ['1. Pick tomorrow and read the agendas','Lead intern',`<p>Waggle opens on tomorrow. Every committee meeting is there, morning and afternoon, with its agenda. Items likely to matter to the office already carry a flag and the reason: an office position or division, the AG named in the bill text or fiscal note, or the AG coming up in an earlier hearing.</p>
     <div class="demo-page"><div><b>${esc(tm)} · ${esc(com)}</b> ${beeChPill(ch)} <span class="pill warn">${ic('flag')}${fl.length}</span></div><div class="bee-items">${bl.map((b,i)=>row(b,i,i<fl.length)).join('')}</div></div>
     <p class="small muted">Click any flag to add or remove it. Your changes save as you go.</p>`],
   ['2. Choose the meetings and the interns','Lead intern',`<p>Meetings with a flag start out checked; check or uncheck <b>Send an intern</b> on the rest. Pick each intern from the dropdown of people registered as interns, or press <b>Auto-rotate</b>: it sends each person to committees they haven’t covered, keeps their House and Senate time even, and switches chambers between morning and afternoon.</p>
     <div class="demo-page">${dbtn('Auto-rotate','#002147','#fff')}${card(`${tm} · ${com}`,ch,names[0],fl.length,true)}${card(`${tm} · ${other} Education Committee`,ch==='H'?'S':'H',names[1],1,true)}${card(`${tm} · ${other} Business and Labor Committee`,ch==='H'?'S':'H','',0,false)}</div>`],
   ['3. Floor time and the media availability','Lead intern',`<p>Set when floor time falls and who watches the House or the Senate (Auto-rotate fills this in too, and keeps both floors covered). Then pick who covers the media availability.</p>
     <div class="demo-page"><div class="bee-floor">${names.map((n,i)=>`<div class="bee-frow"><span>${esc(n)}</span><span class="seg">${['House','Senate'].map((c,j)=>`<label style="${(i%2)===j?'background:var(--navy);color:#fff':''}">${c}</label>`).join('')}</span></div>`).join('')}</div>
      <div class="small" style="margin-top:10px">${ic('mic')}<b>Media availability:</b> ${esc(names[2]||names[0])} · 12:15 p.m.</div></div>`],
   ['4. Requests, Top Dog, and fairness','Lead intern and interns',`<p>Interns can ask for the next day’s committees on <b>My assignments</b> until the cutoff in Settings. Requests show on the plan, and Auto-rotate honors the ones that keep things even.</p>
     <div class="demo-page"><div class="small">${ic('star')}<b>Top Dog for the Day</b> takes one intern off every other assignment. You can add them back by hand.</div><div class="small">${ic('repeat')}<b>Swap or hand off</b> on an assignment asks another intern to trade. When they accept, the plan changes by itself.</div><div class="small">${ic('chart')}<b>Fairness: who’s had what</b> counts what each intern actually covered, swaps included, so the next rotation evens it out.</div></div>`],
   ['5. Send the assignments','Lead intern → interns',`<p>Press <b>Send assignments</b>. A <b>Who goes where</b> table shows everyone’s day first. Each intern gets one email with times, rooms, agenda links, and the flagged items.</p>
     ${dmail(`${me} (AG’s Office)`,`${n0}`,'Your Waggle assignments for tomorrow',mail)}`],
   ['6. The intern’s day in Deseret Docket','Intern',`<p>The same day shows on the intern’s <b>Waggle</b> tab, with a <b>Write report</b> button on each assignment.</p>
     <div class="demo-page">${(amFirst?[tm+' · '+com,'11:00 a.m. · '+other+' floor time',tm2+' · '+com2]:[tm2+' · '+com2,'11:00 a.m. · '+other+' floor time',tm+' · '+com]).map((t,i)=>`<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-top:${i?'1px solid var(--line)':'0'}"><b class="small">${ic(i===1?'capitol':(i===0)===!!amFirst?'sun':'sunset')}${esc(t)}</b>${t.includes(com)?`<span class="pill pass">${ic('check')}Report sent</span>`:dbtn(i===1?'Finish report':'Write report','#002147','#fff')}</div>`).join('')}</div>`],
   ['7. The report fills itself in','Intern',`<p>The report starts with what Deseret Docket already knows: what each bill does, the committee’s vote, the minutes (who presented, who testified, the motions), and any mention of the AG’s office in the transcript, with a link to that moment in the video. Floor time reports start from the day’s floor votes.</p>
     <div class="demo-page"><div class="bee-sech"><div><span class="bee-flag on">${ic('flag')}</span> <b class="billnum">${esc(shortNum(b0.num))}</b> <span class="serif">${esc(b0.title)}</span></div><label class="check"><input type="checkbox" disabled><span>Checked</span></label></div>
      <div class="small bee-pre" style="border:1px solid var(--field);border-radius:6px;padding:6px 8px">${esc(auto)}</div></div>`],
   ['8. Check it, add notes, and submit it','Intern',`<p>The intern fixes anything that’s wrong, checks off every part (it won’t send until each one is checked) and adds what only they saw: who testified, how members leaned, side conversations, anything to follow up on.</p>
     <div class="demo-page"><div class="small"><label class="check" style="margin:0"><input type="checkbox" checked disabled><span style="color:var(--green);font-weight:600">Checked</span></label></div>
      <div class="small bee-inote"><b>${esc(n0)}:</b> The chair asked whether our office supports the substitute. Two members seemed unsure about the cost.</div>
      <div class="small" style="margin-top:6px"><b>Follow up:</b> Send the chair our one-pager before Thursday.</div>${dbtn('Submit report','#002147','#fff')}</div>`],
   ['9. Reports come in to the lead intern','Lead intern',`<p><b>Waggle → Reports</b> shows each report as it arrives, who wrote it, and which assignments are still missing a report. It checks for new ones every minute.</p>
     <div class="demo-page"><table class="compact" style="width:100%"><thead><tr><th>Intern</th><th>Assignment</th><th>Report</th></tr></thead><tbody>${names.slice(0,3).map((n,i)=>`<tr><td>${esc(n)}</td><td class="small">${esc(i===0?com:i===1?other+' floor time':'Media availability')}</td><td>${i<2?`<span class="pill pass">${ic('check')}In 4:${10+i*7} p.m.</span>`:'<span class="pill muted">Draft</span>'}</td></tr>`).join('')}</tbody></table></div>`],
   ['10. Submit the report to leadership','Lead intern → the Chief Deputy Attorney General and the Director of External Relations',`<p>Add a note if you like, preview, and press Submit report. Their emails come from their accounts. Flagged items lead each report, and every intern’s notes are labeled with their name.</p>
     ${dmail(`${me} (AG’s Office)`,[['ex-cdag','Chief Deputy Attorney General'],['ex-der','Director of External Relations']].map(([k,t])=>((typeof staffIn==='function'&&staffIn(k)[0])||{}).name||t).join('; '),'Intern reports for tomorrow',`<p><b>3 reports</b> from ${esc(names.slice(0,3).join(', '))}. Flagged items were marked as likely to affect the office.</p><div style="border-left:4px solid #3c5a78;padding:4px 10px;background:#fff"><b>${esc(com)}</b><div class="tiny muted">Report by ${esc(names[0])}</div><div class="small"><span style="color:#78081c">${ic('flag')}</span> <b>${esc(shortNum(b0.num))}</b> ${esc(b0.title)} · Favorable recommendation (8-2-1)</div><div class="small bee-inote"><b>${esc(n0)}:</b> The chair asked whether our office supports the substitute.</div></div>`)}`],
   ['11. Media availabilities, on every bill they touch','Everyone',`<p>The media availabilities live in Waggle now. Whoever covers one gets a report filled in from its summary, topics, and the transcript lines about each bill. And any bill a legislator talks about there gets a <b>Media avail.</b> tag and a line on its page: what was said, by whom when it’s clear, and a link to the video.</p>
     <div class="demo-page"><div class="bee-mav"><div class="small"><b>House Majority media availability</b> · Watch the media availability</div><p class="small" style="margin:4px 0"><span class="ts">4:50</span> <b>Speaker:</b> “On ${esc(shortNum(b0.num))}, we think it’s a good step, and we’re working through the AG’s concerns.”</p></div></div>
     <p class="small muted">That’s it. The lead intern starts on <b>Plan a day</b>; interns start on <b>My assignments</b>.</p>`],
  ];
}

// ---------- Day types: what kind of day the calendar suggests, and the starting plan for each
// Read from the committee meetings Deseret Docket already has for that day. Floor-time schedules aren't in the data
// Deseret Docket downloads, so "Multiple floor times" is never suggested on its own: pick it by hand.
const BEE_DAYTYPES=[['twoam','Two committees in the morning'],['one','One committee'],['noafternoon','No afternoon committee'],['multifloor','Multiple floor times'],['standard','Morning and afternoon committees'],['flooronly','No committee meetings']];
const BEE_DT_PLAN={twoam:{when:'between',floor:'11:00 a.m.',lunch:'12:00 p.m.'},one:{when:'between',floor:'11:00 a.m.',lunch:'12:00 p.m.'},noafternoon:{when:'after',floor:'2:00 p.m.',lunch:'12:00 p.m.'},
  multifloor:{when:'between',floor:'11:00 a.m. and 2:00 p.m.',lunch:'12:30 p.m.'},standard:{when:'between',floor:'11:00 a.m.',lunch:'12:00 p.m.'},flooronly:{when:'between',floor:'11:00 a.m. and 2:00 p.m.',lunch:'12:00 p.m.'}};
const beeDTName=k=>(BEE_DAYTYPES.find(x=>x[0]===k)||[,k==='scratch'?'Started from scratch':k])[1];
const beeSig=mtgs=>Object.fromEntries(mtgs.map(m=>[String(m.id||ymd(m.d)+m.committee),m.time]));
function beeSuggest(mtgs){
  const am=mtgs.filter(m=>m.slot==='am'),pm=mtgs.filter(m=>m.slot==='pm');
  const amT=[...new Set(am.map(m=>m.time))],pmT=[...new Set(pm.map(m=>m.time))];
  const parts=[am.length?`${plural(am.length,'committee meeting')} before noon${amT.length>1?` in ${amT.length} time slots (${amT.join(', ')})`:amT.length?` (${amT[0]})`:''}`:'no committees before noon',pm.length?`${plural(pm.length,'meeting')} in the afternoon`:'no afternoon committee'];
  const why=parts.join(', ')+'. Floor times aren’t in the calendar data, so pick “Multiple floor times” by hand when there are several.';
  const type=!mtgs.length?'flooronly':amT.length>=2?'twoam':!pm.length?'noafternoon':amT.length+pmT.length===1?'one':'standard';
  return {type,why:why.charAt(0).toUpperCase()+why.slice(1)};
}
function beeApplyType(type,why,mtgs,scratch){
  const P=BEEPLAN;
  if(scratch){const keep=P.off;BEEPLAN=beeBlank(BEEDAY);BEEPLAN.off=keep;BEEPLAN.mtgs=P.mtgs.map(m=>({...m,cover:false,who:[]}));BEEPLAN.floor.on=true;BEEPLAN.dayType={type:'scratch',why:'',sig:beeSig(mtgs)};beeDirty();route(true);return}
  const t=BEE_DT_PLAN[type]||BEE_DT_PLAN.standard;
  P.floor.on=true;P.floor.when=t.when;P.floor.time=t.floor;
  const l=(P.events||[]).find(e=>e.kind==='lunch');if(l)l.time=t.lunch;
  P.dayType={type,why:why||'',sig:beeSig(mtgs)};beeDirty();route(true);toast(`${beeDTName(type)}: starting plan set. Change anything below.`);
}
function beeDayTypeCard(day,mtgs){
  const P=BEEPLAN,sug=beeSuggest(mtgs),dt=P.dayType;
  let changed='';
  if(dt&&dt.sig){const now=beeSig(mtgs),was=dt.sig;const nm=id=>{const m=mtgs.find(x=>String(x.id||ymd(x.d)+x.committee)===id)||P.mtgs.find(x=>x.id===id);return m?m.committee:'A meeting'};
    const add=Object.keys(now).filter(k=>!(k in was)),gone=Object.keys(was).filter(k=>!(k in now)),moved=Object.keys(now).filter(k=>k in was&&was[k]!==now[k]);
    if(add.length||gone.length||moved.length)changed=`<div class="rev-banner" role="status" style="margin-top:10px"><b>The calendar changed since this plan was made.</b> Nothing was changed for you.<ul class="small" style="margin:6px 0 0">${add.map(k=>`<li>New: ${esc(nm(k))} at ${esc(now[k])}</li>`).join('')}${gone.map(k=>`<li>No longer on the calendar: ${esc(nm(k))}</li>`).join('')}${moved.map(k=>`<li>Moved: ${esc(nm(k))}, ${esc(was[k])} → ${esc(now[k])}</li>`).join('')}</ul>
     <button type="button" class="btn sm" id="beeDtAck">Mark as seen</button></div>`}
  return `<div class="card bee-dt"><h2>${ic('calendar','h')}What kind of day</h2>
   ${dt?`<p>This plan is a <b>${esc(beeDTName(dt.type))}</b> day.${dt.type!==sug.type&&dt.type!=='scratch'?` The calendar now suggests <b>${esc(beeDTName(sug.type))}</b>.`:''}</p>`:`<p>Suggested: <b>${esc(beeDTName(sug.type))}</b>. <span class="small muted">${esc(sug.why)}</span></p>`}
   <div class="bee-actions">${dt?'':`<button type="button" class="btn primary" data-beedt="${sug.type}">Use this</button>`}
    <label class="small">${dt?'Change to':'Or pick'} <select id="beeDtPick"><option value="">—</option>${BEE_DAYTYPES.map(([k,l])=>`<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
    <button type="button" class="btn" id="beeDtScratch">Start from scratch</button></div>
   <p class="tiny muted">A day type sets floor time and lunch to a starting point; everything stays editable. Your lunch and specialty meetings come from Waggle → Settings.</p>${changed}</div>`;
}
// ---------- Top Dog for the Day
function beeTopDogCard(ints){
  const P=BEEPLAN;if(!ints.length)return '';
  return `<div class="card bee-topdog"><div class="bee-floorbar"><div class="field"><label for="beeTopDog">${ic('star')}Top Dog for the Day</label><select id="beeTopDog"><option value="">— nobody —</option>${ints.filter(i=>!P.off.includes(i.username)).map(i=>`<option value="${esc(i.username)}" ${P.topDog===i.username?'selected':''}>${esc(i.name)}</option>`).join('')}</select></div>
   <p class="small muted" style="margin:0;flex:1;min-width:220px">The Top Dog comes off every other assignment that day (committees, floor time, media availabilities, specialty meetings). You can add them back to any assignment by hand.</p></div></div>`;
}
const beeDog=u=>BEEPLAN&&BEEPLAN.topDog===u?` <span class="pill solid bee-dog" title="Top Dog for the Day">${ic('star')}</span>`:'';
// ---------- Lunch, with the House and Senate media availabilities under it
function beeInternPick(attr,id,who,avail,label){
  return `<div class="bee-pick" role="group" aria-label="${esc(label)}">${avail.map(i=>`<label class="chip ${who.includes(i.username)?'on':''}"><input type="checkbox" ${attr}="${esc(id)}|${esc(i.username)}" ${who.includes(i.username)?'checked':''}> ${esc(i.name)}${beeDog(i.username)}</label>`).join('')||'<span class="small muted">No interns in today.</span>'}</div>`;
}
function beeLunchCard(avail){
  const P=BEEPLAN,M=beeMedia(P),L=(P.events||[]).find(e=>e.kind==='lunch');
  const ch=(c,x,lbl)=>`<div class="bee-mav-ch"><label class="check"><input type="checkbox" data-beemon="${c}" ${x.on||x.who.length?'checked':''}><span><b>${lbl}</b> media availability</span></label>
    ${x.on||x.who.length?`<div class="field"><label for="beeMT${c}">Time</label><input id="beeMT${c}" data-beemt="${c}" value="${esc(x.time||'')}" placeholder="e.g. 12:15 p.m." style="width:130px"></div>${beeInternPick('data-beemw',c,x.who,avail,lbl+' media availability')}`:''}</div>`;
  const legacy=(M.legacy||[]).length?`<p class="small">Also on this plan from before: ${M.legacy.map(u=>esc(beeName(u))).join(', ')} (no chamber). <button type="button" class="linkbtn" id="beeMLegacy">Clear</button></p>`:'';
  const media=`<h3 style="margin:14px 0 4px">${ic('mic')}Media availabilities</h3><p class="desc">The House and Senate leaders’ media availabilities stream on Facebook. Whoever covers one writes a report from its summary on the <a href="#waggle-media">Media availabilities</a> page. Only people with Waggle see them.</p>
   ${ch('H',M.house,'House')}${ch('S',M.senate,'Senate')}${legacy}
   <div class="field grow" style="margin-top:8px"><label for="beeMediaN">Note</label><input id="beeMediaN" value="${esc(M.note||'')}" placeholder="Anything to listen for"></div>`;
  if(!L)return `<div class="card">${media}</div>`;
  return `<div class="card bee-lunch"><div class="bee-evh"><h2>${ic('utensils','h')}${esc(L.name)}</h2><div class="field"><label for="beeEvT-${esc(L.id)}">Time</label><input id="beeEvT-${esc(L.id)}" data-beeevt="${esc(L.id)}" value="${esc(L.time||'')}" placeholder="12:00 p.m." style="width:120px"></div></div>${media}</div>`;
}
// ---------- Specialty meetings and the lead intern's own events
function beeEventsCard(avail){
  const P=BEEPLAN,list=(P.events||[]).filter(e=>e.kind!=='lunch');
  const cfg=((BL.cfg&&BL.cfg.events)||BEE_EV_DEFAULT).filter(e=>!(P.events||[]).some(x=>x.id===e.id));
  return `<div class="card"><h2>${ic('pin2','h')}Specialty meetings and other events</h2><p class="desc">Your standing list lives in <a href="#waggle-settings">Settings</a>. Rename, retime, assign or drop any of them for this day.</p>
   ${list.map(e=>`<div class="bee-ev ${e.who.length?'on':''}"><div class="bee-evh"><div class="field"><label for="beeEvN-${esc(e.id)}">Name</label><input id="beeEvN-${esc(e.id)}" data-beeevn="${esc(e.id)}" value="${esc(e.name)}"></div>
     <div class="field"><label for="beeEvT-${esc(e.id)}">Time</label><input id="beeEvT-${esc(e.id)}" data-beeevt="${esc(e.id)}" value="${esc(e.time||'')}" placeholder="e.g. 3:00 p.m." style="width:130px"></div>
     <span class="pill muted">${e.kind==='specialty'?'Specialty meeting':'Event'}</span><button type="button" class="linkbtn small" data-beeevx="${esc(e.id)}">Remove from this day</button></div>
     ${beeInternPick('data-beeevw',e.id,e.who,avail,e.name)}
     <div class="field grow"><label for="beeEvNote-${esc(e.id)}" class="tiny">Note</label><input id="beeEvNote-${esc(e.id)}" data-beeevnote="${esc(e.id)}" value="${esc(e.note||'')}" placeholder="Room, what to bring…"></div></div>`).join('')||'<p class="empty">None today.</p>'}
   <div class="bee-actions"><select id="beeEvAdd" aria-label="Add an event"><option value="">+ Add an event…</option>${cfg.map(e=>`<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}<option value="__new">New one for this day…</option></select></div></div>`;
}
// ---------- Committee requests
let BEEREQ={};
function beeReqLoad(day){if(!day||BEEREQ[day])return BEEREQ[day]||null;BEEREQ[day]={loading:1,requests:[]};api('waggle/requests?day='+day).then(j=>{BEEREQ[day]=j;route(true)}).catch(()=>{BEEREQ[day]={requests:[]}});return null}
function beeReqMap(day){const o={};for(const r of ((BEEREQ[day]||{}).requests||[]))o[r.username]=r.mtgs;return o}
function beeReqFor(day,id){return ((BEEREQ[day]||{}).requests||[]).filter(r=>r.mtgs.includes(id))}
// Interns: ask for the next day's committees before the cutoff.
function beeReqCard(){
  const day=beeDefaultDay(),ms=beeMeetings(day);if(!ms.length)return '';
  const R=beeReqLoad(day)||BEEREQ[day];if(!R||R.loading)return '<div class="card"><p>Loading committee requests…</p></div>';
  const mine=(R.requests||[]).find(r=>r.username===ME.user)||{mtgs:[],note:''};const open=R.open!==false;
  return `<div class="card bee-req"><h2>${ic('hand','h')}Request committees for ${esc(beeDayLabel(day))}</h2><p class="desc">Pick the committee meetings you’d like to cover. The lead intern sees your request and tries to give it to you when it keeps everyone’s share even. ${open?`Requests close at ${esc(beeCut24(R.cutoff||'17:00'))} the day before.`:'<b>Requests for this day are closed.</b>'}</p>
   <div class="bee-pick">${ms.map(m=>{const id=String(m.id||ymd(m.d)+m.committee);return `<label class="chip ${mine.mtgs.includes(id)?'on':''}"><input type="checkbox" data-beereq="${esc(id)}" ${mine.mtgs.includes(id)?'checked':''} ${open?'':'disabled'}> ${esc(m.time)} · ${esc(m.committee.replace(/ Committee$/,''))}</label>`}).join('')}</div>
   <div class="field grow" style="margin-top:8px"><label for="beeReqNote">Note <span class="tiny muted">(optional)</span></label><input id="beeReqNote" value="${esc(mine.note||'')}" placeholder="Why, or anything the lead intern should know" ${open?'':'disabled'}></div>
   ${open?`<p><button type="button" class="btn primary" id="beeReqSave" data-day="${day}">${mine.mtgs.length?'Update my request':'Send my request'}</button></p>`:''}</div>`;
}
const beeCut24=hm=>{const [h,m]=String(hm).split(':').map(Number);return `${(h%12)||12}:${String(m).padStart(2,'0')} ${h<12?'a.m.':'p.m.'}`};
// ---------- Swaps and hand-offs
let BEESW=null,BEESWDAY={};
function beeSwLoad(){if(BEESW===null){BEESW=undefined;api('waggle/swaps').then(j=>{BEESW=j.swaps||[];route(true)}).catch(()=>{BEESW=[]})}return BEESW||null}
function beeSwDayLoad(day){if(!BEESWDAY[day]){BEESWDAY[day]={loading:1};api('waggle/swaps?day='+day).then(j=>{BEESWDAY[day]={list:j.swaps||[]};route(true)}).catch(()=>{BEESWDAY[day]={list:[]}})}return BEESWDAY[day].list||null}
const BEE_SW_ST={open:'Open',accepted:'Done',cancelled:'Cancelled',declined:'Declined',reversed:'Reversed',closed:'Closed'};
const beeSwWhat=x=>x.log&&x.log[0]?x.log[0].what:'';
function beeSwRow(x,acts){
  return `<div class="bee-sw"><div><b>${esc(beeName(x.from))}</b> ${esc(beeSwWhat(x))} <span class="tiny muted">· ${esc(beeDayLabel(x.day))}</span>${x.note?`<div class="small">“${esc(x.note)}”</div>`:''}
    <details class="tiny"><summary>${esc(BEE_SW_ST[x.status]||x.status)}${x.status==='accepted'&&x.done_by?` · ${esc(beeName(x.done_by))}`:''}</summary><ul>${x.log.map(l=>`<li>${esc(fmtLong(new Date(l.at)))}: ${esc(l.by==='Waggle'?'Waggle':beeName(l.by))} ${esc(l.what)}</li>`).join('')}</ul></details></div>
    <div class="bee-swb">${acts}</div></div>`;
}
function beeSwapsLead(day){
  const l=beeSwDayLoad(day);if(!l||!l.length)return '';
  return `<div class="card"><h2>${ic('swap','h')}Swaps and hand-offs</h2>${l.map(x=>beeSwRow(x,x.status==='open'?`<button type="button" class="btn sm" data-beesw="${esc(x.id)}|cancel">Cancel</button>`:x.status==='accepted'?`<button type="button" class="btn sm" data-beesw="${esc(x.id)}|reverse">Reverse</button>`:'')).join('')}</div>`;
}
function beeSwapsMine(){
  const l=beeSwLoad();if(!l)return '';const me=ME.user;
  const forMe=l.filter(x=>x.status==='open'&&((x.kind==='handoff'&&x.from!==me)||(x.kind==='swap'&&x.to===me)));
  const mine=l.filter(x=>x.from===me||x.to===me||x.done_by===me).filter(x=>!forMe.includes(x)).slice(0,8);
  if(!forMe.length&&!mine.length)return '';
  return `<div class="card"><h2>${ic('swap','h')}Swaps and hand-offs</h2>
   ${forMe.length?`<h3>Waiting for an answer</h3>${forMe.map(x=>beeSwRow(x,`<button type="button" class="btn sm primary" data-beesw="${esc(x.id)}|accept">${x.kind==='swap'?'Accept the trade':'I’ll take it'}</button>${x.kind==='swap'?`<button type="button" class="btn sm" data-beesw="${esc(x.id)}|cancel">Decline</button>`:''}`)).join('')}`:''}
   ${mine.length?`<h3>Yours</h3>${mine.map(x=>beeSwRow(x,x.status==='open'&&x.from===me?`<button type="button" class="btn sm" data-beesw="${esc(x.id)}|cancel">Cancel</button>`:'')).join('')}`:''}</div>`;
}
async function beeSwapDlg(day,ref,what){
  let dlg=$('beeSwDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='beeSwDlg';document.body.appendChild(dlg)}
  dlg.innerHTML='<p>Loading…</p>';dlg.showModal();
  let list=[];try{list=(await api('waggle/assignments?day='+day)).list||[]}catch{}
  const others=list.filter(x=>x.username!==ME.user&&x.items.length);
  dlg.innerHTML=`<form method="dialog" style="min-width:min(440px,100%)"><h2 style="margin-top:0">Swap or hand off</h2><p class="desc"><b>${esc(what)}</b> on ${esc(beeDayLabel(day))}</p>
   <label class="check"><input type="radio" name="beeSwK" value="handoff" checked><span><b>Hand it off.</b> Every intern gets a request by email and in Waggle; the first to accept takes it over.</span></label>
   <label class="check"><input type="radio" name="beeSwK" value="swap" ${others.length?'':'disabled'}><span><b>Trade with one intern.</b> It changes only if they accept.${others.length?'':' <span class="tiny muted">(Nobody else has an assignment that day.)</span>'}</span></label>
   <div id="beeSwTrade" hidden class="field" style="margin:6px 0 0 26px"><label for="beeSwTo">Their assignment</label><select id="beeSwTo">${others.map(o=>`<optgroup label="${esc(beeName(o.username))}">${o.items.map(it=>`<option value="${esc(o.username)}|${esc(JSON.stringify(it.ref))}">${esc(it.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
   <div class="field" style="margin-top:8px"><label for="beeSwNote">Note <span class="tiny muted">(optional)</span></label><input id="beeSwNote" style="width:100%" placeholder="Why, or anything they should know"></div>
   <p class="tiny muted">The lead intern and both of you are told when it changes hands, and the lead intern can cancel or reverse it.</p>
   <div style="display:flex;gap:8px"><button type="button" class="btn primary" id="beeSwGo">Send</button><button type="button" class="btn" id="beeSwX">Cancel</button></div></form>`;
  dlg.querySelectorAll('[name=beeSwK]').forEach(r=>r.onchange=()=>{$('beeSwTrade').hidden=r.value!=='swap'||!r.checked});
  $('beeSwX').onclick=()=>dlg.close();
  $('beeSwGo').onclick=async()=>{const k=dlg.querySelector('[name=beeSwK]:checked').value;const body={day,ref,kind:k,note:$('beeSwNote').value};
    if(k==='swap'){const v=$('beeSwTo').value;const i=v.indexOf('|');body.to=v.slice(0,i);body.ref2=JSON.parse(v.slice(i+1))}
    try{await api('waggle/swap',body);dlg.close();BEESW=null;toast(k==='swap'?'Trade request sent':'Hand-off request sent to the intern group');route(true)}catch(e){toast(e.message)}};
}
document.addEventListener('click',async e=>{
  const b=e.target.closest&&e.target.closest('[data-beesw]');if(!b)return;
  const [id,action]=b.dataset.beesw.split('|');
  if(action==='reverse'&&!confirm('Reverse this? The assignment goes back to how it was, and both interns are told.'))return;
  try{const j=await api('waggle/swap/act',{id,action});BEESW=null;BEESWDAY={};BEEMINEAT=0;if(BL)BL.day=undefined;BEEPLAN=null;toast(action==='accept'?'It’s yours. Your assignments are updated.':action==='reverse'?'Reversed':action==='cancel'?'Done':'Done');route(true)}catch(err){toast(err.message)}
});

// ---------- Settings → Day plan events and the committee request cutoff
let BEEEVED=null;
function beeEvSettings(c){
  if(!BEEEVED)BEEEVED=(c.events||BEE_EV_DEFAULT).map(e=>({...e}));
  const K=[['lunch','Lunch (holds the media availabilities)'],['specialty','Specialty meeting'],['custom','Other event']];
  return `<div class="card" id="beeEvCfg"><h2>Day plan events</h2><p class="desc">The fixed parts of the day (morning committees, floor time, afternoon committees) stay as they are. These are the extra events every new day plan starts with. Add, rename, retime or remove them here; on any one day you can still change or drop them.</p>
   ${BEEEVED.map((e,i)=>`<div class="bee-evcfg"><div class="field"><label for="beeEc-n${i}" class="tiny">Name</label><input id="beeEc-n${i}" data-beeec="${i}|name" value="${esc(e.name)}"></div>
     <div class="field"><label for="beeEc-t${i}" class="tiny">Usual time</label><input id="beeEc-t${i}" data-beeec="${i}|time" value="${esc(e.time||'')}" placeholder="e.g. 12:00 p.m." style="width:130px"></div>
     <div class="field"><label for="beeEc-k${i}" class="tiny">Kind</label><select id="beeEc-k${i}" data-beeec="${i}|kind">${K.map(([k,l])=>`<option value="${k}" ${e.kind===k?'selected':''}>${l}</option>`).join('')}</select></div>
     <button type="button" class="linkbtn small" data-beeecx="${i}">Remove</button></div>`).join('')||'<p class="empty">No extra events.</p>'}
   <div class="bee-actions"><button type="button" class="btn" id="beeEcAdd">+ Add an event</button><span style="flex:1"></span><button type="button" class="btn primary" id="beeEcSave">Save events</button></div>
   <h3 style="margin-top:18px">Committee requests</h3><div class="field"><label for="beeReqCut">Interns can request the next day’s committees until</label><input type="time" id="beeReqCut" value="${esc(c.reqCutoff||'17:00')}"> <span class="small muted">the day before (Mountain time)</span></div>
   <p><button type="button" class="btn" id="beeReqCutSave">Save the cutoff</button></p></div>`;
}
document.addEventListener('change',e=>{const x=e.target;if(!x||!x.dataset||!x.dataset.beeec||!BEEEVED)return;const [i,f]=x.dataset.beeec.split('|');if(BEEEVED[+i])BEEEVED[+i][f]=x.value});
document.addEventListener('click',async e=>{
  const t=e.target;if(!t||!t.closest)return;
  const rm=t.closest('[data-beeecx]');if(rm&&BEEEVED){BEEEVED.splice(+rm.dataset.beeecx,1);route(true);return}
  if(t.id==='beeEcAdd'&&BEEEVED){const name=(prompt('Name of the event (for example a specialty meeting):')||'').trim();if(!name)return;let id=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)||'event';while(BEEEVED.some(x=>x.id===id))id+='-2';BEEEVED.push({id,name,time:'',kind:'specialty'});route(true);return}
  if(t.id==='beeEcSave'&&BEEEVED){const l=BEEEVED.filter(x=>x.name&&x.name.trim());if(l.filter(x=>x.kind==='lunch').length>1){toast('Only one event can be lunch.');return}
    try{const j=await api('waggle/settings',{events:l});BL.cfg=j.cfg;BEEEVED=null;toast('Saved. New day plans start with these events.');route(true)}catch(err){toast(err.message)}return}
  if(t.id==='beeReqCutSave'){try{const j=await api('waggle/settings',{reqCutoff:$('beeReqCut').value});BL.cfg=j.cfg;toast('Cutoff saved');route(true)}catch(err){toast(err.message)}}
});
