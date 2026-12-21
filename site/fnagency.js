/* Which agencies a bill's fiscal note puts a cost on, as short tiles for the Bills page's Fiscal impact column.
   OAG (the Office of the Attorney General) always comes first. Read from the note's own wording: an agency counts
   when the sentence naming it has a dollar amount in it. Add an agency or change its acronym in FNA_LIST. */
'use strict';
const FNA_LIST=[
  ['OAG','Office of the Attorney General',/\bAttorney General\b|\bAGO\b/],
  ['HHS','Department of Health and Human Services',/Department of Health|\bDHHS\b|Recovery Service|Division of Services for People|Child and Family Services|Juvenile Justice and Youth Services/],
  ['DEQ','Department of Environmental Quality',/Department of Environmental Quality|\bDEQ\b|Division of (?:Water Quality|Drinking Water|Air Quality|Waste Management|Environmental Response)/],
  ['USBE','Utah State Board of Education',/State Board of Education|\bUSBE\b/],
  ['AOC','Administrative Office of the Courts',/\bCourts\b|Judicial Council/],
  ['USTC','Utah State Tax Commission',/Tax Commission|Division of Motor Vehicles/],
  ['DPS','Department of Public Safety',/Department of Public Safety|\bPublic Safety -|Highway Patrol|Bureau of (?:Criminal )?I(?:nvestigation|dentification)|Driver License Division/],
  ['UDC','Utah Department of Corrections',/Department of Corrections/],
  ['BPP','Board of Pardons and Parole',/Board of Pardons/],
  ['COM','Department of Commerce',/(?:Department|Division) of Commerce|\bto Commerce\b|Consumer Protection(?! Education)|Division of (?:Professional Licensing|Real Estate|Securities|Public Utilities)/],
  ['DGO','Department of Government Operations',/Department of Gover|Division of (?:Finance|Technology Services|Archives|Purchasing|Human Resource)|(?:Division|Department) of Facilit|Office of (?:State )?Debt Collection|Office of Data Privacy/],
  ['DNR','Department of Natural Resources',/Department of Natural Resources|Division of (?:Wildlife|Water R|Outdoor Recreation|State Parks|Oil, Gas|Forestry|Law Enforcement)|Geological Survey/],
  ['UDOT','Utah Department of Transportation',/Department of Transportation|\bUDOT\b/],
  ['UDAF','Utah Department of Agriculture and Food',/Department of Agriculture|\bUDAF\b/],
  ['GOEO','Governor’s Office of Economic Opportunity',/Office of Economic|\bGOEO\b/],
  ['DWS','Department of Workforce Services',/Department of Workforc|Housing and Community Development|Office of Homeless Services/],
  ['USHE','Utah System of Higher Education',/Board of Higher Education|\bUSHE\b|University of Utah|\b[A-Z][a-z]+ University\b|[Tt]echnical [Cc]ollege/],
  ['OSA','Office of the State Auditor',/State Auditor/],
  ['OST','Office of the State Treasurer',/State Treasurer/],
  ['LTG','Office of the Lieutenant Governor',/(?:Lt\.?|Lieutenant) Governor/],
  ['GOV','Office of the Governor',/Office of the Governor|(?<!Lt\. |Lt |Lieutenant )Governor['’]s Office(?! of)/],
  ['GOPB','Governor’s Office of Planning and Budget',/Office of Planning and Budget|\bGOPB\b/],
  ['UID','Utah Insurance Department',/(?:Department|Division) of Insurance|Insurance Department/],
  ['LRGC','Office of Legislative Research and General Counsel',/Legislative Research and General Counsel/],
  ['LEG','Utah Legislature',/\bthe Legislature\b|legislative offices|\bthe Senate\b|House of Representatives/],
  ['CCJJ','Commission on Criminal and Juvenile Justice',/Commission on Criminal and Juvenile Justice|\bCCJJ\b/],
  ['CCE','Department of Cultural and Community Engagement',/Cultural and Community Engagement|Division of Indian Affairs/],
  ['DABS','Department of Alcoholic Beverage Services',/Alcohol(?:ic)? Beverage Services|\bDABS\b/],
  ['ULC','Utah Labor Commission',/Labor Commission/],
  ['TLA','School and Institutional Trust Lands Administration',/Trust Lands Administration/],
  ['CRAU','Colorado River Authority of Utah',/Colorado River Authority/],
  ['GAL','Office of Guardian ad Litem',/Guardian ad Litem(?! attorney)/i],
  ['DFI','Department of Financial Institutions',/Department of Financial Institutions/],
  ['DVMA','Department of Veterans and Military Affairs',/Veterans and Military Affairs/],
];
// Money that sits in an account named after an agency isn't a cost to that agency.
const FNA_ACCT=/(?:Department of Public Safety|Insurance Department|Division of [A-Z][a-z]+(?: (?:and )?[A-Z][a-z]+)*|State Tax Commission|Commerce Service|Department of Commerce [A-Z][A-Za-z, ]+?) (?:Restricted |Administrative Charge |Service )*(?:Account|Fund)\b/g;
const fnaKnown=t=>FNA_LIST.filter(a=>a[2].test(t)).sort((a,b)=>t.search(a[2])-t.search(b[2])).map(a=>[a[0],a[1]]);
// An agency that isn't on the list gets its initials.
function fnaOther(n){n=String(n).replace(/['’]s\b.*$/,'').replace(/ Enactment$/,'');if(/ (?:Account|Fund)$/.test(n))return null;
  const s=(n.match(/\b[A-Z]/g)||[]).join('');return s.length>1&&s.length<7?[s,n]:null}
const FNA_CACHE=new WeakMap();
// [[acronym, full name], …] in the order the note names them, OAG first. Empty when the note has no direct cost.
function fnAgencies(b){
  const f=b&&b.fn;if(!f||f.none||b.file)return [];if(FNA_CACHE.has(f))return FNA_CACHE.get(f);
  const txt=((f.exp&&f.exp.txt)||'').replace(FNA_ACCT,' ');
  const paid=txt.split(/(?<!\bLt)[.;]\s+(?=[A-Z0-9(])/).filter(s=>/\$/.test(s)).join('. ');
  let out=fnaKnown(paid);const have=new Set(out.map(a=>a[0]));
  const add=a=>{if(a&&!have.has(a[0])){have.add(a[0]);out.push(a)}};
  // The saved wording stops at 700 characters; the agency list was read from the whole note.
  const cut=((f.exp&&f.exp.txt)||'').length>=700;
  for(const n of f.ag||[]){if(!cut&&!paid.includes(n))continue;const nn=n.replace(FNA_ACCT,' ');const k=fnaKnown(nn);if(k.length)k.forEach(add);else add(fnaOther(nn))}
  out=[...out.filter(a=>a[0]==='OAG'),...out.filter(a=>a[0]!=='OAG')];
  FNA_CACHE.set(f,out);return out;
}
// The tiles: just OAG when the office is in the note, otherwise the agencies it names. Hover for full names.
function fnaTiles(b){
  const a=fnAgencies(b);if(!a.length)return '';
  const tip=l=>esc(l.map(x=>`${x[0]}: ${x[1]}`).join('\n'));
  if(a[0][0]==='OAG')return `<div class="tags fna"><span class="pill solid" tabindex="0" data-full="${esc('This fiscal note includes money for the Office of the Attorney General.')}${a.length>1?'\n\nAlso in the note:\n'+tip(a.slice(1)):''}">${ic('scale')}OAG</span></div>`;
  return `<div class="tags fna">${a.slice(0,3).map(x=>`<span class="pill ink" tabindex="0" data-full="${esc(x[1])}">${esc(x[0])}</span>`).join('')}${a.length>3?`<span class="pill muted" tabindex="0" data-full="${tip(a.slice(3))}">+${a.length-3}</span>`:''}</div>`;
}
// Sort key for the column: OAG, then the other agencies A to Z, then costs with no agency named, then no cost, then no note.
function fnaKey(b){if(b.file)return '5';if(!b.fn)return '4';const a=fnAgencies(b);if(a.length)return a[0][0]==='OAG'?'0':'1'+a[0][0];return b.fn.none?'3':fnCost(b)&&costKey(b)>0?'2':'3'}
