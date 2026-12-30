/* Outreach: everything the office does with legislators, drafters and divisions about a bill, during the session and
   between sessions, for External Relations and anyone the admin lets in (Admin → Edit → "Can use Outreach").
   Bills & conversations (the main page): one line for every bill (or title that isn't a bill yet) with something logged on
     it; open one for everything that's happened. Beside it, the to-do list: things people add, plus every follow-up date
     and draft waiting on you. Checking one off puts it in the activity log.
   Rumored bills, Wish list and Study items (interim.js, wish.js), Birthdays, Activity log (activity.js).
   Log something: one form for every kind of entry (a conversation, an ask, an amendment, a draft to review, a rumored
     bill, a wish list idea, a study item, anything else). Emails to send from Outlook: outmail.js. Testimony lives on the
     bill's page: testimony.js. Accounts without Outreach see what was done on a bill on its page.
   Everything is one kind of record, saved by lib/outreach.js. */
'use strict';
let OUT=null, OUTMINE=false, OUTOPEN=true, TESTI=null;
function outLoad(force){
  if(!ME||!(canInterim()||seeOutreach()||canTestify()))return null;
  if(OUT===null||force){OUT=undefined;api('outreach').then(j=>{OUT=j.items||[];route(true)}).catch(e=>{OUT={error:e.message}})}
  return Array.isArray(OUT)?OUT:null;
}
const outOf=k=>(outLoad()||[]).filter(x=>x.kind===k);
const outLegName=id=>{const l=legById(id);return l?`${l.house==='H'?'Rep.':'Sen.'} ${l.name}`:id};
const outLegChip=id=>{const l=legById(id);return `<a class="out-leg" href="#legislators-${esc(id)}" data-info="leg:${esc(id)}">${l&&legPhoto(l)?`<img src="${esc(legPhoto(l))}" alt="" loading="lazy">`:''}<span>${esc(outLegName(id))}</span></a>`};
function outBill(key){if(!key)return '';const b=BYKEY[outKey(key)];const [ses,num]=key.split('/');
  return `<a class="billnum" href="${b?billHref(b):`#bill-${ses}-${num}`}" title="${esc(b?b.title:'')}">${esc(b?billLabel(b):shortNum(num))}</a>`}
const outMe=()=>[ME.user,ME.display].filter(Boolean).map(x=>x.toLowerCase());
const outMeName=()=>PEOPLE.find(p=>outMe().includes(p.toLowerCase()))||ME.user;
function outMine(it){const me=outMe();if(it.kind==='wish')return wishMine(it);const ow=String(it.kind==='meet'?(it.who||[])[0]||'':it.owner||'').toLowerCase();
  return me.includes(ow)||(it.kind==='meet'&&(it.who||[]).some(w=>me.includes(String(w).toLowerCase())))||(!ow&&it.by===ME.user)}
function outIsOpen(it){if(it.kind==='wish')return !['passed','parked'].includes(it.status);if(it.kind==='rumor')return it.status!=='dead';if(it.kind==='todo')return !it.done;return it.kind==='review'?revTurn(it)!=='closed':it.kind==='ask'?['open','committed'].includes(it.status):it.kind==='amend'?!['adopted','dropped'].includes(it.status):['meet','other'].includes(it.kind)?!!it.followup&&!it.done:it.kind==='interim'?it.status!=='done':it.status!=='given'}
const outDue=it=>it.kind==='review'?(revTurn(it)==='us'?it.backBy||'':it.due||''):['meet','other'].includes(it.kind)?it.followup||'':it.kind==='interim'?it.date||'':it.dueDone?'':it.due||'';
const outDate=s=>s?fmtLong(pd(s+'T00:00')):'';
const outShort=s=>{if(!s)return '';const d=pd(s.slice(0,10)+'T00:00');return `${MONTHS_AP[d.getMonth()]} ${d.getDate()}${d.getFullYear()!==TODAY.getFullYear()?', '+d.getFullYear():''}`};
function outDueTag(it){const d=outDue(it);if(!d||!outIsOpen(it))return '';
  return `<span class="pill ${d<todayStr?'warn':d===todayStr?'pass':'muted'}">${ic('clock')}${d<todayStr?'Overdue · ':d===todayStr?'Today':''}${d===todayStr?'':esc(outShort(d))}</span>`}
async function outSave(kind,id,item,msg){const j=await api('outreach',{kind,id:id||'',item});OUT=j.items;if(msg)toast(msg);return j}

// ---------- a simpler picker for long lists (legislators, divisions, people)
// Shows only what's chosen, as chips. Type to find more; suggestions (the bill's sponsors or divisions) are one click.
// Each chip carries a checked checkbox, so forms read it the same way as a list of checkboxes.
const CPK={};
const outLegItems=()=>outLegs().map(l=>({v:l.id,l:`${l.house==='H'?'Rep.':'Sen.'} ${l.name}`,sub:`${l.party||''} · ${l.house==='H'?'HD':'SD'} ${l.district}${l.counties?' · '+l.counties:''}`,img:typeof legPhoto==='function'?legPhoto(l):''}));
const outDivItems=()=>secList().filter(x=>x.bills).map(x=>({v:x.id,l:x.name,sub:deptName(x.dept),c:deptColor(x.dept)}));
function cpkChip(id,v){const it=(CPK[id]||[]).find(x=>x.v===v)||{v,l:v};
  return `<span class="cpk-chip" data-v="${esc(v)}">${it.img?`<img src="${esc(it.img)}" alt="" loading="lazy">`:it.c?`<span class="dot" style="--c:${it.c}"></span>`:''}<input type="checkbox" value="${esc(v)}" checked hidden>${esc(it.l)}<button type="button" class="cpk-x" aria-label="Remove ${esc(it.l)}">×</button></span>`}
function chipPicker(id,items,selected,ph){CPK[id]=items;
  return `<div class="cpk" id="${id}"><div class="cpk-box"><span class="cpk-chips">${(selected||[]).map(v=>cpkChip(id,v)).join('')}</span><input id="${id}-q" class="cpk-q" type="search" autocomplete="off" placeholder="${esc(ph||'Type to add…')}" role="combobox" aria-expanded="false" aria-controls="${id}-list"><div class="cpk-list" id="${id}-list" role="listbox" hidden></div></div>
   <div class="cpk-sugg" hidden></div>
   <button type="button" class="linkbtn tiny cpk-all">Browse the whole list</button></div>`}
function chipSuggest(id,vals,label){const el=$(id);if(!el)return;const box=el.querySelector('.cpk-sugg');const have=[...el.querySelectorAll('.cpk-chip')].map(c=>c.dataset.v);
  const v=(vals||[]).filter(x=>x&&!have.includes(x)&&(CPK[id]||[]).some(i=>i.v===x));
  box.hidden=!v.length;box.innerHTML=v.length?`<span class="tiny muted">${esc(label||'Suggested')}:</span> ${v.map(x=>{const it=CPK[id].find(i=>i.v===x);return `<button type="button" class="cpk-s" data-v="${esc(x)}">+ ${esc(it.l)}</button>`}).join('')}${v.length>1?`<button type="button" class="linkbtn tiny cpk-sall">Add all</button>`:''}`:''}
function bindChipPickers(root){
  root.querySelectorAll('.cpk:not(.bp)').forEach(el=>{const id=el.id,q=el.querySelector('.cpk-q'),list=el.querySelector('.cpk-list'),chips=el.querySelector('.cpk-chips');let hi=0,shown=[];
    const have=()=>[...el.querySelectorAll('.cpk-chip')].map(c=>c.dataset.v);
    const add=v=>{if(!have().includes(v))chips.insertAdjacentHTML('beforeend',cpkChip(id,v));const s=el.querySelector(`.cpk-s[data-v="${CSS.escape(v)}"]`);if(s)s.remove();const sb=el.querySelector('.cpk-sugg');if(sb&&!sb.querySelector('.cpk-s'))sb.hidden=true};
    const paint=(all)=>{const t=q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);const h=have();
      shown=(CPK[id]||[]).filter(i=>!h.includes(i.v)&&(all||t.length&&t.every(w=>(i.l+' '+(i.sub||'')).toLowerCase().includes(w))));if(!all)shown=shown.slice(0,8);
      hi=Math.min(hi,Math.max(0,shown.length-1));list.hidden=!shown.length&&!(t.length&&!all);q.setAttribute('aria-expanded',String(!list.hidden));
      let g=null;list.innerHTML=shown.length?shown.map((i,n)=>{const grp=all&&i.sub&&id.includes('divisions')&&i.sub!==g?`<div class="cpk-g">${esc(g=i.sub)}</div>`:'';return `${grp}<div class="cpk-o ${n===hi?'on':''}" role="option" data-v="${esc(i.v)}" aria-selected="${n===hi}">${i.img?`<img src="${esc(i.img)}" alt="" loading="lazy">`:i.c?`<span class="dot" style="--c:${i.c}"></span>`:''}<span>${esc(i.l)}${i.sub&&!(all&&id.includes('divisions'))?`<small>${esc(i.sub)}</small>`:''}</span></div>`}).join(''):'<div class="cpk-none">No match. Try another spelling.</div>'};
    q.oninput=()=>{hi=0;paint(false)};
    q.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();hi=Math.min(hi+1,shown.length-1);paint(list.dataset.all==='1')}else if(e.key==='ArrowUp'){e.preventDefault();hi=Math.max(0,hi-1);paint(list.dataset.all==='1')}
      else if(e.key==='Enter'){if(!list.hidden&&shown[hi]){e.preventDefault();add(shown[hi].v);q.value='';list.dataset.all='';paint(false)}}else if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();list.hidden=true;list.dataset.all=''}
      else if(e.key==='Backspace'&&!q.value){const c=chips.lastElementChild;if(c)c.remove()}};
    list.onmousedown=e=>{const o=e.target.closest('.cpk-o');if(!o)return;e.preventDefault();add(o.dataset.v);q.value='';if(list.dataset.all==='1')paint(true);else{list.hidden=true;q.focus()}};
    q.onblur=()=>setTimeout(()=>{if(!el.contains(document.activeElement)){list.hidden=true;list.dataset.all=''}},150);
    el.querySelector('.cpk-all').onclick=()=>{const open=list.dataset.all==='1'&&!list.hidden;list.dataset.all=open?'':'1';if(open)list.hidden=true;else{q.value='';paint(true)}};
    el.onclick=e=>{const x=e.target.closest('.cpk-x');if(x){x.parentElement.remove();q.focus();return}
      const sg=e.target.closest('.cpk-s');if(sg){add(sg.dataset.v);return}
      if(e.target.closest('.cpk-sall')){[...el.querySelectorAll('.cpk-s')].forEach(b=>add(b.dataset.v));return}
      if(e.target.closest('.cpk-box')&&!e.target.closest('.cpk-list')&&e.target!==q)q.focus()};
  });
}


