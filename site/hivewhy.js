/* Hive: the card that opens when you hover over a section's name on a bill (Inbox, Waiting, Needs attention, Answered).
   It says who the request goes to, and why that section was suggested: the Utah Code sections and keyword rules on the
   Routing Table that matched, with the bill's own lines beside them. Worked out in the browser from the bill text that's
   already loaded; nothing is sent anywhere. Opened by hover.js (data-info="why:<session>/<bill>|<section>"). */
'use strict';
// A section's name that opens the card. x: a bill or a Hive card (both have session and num).
const fhName=(d,x)=>`<span class="infox fh-who" tabindex="0" data-info="why:${esc(`${x.session}/${x.num}|${d}`)}">${esc(divName(d))}</span>`;

// The bill's text as parts: [label, text with struck words still marked, { heading, def }].
const whyParts=b=>((TEXT[b.session]||{})[b.num]||[]).filter(p=>p[0]!=='Highlighted provisions'&&p[0]!=='Uncodified section'&&String(p[1]).trim());
const whyPlain=t=>String(t).replace(/\u0001[^\u0002]*\u0002/g,' ');
// "Section 53-22-106 > Subsection (2)(a)" → "53-22-106(2)(a)"
const whyLabel=l=>String(l||'').replace(/^Section\s+/,'').replace(/\s*>\s*Subsection\s*/,'');
// A line of the bill, shortened around the word that matched, with struck words crossed out and the match marked.
function whyLine(text,re,max=260){
  let t=String(text).replace(/\s+/g,' ').trim(),pre='',post='';
  if(t.length>max){const m=re&&re.exec(whyPlain(t)),at=m?Math.max(0,t.indexOf(m[0])):0;let from=Math.max(0,Math.min(at-Math.round(max/3),t.length-max)),to=from+max;
    // Never cut inside struck words: start before them and end after them.
    const o=t.lastIndexOf('\u0001',from),c=t.lastIndexOf('\u0002',from);if(o>c)from=o;const o2=t.lastIndexOf('\u0001',to-1),c2=t.indexOf('\u0002',o2);if(o2>=from&&c2>=to)to=c2+1;
    if(from&&t[from]!=='\u0001'){const s=t.indexOf(' ',from);if(s>0&&s<from+30)from=s+1}
    pre=from?'…':'';post=to<t.length?'…':'';t=t.slice(from,to);if(post&&!t.endsWith('\u0002'))t=t.replace(/\s+\S*$/,'')}
  const mark=s=>{if(!re)return esc(s);const g=new RegExp(re.source,'gi');let out='',i=0,m;while((m=g.exec(s))){if(!m[0]){g.lastIndex++;continue}out+=esc(s.slice(i,m.index))+`<mark>${esc(m[0])}</mark>`;i=m.index+m[0].length}return out+esc(s.slice(i))};
  return pre+t.split(/(\u0001[^\u0002]*\u0002)/).map(x=>x[0]==='\u0001'?`<del>${esc(x.slice(1,-1))}</del> `:mark(x)).join('')+post;
}
// The lines of one Code section worth showing: ones with struck words first (the amendments the text marks for certain),
// then ordinary lines; headings and definitions only when there's nothing else.
function whyCodeLines(parts,sec){
  const own=parts.filter(p=>p[0]===`Section ${sec}`||p[0].startsWith(`Section ${sec} >`));
  // Scraps (a struck word or two, a list item) go after whole sentences.
  const rank=p=>(whyPlain(p[1]).trim().length<40?1:0)+(/\u0001/.test(p[1])?0:2)+(p[2]&&String(p[2]).includes('d')?1:0)+(new RegExp(`^\\s*${sec.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`).test(p[1])?4:0);
  return own.map((p,i)=>({p,i,r:rank(p)})).sort((x,y)=>x.r-y.r||x.i-y.i).map(x=>x.p);
}
// The lines a keyword rule matched: in the bill's own text when they're there, otherwise its title and summary.
function whyWordLines(b,parts,hit){
  const S=DocketSearch,c=S.compile(hit);if(!c.ast)return {re:null,lines:[]};
  const sum=[['Title',b.title||''],['Summary',b.description||''],['Highlighted provisions',hpText(b)]].filter(p=>p[1]);
  for(const pool of [parts,sum]){if(!pool.length)continue;
    const d=S.doc(pool.map(p=>[p[0],whyPlain(p[1])])),found=S.find(c,d.text)||[],seen=new Set();
    for(const [s,e] of found)for(let i=0;i<d.at.length;i++)if(d.at[i]<e&&(i+1===d.at.length||d.at[i+1]>s))seen.add(i);
    const lines=[...seen].sort((x,y)=>x-y).map(i=>pool[i]).filter(p=>c.re.test(whyPlain(p[1])));
    if(lines.length)return {re:c.re,lines}}
  return {re:c.re,lines:[]};
}
// Everything that points this bill to a section: { codes: [{ row, secs }], words: [rule hits], subj: [words or Code] }
function fhWhyData(b,d){
  const rows=codeRows(),by=new Map();
  for(const s of b.secs||[]){const r=HiveAssess.codeRowFor(rows,s,true);if(r&&(r.divs||[]).includes(d)){const x=by.get(r.c)||{row:r,secs:[]};x.secs.push(s);by.set(r.c,x)}}
  const words=wordHits(b).filter(w=>(w.divs||[]).includes(d));
  // Nothing on the Routing Table: the bill's subject, the same words the data update looks for (suggest_divisions).
  let subj=[];
  if(!by.size&&!words.length&&(b.sug||[]).includes(d)){const D=(BASEDIVS||CONFIG.divisions).find(x=>x.id===d)||{},hay=[b.title,b.description,(b.subj||[]).join(' ; ')].join(' ').toLowerCase(),all=hay+' '+whyParts(b).map(p=>whyPlain(p[1])).join(' ').toLowerCase();
    const has=(k,t)=>{const c=DocketSearch.compile(k);return c.re&&c.re.test(t)};
    subj=[...(D.keywords||[]).filter(k=>has(k,hay)),...(D.keywords||[]).filter(k=>!has(k,hay)&&has(k,all))].slice(0,3)}
  return {codes:[...by.values()],words,subj};
}
function fhWhyCard(id){
  const i=id.lastIndexOf('|'),key=id.slice(0,i),d=id.slice(i+1),b=BYKEY[key];
  const c=fhContact(d),cc=fhCcAll(c),ppl=(l,t)=>l.length?`<dt>${t}</dt><dd>${l.map(x=>x.n?`${esc(x.n)} <span class="muted">${esc(x.e)}</span>`:esc(x.e)).join('<br>')}</dd>`:'';
  // Contact lists only come down for accounts with full Hive access.
  const who=!fhAll()?'':c.send.length?`<dl class="why-who">${ppl(c.send,'To')}${ppl(cc,'CC')}</dl>`:'<p class="small" style="color:var(--maroon)">Nobody to email yet. Add someone under Settings → Sections and their emails.</p>';
  const head=`<div class="nm">${esc(divName(d))}</div>${who}`;
  if(!b||b.file)return `${head}<p class="small muted">The bill’s text isn’t here yet, so nothing was suggested from it. It comes with the next data update.</p>`;
  const st=TEXTSTATE[b.session]||{},parts=whyParts(b),W=fhWhyData(b,d),loading=!parts.length&&(st.loaded||0)<(st.total||0);
  const quote=(l,re)=>`<blockquote><cite>${esc(whyLabel(l[0]))}</cite>${whyLine(l[1],re)}</blockquote>`;
  const out=[];
  for(const x of W.codes.slice(0,4)){
    const title=/-/.test(x.row.c)?x.row.c:`Title ${x.row.c}`,l=x.secs.slice(0,3).flatMap(s=>whyCodeLines(parts,s).slice(0,x.secs.length>1?1:2));
    out.push(`<section><p><b>It changes ${esc(title)}${x.row.d?`, ${esc(x.row.d)}`:''}</b></p>${l.map(p=>quote(p)).join('')}${x.secs.length>3?`<p class="tiny muted">Also ${esc(x.secs.slice(3,9).join(', '))}${x.secs.length>9?` and ${x.secs.length-9} more`:''}</p>`:''}${!l.length&&!loading?`<p class="tiny muted">${esc(x.secs.slice(0,8).join(', '))}</p>`:''}</section>`)}
  for(const w of W.words.slice(0,4)){const {re,lines}=whyWordLines(b,parts,w.hit);
    out.push(`<section><p><b>It uses “${esc(w.hit)}”</b>${w.c?` and changes ${/-/.test(w.c)?'':'Title '}${esc(w.c)}`:''}</p>${lines.slice(0,3).map(p=>quote(p,re)).join('')}${lines.length>3?`<p class="tiny muted">${plural(lines.length-3,'more line')} with it</p>`:''}</section>`)}
  if(W.subj.length)out.push(`<section><p><b>Nothing on the Routing Table matched, so this is a guess from the bill’s subject</b></p>${W.subj.slice(0,2).map(k=>{const {re,lines}=whyWordLines(b,parts,k);return `<p class="small">It mentions “${esc(k)}”</p>${lines.slice(0,2).map(p=>quote(p,re)).join('')}`}).join('')}</section>`);
  else if(!out.length)out.push(`<p class="small">${(b.sug||[]).includes(d)?'A guess from the bill’s subject. Nothing on the Routing Table matched.':((AIDATA[b.session]||{})[b.num]||{divs:[]}).divs?.includes(d)?'Suggested by the AI assessment. Nothing on the Routing Table matched.':'Nothing in the bill suggested this section. Someone picked it.'}</p>`);
  return `${head}<div class="why-b"><h4>Why this section</h4>${out.join('')}${loading?'<p class="tiny muted">The bill’s text is still loading. Hover again in a moment to see its lines.</p>':''}</div>`;
}
