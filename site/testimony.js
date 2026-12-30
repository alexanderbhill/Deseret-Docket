/* Testimony, built on a bill's own page (the Outreach and testimony tab) and from Updates → Hearings. A two-minute draft from the
   bill's office information, greeting the committee's chair by name, with a clock to rehearse against. Anyone whose account
   has "Can build testimony on a bill" (every section, to start) can use it. Saved with Outreach's entries as kind "testimony". */
'use strict';
let TESTOPEN='';
const testiOf=b=>outOf('testimony').find(x=>x.bill===b.key);
const TESTI_ST={draft:['muted','Testimony started'],final:['pass','Testimony ready'],given:['pass','Testimony given']};
// Opens the builder on the bill's page.
const testiLink=(b,cls,label)=>`<a class="${cls}" href="${billHref(b)}" data-testi="${esc(b.key)}" data-jump="${esc(b.key)}|office|testimony">${ic('mic')}${label}</a>`;
function testiBtn(b){if(b.file||!canTestify())return '';outLoad();const t=testiOf(b);return testiLink(b,`btn sm testi-btn ${t?'has':''}`,t?TESTI_ST[t.status][1]:'Add testimony')}
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-testi]');if(a)TESTOPEN=a.dataset.testi},true);
function testiSection(b){
  if(b.file||!ME||!(canTestify()||seeOutreach()))return '';
  if(!outLoad())return `<section><h2>Testimony</h2><p class="small muted">${OUT&&OUT.error?esc(OUT.error):'Loading…'}</p></section>`;
  const t=testiOf(b),open=TESTOPEN===b.key&&canTestify();
  if(!t&&!canTestify())return '';
  return `<section><h2>Testimony</h2>${open?testiBuild(b)+`<p style="margin-top:8px"><button type="button" class="linkbtn small" id="tClose">Fold this up</button></p>`
    :t?`<p><span class="pill ${TESTI_ST[t.status][0]}">${TESTI_ST[t.status][1]}</span>${t.testifier?` ${esc(t.testifier)}`:''}${t.signup?' · signed up to testify':''}${t.hearing?`<span class="small muted"> · ${esc(t.hearing)}</span>`:''}</p>${canTestify()?`<button type="button" class="btn sm primary" id="tOpen">${ic('pencil')}Open the testimony</button>`:`<details class="small"><summary>Read it</summary><p style="white-space:pre-wrap" class="serif">${esc(t.text)}</p></details>`}`
    :`<p class="small muted">Drafts a two-minute statement from the office’s position, what the bill does, its fiscal note, and where the associations stand. Edit it, rehearse it, and save it for whoever’s testifying.</p><button type="button" class="btn sm primary" id="tOpen">${ic('mic')}Build testimony</button>`}
    ${canTestify()?` <a class="btn sm" href="#packet-${esc(b.session)}-${esc(b.num)}">${ic('file')}Build a prep packet</a>`:''}</section>`;
}
const OUT_VERB={support:'supports','priority-support':'strongly supports',oppose:'opposes','priority-oppose':'strongly opposes',neutral:'is neutral on'};
const outList=a=>a.length<3?a.join(' and '):a.slice(0,-1).join(', ')+', and '+a[a.length-1];
// Committee meetings this bill is on an agenda for: upcoming first, then the last couple before today.
function outMeetOpts(b){
  const all=(b.ag||[]).map(a=>({key:a.id||(a.date+a.committee),committee:a.committee,d:pd(a.date)})).filter(a=>a.d&&a.committee);
  const up=all.filter(a=>a.d>=TODAY).sort((x,y)=>x.d-y.d), past=all.filter(a=>a.d<TODAY).sort((x,y)=>y.d-x.d).slice(0,2);
  return {up,past};
}
const outMeetLabel=(committee,d)=>[committee,d?`${fmtLong(d)}${d.getHours()||d.getMinutes()?' at '+fmtTime(d):''}`:''].filter(Boolean).join(' · ');
function outChair(committee){const com=committee&&typeof comFind==='function'?comFind(committee):null;
  const m=com&&(com.members||[]).find(x=>/chair/i.test(x.pos||'')&&!/vice|co-?chair/i.test(x.pos||''))||com&&(com.members||[]).find(x=>/chair/i.test(x.pos||'')&&!/vice/i.test(x.pos||''));
  return m?legById(m.id):null}
