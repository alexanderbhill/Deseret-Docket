/* Emails from Outreach, sent from the person's own Outlook: the text, who it goes to, the bill's PDF and any files.
   How it gets to Outlook depends on what the office has set up and which Outlook the person uses:
     Outlook Drafts      once IT has connected it (ME.drafts), saved right in their Drafts folder with everything attached
     Classic Outlook     a draft file with everything attached; opening it opens the email ready to send (Windows)
     New Outlook, Mac    those don't open draft files reliably, so the email opens in Outlook on the web, filled in, and the
                         PDF downloads to drag in
   Used by every "Email" button on Outreach, draft review (review.js), the wish list (wish.js) and testimony. */
'use strict';
const OM_WAYS=[['classic','Classic Outlook for Windows','Opens a draft with the PDF already attached'],['web','New Outlook, a Mac, or the web','Opens the email filled in, and downloads the PDF to drag in']];
const omWay=()=>lsGet('docket-mail-way',/Windows/i.test(navigator.userAgent)?'classic':'web');
const omSave=(name,blob)=>{const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)};
const omBytes=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
const omSign=()=>['Thanks,',ME.display||ME.user,ME.title?`${ME.title}, Utah Attorney General’s Office`:'Utah Attorney General’s Office',...(ME.phone?[ME.phone]:[])].join('\n');
const omHi=l=>l?`Hi ${l.house==='S'?'Senator':'Representative'} ${l.name.split(' ').filter(w=>!/^(jr|sr|ii|iii)\.?$/i.test(w)).slice(-1)[0]},`:'Hi,';
// The buttons, for any email dialog.
function omBtns(){const w=omWay();
  return `<div class="om-send">${ME.drafts?`<button type="button" class="btn primary" data-om="draft">${ic('mail')}Put it in my Outlook Drafts</button>`:`<button type="button" class="btn primary" data-om="go">${ic('mail')}Open it in Outlook</button>`}<button type="button" class="btn" data-om="copy">${ic('file')}Copy the text</button></div>
   ${ME.drafts?'':`<fieldset class="om-ways"><legend class="tiny muted">Which Outlook do you use?</legend>${OM_WAYS.map(([k,l,d])=>`<label class="check"><input type="radio" name="omWay" value="${k}" ${w===k?'checked':''}><span>${l} <span class="tiny muted">${d}</span></span></label>`).join('')}</fieldset>`}<p class="small" id="omSt" role="status"></p>`}
// vals(): { to, cc, subject, body, bill, pdf, files }. done(via) runs once it's in Outlook.
function omBind(dlg,vals,done){
  const say=t=>{const s=$('omSt');if(s)s.innerHTML=t};
  dlg.querySelectorAll('input[name=omWay]').forEach(r=>r.onchange=()=>lsSet('docket-mail-way',r.value));
  const missed=j=>(j.missed||[]).length?` <b>Not attached:</b> ${esc(j.missed.join(', '))}.`:'';
  const run=async how=>{const v=vals(),btns=dlg.querySelectorAll('[data-om]');
    if(how==='copy'){try{await navigator.clipboard.writeText(v.body);toast('Copied')}catch(_){toast('Select the text and copy it yourself.')}done&&done('copy');return}
    btns.forEach(b=>b.disabled=true);
    try{
      if(how==='draft'){say('Saving it to your Drafts…');const j=await api('outreach',{action:'email',how:'draft',...v});say(`${ic('check')}It’s in your Outlook Drafts.${j.link?` <a href="${esc(j.link)}" target="_blank" rel="noopener">Open it</a>`:''}${missed(j)}`);done&&done('graph');return}
      const need=v.pdf||(v.files||[]).length;
      if(omWay()==='classic'){say('Making the draft…');const j=await api('outreach',{action:'email',how:'eml',...v});omSave(`${(v.subject||'Email').replace(/[^\p{L}\p{N} ._-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Email'}.eml`,new Blob([j.eml],{type:'message/rfc822'}));say(`${ic('download')}Open the file that just downloaded. It opens in Outlook as a draft${j.attached.length?` with ${esc(j.attached.join(' and '))} attached`:''}.${missed(j)}`);done&&done('outlook');return}
      // Open the window first (browsers block one that opens after a wait), then fetch what goes with it.
      const long=encodeURIComponent(v.body).length>6000,q=new URLSearchParams({to:v.to,...(v.cc?{cc:v.cc}:{}),subject:v.subject,body:long?'':v.body}).toString().replace(/\+/g,'%20');
      window.open('https://outlook.office.com/mail/deeplink/compose?'+q,'_blank','noopener');
      if(long)try{await navigator.clipboard.writeText(v.body)}catch(_){}
      let extra='';
      if(need){say('Getting the PDF…');const j=await api('outreach',{action:'email',how:'files',...v});for(const f of j.files)omSave(f.filename,new Blob([omBytes(f.content)],{type:f.type||'application/octet-stream'}));extra=(j.files.length?` ${esc(j.files.map(f=>f.filename).join(' and '))} downloaded; drag ${j.files.length===1?'it':'them'} into the email.`:'')+missed(j)}
      say(`${ic('external')}The email is open in Outlook.${long?' It’s a long one, so the text is on your clipboard: paste it in.':''}${extra}`);done&&done('web');
    }catch(e){say(`<span style="color:var(--maroon)">${esc(e.message)}</span>`)}finally{btns.forEach(b=>b.disabled=false)}};
  dlg.querySelectorAll('[data-om]').forEach(b=>b.onclick=()=>run(b.dataset.om));
}
// People this email might go to, one click each.
function omPeople(o){const b=BYKEY[outKey(o.bill||'')],out=[];const add=(e,n)=>{if(e&&!out.some(x=>x[0]===e))out.push([e,n])};
  if(b)for(const id of [b.spId,b.flId]){const l=id&&legById(id);if(l)add(legEmail(l),outLegName(id))}
  if(b&&!b.file){const h=nextHearing(b),c=h&&outChair(h.committee);if(c)add(legEmail(c),`${outLegName(c.id)} (committee chair)`)}
  for(const x of outOf('review').filter(r=>b&&outKey(r.bill)===b.key))add(x.fromEmail,x.from||x.fromEmail);
  return out}
