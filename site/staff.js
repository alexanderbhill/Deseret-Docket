/* Office staff: who holds each position (from each account's section), a hover card with their phone, email and
   org-chart profile wherever a staff member is named, and the contact lists in the intern guide.
   The list comes from /api/me (signed-in accounts only): name, section, title, phone and email from each person's
   account and Your account → Your profile. */
'use strict';
const OFFSTAFF=()=>(ME&&ME.staff)||[];
const POS_TITLE={'ex-cdag':'Chief Deputy Attorney General','ex-der':'Director of External Relations','ex-lead-intern':'lead intern'};
// Office contacts who may not have an account. When someone with the same name has one, the account's details win.
const STAFF_FIXED=[
 {u:'fixed:clesmes',name:'Cecilia Lesmes',title:'Executive Assistant',phone:'(385) 235-2719',email:'clesmes@agutah.gov',note:'Works virtually, so she won’t be in the office.'},
 {u:'fixed:abuchholz',name:'Ashlee Buchholz',title:'Executive Assistant',phone:'(801) 538-1191',email:'abuchholz@agutah.gov',note:'Usually in the office.'},
 {u:'fixed:hmaher',name:'Hannah Maher',title:'Human Resources',phone:'(801) 573-6596',email:'hannahmaher@agutah.gov',note:'Your contact for pay and any HR report: a missing or wrong paycheck, timesheet or hours questions, tax or direct-deposit forms, an injury at work, or a harassment or discrimination complaint.'}];
const staffKey=n=>String(n||'').toLowerCase().replace(/[^a-z]/g,'');
function staffBy(u){
  if(!u)return null;
  const s=OFFSTAFF().find(x=>x.u===u);if(s)return s;
  const f=STAFF_FIXED.find(x=>x.u===u);if(!f)return null;
  const acct=OFFSTAFF().find(x=>staffKey(x.name)===staffKey(f.name));
  return acct?{...f,...Object.fromEntries(Object.entries(acct).filter(([,v])=>v)),note:f.note,title:acct.title||f.title}:f;
}
const staffIn=sec=>OFFSTAFF().filter(s=>s.section===sec);
// The org chart's profile (photo and bio) for someone, matched by name.
function staffAG(name){if(typeof AG_PEOPLE==='undefined')return null;const k=staffKey(name);const id=Object.keys(AG_PEOPLE).find(i=>staffKey(AG_PEOPLE[i][0])===k);return id||null}
// A staff member's name that opens their card on hover, focus or tap.
const staffChip=s=>s?`<span class="infox staffx" tabindex="0" data-info="staff:${esc(s.u)}">${esc(s.name)}</span>`:'';
// Whoever holds a position, by name (with the card), or the title when nobody has that section yet.
function whoIs(sec,cap){const l=staffIn(sec);if(l.length)return l.map(staffChip).join(' and ');const t=POS_TITLE[sec]||sectionName(sec);return `${cap?'The':'the'} ${esc(t)}`}
const staffTitle=s=>s.title||(s.section?sectionName(s.section):'');
const telLink=p=>'tel:'+String(p||'').replace(/\s*(x|ext\.?)\s*\d+$/i,'').replace(/[^0-9+]/g,'');
function staffCard(u){
  const s=staffBy(u);if(!s)return '';
  const ag=staffAG(s.name);const x=ag&&typeof loadAGPX==='function'?(loadAGPX()[ag]||{}):{};
  const face=x.photo?`<img src="${esc(x.photo)}" alt="">`:`<span class="agface ini" aria-hidden="true">${esc((s.name.match(/\b[A-Z]/g)||['?']).slice(0,2).join(''))}</span>`;
  const t=staffTitle(s)||(ag?AG_PEOPLE[ag][1]:'');
  return `<div class="hd">${face}<div><div class="nm">${esc(s.name)}</div>${t?`<div class="small muted">${esc(t)}</div>`:''}</div></div>
   <div class="staff-ct">${s.phone?`<a href="${esc(telLink(s.phone))}">${ic('phone')}${esc(s.phone)}</a>`:'<span class="small muted">No phone number on their profile yet.</span>'}${s.email?`<a href="mailto:${esc(s.email)}">${ic('mail')}${esc(s.email)}</a>`:''}</div>
   ${s.note?`<p class="small" style="margin:8px 0 0">${esc(s.note)}</p>`:''}
   ${ag?`<p class="small" style="margin:8px 0 4px">${esc(x.bio||AG_PEOPLE[ag][2])}</p><a class="tiny" href="#learn-ag">Org chart on Learn → the AG’s Office</a>`:''}`;
}
// One contact card (the guide's Contacts section).
function staffContact(s,role){if(!s)return '';const t=role||staffTitle(s);
  return `<div class="ig-p"><b>${staffChip(s)}</b>${t?`<i>${esc(t)}</i>`:''}${s.note?`<span class="tiny muted">${esc(s.note)}</span>`:''}${s.phone?`<a href="${esc(telLink(s.phone))}">${esc(s.phone)}</a>`:''}${s.email?`<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`:''}</div>`}
