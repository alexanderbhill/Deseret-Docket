/* Icons and visual pieces: line icons, the bill progress tracker and the at-a-glance chips. */
'use strict';
const ICONS={
  signpost:'M12 2v3M12 11v2M12 19v3M5 5h11l3 3-3 3H5zM19 13H8l-3 3 3 3h11z',
  summary:'M4 5h9M4 10h6M4 15h5M4 20h13M16.5 6.5l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z',
  share:'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  flag:'M5 21V4M5 4h11l-2 4 2 4H5',
  pin:'M12 21s-7-7.6-7-12a7 7 0 0 1 14 0c0 4.4-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  priority:'M6 13l6-6 6 6M6 19l6-6 6 6',
  impact:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8v5M12 16.5v.01',
  building:'M4 21h16M6 21V8l6-4 6 4v13M10 21v-5h4v5M9.5 10.5h.01M14.5 10.5h.01',
  layers:'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  users:'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M18 15c2 .5 3 2.5 3 5',
  user:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  pencil:'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  calendar:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  file:'M7 3h7l5 5v13H7zM14 3v5h5',
  dollar:'M12 3v18M16 7c-1-1.5-2.5-2-4-2-2 0-4 1-4 3s2 3 4 3.5 4 1.5 4 3.5-2 3-4 3c-1.5 0-3-.5-4-2',
  scale:'M12 4v16M8 20h8M5 8h14M5 8l-3 6a3 3 0 0 0 6 0zM19 8l-3 6a3 3 0 0 0 6 0z',
  mic:'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  clock:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2',
  news:'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5M8 16h3',
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  check:'M5 12l5 5L20 7',
  x:'M6 6l12 12M18 6L6 18',
  ballot:'M4 12h16v8H4zM8 12V5h8v7M10 8h4',
  merge:'M6 3v18M18 3v4c0 5-12 5-12 10',
  home:'M4 11l8-7 8 7M6 9v11h12V9',
  list:'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  chart:'M4 20V11M10 20V5M16 20v-6M2 20h20',
  hive:'M9.5 3.5h5a3.5 3.5 0 0 1 3.5 3.5H6a3.5 3.5 0 0 1 3.5-3.5zM5.5 7h13a1.75 1.75 0 0 1 0 3.5h-13a1.75 1.75 0 0 1 0-3.5zM4.5 10.5h15a1.75 1.75 0 0 1 0 3.5h-15a1.75 1.75 0 0 1 0-3.5zM5.5 14h13a1.75 1.75 0 0 1 0 3.5h-13a1.75 1.75 0 0 1 0-3.5zM7 17.5h10V21H7zM10.5 21v-1.5a1.5 1.5 0 0 1 3 0V21',
  book:'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM19 19v2H6',
  gear:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
  spark:'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  bell:'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  mail:'M3 6h18v12H3zM3 7l9 6 9-6',
  table:'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14',
  diff:'M5 4h6v6H5zM13 14h6v6h-6zM8 10v4a3 3 0 0 0 3 3h2M16 14v-4a3 3 0 0 0-3-3h-2',
  search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  repeat:'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
  trophy:'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8M10 17h4v4',
  wrap:'M5 3h14v18l-7-4-7 4z',
  external:'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  download:'M12 4v11M7 10l5 5 5-5M5 20h14',
  phone:'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  parking:'M5 3h14v18H5zM10 17V7h3a3 3 0 0 1 0 6h-3',
  inbox:'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
  hourglass:'M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9',
  alert:'M12 3l10 18H2zM12 10v5M12 18v.01',
  plus:'M12 5v14M5 12h14',
  sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  sunset:'M3 18h18M5 21h14M7 18a5 5 0 0 1 10 0M12 4v4M4.9 9.9l1.4 1.4M19.1 9.9l-1.4 1.4M9 6l3-2 3 2',
  clipboard:'M9 4h6v3H9zM8 5H5v16h14V5h-3M8 11h8M8 15h6',
  hand:'M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-3 7-6.5 7S5 18.5 5 16l-1.5-3a1.5 1.5 0 0 1 2.6-1.5L8 14',
  star:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  utensils:'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1-3 4-3 7h3v11',
  swap:'M4 8h14l-4-4M20 16H6l4 4',
  send:'M3 11l18-8-8 18-2-8zM11 13l10-10',
  capitol:'M3 21h18M5 21v-8M9 21v-8M15 21v-8M19 21v-8M3 13h18M5 11c0-4 3-7 7-7s7 3 7 7M12 4V2',
  pin2:'M9 3h6l-1 6 3 3H7l3-3zM12 12v9',
  minus:'M5 12h14',
  gift:'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-2-4-6-4-6-1.5S10 7 12 7zM12 7c2-4 6-4 6-1.5S14 7 12 7z',
  handshake:'M3 11l4-4 4 2 3-2 4 1 3 3M3 11l5 5c1 1 2 1 3 0M8 13l3 3M11 11l4 4c1 1 2 1 3 0l3-4',
};
// Icons that need more than one stroked path: Waggle's dotted figure eight, and the older
// bee-on-a-dotted-path icon.
const ICONS_RAW={
  // the tabs: the Features page's drawings (tour.js, FEATS) in the tab's own color
  'tab-bills':'<g transform="scale(.5)" stroke-width="3.2"><path d="M15 5h20l6 6v27H15z"/><path fill="currentColor" fill-opacity=".35" d="M7 11h20l7 7v26H7z"/><path d="M27 11v7h7M13 25h14M13 31h14M13 37h8"/></g>',
  'tab-budget':'<g transform="scale(.5)" stroke-width="3.2"><ellipse fill="currentColor" fill-opacity=".35" cx="15" cy="23" rx="10" ry="4"/><path d="M5 23v16c0 5 20 5 20 0V23M5 31c0 5 20 5 20 0"/><ellipse fill="currentColor" fill-opacity=".35" cx="34" cy="11" rx="10" ry="4"/><path d="M24 11v8M44 11v28c0 4-12 5-17 2.500M44 20c0 4-10 5-16 3M44 30c0 4-10 5-17 3"/></g>',
  'tab-hive':'<g transform="scale(.5)" stroke-width="3.2"><path fill="currentColor" fill-opacity=".35" d="M15 8h18a5 5 0 0 1 0 8H15a5 5 0 0 1 0-8z"/><path d="M11 16h26a5 5 0 0 1 0 10H11a5 5 0 0 1 0-10z"/><path fill="currentColor" fill-opacity=".35" d="M9 26h30a5 5 0 0 1 0 10H9a5 5 0 0 1 0-10z"/><path d="M12 36h24v7H12z"/><path fill="currentColor" d="M20 43v-4a4 4 0 0 1 8 0v4z"/></g>',
  'tab-outreach':'<g transform="scale(.5)" stroke-width="3.2"><path d="M5 9h25v17H16l-7 6v-6H5z"/><path fill="currentColor" fill-opacity=".35" d="M20 20h23v16h-4v6l-7-6H20z"/><path d="M26 26h11M26 31h7"/></g>',
  'tab-learn':'<g transform="scale(.5)" stroke-width="3.2"><path fill="currentColor" fill-opacity=".35" d="M24 13c-5-5-12-6-20-5v29c8-1 15 0 20 5z"/><path d="M24 13c5-5 12-6 20-5v29c-8-1-15 0-20 5z"/><path d="M30 19c3-2 6-2 9-2M30 26c3-2 6-2 9-2"/></g>',
  // Help → Features: a honeycomb
  comb:'<path d="M8 2.500l3.700 2.100v4.300L8 11 4.300 8.900V4.600zM16 2.500l3.700 2.100v4.300L16 11l-3.700-2.100V4.600zM12 11.500l3.700 2.100v4.300L12 20l-3.700-2.100v-4.300z"/>',
  // the Apis bee, seen from above (Apis tab)
  apis:'<path d="M10.800 4.300 9.200 2.200M13.200 4.300l1.600-2.100"/><circle cx="12" cy="5.600" r="1.700"/><path d="M10.300 9.200C8 6 3 5.300 2.300 7.700c-.6 2.300 3.700 4.200 7.300 2.900"/><path d="M13.700 9.200C16 6 21 5.300 21.700 7.700c.6 2.300-3.700 4.200-7.300 2.900"/><path d="M9.200 12.400c-2.700 0-5 1.200-4.500 2.700.4 1.200 2.400 1.100 3.900.1M14.800 12.400c2.700 0 5 1.200 4.500 2.700-.4 1.200-2.400 1.100-3.900.1"/><path d="M12 7.400c1.500 0 2.500 1 2.500 2.300 0 .7-.3 1.300-.7 1.700 1.100.8 1.800 2.100 1.800 3.700 0 3-1.900 5.200-3.600 6.700-1.700-1.500-3.600-3.700-3.600-6.700 0-1.600.7-2.900 1.800-3.700-.4-.4-.7-1-.7-1.700 0-1.300 1-2.300 2.500-2.300z"/><path d="M8.600 14.200c2.200.8 4.600.8 6.800 0M8.900 17c2 .8 4.200.8 6.200 0"/>',
  waggle:'<path d="M12 12c2.8-8.4 9.4-8.8 9.4 0s-6.6 8.4-9.4 0-9.4-8.8-9.4 0 6.6 8.4 9.4 0z" stroke-width="3" stroke-dasharray="0.1 3.755"/>',
  beeline:'<path d="M1.2 19.6c.9 2.2 2.6 3 4.2 2.2s2-2.6 3.1-3.6" stroke-dasharray="0.1 2.4" stroke-width="2"/><ellipse cx="10.6" cy="8.6" rx="2.5" ry="4" transform="rotate(-28 10.6 8.6)"/><ellipse cx="15.2" cy="7" rx="2.3" ry="3.6" transform="rotate(14 15.2 7)"/><ellipse cx="13.6" cy="14.6" rx="6" ry="4" transform="rotate(-35 13.6 14.6)" fill="currentColor" stroke="none"/><circle cx="19.7" cy="9.9" r="2.3" fill="currentColor" stroke="none"/><path d="M10.2 12.4l2.6 4.4M13.4 10.6l2.6 4.4" stroke="var(--navy,#002147)" stroke-width="1.4"/>',
};
const ic=(n,cls='')=>ICONS_RAW[n]?`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS_RAW[n]}</svg>`:ICONS[n]?`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[n]}"/></svg>`:'';