// o: { to, cc, subject, body, bill, item }
function outMail(o){
  const b=o.bill&&BYKEY[outKey(o.bill)],num=b&&!b.file,ppl=omPeople(o),staff=((ME.staff)||[]).filter(s=>s.email);
  let dlg=$('omDlg');if(!dlg){dlg=document.createElement('dialog');dlg.id='omDlg';dlg.className='olog-dlg';document.body.appendChild(dlg)}
  const sp=b&&b.spId&&legById(b.spId);
  const body=o.body||[omHi(o.to===undefined?null:sp),'',b?`I’m writing from the Utah Attorney General’s Office about ${num?`${billLabel(b)}, `:''}${b.title}.`:'','',omSign()].join('\n').replace(/\n{3,}/g,'\n\n');
  dlg.innerHTML=`<div class="ol-top"><h2>${ic('mail')}Send an email</h2><button type="button" class="btn sm" id="omX" aria-label="Close">${ic('x')}</button></div>
   <div class="field wide"><label for="omTo">To</label><input id="omTo" list="omDL" value="${esc(o.to||'')}" placeholder="name@le.utah.gov"><datalist id="omDL">${[...ppl,...outLegs().map(l=>[legEmail(l),outLegName(l.id)]),...staff.map(s=>[s.email,s.name])].filter(x=>x[0]).map(([e,n])=>`<option value="${esc(e)}">${esc(n)}</option>`).join('')}</datalist>${ppl.length?`<div class="om-ppl">${ppl.map(([e,n])=>`<button type="button" class="cpk-s" data-omadd="${esc(e)}">+ ${esc(n)}</button>`).join('')}</div>`:''}</div>
   <div class="field wide"><label for="omCc">CC</label><input id="omCc" list="omDL" value="${esc(o.cc||'')}"></div>
   <div class="field wide"><label for="omSubj">Subject</label><input id="omSubj" value="${esc(o.subject||(b?`${num?billLabel(b)+' ':''}${b.title}`:''))}"></div>
   <div class="field wide"><label for="omBody">Message</label><textarea id="omBody" rows="11" class="rev-body">${esc(body)}</textarea></div>
   <div class="om-att"><span class="flabel">Attached</span>${num?`<label class="check"><input type="checkbox" id="omPdf" checked><span>${ic('file')}${esc(billLabel(b))} PDF</span></label>`:''}<div id="omFiles"></div>${!num&&!o.item?'<span class="small muted">Nothing. Tie it to a bill to attach the bill’s PDF.</span>':''}</div>
   ${omBtns()}
   <div class="rev-mark" id="omMark" hidden><b>Did you send it?</b> <button type="button" class="btn sm primary" id="omLog">Yes, log it</button> <span class="tiny muted">Adds the email to ${b||o.bill?'this bill’s':'the'} log, with who it went to.</span></div>`;
  const vals=()=>({to:$('omTo').value.trim(),cc:$('omCc').value.trim(),subject:$('omSubj').value.trim(),body:$('omBody').value,bill:b?b.key:'',pdf:!!($('omPdf')&&$('omPdf').checked),files:[...dlg.querySelectorAll('[data-omf]:checked')].map(x=>x.value)});
  $('omX').onclick=()=>dlg.close();
  dlg.querySelectorAll('[data-omadd]').forEach(x=>x.onclick=()=>{const t=$('omTo'),have=t.value.split(/[,;\s]+/).filter(Boolean);if(!have.includes(x.dataset.omadd))t.value=[...have,x.dataset.omadd].join(', ');x.hidden=true});
  if(o.item)fetch('/api/file?item='+encodeURIComponent(o.item),{credentials:'same-origin'}).then(r=>r.json()).then(j=>{const el=$('omFiles');if(el)el.innerHTML=(j.files||[]).map(f=>`<label class="check"><input type="checkbox" data-omf value="${esc(f.id)}" checked><span>${ic('file')}${esc(f.name)}</span></label>`).join('')}).catch(()=>{});
  omBind(dlg,vals,()=>{$('omMark').hidden=!canOutreach()});
  $('omLog').onclick=async()=>{const v=vals(),mails=[...v.to.split(/[,;\s]+/),...v.cc.split(/[,;\s]+/)].filter(x=>/@/.test(x)).map(x=>x.toLowerCase());
    const legs=(LEGS||[]).filter(l=>l.id&&mails.includes(String(legEmail(l)).toLowerCase())),rest=mails.filter(m=>!legs.some(l=>String(legEmail(l)).toLowerCase()===m));
    const name=m=>(staff.find(s=>s.email.toLowerCase()===m)||{}).name||m;
    try{await outSave('meet','',{date:todayStr,mode:'email',legs:legs.map(l=>l.id),others:rest.map(name).join(', ')||(legs.length?'':'(no address)'),who:[outMeName()],bills:b?[b.key]:[],subj:b?'':(o.subject||v.subject),topic:`Emailed: ${v.subject}`.slice(0,200),notes:v.body.slice(0,4000)},'Logged');dlg.close();route(true)}catch(e){toast(e.message)}};
  if(!dlg.open)dlg.showModal();
}
// The email an entry leads to: an ask, a change to a bill, or a follow-up after a conversation.
function outMailFor(it){
  const key=it.bill||(it.bills||[])[0]||'',b=BYKEY[outKey(key)],what=b?(b.file?b.title:`${billLabel(b)}, ${b.title}`):it.subj||'';
  const l=legById(it.leg||(it.legs||[])[0]||(it.kind==='amend'&&b?b.spId:''))||null;
  const dot=t=>String(t||'').trim().replace(/([^.!?])$/,'$1.');
  const mid=it.kind==='ask'?[`I’m writing from the Utah Attorney General’s Office${what?` about ${what}`:''}. ${it.type==='amendment'?'We’d like to ask for a change to the bill':it.type==='hold'?'We’d like to ask you to hold the bill for now':it.type==='meeting'?'We’d like to find a time to meet':'We’d like to ask for your help'}:`,'',dot(it.ask)]
    :it.kind==='amend'?[`I’m writing from the Utah Attorney General’s Office about ${what||'the bill'}. We’d like to propose this change${it.lines?` (${it.lines})`:''}:`,'',dot(it.change),...(it.why?['',dot(it.why)]:[])]
    :[`Thank you for talking with me${what?` about ${what}`:''}.`]; // what was logged about the conversation is for the office, so it isn't put in the email
  outMail({bill:key,item:'',to:l?legEmail(l):'',subject:b&&!b.file?`${billLabel(b)}: ${it.kind==='amend'?'proposed amendment':it.kind==='ask'?'a request from the AG’s Office':'following up'}`:what||'Following up',
    body:[omHi(l),'',...mid,'','Please let me know if you have any questions.','',omSign()].join('\n')});
}