// ---------- which bill something is about: type a number or words from a title, pick from the list, or keep what you typed
// as a title of your own until there's a bill.
const BP={};
let FILEKEY={sig:'',m:new Map()};
// A bill file's entries follow it to its number.
function outKey(k){if(!/\/F-/.test(k||''))return k;const S=k.split('/')[0],sig=S+(BILLS[S]||[]).length;if(FILEKEY.sig!==sig)FILEKEY={sig,m:new Map((BILLS[S]||[]).filter(b=>b.tid).map(b=>[`${S}/F-${b.tid}`,b.key]))};return FILEKEY.m.get(k)||k}
const bpNorm=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function billSearch(q,limit=9){
  q=String(q||'').trim();if(!q)return [];
  const num=bpNorm(q).replace(/^([a-z]+) ?0*(\d+)$/,'$1$2'),words=bpNorm(q).split(' ').filter(Boolean),out=[];
  for(const b of allRows(UI.session)){const n=b.num?bpNorm(shortNum(b.num)).replace(' ',''):'',t=bpNorm(b.title);
    const s=n&&n===num?0:n&&n.startsWith(num)?1:t.startsWith(bpNorm(q))?2:words.every(w=>t.includes(w))?3:words.every(w=>(t+' '+bpNorm(b.sponsor)).includes(w))?4:-1;
    if(s>=0)out.push([s+(b.file?.5:0),b])}
  return out.sort((a,b)=>a[0]-b[0]||SORTS.num(a[1],b[1])).slice(0,limit).map(x=>x[1]);
}
const outTitles=()=>[...new Set(outGroups().filter(g=>!g.b&&g.name).map(g=>g.name))];
const bpChip=x=>`<span class="cpk-chip bp-chip" data-k="${esc(x.k||'')}" data-t="${esc(x.t||'')}">${x.k?ic(BYKEY[x.k]&&!BYKEY[x.k].file?'list':'file'):ic('pencil')}<span>${esc(x.k?outBillName(x.k):x.t)}</span>${x.k?'':'<small>not a bill yet</small>'}<button type="button" class="cpk-x" aria-label="Remove">×</button></span>`;
const outBillName=k=>{const b=BYKEY[outKey(k)];return b?(b.file?b.title:`${billLabel(b)} ${b.title}`):shortNum(String(k).split('/')[1]||k)};
function billPick(id,sel,{multi=false,titles=true}={}){BP[id]={multi,titles};
  return `<div class="cpk bp" id="${id}"><div class="cpk-box">${ic('search')}<span class="cpk-chips">${(sel||[]).map(bpChip).join('')}</span><input id="${id}-q" class="cpk-q" type="search" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="${id}-list" placeholder="${titles?'Bill number, or words from a title…':'Bill number or title…'}"><div class="cpk-list" id="${id}-list" role="listbox" hidden></div></div></div>`}
const bpRead=id=>[...($(id)?$(id).querySelectorAll('.bp-chip'):[])].map(c=>c.dataset.k?{k:c.dataset.k}:{t:c.dataset.t});
function bpBind(id,onpick){
  const el=$(id);if(!el)return;const o=BP[id],q=$(id+'-q'),list=$(id+'-list'),chips=el.querySelector('.cpk-chips');let opts=[],hi=0;
  const sync=()=>{const full=!o.multi&&chips.children.length>0;q.hidden=full;if(onpick)onpick(bpRead(id))};
  const add=x=>{if(!o.multi)chips.innerHTML='';if(!bpRead(id).some(y=>(x.k&&y.k===x.k)||(x.t&&y.t===x.t)))chips.insertAdjacentHTML('beforeend',bpChip(x));q.value='';list.hidden=true;sync();if(o.multi)q.focus()};
  const paint=()=>{const v=q.value.trim();opts=billSearch(v).map(b=>({k:b.key,b}));
    if(o.titles&&v){const have=outTitles().filter(t=>bpNorm(t).includes(bpNorm(v))).slice(0,3);opts.push(...have.map(t=>({t,old:true})));if(!have.some(t=>bpNorm(t)===bpNorm(v)))opts.push({t:v})}
    hi=Math.min(hi,Math.max(0,opts.length-1));list.hidden=!v;q.setAttribute('aria-expanded',String(!list.hidden));
    list.innerHTML=opts.map((x,i)=>`<div class="cpk-o ${i===hi?'on':''}" role="option" aria-selected="${i===hi}" data-i="${i}">${x.b?`${ic(x.b.file?'file':'list')}<span><b>${esc(x.b.file?'Bill file':billLabel(x.b))}</b> ${esc(x.b.title)}<small>${esc(x.b.sponsor||'')}</small></span>`:`${ic('pencil')}<span>${x.old?esc(x.t):`Use “${esc(x.t)}” as the title`}<small>${x.old?'Already in Outreach, not a bill yet':'You can tie it to the bill once it’s published'}</small></span>`}</div>`).join('')||'<div class="cpk-none">No bill matches.</div>'};
  q.oninput=()=>{hi=0;paint()};
  q.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();hi=Math.min(hi+1,opts.length-1);paint()}else if(e.key==='ArrowUp'){e.preventDefault();hi=Math.max(0,hi-1);paint()}else if(e.key==='Enter'){if(!list.hidden&&opts[hi]){e.preventDefault();add(opts[hi])}}else if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();list.hidden=true}else if(e.key==='Backspace'&&!q.value&&chips.lastElementChild){chips.lastElementChild.remove();sync()}};
  list.onmousedown=e=>{const x=e.target.closest('.cpk-o');if(x){e.preventDefault();add(opts[+x.dataset.i])}};
  q.onblur=()=>setTimeout(()=>{if(document.activeElement===q)return;list.hidden=true;
    // Typed and moved on without picking: an exact bill number counts as the bill, anything else as a title.
    const v=q.value.trim();if(!v)return;const k=billNumQ(v)?normBill(v,UI.session):'';if(k&&BYKEY[k])add({k});else if(o.titles)add({t:v})},160);
  el.querySelector('.cpk-box').addEventListener('click',e=>{const x=e.target.closest('.cpk-x');if(x){x.parentElement.remove();sync();q.focus();return}if(!e.target.closest('.cpk-list')&&!q.hidden)q.focus()});
  sync();
}

// ---------- the one form
const OUT_LABEL={rumor:'rumored bill',wish:'wish list idea',review:'draft to review',meet:'conversation',ask:'ask',amend:'amendment',interim:'study item',testimony:'testimony',other:'entry',todo:'to-do'};
const OUT_ICON={meet:'users',ask:'flag',amend:'pencil',review:'file',other:'list',testimony:'mic',rumor:'news',wish:'star',interim:'calendar',todo:'check'};
const OUT_COLOR={meet:'#2f6f9f',ask:'#8a4b08',amend:'#6b4fa0',review:'#0f6b5c',other:'#5b6672',testimony:'#9b1c2e',rumor:'#8a6d1a',wish:'#b07a10',interim:'#3a5ca6',todo:'#2e7d46'};
const outIc=k=>`<span class="oi" style="--c:${OUT_COLOR[k]||'#5b6672'}">${ic(OUT_ICON[k]||'list')}</span>`;
// The choices at the top of the form: [kind, name, what it's for]
const OUT_TYPES=[['meet','Conversation','A meeting, call, email, text, or hallway talk'],['ask','Ask','Something you asked a legislator to do'],['amend','Amendment','Language the office wants changed'],['review','Draft to review','A draft for the divisions to comment on'],['testimony','Testimony','Write what the office will say in committee'],['other','Something else','Anything worth a line in the log']];
const OUT_TYPES2=[['rumor','Rumored bill','A bill someone says is coming'],['wish','Wish list idea','A change the office wants in a future session'],['interim','Study item','What an interim committee is studying']];
const OUT_OPTS={
  askType:[['amendment','Amend the bill'],['hold','Hold or circle it'],['sponsor','Run or sponsor a bill'],['vote','Vote a certain way'],['meeting','Meet with us'],['other','Something else']],
  meetMode:[['person','Meeting'],['call','Phone call'],['email','Email'],['text','Text message'],['hallway','Hallway'],['event','Event']],
  rumorConf:[['whisper','Just a whisper'],['likely','Likely'],['confirmed','Confirmed (the sponsor or drafter said so)']],
  rumorStatus:[['heard','Heard'],['watching','Watching'],['confirmed','Confirmed'],['filed','Bill file opened'],['numbered','Numbered'],['dead','Didn’t happen']],
  askStatus:[['open','Open'],['committed','They committed'],['done','Done'],['declined','Declined']],
  amendStatus:[['idea','Idea'],['requested','Requested'],['drafted','Drafted'],['adopted','Adopted'],['dropped','Dropped']],
  interimStatus:[['watch','Watching'],['prepping','Preparing'],['presented','Presented'],['done','Done']],
  role:[['drafter','Drafting attorney (LRGC)'],['sponsor','Sponsor'],['stakeholder','Stakeholder'],['office','Our own language (going to a sponsor or drafter)']],
  wishList:[['office','OAG wish list'],['client','Client wish list'],['outside','Outside idea']],
  wishStatus:[['idea','Idea'],['drafting','Writing the language'],['ready','Language ready'],['sent','Sent to sponsor or drafter'],['filed','Bill file opened'],['numbered','Numbered bill'],['passed','Passed'],['parked','Parked']]};