function outChairLine(com){const c=outChair(com);return c?`${outLegChip(c.id)} chairs the ${esc(com)}. The draft greets them by name.`:com?`Couldn’t find who chairs the ${esc(com)}, so the draft just says “Chair.”`:'Pick the committee meeting and the draft greets its chair by name.'}
const outGreet=committee=>{const c=outChair(committee);return `${c?'Chair '+c.name.split(' ').filter(w=>!/^(jr|sr|ii|iii)\.?$/i.test(w)).slice(-1)[0]:'Chair'} and members of the committee`};
function outDraft(b,who,committee){
  const pos=posOf(b);
  if(committee===undefined){const m=outMeetOpts(b);committee=(m.up[0]||m.past[0]||{}).committee||''}
  const mine=who&&(who===ME.display||who===ME.user);
  const p=[];
  p.push(`${outGreet(committee)}, thank you for the time. My name is ${who||'[your name]'}, ${mine&&ME.title?ME.title:'[your title]'} with the Utah Attorney General’s Office.`);
  p.push(`The office ${OUT_VERB[pos]||'has been following'} ${billLabel(b)}, ${b.title}.${b.description?' '+b.description.split(/(?<=\.)\s/)[0]:''}`);
  const divs=divsOf(b).map(divName).filter(Boolean);const why=[];
  if(divs.length)why.push(`It touches the work of our ${outList(divs)} ${divs.length>1?'divisions':'division'}.`);
  if(agActOf(b))why.push(`For our office, it would mean: ${agActOf(b).replace(/\.?$/,'.')}`);
  why.push('[One or two sentences on why it matters, with a real example.]');
  p.push(why.join(' '));
  const c=fnCost(b);let cost='';
  if(b.fn&&b.fn.none)cost='The Legislature’s fiscal note finds no direct cost to the state.';
  else if(c&&(c.on||c.one))cost=`The fiscal note estimates ${[c.on?money(Math.abs(c.on))+' ongoing':'',c.one?money(Math.abs(c.one))+' one-time':''].filter(Boolean).join(' and ')}.`;
  if(typeof FH!=='undefined'&&FH&&FH.requests){const est=FH.requests.filter(r=>r.card_id&&r.card_id.startsWith(`${b.session}/${b.num}/`)&&r.status==='impact').reduce((n,r)=>n+(+((r.answer||{}).amount)||0),0);if(est)cost+=` Our divisions estimate about ${money(est)} to carry it out.`}
  if(cost)p.push(cost.trim());
  const rb=typeof runBefore==='function'?runBefore(b):null;
  if(rb&&rb.length)p.push(`Similar legislation has come before you, most recently in the ${sessName(rb[0].ses)}.`);
  const cp=Object.entries(cposOf(b)).filter(([,x])=>x.pos&&!['tagged','hold'].includes(x.pos)&&OUT_VERB[x.pos]).map(([k,x])=>`${desigName(k)} ${OUT_VERB[x.pos]} it`);
  if(cp.length)p.push(`We’re not alone: ${outList(cp)}.`);
  p.push(/support/.test(pos||'')?'For these reasons, we ask for your support. I’m happy to answer any questions.':/oppose/.test(pos||'')?'For these reasons, we respectfully ask that you not advance the bill in its current form. I’m happy to answer any questions.':'We’re glad to be a resource as you consider it, and I’m happy to answer any questions.');
  return p.join('\n\n');
}
let OUTTIMER=null;
function testiBuild(b){
  const tests=outOf('testimony');
    const ex=tests.find(x=>x.bill===b.key);
    const MO=outMeetOpts(b), first=MO.up[0]||MO.past[0];
    if(!TESTI||TESTI.key!==b.key){const who=ME.display||ME.user;
      const meet=ex?(ex.com?[...MO.up,...MO.past].find(m=>m.committee===ex.com&&m.d.toISOString()===ex.when)||null:null):first||null;
      TESTI={key:b.key,id:ex?ex.id:'',text:ex?ex.text:outDraft(b,who,meet?meet.committee:''),testifier:ex?ex.testifier:who,
        meetKey:meet?meet.key:(ex&&(ex.com||ex.hearing)?'custom':(first?first.key:'custom')),com:ex?(ex.com||''):(meet?meet.committee:''),when:ex?(ex.when||''):(meet?meet.d.toISOString():''),
        hearing:ex?ex.hearing:(meet?outMeetLabel(meet.committee,meet.d):''),status:ex?ex.status:'draft',signup:ex?!!ex.signup:false,target:2}}
    const T=TESTI, words=(T.text.match(/\S+/g)||[]).length, secs=Math.round(words/150*60);
    return `<div class="out-tbuild"><div><div class="filters"><div class="field"><label for="tWho">Who’s testifying</label><input id="tWho" list="tWhoDL" value="${esc(T.testifier)}"><datalist id="tWhoDL">${PEOPLE.slice().sort(byPeople).map(p=>`<option value="${esc(pn(p))}">`).join('')}</datalist></div><div class="field grow"><label for="tMeet">Committee meeting</label><select id="tMeet">${MO.up.length?`<optgroup label="On an agenda">${MO.up.map(m=>`<option value="${esc(m.key)}" ${T.meetKey===m.key?'selected':''}>${esc(outMeetLabel(m.committee,m.d))}</option>`).join('')}</optgroup>`:''}${MO.past.length?`<optgroup label="Earlier">${MO.past.map(m=>`<option value="${esc(m.key)}" ${T.meetKey===m.key?'selected':''}>${esc(outMeetLabel(m.committee,m.d))}</option>`).join('')}</optgroup>`:''}<option value="custom" ${T.meetKey==='custom'?'selected':''}>${MO.up.length||MO.past.length?'Another committee meeting…':'Choose the committee meeting…'}</option></select></div>
       <div class="field"><label for="tStatus">Status</label><select id="tStatus">${[['draft','Draft'],['final','Final'],['given','Given']].map(([k,l])=>`<option value="${k}" ${T.status===k?'selected':''}>${l}</option>`).join('')}</select></div></div>
      <div class="filters out-custmeet" id="tCustom" ${T.meetKey==='custom'?'':'hidden'}><div class="field grow"><label for="tCom">Committee</label><select id="tCom"><option value="">Choose…</option>${(typeof loadComs==='function'?loadComs():[]).filter(c=>!/interim/i.test(c.name)).sort((x,y)=>x.name.localeCompare(y.name)).map(c=>`<option ${T.com===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="tDate">Date</label><input type="date" id="tDate" value="${esc(T.when?T.when.slice(0,10):'')}"></div><div class="field"><label for="tTime">Time</label><input type="time" id="tTime" value="${esc(T.when&&T.when.length>10?(()=>{const d=new Date(T.when);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')})():'')}"></div></div>
      <p class="small out-chairline" id="tChair">${outChairLine(T.com)}</p>
      <label class="check" style="margin:6px 0"><input type="checkbox" id="tSignup" ${T.signup?'checked':''}><span>Signed up to testify</span></label>
      <textarea id="tText" class="out-ttext" aria-label="Testimony">${esc(T.text)}</textarea>
      <p class="small"><span id="tStats">${plural(words,'word')} · about ${clock(secs)} at a speaking pace</span> · <span class="muted">Fill in anything in [brackets] before you go.</span></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="tSave">Save</button><button class="btn" id="tCopy">Copy</button><button class="btn" id="tPrint">Print</button>${canInterim()?`<button class="btn" id="tMail">${ic('mail')}Email it</button>`:''}<button class="btn" id="tRebuild">Start over from the bill</button>${T.id?'<button class="btn danger" id="tDel">Delete</button>':''}</div></div>
      <div class="out-side"><div class="out-timer"><div class="tiny muted">Rehearse</div><div class="out-clock" id="tClock">0:00</div><div class="out-tbar"><i id="tBar"></i></div>
        <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-top:8px"><button class="btn sm primary" id="tGo">Start</button><button class="btn sm" id="tReset">Reset</button><select id="tTarget" aria-label="Time limit">${[1,2,3,5].map(m=>`<option value="${m}" ${T.target===m?'selected':''}>${m} min</option>`).join('')}</select></div>
        <p class="tiny muted" style="margin-top:6px">Committees usually give public testimony one to two minutes.</p></div>
       <div class="out-ref"><h4>For reference (not in the draft)</h4>
        <p class="small"><b>Office position:</b> ${esc(posName(posOf(b))||'none yet')}${priOf(b)?` · ${esc(priName(priOf(b)))}`:''}</p>
        ${noteOf(b)?`<p class="small"><b>Team notes:</b> ${esc(noteOf(b))}</p>`:''}
        ${Object.keys(cposOf(b)).length?`<p class="small"><b>Associations:</b> ${Object.entries(cposOf(b)).map(([k,x])=>`${esc(desigName(k))} ${esc(x.raw||cposLabel(x.pos))}`).join(' · ')}</p>`:''}
        <p class="small"><a href="#packet-${esc(b.session)}-${esc(b.num)}">Prep packet</a></p></div></div></div>`;
}
function outStopTimer(){if(OUTTIMER){clearInterval(OUTTIMER.iv);OUTTIMER=null}}
function testiBind(){
  if(!location.hash.startsWith('#bill-')){outStopTimer();return}
  on('tOpen','onclick',()=>{const b=BYKEY[curKey()];if(b){TESTOPEN=b.key;route(true)}});
  on('tClose','onclick',()=>{TESTOPEN='';outStopTimer();route(true)});
  const tx=$('tText');if(!tx||!TESTI)return;
  const sync=()=>{TESTI.text=tx.value;TESTI.testifier=$('tWho').value;TESTI.status=$('tStatus').value;TESTI.signup=$('tSignup').checked};
  // Picking a committee meeting fills in its committee and time and greets that committee's chair in the draft.
  const setMeet=(com,when)=>{const old=outGreet(TESTI.com);TESTI.com=com;TESTI.when=when;const d=when?new Date(when):null;TESTI.hearing=outMeetLabel(com,d);
    const re=/^Chair[^,\n]*and members of the committee/;if(re.test(tx.value)){tx.value=tx.value.replace(re,outGreet(com));TESTI.text=tx.value}else if(old!==outGreet(com))toast('The draft’s greeting was edited, so it wasn’t changed.');$('tChair').innerHTML=outChairLine(com)};
  on('tMeet','onchange',e=>{sync();TESTI.meetKey=e.target.value;if(e.target.value==='custom'){$('tCustom').hidden=false;return}
    const b=BYKEY[TESTI.key],m=b&&[...outMeetOpts(b).up,...outMeetOpts(b).past].find(x=>x.key===e.target.value);if(m)setMeet(m.committee,m.d.toISOString())});
  const custom=()=>{sync();const dt=$('tDate').value,tm=$('tTime').value;setMeet($('tCom').value,dt?new Date(`${dt}T${tm||'00:00'}`).toISOString():'')};
  ['tCom','tDate','tTime'].forEach(id=>on(id,'onchange',custom));
  tx.oninput=()=>{sync();const w=(tx.value.match(/\S+/g)||[]).length;$('tStats').textContent=`${plural(w,'word')} · about ${clock(Math.round(w/150*60))} at a speaking pace`};
  ['tWho','tStatus','tSignup'].forEach(id=>on(id,'onchange',sync));
  on('tSave','onclick',async()=>{sync();try{const j=await api('outreach',{kind:'testimony',id:TESTI.id,item:{bill:TESTI.key,hearing:TESTI.hearing,com:TESTI.com,when:TESTI.when,testifier:TESTI.testifier,text:TESTI.text,status:TESTI.status,signup:TESTI.signup}});OUT=j.items;const x=OUT.find(t=>t.kind==='testimony'&&t.bill===TESTI.key);if(x)TESTI.id=x.id;toast('Testimony saved');route(true)}catch(err){toast(err.message)}});
  on('tMail','onclick',()=>{sync();const b=BYKEY[TESTI.key];if(b)outMail({bill:b.key,subject:`Testimony: ${billLabel(b)} ${b.title}`,body:TESTI.text})});
  on('tCopy','onclick',async()=>{sync();const ok=typeof copyText==='function'?await copyText(TESTI.text):false;toast(ok?'Testimony copied':'Couldn’t copy. Select the text and copy it yourself.')});
  on('tPrint','onclick',()=>{sync();const b=BYKEY[TESTI.key];const w=open('','_blank');if(!w){toast('Allow pop-ups to print.');return}
    w.document.write(`<!doctype html><title>Testimony ${esc(billLabel(b))}</title><style>body{font:17px/1.6 Georgia,serif;max-width:680px;margin:40px auto;color:#222}h1{font:600 20px Arial,sans-serif;color:#002147}p.m{font:13px Arial,sans-serif;color:#555}footer{margin-top:40px;font:11px Arial,sans-serif;color:#888;text-align:center}</style><h1>${esc(billLabel(b))} ${esc(b.title)}</h1><p class="m">${esc(TESTI.hearing)}${TESTI.testifier?' · '+esc(TESTI.testifier):''}</p>${TESTI.text.split(/\n\s*\n/).map(x=>`<p>${esc(x)}</p>`).join('')}<footer>Attorney Work Product / Attorney-Client Communication</footer>`);w.document.close();w.focus();w.print()});
  on('tRebuild','onclick',()=>{if(!confirm('Replace the text with a fresh draft from the bill?'))return;const b=BYKEY[TESTI.key];TESTI.text=outDraft(b,$('tWho').value,TESTI.com);route(true)});
  on('tDel','onclick',async()=>{if(!confirm('Delete this testimony?'))return;try{const j=await api('outreach',{action:'delete',id:TESTI.id});OUT=j.items;TESTI=null;TESTOPEN='';toast('Testimony deleted');route(true)}catch(err){toast(err.message)}});
  on('tTarget','onchange',e=>{TESTI.target=+e.target.value});
  const paint=()=>{const s=OUTTIMER?OUTTIMER.acc+(OUTTIMER.run?(Date.now()-OUTTIMER.t0)/1000:0):0,lim=TESTI.target*60;const c=$('tClock'),bar=$('tBar');if(!c)return outStopTimer();
    c.textContent=clock(s);c.classList.toggle('over',s>lim);bar.style.width=Math.min(100,s/lim*100)+'%';bar.classList.toggle('over',s>lim)};
  if(OUTTIMER){paint();$('tGo').textContent=OUTTIMER.run?'Pause':'Start'}
  on('tGo','onclick',()=>{if(!OUTTIMER)OUTTIMER={acc:0,run:false,t0:0,iv:setInterval(paint,250)};
    if(OUTTIMER.run){OUTTIMER.acc+=(Date.now()-OUTTIMER.t0)/1000;OUTTIMER.run=false}else{OUTTIMER.t0=Date.now();OUTTIMER.run=true}$('tGo').textContent=OUTTIMER.run?'Pause':'Start';paint()});
  on('tReset','onclick',()=>{outStopTimer();$('tClock').textContent='0:00';$('tClock').classList.remove('over');$('tBar').style.width='0';$('tGo').textContent='Start'});
}