// Headings that get an icon wherever they appear.
const H2ICON={'Routing Table':'signpost','Automatic summaries':'summary','Today’s updates':'bell','Hearings':'calendar','New bill files':'file','Spreadsheet':'table','Media availabilities':'mic','Get updates by email':'mail',
  'Floor calendar watch':'list','Most talked-about bills':'news','Bills':'tab-bills','Budget':'tab-budget',
  'Hive':'tab-hive','Outreach':'tab-outreach','Learn the Legislature':'tab-learn','Who is sponsoring the most legislation':'users','Summary':'file','In plain English':'spark',
  'What the AG office will have to do':'scale','Fiscal note':'dollar','What has changed':'clock','Committee hearings':'calendar','Floor calendar':'list',
  'What was discussed':'mic','Where your search appears':'search','Bill collisions':'merge','Documents':'file','Status and actions':'clock',
  'Has this bill run before?':'repeat','Votes':'ballot','News & sentiment':'news','Accounts':'users','Association positions':'users','Session wrap-up':'wrap',
  'How the budget is shaping up':'chart','General budget':'chart','Committee budget':'layers','Legislator requests':'user','What’s being said in appropriations meetings':'mic','Where the money talk is':'dollar',
  'Office budget request':'dollar','What we asked for vs. what we’re getting':'chart','Session wrap-up page':'wrap','Your account':'user','Change your password':'gear',
  'By department':'building','Fastest responders':'trophy','Outbox':'mail','Where the suggestion missed':'search','Sections and their emails':'users','Leaderboard':'trophy','Hive workbook':'table','Suggestion accuracy meter':'chart','Office divisions':'building','Our role':'scale','History':'clock',
  'Governor watch':'scale','Implementation tracker':'list','My season':'trophy','Collisions':'merge','Money':'dollar','Office':'building','Sponsor':'user','Team notes':'pencil','What it does':'file','What the office would have to do':'scale',
  'Media availabilities':'mic','Legislature in the news':'news','Where the money goes':'dollar'};