const OUT_MODE_L=Object.fromEntries(OUT_OPTS.meetMode);
// [field, label, type, options]. "subject" is the bill picker: it fills in the bill (or bills) or the title.
const OUT_FIELDS={
  meet:[['subject','What was it about?','subject'],['mode','How','modes'],['legs','Who did you talk with?','legs'],['others','Anyone else (staff, stakeholders)','text'],['topic','What happened, in a line','text'],['notes','Details','area'],['date','When','date'],['who','From the office','people'],['followup','Follow up by','date'],['done','Follow-up is done','check']],
  ask:[['subject','Which bill?','subject'],['leg','Who did you ask?','leg'],['type','Kind of ask','select','askType'],['ask','What did you ask for?','area'],['status','Where it stands','select','askStatus'],['committed','What they said','area'],['owner','Who’s following up','person'],['due','Follow up by','date']],
  amend:[['subject','Which bill?','subject'],['lines','Page and lines','text'],['from','Asked of (sponsor, drafting attorney…)','text'],['change','What should change?','area'],['why','Why the office wants it','area'],['status','Where it stands','select','amendStatus'],['owner','Who’s following up','person'],['due','Needed by','date']],
  review:[['subject','Which bill or draft?','subject'],['version','Version','text'],['link','Link to the draft','text'],['received','Received','date'],['from','Who sent it','text'],['fromRole','They are the','select','role'],['fromEmail','Their email (for sending the feedback back)','text'],['divisions','Divisions to review it','divisions'],['notes','What the divisions should look for (goes in their email)','area'],['due','Comments due from divisions','date'],['backBy','Needs to go back by','date'],['owner','Point of contact','person'],['legs','Copy these legislators on the feedback','legs']],
  other:[['subject','What was it about?','subject'],['what','What happened, in a line','text'],['notes','Details','area'],['date','When','date'],['owner','Who’s following up','person'],['followup','Follow up by','date'],['done','Follow-up is done','check']],
  testimony:[['subject','Which bill?','subject']],
  todo:[['text','What needs doing?','text'],['subject','About (optional)','subject'],['due','By','date'],['owner','For','person']],
  rumor:[['summary','What would the bill do?','text'],['sponsor','Who’s said to be carrying it','leg'],['confidence','How sure','select','rumorConf'],['heard','When we heard','date'],['source','How we heard (who said it, where)','text'],['details','What we know','area'],['divisions','Divisions it would touch','divisions'],['status','Where it stands','select','rumorStatus'],['owner','Point of contact','person'],['keywords','Words to watch for in new bill files','text'],['session','For the session','session'],['subject','The bill, once there is one','subject']],
  wish:[['summary','The idea, in a line','text'],['list','Which list','select','wishList'],['priority','Priority','check'],['details','What it would do and why','area'],['team','OAG team, client, or group','text'],['division','Division it belongs to','division'],['status','Where it stands','select','wishStatus'],['todo','To do','text'],['next','Next steps','area'],['poc','Point of contact','personText'],['session','For the session','session'],['sponsor','Sponsor','leg'],['drafter','Drafting attorney (LRGC)','text'],['drafterEmail','Drafting attorney’s email','text'],['subject','The bill, once there is one','subject']],
  interim:[['com','Interim committee','com'],['topic','Study item or topic','text'],['date','Meeting date','date'],['division','Division most affected','division'],['owner','Who’s preparing','person'],['status','Where it stands','select','interimStatus'],['link','Agenda or materials link','text'],['notes','Notes','area']]};
// Fields folded under "More details", so each kind asks for only a few things at first.
const OUT_MORE={meet:['others','notes','date','who','done'],ask:['type','status','committed'],amend:['why','from','status'],review:['version','link','received','fromRole','backBy','owner','legs'],other:['date','owner','done'],rumor:['source','details','divisions','status','owner','keywords','session','subject'],wish:['priority','team','division','status','todo','next','session','sponsor','drafter','drafterEmail','subject'],interim:['status','link','notes']};
const outLegs=()=>(LEGS||[]).filter(l=>l.id).slice().sort((a,b)=>(a.house+a.name.split(' ').slice(-1)[0]).localeCompare(b.house+b.name.split(' ').slice(-1)[0]));
const outInterims=()=>(typeof loadComs==='function'?loadComs():[]).filter(c=>/interim/i.test(c.name)).sort((a,b)=>a.name.localeCompare(b.name));
function outField([f,label,type,opt],v,cur,kind){
  const id='of-'+f;let input,lab=id;
  if(type==='check')return `<label class="check"><input type="checkbox" id="${id}" ${v?'checked':''}><span>${label}</span></label>`;
  if(type==='subject'){const multi=['meet','other'].includes(kind),bills=(multi?cur.bills||(cur.bill?[cur.bill]:[]):[cur.bill||(cur.bills||[])[0]]).filter(Boolean);
    const t=bills.length?'':cur.subj||(kind==='review'?cur.title:'')||'';input=billPick(id,[...bills.map(k=>({k:outKey(k)})),...(t?[{t}]:[])],{multi,titles:!['rumor','wish','testimony'].includes(kind)});lab=id+'-q'}
  else if(type==='modes')input=`<div class="seg ql-mode" role="radiogroup" aria-label="${label}">${OUT_OPTS.meetMode.map(([k,l])=>`<label><input type="radio" name="ofMode" value="${k}" ${(v||'person')===k?'checked':''}><span>${esc(l)}</span></label>`).join('')}</div>`;
  else if(type==='area')input=`<textarea id="${id}" rows="3">${esc(v||'')}</textarea>`;
  else if(type==='date')input=`<input type="date" id="${id}" value="${esc(v||'')}">`;
  else if(type==='select')input=`<select id="${id}">${OUT_OPTS[opt].map(([k,l])=>`<option value="${k}" ${v===k?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  else if(type==='leg')input=`<select id="${id}"><option value="">Choose…</option>${['H','S'].map(h=>`<optgroup label="${h==='H'?'House':'Senate'}">${outLegs().filter(l=>l.house===h).map(l=>`<option value="${l.id}" ${v===l.id?'selected':''}>${esc(l.name)} (${esc(l.party||'')}, ${h==='H'?'HD':'SD'} ${esc(l.district)})</option>`).join('')}</optgroup>`).join('')}</select>`;
  else if(type==='legs'){input=chipPicker(id,outLegItems(),v||[],'Type a legislator’s name…');lab=id+'-q'}
  else if(type==='people'){input=chipPicker(id,PEOPLE.slice().sort(byPeople).map(p=>({v:p,l:pn(p)})),v||[],'Type a name…');lab=id+'-q'}
  else if(type==='person')input=`<select id="${id}"><option value="">—</option>${[...new Set([...PEOPLE,...(v?[v]:[])])].sort(byPeople).map(p=>`<option value="${esc(p)}" ${v===p?'selected':''}>${esc(pn(p))}</option>`).join('')}</select>`;
  else if(type==='personText')input=`<input id="${id}" list="outPeopleDL" value="${esc(v||'')}" placeholder="Start typing a name"><datalist id="outPeopleDL">${PEOPLE.slice().sort(byPeople).map(p=>`<option value="${esc(pn(p))}">`).join('')}</datalist>`;
  else if(type==='divisions'){input=chipPicker(id,outDivItems(),v||[],'Type a section, like “Education” or “Criminal Appeals”…')+`<p class="tiny muted" style="margin:4px 0 0">Requests go to each section’s people under Hive → Settings → Sections and their emails.</p>`;lab=id+'-q'}
  else if(type==='session'){const ses=[...new Set([...(INDEX&&INDEX.sessions||[]).map(x=>x.id),...(()=>{const y=new Date().getFullYear();return [`${y}GS`,`${y+1}GS`,`${y+2}GS`]})()])].sort().reverse();
    input=`<select id="${id}"><option value="">Not decided</option>${ses.map(x=>`<option value="${x}" ${v===x?'selected':''}>${esc(sessName(x))}</option>`).join('')}</select>`}
  else if(type==='com')input=`<select id="${id}"><option value="">Choose…</option>${outInterims().map(c=>`<option value="${esc(c.id)}" ${v===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`;
  else if(type==='division')input=`<select id="${id}"><option value="">—</option>${secOptions(v||'',true)}</select>`;
  else input=`<input id="${id}" value="${esc(v||'')}">`;
  return `<div class="field ${['area','legs','people','divisions','subject','modes'].includes(type)||['topic','what','ask','summary','text'].includes(f)?'wide':''}" data-f="${f}"><label for="${lab}">${label}</label>${input}</div>`;
}
const outParseBills=t=>[...new Set(String(t||'').split(/[,;]+/).map(x=>typeof normBill==='function'?normBill(x.trim(),UI.session):'').filter(Boolean))];
const outCan=k=>canOutreach()||(canInterim()&&['rumor','wish','interim','review'].includes(k));
// What's in the form now, so switching from one kind to another keeps what was typed.
function outRead(kind){const o={};
  for(const [f,,type] of OUT_FIELDS[kind]||[]){
    if(type==='subject'){const l=bpRead('of-subject'),bills=l.filter(x=>x.k).map(x=>x.k),t=(l.find(x=>x.t)||{}).t||'';if(['meet','other'].includes(kind))o.bills=bills;else o.bill=bills[0]||'';o.subj=t;if(kind==='review')o.title=t;continue}
    if(type==='modes'){o.mode=(document.querySelector('#outForm input[name=ofMode]:checked')||{}).value||'person';continue}
    const el=$('of-'+f);if(!el)continue;o[f]=type==='check'?el.checked:['legs','people','divisions'].includes(type)?[...el.querySelectorAll('input:checked')].map(x=>x.value):el.value}
  return o}
// The same thing under another kind's field names.
function outCarry(o){const c={...o};c.bills=o.bills||(o.bill?[o.bill]:[]);c.bill=o.bill||(o.bills||[])[0]||'';const line=o.topic||o.what||o.ask||o.change||o.summary||o.text||'';for(const f of ['topic','what','ask','change','summary','text'])c[f]=c[f]||line;c.legs=o.legs&&o.legs.length?o.legs:[o.leg||o.sponsor].filter(Boolean);c.leg=o.leg||(o.legs||[])[0]||o.sponsor||'';c.sponsor=o.sponsor||c.leg;c.followup=o.followup||(o.due||'');c.due=o.due||o.followup||'';c.subj=o.subj||o.title||'';c.title=c.subj;return c}
function outDialog(kind,it,pre){
  let k=kind,cur={...(pre||{}),...(it||{})};
  let dlg=$('outDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='outDlg';dlg.className='olog-dlg';document.body.appendChild(dlg)}
  const draw=()=>{
    const d={...cur};if(k==='meet'||k==='other'){if(!d.date)d.date=todayStr;if(k==='meet'&&!(d.who||[]).length)d.who=[outMeName()]}
    if(k==='review'&&!d.received)d.received=todayStr;if(k==='rumor'&&!d.heard)d.heard=todayStr;if(!it&&!d.owner)d.owner=outMeName();
    const F=OUT_FIELDS[k],more=(OUT_MORE[k]||[]),vis=F.filter(f=>!more.includes(f[0])),fold=F.filter(f=>more.includes(f[0]));
    const tile=([t,l,s])=>outCan(t)?`<label class="ot ${t===k?'on':''}" style="--c:${OUT_COLOR[t]}" title="${esc(s)}"><input type="radio" name="otKind" value="${t}" ${t===k?'checked':''}>${ic(OUT_ICON[t])}<span>${esc(l)}</span></label>`:'';
    const about=([...OUT_TYPES,...OUT_TYPES2].find(x=>x[0]===k)||[])[2];
    dlg.innerHTML=`<form method="dialog" id="outForm"><div class="ol-top"><h2>${it?`Edit ${OUT_LABEL[k]}`:k==='todo'?'Add a to-do':'Log something'}</h2><button type="button" class="btn sm" id="outCancel" aria-label="Close">${ic('x')}</button></div>
     ${it||k==='todo'?'':`<div class="ot-row" role="radiogroup" aria-label="What are you logging?">${OUT_TYPES.map(tile).join('')}</div><div class="ot-row sm"><span class="tiny muted">Before there’s a bill:</span>${OUT_TYPES2.map(tile).join('')}</div>${about?`<p class="small muted ot-about">${esc(about)}.</p>`:''}`}
     <div class="out-form">${vis.map(f=>outField(f,d[f[0]],d,k)).join('')}</div>
     ${fold.length?`<details class="ol-more" ${it?'open':''}><summary>More details</summary><div class="out-form">${fold.map(f=>outField(f,d[f[0]],d,k)).join('')}</div></details>`:''}
     <div class="ol-foot"><span>${it&&(isAdmin()||it.by===ME.user)?`<button type="button" class="btn danger" id="outDel">Delete</button>`:''}</span><span>${!it&&['meet','ask','amend'].includes(k)?`<button type="button" class="btn" id="outMailToo">${ic('mail')}Save and write an email</button>`:''}<button class="btn primary" id="outSave">${it?'Save':k==='testimony'?'Open the testimony builder':k==='todo'?'Add it':'Log it'}</button></span></div></form>`;
    bindChipPickers(dlg);
    // Suggestions follow the bill: its sponsors to talk with or copy, its divisions to review it.
    const sugg=l=>{const b=BYKEY[outKey((l.find(x=>x.k)||{}).k||'')];
      if($('of-legs'))chipSuggest('of-legs',b?[b.spId,b.flId].filter(Boolean):[],'The bill’s sponsors');
      if($('of-divisions'))chipSuggest('of-divisions',b?divsOf(b):[],'Where the bill is routed');
      if($('of-leg')&&!$('of-leg').value&&b&&b.spId)$('of-leg').value=b.spId};
    bpBind('of-subject',sugg);
    dlg.querySelectorAll('input[name=otKind]').forEach(r=>r.onchange=()=>{cur=outCarry({...cur,...outRead(k)});k=r.value;draw();const n=dlg.querySelector('input[name=otKind]:checked');if(n)n.focus()});
    $('outCancel').onclick=()=>dlg.close();
    if($('outDel'))$('outDel').onclick=async()=>{if(!confirm(`Delete this ${OUT_LABEL[k]}?`))return;try{const j=await api('outreach',{action:'delete',id:it.id});OUT=j.items;dlg.close();toast('Deleted');route(true)}catch(e){toast(e.message)}};
    const save=async mail=>{const q=$('of-subject-q');if(q&&q.value.trim()&&!q.hidden){const v=q.value.trim(),key=billNumQ(v)?normBill(v,UI.session):'';const chips=$('of-subject').querySelector('.cpk-chips');if(key&&BYKEY[key])chips.insertAdjacentHTML('beforeend',bpChip({k:key}));else if(BP['of-subject'].titles)chips.insertAdjacentHTML('beforeend',bpChip({t:v}));q.value=''}
      const item={...(it||{}),...outRead(k)};
      if(k==='testimony'){const b=BYKEY[item.bill];if(!b||b.file){toast('Pick a numbered bill.');return}dlg.close();TESTOPEN=b.key;PENDJUMP={key:b.key,tab:'hearings',id:'testimony'};location.hash=billHref(b);route();return}
      const about=item.bill||(item.bills||[]).length||item.subj||item.title;
      const need=k==='meet'?(!(item.legs||[]).length&&!item.others?'Pick who you talked with.':!about&&!item.topic?'Say what it was about.':''):k==='ask'?(!item.leg?'Pick who you asked.':!item.ask?'Write what you asked for.':''):k==='amend'?(!about?'Pick the bill, or type a title.':!item.change?'Describe the change.':''):k==='review'?(!about?'Pick the bill or bill file, or type a title for the draft.':''):k==='other'?(!item.what?'Write what happened.':''):k==='todo'?(!item.text?'Write what needs doing.':''):['wish','rumor'].includes(k)?(!item.summary?'Write it in a line.':''):(!item.com||!item.topic?'Pick the committee and the topic.':'');
      if(need){toast(need);return}
      if(k==='review'){const b=BYKEY[item.bill];item.label=b&&!b.file?billLabel(b):'';if(b)item.title=b.title;if(b&&!item.legs.length&&b.spId)item.legs=[b.spId]}
      if(it&&['ask','amend'].includes(k)&&it.due!==item.due)item.dueDone=false;
      if(it&&['meet','other'].includes(k)&&item.followup&&it.followup!==item.followup)item.done=false;
      try{const j=await outSave(k,it?it.id:'',item,it?'Saved':k==='todo'?'Added to the to-do list':'Logged');dlg.close();
        if(it&&k==='wish'&&$('wishDlg')&&$('wishDlg').open)wishOpen(it.id);if(it&&k==='review'&&$('revDlg')&&$('revDlg').open)revOpen(it.id);
        if(!it&&k==='review')setTimeout(()=>revOpen(j.id),60);
        route(true);if(mail){const n=OUT.find(x=>x.id===j.id);if(n)outMailFor(n)}}catch(err){toast(err.message)}};
    $('outForm').onsubmit=e=>{e.preventDefault();save(false)};if($('outMailToo'))$('outMailToo').onclick=()=>save(true);
  };
  draw();if(!dlg.open)dlg.showModal();
  const f=dlg.querySelector(cur.bill||(cur.bills||[]).length||cur.subj?'.out-form textarea,.out-form input:not([type=radio]):not([hidden]):not([type=search])':'#of-subject-q,.out-form input');if(f)setTimeout(()=>f.focus(),30);
}

// ---------- the main page: one line for each bill, or title that isn't a bill yet
const OUT_FILT=[['','Everything','list'],['meet','Conversations','users'],['ask','Asks','flag'],['amend','Amendments','pencil'],['drafts','Drafts','file'],['testimony','Testimony','mic'],['title','Not a bill yet','news']];
let OUTQ='',OUTF='',OUTMORE=60;
function outItemKeys(it){
  const bills=(it.bills&&it.bills.length?it.bills:[it.bill]).filter(Boolean).map(outKey);if(bills.length)return [...new Set(bills)];
  // A draft made from a rumored bill or a wish list idea belongs with it.
  const from=it.kind==='review'&&(it.rumor||it.wish)&&(OUT||[]).find(x=>x.id===(it.rumor||it.wish));if(from)return outItemKeys(from);
  const t=it.subj||it.title||it.summary||'';return ['t:'+bpNorm(t||(it.kind==='meet'?'General conversations':it.kind==='ask'?'General asks':'Everything else'))]}
const outItemTitle=it=>it.subj||it.title||it.summary||(it.kind==='meet'?'General conversations':it.kind==='ask'?'General asks':'Everything else');
let OUTG={sig:'',g:[]};
function outGroups(){
  const L=outLoad();if(!L)return [];const sig=actSig()+'|'+UI.session+(BILLS[UI.session]||[]).length+(FILES[UI.session]||[]).length;if(OUTG.sig===sig)return OUTG.g;
  const m=new Map();
  for(const it of L){if(it.kind==='interim'||(it.kind==='todo'&&(!it.done||it.nolog||!(it.bill||it.subj))))continue;
    // A wish list idea nobody has started on stays on the Wish list page.
    if(it.kind==='wish'&&!it.bill&&['idea','parked'].includes(it.status)&&!L.some(x=>x.wish===it.id))continue;
    for(const k of outItemKeys(it)){let g=m.get(k);if(!g){const b=k.startsWith('t:')?null:BYKEY[k]||null;g={key:k,b,isBill:!k.startsWith('t:'),name:k.startsWith('t:')?outItemTitle(it):'',items:[]};m.set(k,g)}g.items.push(it)}}
  for(const g of m.values()){g.items.sort((a,b)=>outWhen(b).localeCompare(outWhen(a)));g.last=g.items.map(x=>x.updated_at||'').sort().pop()}
  return (OUTG={sig,g:[...m.values()].sort((a,b)=>b.last.localeCompare(a.last))}).g;
}
const outWhen=it=>(it.kind==='meet'||it.kind==='other'?it.date&&it.date+'T'+String(it.created_at||'').slice(11):it.kind==='todo'?it.doneAt:it.created_at)||it.created_at||'';
const outTypeOf=it=>it.kind==='review'?'drafts':it.kind;
const outHay=g=>[g.name,...g.items.flatMap(it=>[it.topic,it.subj,it.notes,it.others,it.ask,it.committed,it.change,it.why,it.lines,it.from,it.version,it.title,it.summary,it.details,it.source,it.keywords,it.what,it.text,it.testifier,it.next,it.poc,it.team,pn(it.owner||''),pn(it.by),...(it.who||[]).map(pn),...[...(it.legs||[]),it.leg,it.sponsor].filter(Boolean).map(outLegName),...(it.divisions||[]).map(divName),...Object.values(it.reqs||{}).flatMap(r=>[r.comments,r.lang,r.by])])].filter(Boolean).join(` ${DocketSearch.SEC} `);
// The Bills page's own search (numbers, titles, sponsors, Code sections, words in the bill, connectors), plus everything
// written down in Outreach.
function outFind(l){
  if(!OUTQ.trim())return l;const keep=FLT.find;FLT.find=OUTQ;
  try{const T=searchTerms();return l.filter(g=>{if(g.b&&(detailHit(g.b,T)||matchesFor(g.b).length||T.some(t=>t.q&&whereHit(g.b,t))))return true;const h=outHay(g),lo=h.toLowerCase();return T.some(t=>t.q?DocketSearch.find(t.q,h):lo.includes(t.meta))})}
  finally{FLT.find=keep}}
const outPass=g=>(!OUTF||(OUTF==='title'?!g.isBill:g.items.some(it=>outTypeOf(it)===OUTF)))&&(!OUTMINE||g.items.some(outMine));
// Where a bill stands in Outreach: the one or two things worth knowing without opening it.
function outState(g){const out=[];
  for(const r of g.items.filter(x=>x.kind==='review')){const t=revTurn(r);if(t==='us')out.push(['warn','file',revAsked(r)?'Send the feedback back':'Send to divisions']);else if(t==='team')out.push(['muted','clock',`${revIn(r)} of ${revAsked(r)} divisions in`]);else if(t==='drafter')out.push(['muted','clock','With the drafter'])}
  const due=g.items.filter(x=>x.kind!=='review'&&outIsOpen(x)&&outDue(x)).sort((a,b)=>outDue(a).localeCompare(outDue(b)))[0];
  if(due){const d=outDue(due);out.push([d<todayStr?'warn':d===todayStr?'pass':'muted','clock',d<todayStr?`Overdue ${outShort(d)}`:d===todayStr?'Follow up today':`Follow up ${outShort(d)}`])}
  const am=g.items.find(x=>x.kind==='amend');if(am&&am.status==='adopted')out.push(['pass','check','Amendment adopted']);
  const as=g.items.filter(x=>x.kind==='ask'&&x.status==='committed');if(as.length)out.push(['pass','check','They committed']);
  const te=g.items.find(x=>x.kind==='testimony');if(te)out.push([TESTI_ST[te.status][0],'mic',TESTI_ST[te.status][1]]);
  return out.slice(0,3).map(([c,i,t])=>`<span class="pill ${c}">${ic(i)}${esc(t)}</span>`).join('')}
const outCounts=g=>{const n={};for(const it of g.items)n[it.kind]=(n[it.kind]||0)+1;return ['meet','ask','amend','review','testimony','rumor','wish','other','todo'].filter(k=>n[k]).map(k=>`<span class="oc" style="--c:${OUT_COLOR[k]}" title="${esc(plural(n[k],OUT_LABEL[k]==='entry'?'other entry':OUT_LABEL[k],OUT_LABEL[k]==='entry'?'other entries':OUT_LABEL[k]==='testimony'?'testimony drafts':OUT_LABEL[k]==='draft to review'?'drafts to review':''))}">${ic(OUT_ICON[k])}${n[k]}</span>`).join('')};
function outRow(g){
  const b=g.b,id='ol-'+g.key,open=KEEPOPEN.has(id),h=b&&!b.file?nextHearing(b):null;
  return `<details class="olog" data-keep="${esc(id)}" data-ol="${esc(g.key)}" ${open?'open':''}><summary>
     <span class="ol-main"><span class="ol-t">${g.isBill?`<b class="ol-num">${esc(b?billLabel(b):shortNum(g.key.split('/')[1]))}</b> `:''}${esc(b?b.title:g.name||'')}</span>
      <span class="ol-sub">${g.isBill?'':`<span class="pill gold">${ic('news')}Not a bill yet</span>`}${b&&posOf(b)?`<span class="pos" style="--c:${posColor(posOf(b))}">${esc(posName(posOf(b)))}</span>`:''}${h?`<span class="pill new">${ic('calendar')}Hearing ${esc(fmtMD(h.d))}</span>`:''}${outState(g)}</span></span>
     <span class="ol-r"><span class="ol-c">${outCounts(g)}</span><span class="tiny muted">${esc(actDay(g.last))}</span></span><span class="ol-car">${ic('chevron')||'▾'}</span></summary>
    <div class="ol-body">${open?outBody(g):''}</div></details>`;
}
const outPre=g=>esc(JSON.stringify(g.isBill?{bills:[g.key],bill:g.key,legs:g.b&&g.b.spId?[g.b.spId]:[],leg:g.b&&g.b.spId||''}:{subj:g.name,title:g.name}));
function outBody(g,view){
  const b=g.b,edit=!view;
  // Everything on one bill: the entries, newest first, then the log's own lines about them.
  const match=!g.isBill&&edit?outLikely(g):[];
  const lines=((view?actBill(b.key):actLoad(''))||[]).filter(r=>g.items.some(i=>i.id===r.item)||(g.isBill&&(r.bills||[]).some(k=>outKey(k)===g.key)));
  return `${edit?`<div class="ol-act"><button type="button" class="btn sm primary" data-outnew="meet" data-outpre="${outPre(g)}">${ic('plus')}Log something</button>${g.isBill&&b?`<button type="button" class="btn sm" data-outmailb="${esc(g.key)}">${ic('mail')}Send an email</button><a class="btn sm" href="${billHref(b)}">${ic('list')}Open the ${b.file?'bill file':'bill'}</a>${b.file?'':testiLink(b,'btn sm',g.items.some(x=>x.kind==='testimony')?'Testimony':'Build testimony')}`:`<button type="button" class="btn sm" data-outmailt="${esc(g.key)}">${ic('mail')}Send an email</button>`}</div>`:''}
   ${!g.isBill&&edit?`<div class="ol-link">${match.map(x=>`<div class="ol-match">${ic('search')}<span>Looks like <a href="${billHref(x.b)}">${esc(x.b.file?x.b.title:billLabel(x.b)+' '+x.b.title)}</a></span><button type="button" class="btn sm primary" data-ollink="${esc(g.key)}|${esc(x.b.key)}">That’s the bill</button></div>`).join('')}<button type="button" class="btn sm" data-oladd="${esc(g.key)}">${ic('merge')}Add the actual bill</button> <span class="tiny muted">Once it’s published, everything here moves under it.</span></div>`:''}
   <div class="oe-list">${g.items.map(it=>outEntry(it,view)).join('')}</div>
   ${lines.length?`<details class="ol-hist"><summary>${ic('clock')}Every change <span class="tiny muted">${lines.length}</span></summary><div class="act">${lines.slice(0,80).map(r=>actRow(r,true)).join('')}</div></details>`:''}`;
}
// Bills that look like something logged under its own title.
const outLikely=g=>intMatches({id:'g:'+g.key,summary:g.name,keywords:(g.items.find(x=>x.keywords)||{}).keywords||'',sponsor:(g.items.find(x=>x.sponsor)||{}).sponsor||'',status:''});
// One entry: what it was, in full, with the controls for its kind.
function outEntry(it,view){
  const own=!view&&outCan(it.kind),sel=(opts)=>own?`<select data-outstatus="${esc(it.id)}" aria-label="Where it stands">${opts.map(([k,t])=>`<option value="${k}" ${it.status===k?'selected':''}>${esc(t)}</option>`).join('')}</select>`:`<span class="pill muted">${esc((opts.find(x=>x[0]===it.status)||[,''])[1])}</span>`;
  const legs=(it.legs||[]).map(outLegChip).join(''),mail=own&&['meet','ask','amend'].includes(it.kind)?`<button type="button" class="btn sm" data-outmail="${esc(it.id)}">${ic('mail')}Email</button>`:'';
  let head='',body='',ctl='';
  if(it.kind==='meet'){head=`${esc(OUT_MODE_L[it.mode]||'Meeting')} with ${legs||esc(it.others||'')}${legs&&it.others?` <span class="small muted">and ${esc(it.others)}</span>`:''}`;body=`${it.topic?`<b>${esc(it.topic)}</b>`:''}${it.notes?`<div class="oe-n">${esc(it.notes)}</div>`:''}`;ctl=it.followup?(it.done?`<span class="pill pass">${ic('check')}Followed up</span>`:outDueTag(it)):''}
  else if(it.kind==='ask'){head=`Asked ${outLegChip(it.leg)}`;body=`<b>${esc(it.ask)}</b>${it.committed?`<div class="oe-n"><span class="muted">They said:</span> ${esc(it.committed)}</div>`:''}${it.notes?`<div class="oe-n">${esc(it.notes)}</div>`:''}`;ctl=sel(OUT_OPTS.askStatus)+outDueTag(it)}
  else if(it.kind==='amend'){head=`Amendment${it.lines?` <span class="small muted">${esc(it.lines)}</span>`:''}${it.from?` <span class="small muted">asked of ${esc(it.from)}</span>`:''}`;body=`<div class="oe-n">${esc(it.change)}</div>${it.why?`<div class="oe-n small muted">Why: ${esc(it.why)}</div>`:''}`;ctl=sel(OUT_OPTS.amendStatus)+outDueTag(it)}
  else if(it.kind==='review'){const t=revTurn(it);head=`Draft${it.version?` ${esc(it.version)}`:''} from ${esc(it.from||REV_ROLE[it.fromRole])}`;body=`<div class="small">${ic(t==='closed'?'check':t==='us'?'alert':'clock')}<b>${esc(REV_TURN[t])}</b>${revAsked(it)?` · ${revIn(it)} of ${revAsked(it)} divisions answered`:''} ${revFlag(it)}</div>${(it.divisions||[]).length?`<div class="rev-divs">${it.divisions.map(v=>revDiv(it,v)).join('')}</div>`:''}`;ctl=own?revNext(it)+`<button class="btn sm" data-rev="open" data-id="${esc(it.id)}">Open</button>`:''}
  else if(it.kind==='testimony'){head='Testimony';body=`<div class="small">${esc(it.testifier||'')}${it.hearing?` · ${esc(it.hearing)}`:''}</div>`;const b=BYKEY[outKey(it.bill)];ctl=`<span class="pill ${TESTI_ST[it.status][0]}">${TESTI_ST[it.status][1]}</span>${b&&!view&&canTestify()?testiLink(b,'btn sm','Open'):''}`}
  else if(it.kind==='rumor'){head=`Heard a bill is coming ${intConf(it)}`;body=`<b>${esc(it.summary)}</b>${it.source?`<div class="small muted">${esc(it.source)}</div>`:''}${it.details?`<div class="oe-n">${esc(it.details)}</div>`:''}${it.sponsor?outLegChip(it.sponsor):''}`;ctl=own?sel(OUT_OPTS.rumorStatus)+(OUT.some(x=>x.rumor===it.id&&revTurn(x)!=='closed')?'':`<button type="button" class="btn sm" data-intrev="${esc(it.id)}">Get the divisions’ input</button>`):''}
  else if(it.kind==='wish'){head='From the wish list';body=`<b>${esc(it.summary)}</b>`;ctl=wishPill(it)+(own?`<button type="button" class="btn sm" data-actopen="${esc(it.id)}">Open</button>`:'')}
  else if(it.kind==='todo'){head='Done';body=`${esc(it.text)}`;ctl=''}
  else{head='Logged';body=`<b>${esc(it.what||'')}</b>${it.notes?`<div class="oe-n">${esc(it.notes)}</div>`:''}`;ctl=it.followup?(it.done?`<span class="pill pass">${ic('check')}Followed up</span>`:outDueTag(it)):''}
  return `<div class="oe" style="--c:${OUT_COLOR[it.kind]}">${outIc(it.kind)}<div class="oe-b"><div class="oe-h">${head}<span class="tiny muted oe-w">${esc(outShort(outWhen(it)))} · ${esc(pn(it.kind==='todo'?it.doneBy||it.by:it.by))}${it.owner&&it.owner!==it.by&&it.kind!=='todo'?` · ${ic('user')}${esc(pn(it.owner))}`:''}</span></div>${body}
    <div class="oe-c">${ctl}${mail}${own&&!['testimony','wish','todo'].includes(it.kind)?`<button type="button" class="btn sm" data-outedit="${esc(it.id)}">${ic('pencil')}Edit</button>`:''}</div></div></div>`;
}

// ---------- the to-do list
let TODOALL=false,TODODONE=[];
// Every follow-up date and draft waiting on the office, as to-dos nobody has to type.
function outAuto(){const L=outLoad()||[],out=[];
  for(const it of L){
    if(it.kind==='review'&&revTurn(it)==='us')out.push({it,t:revAsked(it)?`Send the office’s feedback back on ${revName(it)}`:`Send ${revName(it)} to the divisions`,d:it.backBy||'',act:revNext(it)});
    else if(['meet','other','ask','amend'].includes(it.kind)&&outIsOpen(it)&&outDue(it)){const who=it.kind==='meet'?(it.legs||[]).map(outLegName).join(', ')||it.others:it.kind==='ask'?outLegName(it.leg):it.from||'';
      out.push({it,t:`Follow up${who?` with ${who}`:''}: ${it.topic||it.what||it.ask||it.change||it.subj||''}`,d:outDue(it),check:true})}
    else if(['rumor','wish'].includes(it.kind)&&!it.bill&&outIsOpen(it)){const m=intMatches(it);if(m.length)out.push({it,t:`Check whether ${m[0].b.file?`the bill file “${m[0].b.title}”`:`${billLabel(m[0].b)} ${m[0].b.title}`} is “${it.summary}”`,d:'',act:`<button type="button" class="btn sm primary" data-intlink="${esc(it.id)}|${esc(m[0].b.key)}">That’s it</button>`})}
  }
  return out;
}
function outTodos(){const own=x=>TODOALL||outMine(x.it);
  return [...outOf('todo').filter(x=>!x.done).map(it=>({it,t:it.text,d:it.due,check:true,hand:true})),...outAuto()].filter(own).sort((a,b)=>(a.d||'9').localeCompare(b.d||'9')||(a.it.created_at||'').localeCompare(b.it.created_at||''))}
function outDueCount(){if(!Array.isArray(OUT)&&!outLoad())return 0;const keep=TODOALL;TODOALL=false;const n=outTodos().filter(x=>(x.d&&x.d<=todayStr)||(x.it.kind==='review'&&!x.d)).length;TODOALL=keep;return n}
function outTodoCard(){
  const l=outTodos(),done=TODODONE.map(id=>(OUT||[]).find(x=>x.id===id)).filter(Boolean);
  const row=x=>{const k=x.it.bill||(x.it.bills||[])[0],late=x.d&&x.d<todayStr;
    return `<li class="${late?'late':''}">${x.check?`<input type="checkbox" data-tododone="${esc(x.it.id)}" aria-label="Done: ${esc(x.t)}">`:outIc(x.it.kind)}<div><span class="td-t">${esc(x.t)}</span><span class="td-s">${k?outBill(k):x.it.subj?`<span class="muted">${esc(x.it.subj)}</span>`:''}${x.d?`<span class="pill ${late?'warn':x.d===todayStr?'pass':'muted'}">${ic('clock')}${late?'Overdue '+esc(outShort(x.d)):x.d===todayStr?'Today':esc(outShort(x.d))}</span>`:''}${TODOALL?`<span class="muted">${esc(pn(x.it.kind==='meet'?(x.it.who||[])[0]:x.it.owner||x.it.poc||x.it.by))}</span>`:''}${x.hand?'':`<span class="muted" title="Added by itself, from ${esc(OUT_LABEL[x.it.kind])}">${ic(OUT_ICON[x.it.kind])}from the log</span>`}</span></div>
      <span class="td-a">${x.act||''}${x.hand||x.check?`<button type="button" class="linkbtn tiny" data-outedit="${esc(x.it.id)}" aria-label="Edit">${ic('pencil')}</button>`:''}</span></li>`};
  return `<section class="card todo" aria-labelledby="tdH"><div class="td-top"><h2 id="tdH">${ic('check')}To do <span class="n">${l.length}</span></h2><div class="seg" role="group" aria-label="Whose"><button type="button" data-todoall="" class="${TODOALL?'':'on'}" aria-pressed="${!TODOALL}">Mine</button><button type="button" data-todoall="1" class="${TODOALL?'on':''}" aria-pressed="${TODOALL}">Everyone’s</button></div></div>
   ${canOutreach()?`<form id="tdForm" class="td-add"><input id="tdT" placeholder="Add something to do" aria-label="Add something to do" maxlength="300"><input type="date" id="tdD" aria-label="By"><button class="btn primary sm" aria-label="Add">${ic('plus')}Add</button><button type="button" class="linkbtn tiny" id="tdMore">For someone else, or about a bill…</button></form>`:''}
   ${done.length?`<ul class="td-done">${done.map(x=>`<li>${ic('check')}<span><s>${esc(x.text||x.topic||x.what||x.ask||x.change||'')}</s>${x.kind==='todo'&&x.nolog?'<span class="tiny muted">Done. Not in the activity log.</span>':OUTNOLOG.has(x.id)?'<span class="tiny muted">Done. Taken out of the activity log.</span>':`<span class="tiny muted">Done, and in the activity log</span><button type="button" class="td-x" data-todox="${esc(x.id)}" title="Take it out of the activity log" aria-label="Take it out of the activity log">${ic('x')}</button>`} <button type="button" class="linkbtn tiny" data-todoundo="${esc(x.id)}">Undo</button></span></li>`).join('')}</ul>`:''}
   ${l.length?`<ul class="td">${l.map(row).join('')}</ul>`:`<p class="empty">${TODOALL?'Nothing to do.':'You’re all caught up.'} Follow-up dates show up here by themselves.</p>`}</section>`;
}
const OUTNOLOG=new Set();
const outFuField=k=>['meet','other','todo'].includes(k)?'done':'dueDone';
async function outTodoSet(id,done){const it=(OUT||[]).find(x=>x.id===id);if(!it)return;
  try{await outSave(it.kind,it.id,{...it,[outFuField(it.kind)]:done});OUTNOLOG.delete(id);TODODONE=done?[id,...TODODONE.filter(x=>x!==id)].slice(0,5):TODODONE.filter(x=>x!==id);if(!done)await api('outreach',{action:'todo-log',id,on:false}).then(j=>{OUT=j.items});route(true)}catch(e){toast(e.message);route(true)}}

// ---------- page
const OUT_TABS=[['','Bills & conversations','list'],['rumors','Rumored bills','news'],['wish','Wish list','star'],['study','Study items','calendar'],['birthdays','Birthdays','gift'],['activity','Activity log','clock']];
// Addresses from before Interim and the separate lists were folded into one page.
function outMoved(view,sub){
  if(view==='interim')return '#outreach'+({rumors:'-rumors',wish:'-wish',study:'-study',activity:'-activity'}[sub]||'');
  if(/^testimony-/.test(sub)){const k=sub.slice(10),b=BYKEY[k];if(b){TESTOPEN=k;if(typeof PENDJUMP!=='undefined')PENDJUMP={key:k,tab:'hearings',id:'testimony'};return billHref(b)}return '#outreach'}
  return {drafts:'#outreach-log-drafts',meetings:'#outreach-log-meet',asks:'#outreach-log-ask',amendments:'#outreach-log-amend',testimony:'#outreach-log-testimony',people:'#outreach',interim:'#outreach-study'}[sub]||''}
function pageOutreach(sub){
  if(!canInterim())return shell('',`<div class="card"><h2>Outreach</h2><p class="desc">Ask an admin to turn on Outreach for your account.${seeOutreach()?' What’s been done on a bill is on its own page, under Outreach and testimony.':''}</p></div>`);
  let view=(sub||'').split('-')[0];if(view==='log'){OUTF=(sub||'').split('-')[1]||'';view=''}
  const tabs=OUT_TABS.filter(([k])=>canOutreach()||!['birthdays'].includes(k));
  const L=outLoad();
  const head=`<div class="card out-head"><div class="oh-top"><div><h2>Outreach</h2><p class="desc">Everything the office has done on a bill with legislators, drafters, and the divisions, in one place.</p>${ME&&!ME.display?`<div class="rev-banner us">Add your name and title in <a href="#account">Your profile</a> first. Emails you send from here go out under them.</div>`:''}</div>
    <div class="out-add"><button class="btn primary big" data-outnew="${view==='rumors'?'rumor':view==='wish'?'wish':view==='study'?'interim':canOutreach()?'meet':'rumor'}">${ic('plus')}Log something</button>${walkBtn('outreach')}</div></div>
   <nav class="out-nav" aria-label="Outreach">${tabs.map(([k,l,i])=>`<a href="#outreach${k?'-'+k:''}" class="${view===k?'on':''}" ${view===k?'aria-current="page"':''}>${ic(i)}${l}</a>`).join('')}</nav></div>`;
  if(!L)return shell('outreach',head+`<div class="card"><p>${OUT&&OUT.error?esc(OUT.error):'Loading…'}</p></div>`);
  const filt=['rumors','wish','study'].includes(view)?`<div class="out-filt"><label class="check"><input type="checkbox" id="outMine" ${OUTMINE?'checked':''}><span>Only mine</span></label><label class="check"><input type="checkbox" id="outOpen" ${OUTOPEN?'checked':''}><span>Hide finished</span></label></div>`:'';
  const body=view==='rumors'?intRumorPage():view==='wish'?wishPage():view==='study'?outInterim():view==='activity'?actPage():view==='birthdays'&&canOutreach()?outBirthdays():outMain();
  return shell('outreach',head+filt+body);
}
function outMain(){
  const all=outGroups(),n=k=>all.filter(g=>k==='title'?!g.isBill:!k||g.items.some(it=>outTypeOf(it)===k)).length;
  const l=outFind(all.filter(outPass));
  return `<div class="ol-grid"><div class="ol-left"><div class="card"><div class="ol-find"><div class="field grow"><span class="findlab"><label for="outQ">${ic('search')}Find a bill or conversation</label><button type="button" class="linkbtn tiny" data-searchtips>Search connectors</button></span><input type="search" id="outQ" value="${esc(OUTQ)}" placeholder="HB 101, a title, a legislator, 13-11, or attorney general /10 enforc!" autocomplete="off"></div><label class="check"><input type="checkbox" id="outMine" ${OUTMINE?'checked':''}><span>Only mine</span></label></div>
    <div class="ol-filt" role="group" aria-label="Show">${OUT_FILT.map(([k,t,i])=>`<button type="button" data-olf="${k}" class="${OUTF===k?'on':''}" aria-pressed="${OUTF===k}">${ic(i)}${t} <span class="n">${n(k)}</span></button>`).join('')}</div>
    ${l.length?`<div class="ol-list">${l.slice(0,OUTMORE).map(outRow).join('')}</div>${l.length>OUTMORE?`<p><button type="button" class="btn" id="olMore">Show ${Math.min(60,l.length-OUTMORE)} more of ${l.length}</button></p>`:''}`:`<div class="empty ol-empty">${ic('users')}<p>${all.length?'Nothing matches.':'Nothing logged yet. After you talk with a legislator, ask for something, or get a draft, press <b>Log something</b>. The bill shows up here with everything that’s happened on it.'}</p></div>`}</div></div>
   <div class="ol-side">${outTodoCard()}${outSoon()}</div></div>`;
}
// Bills the office has a position on that are up in committee soon with no testimony yet.
function outSoon(){
  const l=allRows(UI.session).filter(b=>!b.file&&posOf(b)).map(b=>({b,h:nextHearing(b)})).filter(x=>x.h&&x.h.d<=new Date(TODAY.getTime()+14*864e5)).sort((a,b)=>a.h.d-b.h.d).slice(0,8);
  return l.length?`<section class="card"><h2>${ic('calendar')}Coming up in committee</h2><ul class="td">${l.map(({b,h})=>`<li>${outIc('testimony')}<div><span class="td-t"><a class="billnum" href="${billHref(b)}">${esc(billLabel(b))}</a> ${esc(b.title)}</span><span class="td-s"><span>${esc(h.committee)}</span><span class="pill new">${esc(fmtMD(h.d))} ${esc(fmtTime(h.d))}</span></span></div><span class="td-a">${testiBtn(b)}</span></li>`).join('')}</ul></section>`:''}
const outFilt=l=>l.filter(it=>(!OUTMINE||outMine(it))&&(!OUTOPEN||outIsOpen(it)));
const outEdit=it=>`<button class="btn sm" data-outedit="${esc(it.id)}">${ic('pencil')}Edit</button>`;
// "Add the actual bill": everything under a title of its own moves under the bill.
async function outLink(gk,bill){const g=outGroups().find(x=>x.key===gk);if(!g)return;
  try{const j=await api('outreach',{action:'link',ids:g.items.map(x=>x.id),bill,title:g.name});OUT=j.items;KEEPOPEN.delete('ol-'+gk);KEEPOPEN.add('ol-'+outKey(bill));toast(`Moved under ${BYKEY[bill]&&!BYKEY[bill].file?billLabel(BYKEY[bill]):'the bill file'}`);route(true)}catch(e){toast(e.message)}}
function outLinkDlg(gk){const g=outGroups().find(x=>x.key===gk);if(!g)return;
  let dlg=$('olDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='olDlg';dlg.className='olog-dlg';document.body.appendChild(dlg)}
  dlg.innerHTML=`<form method="dialog" id="olForm"><h2>Add the actual bill</h2><p class="small muted">Everything under “${esc(g.name)}” (${plural(g.items.length,'entry','entries')}) moves under the bill you pick.</p><div class="field wide"><label for="olB-q">Bill or bill file</label>${billPick('olB',[],{titles:false})}</div><div class="ol-foot"><span></span><span><button type="button" class="btn" id="olX">Cancel</button><button class="btn primary">Add the bill</button></span></div></form>`;
  dlg.showModal();bpBind('olB');$('olX').onclick=()=>dlg.close();setTimeout(()=>$('olB-q').focus(),30);
  $('olForm').onsubmit=e=>{e.preventDefault();const x=bpRead('olB')[0];if(!x||!x.k){toast('Pick the bill from the list.');return}dlg.close();outLink(gk,x.k)}}
// The study items the Legislature chose for each interim committee (data/interim.json, built by build_interim.py).
let OUTSTUDY=null;
function outStudy(){if(OUTSTUDY===null){OUTSTUDY=undefined;getJSON('data/interim.json').then(j=>{OUTSTUDY=j||{committees:{}};if(location.hash.startsWith('#outreach'))route(true)}).catch(()=>{OUTSTUDY={committees:{}}})}return OUTSTUDY||null}
function outInterim(){
  if(typeof loadComs==='function')loadComs();const coms=outInterims(), items=outFilt(outOf('interim')), SI=outStudy();
  if(!coms.length)return '<div class="card"><p>Loading committees…</p></div>';
  const st=k=>(OUT_OPTS.interimStatus.find(x=>x[0]===k)||[,''])[1];
  const norm=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  return `<div class="card"><h2>${ic('calendar')}Study items</h2><p class="desc">Between sessions, interim committees study the issues that become next year’s bills. Under each committee is what the Legislature chose for it to study${SI&&SI.year?` in ${esc(SI.year)}`:''}. Press <b>Track</b> on anything that touches the office to note who’s preparing, the meeting date, and the division it affects.</p>
    ${SI&&SI.source?`<p class="tiny muted">${esc(SI.label||'Interim study items')} <a href="${esc(SI.source)}" target="_blank" rel="noopener">Source (PDF)</a> · Agendas on <a href="https://le.utah.gov/committee/interim" target="_blank" rel="noopener">le.utah.gov</a></p>`:''}</div>
   <div class="out-coms">${coms.map(c=>{const its=items.filter(x=>x.com===c.id).sort((a,b)=>(a.date||'').localeCompare(b.date||''));const ch=(c.members||[]).filter(m=>/chair/i.test(m.pos||'')&&!/vice/i.test(m.pos||''));
     const study=(SI&&SI.committees&&SI.committees[c.id])||[];
     const tracked=t=>items.find(x=>x.com===c.id&&norm(x.topic)===norm(t))||outOf('interim').find(x=>x.com===c.id&&norm(x.topic)===norm(t));
     return `<div class="card out-com"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><h3>${esc(c.name.replace(/ Interim Committee$/,''))}</h3><div class="tiny muted">${ch.length?'Chairs: '+ch.map(m=>esc(outLegName(m.id))).join(', '):''}</div></div><button class="btn sm" data-outnew="interim" data-outpre="${esc(JSON.stringify({com:c.id}))}" title="Track something that isn’t on the list">+ Add</button></div>
      ${its.length?`<h4 class="out-sub">The office is tracking</h4><div class="rows">${its.map(i=>`<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="what" style="font-size:14.5px">${esc(i.topic)}<span class="sub">${[i.date?outDate(i.date):'',i.division?divName(i.division):'',pn(i.owner),st(i.status)].filter(Boolean).map(esc).join(' · ')}${i.link?` · <a href="${esc(i.link)}" target="_blank" rel="noopener">Materials</a>`:''}</span></div><div class="r">${outEdit(i)}</div></div>`).join('')}</div>`:''}
      ${study.length?`<h4 class="out-sub">Study items <span class="tiny muted">${study.length}</span></h4><div class="out-study">${study.map(x=>{const tr=tracked(x.title);return `<details class="out-si"><summary><span>${esc(x.title)}</span>${tr?`<span class="pill pass">Tracking</span>`:`<button type="button" class="btn sm" data-outnew="interim" data-outpre="${esc(JSON.stringify({com:c.id,topic:x.title,notes:x.desc}))}">Track</button>`}</summary><p class="small">${esc(x.desc)}</p></details>`}).join('')}</div>`:SI===null?'<p class="small muted">Loading study items…</p>':'<p class="small muted" style="margin:8px 0 0">No study items listed.</p>'}</div>`}).join('')}</div>`;
}


// ---------- on the bill page and legislator profiles
// The bill's page, Outreach and testimony tab: testimony, then everything Outreach has on it. Accounts without the Outreach tab see the
// same thing and can't change it.
function outBillHTML(b){
  if(!ME)return '';const t=typeof testiSection==='function'?testiSection(b):'';
  if(!seeOutreach()&&!canInterim())return t;
  const L=outLoad();if(!L)return t;
  const g=outGroups().find(x=>x.key===b.key),view=!canInterim(),items=g?g.items.filter(x=>x.kind!=='testimony'):[];
  if(!items.length&&view)return t+`<section><h2>Outreach</h2><p class="small muted">Nothing logged on this ${b.file?'bill file':'bill'} yet.</p></section>`;
  const gg={key:b.key,b,isBill:true,name:'',items};
  return t+`<section class="ol-onbill"><h2>Outreach</h2>${items.length?outBody(gg,view):`<p class="small muted">Nothing logged yet.</p><div class="ol-act"><button type="button" class="btn sm primary" data-outnew="${canOutreach()?'meet':'review'}" data-outpre="${outPre(gg)}">${ic('plus')}Log something</button><button type="button" class="btn sm" data-outmailb="${esc(b.key)}">${ic('mail')}Send an email</button></div>`}</section>`;
}
function outLegHTML(id){
  if(!canOutreach())return '';const L=outLoad();if(!L)return '';
  const its=L.filter(x=>(x.legs||[]).includes(id)||x.leg===id||x.sponsor===id).filter(x=>x.kind!=='review'||(x.legs||[]).includes(id)).sort((a,b)=>outWhen(b).localeCompare(outWhen(a)));
  const mt=its.filter(x=>x.kind==='meet');
  return `<div class="out-legbox"><h3>${ic('users')}Office contact</h3><p class="small">${mt.length?`Last talked ${esc(outDate(mt[0].date))}${mt[0].topic?` about “${esc(mt[0].topic)}”`:''} · ${plural(mt.length,'conversation')} logged`:'No conversations logged yet.'}</p>
   ${its.length?`<div class="oe-list">${its.slice(0,6).map(it=>outEntry(it)).join('')}</div>${its.length>6?`<p class="small"><a href="#outreach" data-olfind="${esc(outLegName(id).replace(/^(Rep|Sen)\. /,''))}">All ${its.length} in Outreach →</a></p>`:''}`:''}
   <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn sm primary" data-outnew="meet" data-outpre="${esc(JSON.stringify({legs:[id],leg:id}))}">${ic('plus')}Log something</button></div></div>`;
}

// ---------- binding
document.addEventListener('click',e=>{
  const at=s=>e.target.closest&&e.target.closest(s);let x;
  if(x=at('[data-outnew]')){e.preventDefault();let pre={};try{pre=JSON.parse(x.dataset.outpre||'{}')}catch(_){}outDialog(x.dataset.outnew,null,pre);return}
  if(x=at('[data-outedit]')){e.preventDefault();const it=(outLoad()||[]).find(y=>y.id===x.dataset.outedit);if(it)outDialog(it.kind,it);return}
  if(x=at('[data-outmail]')){e.preventDefault();const it=(outLoad()||[]).find(y=>y.id===x.dataset.outmail);if(it)outMailFor(it);return}
  if(x=at('[data-outmailb]')){e.preventDefault();outMail({bill:x.dataset.outmailb});return}
  if(x=at('[data-outmailt]')){e.preventDefault();const g=outGroups().find(y=>y.key===x.dataset.outmailt);if(g)outMail({subject:g.name});return}
  if(x=at('[data-oladd]')){e.preventDefault();outLinkDlg(x.dataset.oladd);return}
  if(x=at('[data-ollink]')){e.preventDefault();const i=x.dataset.ollink.lastIndexOf('|');outLink(x.dataset.ollink.slice(0,i),x.dataset.ollink.slice(i+1));return}
  if(x=at('[data-todox]')){e.preventDefault();const id=x.dataset.todox;api('outreach',{action:'todo-log',id,on:false}).then(j=>{OUT=j.items;OUTNOLOG.add(id);ACT['']=null;toast('Taken out of the activity log');route(true)}).catch(err=>toast(err.message));return}
  if(x=at('[data-todoundo]')){e.preventDefault();outTodoSet(x.dataset.todoundo,false);return}
  if(x=at('[data-olfind]')){OUTQ=x.dataset.olfind;OUTF='';return}
});
document.addEventListener('change',async e=>{const sel=e.target;if(!sel||!sel.dataset)return;
  if(sel.dataset.outstatus){const it=(OUT||[]).find(x=>x.id===sel.dataset.outstatus);if(!it)return;try{await outSave(it.kind,it.id,{...it,status:sel.value},'Updated')}catch(err){toast(err.message)}route(true)}
  else if(sel.dataset.tododone){sel.disabled=true;outTodoSet(sel.dataset.tododone,true)}});
function outBind(){
  if(typeof testiBind==='function')testiBind();
  if(!location.hash.startsWith('#outreach'))return;
  on('outMine','onchange',e=>{OUTMINE=e.target.checked;route(true)});
  on('outOpen','onchange',e=>{OUTOPEN=e.target.checked;route(true)});
  liveFind('outQ',v=>{OUTQ=v;OUTMORE=60});
  on('olMore','onclick',()=>{OUTMORE+=60;route(true)});
  app.querySelectorAll('[data-olf]').forEach(b=>b.onclick=()=>{OUTF=b.dataset.olf;OUTMORE=60;if(location.hash!=='#outreach')history.replaceState(history.state,'','#outreach');route(true)});
  app.querySelectorAll('[data-todoall]').forEach(b=>b.onclick=()=>{TODOALL=!!b.dataset.todoall;route(true)});
  // A line's details are drawn the first time it's opened.
  app.querySelectorAll('details.olog').forEach(d=>d.addEventListener('toggle',()=>{const b=d.querySelector('.ol-body');if(d.open&&!b.innerHTML.trim()){const g=outGroups().find(x=>x.key===d.dataset.ol);if(g)b.innerHTML=outBody(g)}}));
  on('tdForm','onsubmit',async e=>{e.preventDefault();const t=$('tdT').value.trim(),due=$('tdD').value;if(!t){$('tdT').focus();return}if(document.activeElement)document.activeElement.blur();try{await outSave('todo','',{text:t,due,owner:outMeName()},'Added');route(true);const n=$('tdT');if(n)n.focus({preventScroll:true})}catch(err){toast(err.message)}});
  on('tdMore','onclick',()=>outDialog('todo',null,{text:$('tdT').value.trim(),due:$('tdD').value}));
}

// ---------- Outreach → Birthdays
// The list the interns build (Learn → Birthday hunt) plus any loaded from the Elected Officials Contacts workbook, both in
// the `bdays` setting. Upcoming first. Reminder emails go to whoever holds Executive → Director of External Relations
// (looked up each time one is sent); the Director picks how they work here or in Your account.
let BDREM=null;
function loadBDRem(){if(BDREM===null&&ME){BDREM=undefined;api('bdays/reminders').then(j=>{BDREM=j;route(true)}).catch(e=>{BDREM={error:e.message}})}return BDREM||null}
const BDREM_MODES=[['off','Off'],['daily','Each day with a birthday: an email that morning'],['daybefore','The day before each birthday'],['weekly-mon','Weekly, Monday morning: that week’s birthdays'],['weekly-fri','Weekly, Friday: next week’s birthdays'],['monthly-start','Monthly, the 1st: that month’s birthdays'],['monthly-end','Monthly, the last day: next month’s birthdays']];
function bdNext(md){const y=TODAY.getFullYear();const t=ymd(TODAY);let d=`${y}-${md}`;if(d<t)d=`${y+1}-${md}`;return d}
function bdayAdminNotice(){
  const R=loadBDRem();if(!R||R.error||(R.holders||[]).length)return '';
  return `<div class="card rev-banner" role="status" style="border-left:4px solid var(--maroon)"><b>Nobody holds Executive → Director of External Relations.</b> Birthday reminder emails aren’t being sent${R.mode&&R.mode!=='off'?` (they’re set to “${esc((BDREM_MODES.find(m=>m[0]===R.mode)||[])[1]||R.mode)}”)`:''}. Give that section to the right account on the Admin tab.</div>`;
}
function bdayRemCard(){
  const R=loadBDRem();if(!R)return '<div class="card"><p>Loading…</p></div>';if(R.error)return `<div class="card"><p class="desc">${esc(R.error)}</p></div>`;
  const hs=R.holders||[];
  const who=hs.length?hs.map(h=>`<b>${esc(h.name)}</b>${h.hasEmail?'':' <span class="tiny" style="color:var(--maroon)">(no email on the account)</span>'}`).join(', '):'<b style="color:var(--maroon)">nobody right now</b>';
  const last=R.last&&R.last.at?`<p class="tiny muted">Last check ${esc(fmtLong(new Date(R.last.at)))}: ${R.last.noHolder?'not sent, nobody holds the title':R.last.n?`${plural(R.last.n,'birthday')}, sent to ${esc((R.last.to||[]).join(', '))}`:'no birthdays, so no email'}.</p>`:'';
  return `<div class="card" id="bdRemCard"><h2>${ic('mail')}Birthday reminders</h2><p class="desc">Emails go to the Director of External Relations: ${who}. That’s whoever has the section Executive → Director of External Relations when each email is sent. No email goes out when there are no birthdays in the period.</p>
   ${R.canEdit?`<fieldset style="border:0;padding:0;margin:0"><legend class="flabel">How reminders work</legend>${BDREM_MODES.map(([k,l])=>`<label class="check"><input type="radio" name="bdRem" value="${k}" ${R.mode===k?'checked':''}><span>${esc(l)}</span></label>`).join('')}</fieldset><p class="tiny muted">Emails go out from 7 a.m. Mountain. Until email is connected they wait in Hive → Settings → Outbox.</p>`
    :`<p class="small">Set to: <b>${esc((BDREM_MODES.find(m=>m[0]===R.mode)||[])[1]||'Off')}</b>. Only the Director of External Relations (or an admin) can change this.</p>`}${last}</div>`;
}
// Your account: the same choice, for the Director of External Relations.
function bdayRemAccountCard(){return ME&&(ME.section===DER_SECTION)?bdayRemCard():''}
function outBirthdays(){
  const B=typeof loadBD==='function'?loadBD():{};if(!B)return '<div class="card"><p>Loading birthdays…</p></div>';
  const legs=(LEGS||[]).filter(l=>l.id);const byK=new Map(legs.map(l=>[legBK(l),l]));
  const rows=Object.entries(B).filter(([,v])=>v&&/^\d{2}-\d{2}$/.test(v.md||'')).map(([k,v])=>{const l=byK.get(k);const n=bdNext(v.md);return {k,v,l,next:n,days:Math.round((pd(n)-pd(ymd(TODAY)))/864e5)}}).sort((a,b)=>a.next.localeCompare(b.next)||String((a.l||a.v).name).localeCompare(String((b.l||b.v).name)));
  const dateTxt=md=>{const [m,d]=md.split('-').map(Number);return `${MONTHS_AP[m-1]} ${d}`};
  const when=r=>r.days===0?'<span class="pill pass">Today</span>':r.days===1?'<span class="pill warn">Tomorrow</span>':r.days<=7?`<span class="pill muted">In ${r.days} days</span>`:'';
  return bdayAdminNotice()+`<div class="grid2" style="align-items:start"><div class="card"><h2>${ic('gift','h')}Birthdays <span class="tiny muted">${rows.length}</span></h2><p class="desc">Legislators’ birthdays from the <a href="#learn-bdays">Birthday hunt</a> and the office’s Elected Officials Contacts workbook, soonest first.</p>
   ${rows.length?`<div class="tablewrap" style="border:0"><table class="compact"><thead><tr><th>Legislator</th><th>Chamber and district</th><th>Birthday</th><th>Source</th></tr></thead><tbody>${rows.map(r=>{const v=r.v,l=r.l;return `<tr><td>${l?`<a href="#legislators-${esc(l.id)}">${esc(legTitle(l))}</a>`:`${esc((v.house==='S'?'Sen. ':'Rep. ')+(v.name||''))} <span class="tiny muted">(not in the Legislature’s list yet)</span>`}</td><td>${v.house==='S'?'Senate':'House'} ${esc(v.district)}</td><td style="white-space:nowrap">${dateTxt(v.md)} ${when(r)}</td><td class="small">${/^https?:\/\//.test(v.src||'')?`<a href="${esc(v.src)}" target="_blank" rel="noopener">${esc(v.src.replace(/^https?:\/\/(www\.)?/,'').slice(0,40))}</a>`:esc(v.src||'')}${v.by?` <span class="tiny muted">· ${esc(v.by)}</span>`:''}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="empty">No birthdays yet. Interns add them on Learn → Birthday hunt, and an admin can load the office’s workbook there.</p>'}</div>
   ${bdayRemCard()}</div>`;
}
document.addEventListener('change',async e=>{const r=e.target;if(!r||r.name!=='bdRem')return;try{BDREM=await api('bdays/reminders',{mode:r.value});toast(r.value==='off'?'Birthday reminders are off.':'Saved.');route(true)}catch(err){toast(err.message)}});