// Icons for the kinds of change on the Updates page.
function changeIcon(k){k=k||'';return /hearing|agenda|meeting/i.test(k)?'calendar':/sub|text|version|amend/i.test(k)?'diff':/fiscal/i.test(k)?'dollar':/AG/.test(k)?'scale':/vote|pass|read|floor|circl|rules|calendar/i.test(k)?'ballot':/sponsor/i.test(k)?'user':/governor|sign|veto|law/i.test(k)?'check':/new bill|numbered/i.test(k)?'file':/discuss|transcript|video/i.test(k)?'mic':'bell'}
function iconHeads(html){
  return html.replace(/<h2( [^>]*)?>([^<]+?)(<|$)/g,(m,attr,txt,end)=>{const k=txt.trim().replace(/^What this (substitute|version) does$/,'x');const n=H2ICON[k]||(k==='x'?'diff':'');return n?`<h2${attr||''}>${ic(n,'h')}${txt}${end}`:m});
}

// ---------- bill progress: Introduced → Out of committee → Passed first house → Passed second house → To governor → Signed → In effect
function billSteps(b){
  if(b.file)return null;
  const H=b.hist.slice().sort((x,y)=>x[0].localeCompare(y[0]));
  const first=re=>H.find(h=>re.test(h[1]));
  const intro=first(/1st reading \(Introduced\)/i)||first(/Numbered Bill Publicly Distributed/i);
  const passes=H.filter(h=>/passed (2nd & )?3rd reading/i.test(h[1]));
  const p1=passes[0], house1=p1&&(p1[1].split('/')[0]||'');
  const p2=p1&&passes.find(h=>(h[1].split('/')[0]||'')!==house1);
  const com=first(/Comm - (Favorable|Substitute|Amendment|Consent Calendar) Recommendation|committee report favorable/i);
  const gov=first(/to Governor/i), signed=first(/Governor Signed|became law|law without/i), veto=first(/vetoed/i);
  const o=outcome(b);const dead=o&&o.k==='dead'&&!signed;
  const c=(CONFIG.sessions||{})[b.session];const sd=c&&pd(c.sineDie);
  // Most bills take effect 60 days after the session adjourns.
  const eff=signed&&sd?new Date(sd.getFullYear(),sd.getMonth(),sd.getDate()+61):null;
  const steps=[
    ['Introduced',intro&&intro[0]],
    ['Out of committee',com?com[0]:(p1?'skip':null)],
    [`Passed ${house1==='Senate'?'Senate':house1==='House'?'House':'first house'}`,p1&&p1[0]],
    [`Passed ${house1==='Senate'?'House':house1==='House'?'Senate':'second house'}`,p2&&p2[0]],
    ['To governor',gov&&gov[0]],
    [veto&&!signed?'Vetoed':'Signed',(signed||veto)&&(signed||veto)[0]],
    ['In effect',eff?'eff':null],
  ];
  let cur=steps.findIndex(s=>!s[1]);if(cur<0)cur=steps.length;
  return {steps,cur,dead:dead||(veto&&!signed),eff};
}
function progressHTML(b){
  const P=billSteps(b);if(!P)return '';
  const now=Date.now();
  return `<ol class="prog ${P.dead?'stopped':''}" aria-label="Where this bill is in the process">${P.steps.map(([l,d],i)=>{
    const done=i<P.cur, here=i===P.cur, stop=P.dead&&(here||(l==='Vetoed'));
    const date=d==='skip'?'Skipped':d==='eff'?(P.eff>now?'About ':'')+fmtMD(P.eff):d?fmtMD(pd(d)):'';
    const cls=stop?'stop':done?(l==='In effect'||l==='Signed'?'done fin':'done'):here?'here':'';
    return `<li class="${cls}"><span class="pl">${done&&!stop?ic('check'):stop?ic('x'):''}${esc(stop&&here&&l!=='Vetoed'?'Stopped':l)}</span><span class="pd">${esc(date||(stop&&here?(o=>o?o.l:'')(outcome(b)):'')||' ')}</span></li>`}).join('')}</ol>`;
}
// Compact version for the Bills table.
function progMini(b){
  const P=billSteps(b);if(!P)return '';
  const n=P.steps.length;const lab=P.dead?'Stopped':P.cur>=n?'In effect':P.steps[Math.max(0,P.cur-1)][0];
  return `<div class="progmini ${P.dead?'stopped':''}" title="${esc(P.cur?`${lab} (${P.cur} of ${n} steps)`:'Not introduced yet')}">${P.steps.map((s,i)=>`<i class="${i<P.cur?'on':''} ${P.dead&&i===P.cur?'x':''}"></i>`).join('')}</div>`;
}
// ---------- at-a-glance chips on the bill page: stance, priority, fiscal impact, office list
function glanceHTML(b){
  if(b.file)return '';
  const out=[];
  if(ME){const p=posOf(b);out.push(`<span class="glance" style="--c:${p?posColor(p):'var(--line-2)'}">${ic('flag')}<span><small>Stance</small>${esc(p?posName(p):'None yet')}</span></span>`);
    if(canSee('priority')){const r=priOf(b);const x=r&&CONFIG.priorities.find(q=>q.id===r);out.push(`<span class="glance" style="--c:${x?x.color:'var(--line-2)'}">${ic('priority')}<span><small>Priority</small>${esc(x?x.name:'None')}</span></span>`)}}
  const c=b.fn&&fnCost(b);const cost=c?Math.max(0,c.on)+Math.max(0,c.one):0;
  out.push(`<span class="glance" style="--c:${cost?'var(--maroon)':b.fn?'var(--green)':'var(--line-2)'}">${ic('impact')}<span><small>Fiscal impact</small>${b.fn?(cost?money(cost,true):(b.fn.none?'None':'See note')):'No note yet'}</span></span>`);
  const h=typeof nextHearing==='function'?nextHearing(b):null;
  if(h&&h.d)out.push(`<span class="glance" style="--c:var(--steel)">${ic('calendar')}<span><small>Next hearing</small>${esc(fmtMD(h.d))} · ${esc(fmtTime(h.d))}</span></span>`);
  if(b.tx&&b.tx.length)out.push(`<span class="glance" style="--c:var(--steel)">${ic('mic')}<span><small>Discussed</small>${plural(b.tx.length,'time')}</span></span>`);
  return `<div class="glances">${out.join('')}</div>`;
}
