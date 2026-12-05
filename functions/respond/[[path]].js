// Pages division staff open from a Hive email. No sign-in: the link's token identifies the
// request, and it only works for that request.
//   /respond/<token>?a=none     records "no impact" (confirms with one tap if the browser blocks scripts)
//   /respond/<token>?a=impact   the fiscal impact form. It asks the same questions as the Legislature's fiscal note
//                               system (FiNS) — Any Impact, regulatory burden, State Revenue, State Expenditure — plus
//                               the office's own FTE questions, with suggested answers filled in from the bill. Then a
//                               confirm page; nothing is saved until they press "Confirm and send".
//   /respond/<token>?a=wrong    form: which division should get it instead
import { ensureHive, unitConfig, logFn, settleCard, getRates, fteEstimate, financeEmail, FTE_POSITIONS, FTE_LOCATIONS, billPdfUrl } from "../../lib/hive.js";
import { BEE, BEE_CSS } from "../../lib/logo.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const obj = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
const shortNum = (n) => { const m = String(n || "").match(/^([A-Z]+)0*(\d+)$/); return m ? `${m[1]} ${m[2]}` : n; };
const money = (n) => "$" + Math.round(+n || 0).toLocaleString("en-US");
const TOKEN_DAYS = 45;
const MAXC = 8000;
// FiNS's Burden Estimate levels, with an icon each (arrows down for a lighter burden, up for a heavier one).
const BURDEN = [
  ["high-dec", "High Decrease", "↓↓↓", "dec"], ["med-dec", "Medium Decrease", "↓↓", "dec"], ["low-dec", "Low Decrease", "↓", "dec"],
  ["none", "No Impact", "—", "none"],
  ["low-inc", "Low Increase", "↑", "inc"], ["med-inc", "Medium Increase", "↑↑", "inc"], ["high-inc", "High Increase", "↑↑↑", "inc"],
];
const BNAME = Object.fromEntries(BURDEN.map((b) => [b[0], b[1]]));
const POS = Object.fromEntries(FTE_POSITIONS), LOC = Object.fromEntries(FTE_LOCATIONS);
const COLS = ["on", "y1", "y2", "y3"];

function page(title, body, status = 200, script = "") {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} · Hive</title><style>
:root{--navy:#002147;--steel:#3c5a78;--gold:#e9d8a6;--cream:#fffdf2;--ink:#333;--muted:#5b6672;--line:#dbe3ea;--field:#a8b7c6;--row:#ebf4f8;--maroon:#78081c;--green:#2f6f3a;--honey:#e3a52a;--bee-ink:#2a2418;--wing:#eef3f7;--wing-line:#9aa8b4}
*{box-sizing:border-box}body{margin:0;background:var(--cream);color:var(--ink);font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
header{background:var(--navy);color:#fff;border-bottom:4px solid var(--gold);padding:14px 20px;display:flex;align-items:center;gap:10px;font-weight:600}
header svg{width:30px;height:30px;background:var(--gold);border-radius:50%;padding:3px}${BEE_CSS}
main{max-width:760px;margin:28px auto;padding:0 18px}.card{background:#fff;border:1px solid var(--line);border-top:3px solid var(--gold);border-radius:10px;padding:22px}
h1{font-size:22px;color:var(--navy);margin:0 0 6px}h2{font-size:18px;color:var(--navy);margin:26px 0 4px;padding-top:14px;border-top:1px solid var(--line)}.bill{background:var(--row);border-radius:8px;padding:10px 14px;margin:12px 0}
label,.lab{display:block;font-weight:600;font-size:14px;margin:14px 0 5px}input,select,textarea{width:100%;padding:10px 12px;border:1px solid var(--field);border-radius:7px;font:inherit;background:#fff}
textarea{min-height:90px}.row{display:flex;gap:14px;flex-wrap:wrap}.row label.r{display:flex;gap:8px;align-items:center;font-weight:500;margin:6px 0}.row label.r input{width:auto}
button,.btn{margin-top:18px;padding:11px 18px;border:0;border-radius:7px;background:var(--navy);color:#fff;font:600 16px inherit;cursor:pointer;text-decoration:none;display:inline-block}
button.sec{background:#fff;color:var(--navy);border:1px solid var(--field)}button.sm{margin-top:8px;padding:7px 12px;font-size:14px}
.ok{color:var(--green);font-weight:600}.muted{color:var(--muted);font-size:14px}.tiny{font-size:12.5px;color:var(--muted)}footer{text-align:center;color:#8a929b;font-size:11.5px;letter-spacing:.03em;padding:24px}
a{color:var(--steel)}:focus-visible{outline:2px solid var(--steel);outline-offset:2px}
.q{font-weight:600;margin:16px 0 2px}.hint{color:var(--muted);font-size:13.5px;margin:0 0 6px}.yn{display:flex;gap:18px}.yn label{display:flex;gap:6px;align-items:center;font-weight:500;margin:4px 0}.yn input{width:auto}
.sug{display:inline-block;background:var(--gold);color:var(--navy);font-size:11.5px;font-weight:700;border-radius:4px;padding:1px 6px;margin-left:6px;vertical-align:1px;letter-spacing:.02em}
.burden{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.burden label{display:flex;gap:8px;align-items:center;margin:0;padding:8px 10px;border:1px solid var(--field);border-radius:8px;font-weight:500;cursor:pointer}
.burden input{width:auto}.burden .ic{font-weight:800;min-width:2.4em;text-align:center;letter-spacing:-1px}.burden .dec .ic{color:var(--steel)}.burden .inc .ic{color:var(--maroon)}.burden .none .ic{color:#8a929b}
.burden label:has(input:checked){border-color:var(--navy);box-shadow:0 0 0 2px var(--gold);background:#fffbea}
table.amt{width:100%;border-collapse:collapse;font-size:14.5px}table.amt th{text-align:left;font-size:12.5px;color:var(--muted);font-weight:600;padding:4px}table.amt td{padding:4px}table.amt input{padding:8px;text-align:right}
.agency{font-weight:600;color:var(--navy)}.err{background:#fbeef0;border:1px solid #e3b8bf;color:var(--maroon);border-radius:8px;padding:10px 14px;margin:12px 0}.err li{margin:2px 0}
.match{font-size:14px;margin:8px 0;padding:8px 12px;border-radius:7px}.match.good{background:#eef6ef;color:var(--green)}.match.bad{background:#fbeef0;color:var(--maroon)}
.fte{border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:10px 0;background:#fcfdfe}.est{background:var(--row);border-left:4px solid var(--steel);border-radius:8px;padding:12px 16px;margin:18px 0}
.est table{width:100%;font-size:13.5px;border-collapse:collapse}.est td{padding:2px 4px}.est .r{text-align:right}.cnt{font-size:12px;color:var(--muted);text-align:right}
dl.sum{display:grid;grid-template-columns:minmax(150px,220px) 1fr;gap:6px 14px;margin:6px 0}dl.sum dt{color:var(--muted);font-size:14px}dl.sum dd{margin:0;white-space:pre-wrap}
.hidden{display:none}
</style></head><body><header>${BEE}Hive · Deseret Docket</header><main><div class="card">${body}</div></main>
<footer>Attorney Work Product / Attorney-Client Communication</footer>${script}</body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" } });
}

// ---------------------------------------------------------------- suggestions
// Words in the bill that usually change the burden on businesses.
const UP = /\b(licens(?:e|ing|ure)|permit|registration|register with|certif(?:y|ication)|fee|penalt(?:y|ies)|civil fine|report to|shall (?:submit|maintain|disclose|notify|file)|inspection|bond requirement)\b/gi;
const DOWN = /\b(repeal(?:s|ed)?|exempt(?:s|ion)?|no longer (?:required|requires)|eliminat(?:es|ing) (?:the )?requirement|removes? (?:the )?requirement|reduc(?:es|ing) (?:the )?fee)\b/gi;
async function suggestions(env, origin, card) {
  const ai = obj(card.ai), f = ai.fins || {};
  let secs = Array.isArray(f.secs) ? f.secs : [], gd = ai.sum || "";
  if (!secs.length || !gd) {
    try {
      const list = await (await env.ASSETS.fetch(new Request(`${origin}/data/${card.session}/bills.json`))).json();
      const b = (Array.isArray(list) ? list : []).find((x) => x.n === card.num);
      if (b) { secs = secs.length ? secs : b.secs || []; gd = gd || b.gd || ""; }
    } catch { /* no data yet */ }
  }
  let burden = f.burden, burdenWhy = f.burdenWhy;
  if (!burden) {
    const up = [...new Set((gd.match(UP) || []).map((x) => x.toLowerCase()))], down = [...new Set((gd.match(DOWN) || []).map((x) => x.toLowerCase()))];
    burden = up.length > down.length ? (up.length >= 3 ? "med-inc" : "low-inc") : down.length > up.length ? "low-dec" : "none";
    burdenWhy = burden === "none" ? "" : `The bill's summary ${up.length > down.length ? "adds" : "removes"} requirements (${(up.length > down.length ? up : down).slice(0, 4).join(", ")}).`;
  }
  return {
    secs: secs.slice(0, 40), burden, burdenWhy: burdenWhy || "",
    expWhy: f.expWhy || (gd ? `The Office of the Attorney General would need resources to carry out this bill: ${gd.replace(/^This bill:?\s*/i, "").slice(0, 600)}` : ""),
    revWhy: f.revWhy || "", fte: !!f.fte,
  };
}

// ---------------------------------------------------------------- reading and checking the form
const dollars = (v) => { const n = +String(v ?? "").replace(/[$,\s]/g, ""); return Number.isFinite(n) ? Math.round(n) : NaN; };
function readForm(f) {
  const g = (k) => String(f.get(k) ?? "").trim();
  const amounts = (p) => Object.fromEntries(COLS.map((c) => [c, g(`${p}_${c}`)]));
  const n = Math.max(0, Math.min(20, parseInt(g("fte_n"), 10) || 0));
  const list = [];
  for (let i = 0; i < n; i++) list.push({ pos: g(`fte_pos_${i}`), title: g(`fte_title_${i}`).slice(0, 80), loc: g(`fte_loc_${i}`) });
  return {
    any: { impact: g("any_impact"), reg: g("reg"), burden: g("burden"), why: g("burden_why").slice(0, MAXC) },
    rev: { yes: g("rev_yes"), amt: amounts("rev"), lines: g("rev_lines").slice(0, 300), secs: g("rev_secs").slice(0, 600), why: g("rev_why").slice(0, MAXC) },
    exp: { yes: g("exp_yes"), amt: amounts("exp"), lines: g("exp_lines").slice(0, 300), secs: g("exp_secs").slice(0, 600), why: g("exp_why").slice(0, MAXC) },
    fte: { yes: g("fte"), list },
    notes: g("notes").slice(0, 2000), by: g("by").slice(0, 80),
  };
}
function check(d) {
  const e = [];
  if (!["yes", "no"].includes(d.any.impact)) e.push("Answer “Does this bill cause any fiscal impact?”");
  if (!["yes", "no"].includes(d.any.reg)) e.push("Answer “Does this bill change the regulatory burden for business?”");
  if (d.any.reg === "yes") {
    if (!BNAME[d.any.burden]) e.push("Pick a Burden Estimate.");
    if (d.any.why.length < 5) e.push("Write an Impact Explanation for the regulatory burden (at least 5 characters).");
  }
  for (const [k, name] of [["rev", "State Revenue"], ["exp", "State Expenditure"]]) {
    if (!["yes", "no"].includes(d[k].yes)) e.push(`Answer “Does this bill impact ${k === "rev" ? "state revenue" : "state expenditures"}?”`);
    for (const c of COLS) if (d[k].amt[c] !== "" && Number.isNaN(dollars(d[k].amt[c]))) e.push(`${name}: “${d[k].amt[c]}” isn't a dollar amount.`);
  }
  const rv = (c) => (d.rev.yes === "yes" ? dollars(d.rev.amt[c]) || 0 : 0), ex = (c) => (d.exp.yes === "yes" ? dollars(d.exp.amt[c]) || 0 : 0);
  const off = COLS.filter((c) => rv(c) !== ex(c));
  if (off.length) e.push(`FiNS requires the State Revenue and State Expenditure amounts to match. They don't in: ${off.map(colName).join(", ")}.`);
  if (d.any.impact === "yes" && d.exp.yes === "yes" && !COLS.some((c) => ex(c))) e.push("You said the bill affects state expenditures: enter at least one amount.");
  if (!["yes", "no"].includes(d.fte.yes)) e.push("Answer “Will this bill require any new FTEs?”");
  if (d.fte.yes === "yes") {
    if (!d.fte.list.length) e.push("Say how many FTEs.");
    d.fte.list.forEach((f, i) => {
      if (!POS[f.pos]) e.push(`FTE ${i + 1}: pick the position.`);
      if (f.pos === "other" && !f.title) e.push(`FTE ${i + 1}: write in the expected title for “Other.”`);
      if (!LOC[f.loc]) e.push(`FTE ${i + 1}: pick where the employee will work.`);
    });
  }
  return e;
}
let YEARS = [];
const colName = (c) => (c === "on" ? "Ongoing" : `One-time (${YEARS[["y1", "y2", "y3"].indexOf(c)] || c})`);

// ---------------------------------------------------------------- the form
const yn = (name, cur, label, hint) => `<div class="q" id="q-${name}">${label}</div>${hint ? `<p class="hint">${hint}</p>` : ""}<div class="yn" role="radiogroup" aria-labelledby="q-${name}"><label><input type="radio" name="${name}" value="yes" ${cur === "yes" ? "checked" : ""}>Yes</label><label><input type="radio" name="${name}" value="no" ${cur === "no" ? "checked" : ""}>No</label></div>`;
const area = (name, val, label, sug, rows = 5) => `<label for="${name}">${label}${sug ? '<span class="sug">Suggested</span>' : ""}</label><textarea id="${name}" name="${name}" maxlength="${MAXC}" rows="${rows}" data-count>${esc(val)}</textarea><div class="cnt" aria-live="polite"><span data-left="${name}">${MAXC - String(val || "").length}</span> of ${MAXC} characters left</div>`;
function amountTable(p, d) {
  return `<table class="amt"><thead><tr><th>Agency</th>${COLS.map((c) => `<th>${esc(colName(c))}</th>`).join("")}</tr></thead><tbody><tr><td class="agency">Attorney General</td>${COLS.map((c) => `<td><input name="${p}_${c}" inputmode="numeric" aria-label="${p === "rev" ? "State revenue" : "State expenditure"}, ${esc(colName(c))}" value="${esc(d.amt[c])}" placeholder="$0"></td>`).join("")}</tr></tbody></table>`;
}
function stateBlock(p, d, sug, title) {
  return `<h2>${title}</h2><p class="hint">Agency: <b>Attorney General</b> (filled in for you).</p>
    ${yn(`${p}_yes`, d.yes, `Does this bill impact state ${p === "rev" ? "revenue" : "expenditures"}?`)}
    <div data-show="${p}_yes">${amountTable(p, d)}
    <div class="row"><div style="flex:1;min-width:180px"><label for="${p}_lines">Impacting line numbers <span class="tiny">(optional)</span></label><input id="${p}_lines" name="${p}_lines" value="${esc(d.lines)}" placeholder="e.g. 120-134, 210"></div>
    <div style="flex:2;min-width:240px"><label for="${p}_secs">Affected Code sections${sug.secs.length && d.secs === sug.secs.join(", ") ? '<span class="sug">Suggested</span>' : ""}</label><input id="${p}_secs" name="${p}_secs" value="${esc(d.secs)}" placeholder="e.g. 67-5-1"></div></div>
    ${area(`${p}_why`, d.why, "Impact Explanation", p === "exp" ? !!sug.expWhy && d.why === sug.expWhy : !!sug.revWhy && d.why === sug.revWhy)}</div>`;
}
function fteBlock(d) {
  const n = Math.max(1, d.fte.list.length);
  const one = (i, f) => `<div class="fte" data-fte="${i}"><b>FTE ${i + 1}</b>
    <label for="fte_pos_${i}">Position</label><select id="fte_pos_${i}" name="fte_pos_${i}"><option value="">Choose…</option>${FTE_POSITIONS.map(([v, l]) => `<option value="${v}" ${f.pos === v ? "selected" : ""}>${l}</option>`).join("")}</select>
    <div data-other="${i}" class="${f.pos === "other" ? "" : "hidden"}"><label for="fte_title_${i}">Expected title of the position</label><input id="fte_title_${i}" name="fte_title_${i}" maxlength="80" value="${esc(f.title)}" placeholder="e.g. Data Analyst"></div>
    <div class="lab" id="loc-${i}">Work location</div><div role="radiogroup" aria-labelledby="loc-${i}">${FTE_LOCATIONS.map(([v, l]) => `<label class="r" style="display:flex;gap:8px;font-weight:500;margin:4px 0"><input type="radio" style="width:auto" name="fte_loc_${i}" value="${v}" ${f.loc === v ? "checked" : ""}>${l}</label>`).join("")}</div></div>`;
  const list = Array.from({ length: n }, (_, i) => one(i, d.fte.list[i] || {}));
  return `<h2>FTEs</h2>${yn("fte", d.fte.yes, "Will this bill require any new FTEs?", "Full-time employees the office would need to hire because of this bill. Finance is told when you say yes.")}
   <div data-show="fte"><label for="fte_n">How many FTEs?</label><input id="fte_n" name="fte_n" type="number" min="1" max="20" value="${n}" style="max-width:120px"><div id="ftes">${list.join("")}</div>
   <template id="fteTpl">${one("__I__", {})}</template></div>`;
}
function estimateBlock(rates) {
  return `<div class="est" id="est" data-show="fte"><b>The office's estimated cost</b>${rates ? ` <span class="tiny">from Finance's ${esc(rates.fy)} rates</span>` : ""}
    <div id="estBody">${rates ? '<p class="muted">Pick each FTE’s position and work location to see the estimate.</p>' : '<p class="muted">Finance’s rates spreadsheet hasn’t been uploaded yet, so the site can’t estimate FTE costs. Enter your own amounts above.</p>'}</div>
    ${rates ? '<button type="button" class="sec sm" id="useEst" disabled>Use this estimate for the amounts</button> <span class="tiny">Puts the ongoing cost and the first year’s one-time cost in both State Expenditure and State Revenue (FiNS needs them to match). You can still change them.</span>' : ""}</div>`;
}
function impactForm(ctx, d, errors) {
  const { billBox, already, sug, rates } = ctx;
  return `<h1>Probable impact</h1>${billBox}${already}
   <p class="muted">Think about the bill’s whole impact on your section: what it would cost, and also the staff time, new duties, reports, rules or caseload it would bring. These are the same questions the Legislature’s fiscal note system (FiNS) asks, so the office can copy your answers straight in. Answers marked <span class="sug">Suggested</span> were filled in from the bill: check and change them. You’ll see everything on a confirm page before it’s sent.</p>
   ${errors && errors.length ? `<div class="err" role="alert"><b>Please fix ${errors.length === 1 ? "this" : "these"}:</b><ul>${errors.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
   <form method="post" id="fx" novalidate><input type="hidden" name="a" value="impact"><input type="hidden" name="step" value="review">
   <h2 style="border:0;padding:0;margin-top:10px">Any impact</h2>
   ${yn("any_impact", d.any.impact, "Does this bill cause any fiscal impact?", "(i.e. For state agencies/local governments, or require direct expenditures from businesses/individuals)")}
   ${yn("reg", d.any.reg, "Does this bill change the regulatory burden for business?")}
   <div data-show="reg"><div class="lab" id="bq">Burden Estimate${d.any.burden === sug.burden && sug.burden !== "none" ? '<span class="sug">Suggested</span>' : ""}</div>
    <div class="burden" role="radiogroup" aria-labelledby="bq">${BURDEN.map(([v, l, ic, cls]) => `<label class="${cls}"><input type="radio" name="burden" value="${v}" ${d.any.burden === v ? "checked" : ""}><span class="ic" aria-hidden="true">${ic}</span>${l}</label>`).join("")}</div>
    ${area("burden_why", d.any.why, "Impact Explanation", !!sug.burdenWhy && d.any.why === sug.burdenWhy)}</div>
   ${stateBlock("rev", d.rev, sug, "State Revenue")}
   ${stateBlock("exp", d.exp, sug, "State Expenditure")}
   <div class="match" id="match" aria-live="polite"></div>
   <button type="button" class="sec sm" id="copyAmt">Copy the expenditure amounts to revenue</button>
   ${fteBlock(d)}
   ${estimateBlock(rates)}
   <h2>Anything else</h2><label for="notes">Notes for the office <span class="tiny">(optional)</span></label><textarea id="notes" name="notes" maxlength="2000">${esc(d.notes)}</textarea>
   <label for="by">Your name (optional)</label><input id="by" name="by" maxlength="80" autocomplete="name" value="${esc(d.by)}">
   <button>Review before sending →</button></form>`;
}
function formScript(rates) {
  return `<script>
${fteEstimate.toString()}
const RATES=${JSON.stringify(rates || null).replace(/</g, "\\u003c")};
const COLS=${JSON.stringify(COLS)};
const F=document.getElementById('fx');
const val=n=>{const c=F.querySelector('input[name="'+n+'"]:checked');return c?c.value:''};
const num=v=>{const n=+String(v||'').replace(/[$,\\s]/g,'');return isFinite(n)?Math.round(n):0};
const money=n=>'$'+Math.round(+n||0).toLocaleString('en-US');
function shows(){F.querySelectorAll('[data-show]').forEach(el=>{el.classList.toggle('hidden',val(el.dataset.show)!=='yes')})}
function counts(){F.querySelectorAll('[data-count]').forEach(t=>{const s=F.querySelector('[data-left="'+t.name+'"]');if(s)s.textContent=${MAXC}-t.value.length})}
function match(){const m=document.getElementById('match');const rv=c=>val('rev_yes')==='yes'?num(F.elements['rev_'+c].value):0,ex=c=>val('exp_yes')==='yes'?num(F.elements['exp_'+c].value):0;
  if(!val('rev_yes')||!val('exp_yes')){m.className='match';m.textContent='';return}
  const off=COLS.filter(c=>rv(c)!==ex(c));m.className='match '+(off.length?'bad':'good');
  m.textContent=off.length?'The State Revenue and State Expenditure amounts must match before you can send (FiNS requires it). Different in '+off.length+' column'+(off.length>1?'s':'')+'.':'✓ State Revenue and State Expenditure match.'}
function ftes(){const n=Math.max(1,Math.min(20,parseInt(F.elements.fte_n.value,10)||1));const box=document.getElementById('ftes');const tpl=document.getElementById('fteTpl').innerHTML;
  while(box.children.length<n){const i=box.children.length;box.insertAdjacentHTML('beforeend',tpl.replace(/__I__/g,i));box.lastElementChild.querySelector('b').textContent='FTE '+(i+1)}
  while(box.children.length>n)box.lastElementChild.remove();
  box.querySelectorAll('[data-fte]').forEach((el,i)=>{const s=el.querySelector('select');el.querySelector('[data-other]').classList.toggle('hidden',s.value!=='other')})}
let EST=null;
function est(){const b=document.getElementById('estBody');if(!RATES||!b)return;const n=F.querySelectorAll('[data-fte]').length;const list=[];
  for(let i=0;i<n;i++){const p=F.elements['fte_pos_'+i],l=val('fte_loc_'+i);if(!p||!p.value||!l){EST=null;b.innerHTML='<p class="muted">Pick each FTE’s position and work location to see the estimate.</p>';document.getElementById('useEst').disabled=true;return}list.push({pos:p.value,title:(F.elements['fte_title_'+i]||{}).value||'',loc:l})}
  EST=fteEstimate(RATES,list);document.getElementById('useEst').disabled=false;
  b.innerHTML='<table><tbody>'+EST.lines.map(x=>'<tr><td>FTE '+x.fte+': '+x.label.replace(/[<&]/g,'')+'</td><td class="r">'+(x.on?money(x.on)+' ongoing':'')+'</td><td class="r">'+(x.one?money(x.one)+' one-time':'')+'</td></tr>').join('')+'<tr><td><b>Total</b></td><td class="r"><b>'+money(EST.on)+' ongoing</b></td><td class="r"><b>'+money(EST.one)+' one-time</b></td></tr></tbody></table>'+(EST.missing.length?'<p class="tiny" style="color:var(--maroon)">No rate in Finance’s spreadsheet for '+EST.missing.join(', ').replace(/[<&]/g,'')+'. Add that cost yourself.</p>':'')}
F.addEventListener('input',()=>{counts();match();ftes();est()});F.addEventListener('change',()=>{shows();match();ftes();est()});
document.getElementById('copyAmt').onclick=()=>{COLS.forEach(c=>{F.elements['rev_'+c].value=F.elements['exp_'+c].value});const y=F.querySelector('input[name=rev_yes][value=yes]');if(val('exp_yes')==='yes'&&y)y.checked=true;shows();match()};
const u=document.getElementById('useEst');if(u)u.onclick=()=>{if(!EST)return;for(const p of ['exp','rev']){F.elements[p+'_on'].value=EST.on||'';F.elements[p+'_y1'].value=EST.one||'';const y=F.querySelector('input[name='+p+'_yes][value=yes]');if(y)y.checked=true}const a=F.querySelector('input[name=any_impact][value=yes]');if(a)a.checked=true;shows();match()};
shows();counts();match();ftes();est();
</script>`;
}
// The confirm page: everything they entered, laid out like FiNS's Summary page.
function confirmPage(ctx, d, est) {
  const amt = (s) => (s.yes === "yes" ? COLS.map((c) => `${colName(c)}: ${money(dollars(s.amt[c]) || 0)}`).join(" · ") : "No impact");
  const stateDl = (s, name) => `<h2>${name}</h2><dl class="sum"><dt>Agency</dt><dd>Attorney General</dd><dt>Impact?</dt><dd>${s.yes === "yes" ? "Yes" : "No"}</dd>${s.yes === "yes" ? `<dt>Amounts</dt><dd>${esc(amt(s))}</dd><dt>Code sections</dt><dd>${esc(s.secs || "None given")}</dd><dt>Line numbers</dt><dd>${esc(s.lines || "None given")}</dd><dt>Impact Explanation</dt><dd>${esc(s.why || "—")}</dd>` : ""}</dl>`;
  return `<h1>Check your answers</h1>${ctx.billBox}<p class="muted">This is everything you’re sending, including each impact statement in full. Nothing has been sent yet. If it all looks right, press <b>Confirm and send</b>.</p>
   <h2 style="border:0;padding:0;margin-top:10px">Any impact</h2><dl class="sum"><dt>Fiscal impact?</dt><dd>${d.any.impact === "yes" ? "Yes" : "No"}</dd><dt>Changes regulatory burden?</dt><dd>${d.any.reg === "yes" ? "Yes" : "No"}</dd>
   ${d.any.reg === "yes" ? `<dt>Burden Estimate</dt><dd>${esc((BURDEN.find((b) => b[0] === d.any.burden) || [])[2] || "")} ${esc(BNAME[d.any.burden])}</dd><dt>Impact Explanation</dt><dd>${esc(d.any.why)}</dd>` : ""}</dl>
   ${stateDl(d.rev, "State Revenue")}${stateDl(d.exp, "State Expenditure")}
   <h2>FTEs</h2><dl class="sum"><dt>New FTEs?</dt><dd>${d.fte.yes === "yes" ? `Yes, ${d.fte.list.length}` : "No"}</dd>${d.fte.yes === "yes" ? d.fte.list.map((f, i) => `<dt>FTE ${i + 1}</dt><dd>${esc(f.pos === "other" ? `Other: ${f.title}` : POS[f.pos])} · ${esc(LOC[f.loc])}</dd>`).join("") : ""}
   ${est ? `<dt>Office estimate</dt><dd>${money(est.on)} ongoing, ${money(est.one)} one-time${est.missing.length ? ` (no rate for ${esc(est.missing.join(", "))})` : ""}${est.lines.length ? `\n${est.lines.map((x) => `FTE ${x.fte}: ${x.label}${x.on ? ", " + money(x.on) + " ongoing" : ""}${x.one ? ", " + money(x.one) + " one-time" : ""}`).map(esc).join("\n")}` : ""}</dd>` : ""}</dl>
   ${d.fte.yes === "yes" ? `<p class="tiny">Finance will get an email about ${d.fte.list.length === 1 ? "this FTE" : "these FTEs"}.</p>` : ""}
   ${d.notes || d.by ? `<h2>Anything else</h2><dl class="sum">${d.notes ? `<dt>Notes</dt><dd>${esc(d.notes)}</dd>` : ""}${d.by ? `<dt>Your name</dt><dd>${esc(d.by)}</dd>` : ""}</dl>` : ""}
   <form method="post" style="display:flex;gap:10px;flex-wrap:wrap"><input type="hidden" name="a" value="impact"><input type="hidden" name="data" value="${esc(JSON.stringify(d))}">
    <button name="step" value="edit" class="sec">← Edit</button><button name="step" value="send">Confirm and send</button></form>`;
}
// Back from a stored answer (or the confirm page's hidden copy) to the form's shape.
function fromData(o) {
  const s = (x) => (x == null ? "" : String(x));
  const st = (x) => ({ yes: s(x && x.yes), amt: Object.fromEntries(COLS.map((c) => [c, s(x && x.amt && x.amt[c])])), lines: s(x && x.lines), secs: s(x && x.secs), why: s(x && x.why) });
  return { any: { impact: s(o.any && o.any.impact), reg: s(o.any && o.any.reg), burden: s(o.any && o.any.burden), why: s(o.any && o.any.why) }, rev: st(o.rev), exp: st(o.exp),
    fte: { yes: s(o.fte && o.fte.yes), list: ((o.fte && o.fte.list) || []).slice(0, 20).map((f) => ({ pos: s(f.pos), title: s(f.title).slice(0, 80), loc: s(f.loc) })) }, notes: s(o.notes), by: s(o.by) };
}
function blankFrom(sug, prior) {
  if (prior && prior.form) return fromData(prior.form);
  const secs = sug.secs.join(", ");
  return { any: { impact: "yes", reg: sug.burden && sug.burden !== "none" ? "yes" : "", burden: sug.burden || "none", why: sug.burdenWhy || "" },
    rev: { yes: "", amt: { on: "", y1: "", y2: "", y3: "" }, lines: "", secs, why: sug.revWhy || "" },
    exp: { yes: "yes", amt: { on: prior && prior.amount && prior.kind !== "one-time" ? String(prior.amount) : "", y1: prior && prior.amount && prior.kind === "one-time" ? String(prior.amount) : "", y2: "", y3: "" }, lines: "", secs, why: (prior && prior.covers) || sug.expWhy || "" },
    fte: { yes: sug.fte ? "yes" : "", list: [] }, notes: (prior && prior.notes) || "", by: "" };
}

export async function onRequest({ request, env, params }) {
  if (!env.DB) return page("Not set up", "<h1>Not set up yet</h1>", 503);
  const db = env.DB; await ensureHive(db);
  const url = new URL(request.url);
  const token = String((params.path || [])[0] || "");
  const req = /^[0-9a-f]{40}$/.test(token) ? await db.prepare("SELECT * FROM hive_requests WHERE token = ?").bind(token).first() : null;
  if (!req) return page("Link not found", "<h1>That link didn’t work</h1><p>It may be mistyped, or the request was withdrawn. Contact the person who sent it.</p>", 404);
  if (req.sent_at && Date.now() - new Date(req.sent_at) > TOKEN_DAYS * 864e5) return page("Link expired", "<h1>This link has expired</h1><p>Contact the person who sent the request for a new one.</p>", 410);
  if (req.status === "rerouted") return page("Sent elsewhere", "<h1>This request went to another section</h1><p>Thanks for pointing it the right way. Nothing more is needed from you.</p>");
  const card = await db.prepare("SELECT * FROM hive_cards WHERE id = ?").bind(req.card_id).first();
  const cfg = await unitConfig(env, db, url.origin);
  const divName = (id) => ((cfg.divisions || []).find((d) => d.id === id) || {}).name || id;
  const yr = +String(card.session).slice(0, 4);
  YEARS = [yr, yr + 1, yr + 2];
  const billBox = `<div class="bill"><b>${esc(shortNum(card.num))}${card.version ? ` (${esc(card.version)})` : ""}</b>: ${esc(card.title)}<div class="muted">Asked of ${esc(divName(req.division))} · <a href="https://le.utah.gov/~${esc(String(card.session).slice(0, 4))}/bills/static/${esc(card.num)}.html" target="_blank" rel="noopener">Read the bill</a> · <a href="${esc(billPdfUrl(card))}" target="_blank" rel="noopener">Bill PDF</a></div></div>`;
  const prior = obj(req.answer);
  const already = req.answered_at ? `<p class="muted">Already answered ${req.status === "no_impact" ? "“no impact”" : req.status === "impact" ? "“probable impact”" : "“wrong section”"} on ${new Date(req.answered_at).toLocaleDateString("en-US", { timeZone: "America/Denver" })}. Sending again replaces that answer.</p>` : "";

  if (request.method === "POST") {
    const f = await request.formData();
    const a = String(f.get("a") || "");
    const t = new Date().toISOString();
    if (a === "impact") {
      const step = String(f.get("step") || "review");
      const rates = await getRates(db);
      const sug = await suggestions(env, url.origin, card);
      const ctx = { billBox, already, sug, rates };
      let d;
      if (f.get("data")) { try { d = fromData(JSON.parse(String(f.get("data")))); } catch { d = null; } }
      if (!d) d = readForm(f);
      if (step === "edit") return page("Probable impact", impactForm(ctx, d, []), 200, formScript(rates));
      const errors = check(d);
      if (errors.length) return page("Probable impact", impactForm(ctx, d, errors), 400, formScript(rates));
      const est = d.fte.yes === "yes" && rates ? { ...fteEstimate(rates, d.fte.list), fy: rates.fy } : null;
      if (step !== "send") return page("Check your answers", confirmPage(ctx, d, est));
      // Saved: the full FiNS-shaped answer, plus the totals the dashboard and the Appropriations check use.
      const ex = (c) => (d.exp.yes === "yes" ? dollars(d.exp.amt[c]) || 0 : 0);
      const on = ex("on"), one = ex("y1") + ex("y2") + ex("y3");
      const answer = {
        amount: Math.abs(on) + Math.abs(one), on, one, kind: on && one ? "both" : on ? "ongoing" : "one-time",
        covers: d.exp.why || d.any.why || "", notes: d.notes, by: d.by,
        any: d.any, fte: { yes: d.fte.yes === "yes", list: d.fte.yes === "yes" ? d.fte.list : [] }, estimate: est, years: YEARS, form: d,
      };
      const status = d.any.impact === "yes" ? "impact" : "no_impact";
      await db.batch([
        db.prepare("UPDATE hive_requests SET status = ?, answer = ?, answered_at = ? WHERE id = ?").bind(status, JSON.stringify(answer), t, req.id),
        logFn(db, req.card_id, `${divName(req.division)}${d.by ? " (" + d.by + ")" : ""}`, `answered ${status}${answer.amount ? " $" + answer.amount : ""}${d.any.reg === "yes" ? " · burden " + BNAME[d.any.burden] : ""}${answer.fte.yes ? " · " + answer.fte.list.length + " FTE" : ""}`),
      ]);
      await settleCard(db, req.card_id);
      if (answer.fte.yes) { try { await financeEmail(env, db, url.origin, card, divName(req.division), answer); } catch { /* logged in the outbox */ } }
      return page("Thank you", `<h1 class="ok">Thank you</h1>${billBox}<p>Recorded: <b>${status === "impact" ? "probable impact" : "no impact"}</b>${answer.amount ? `, about ${money(on)} ongoing and ${money(one)} one-time` : ""}${answer.fte.yes ? `, with ${answer.fte.list.length} FTE${answer.fte.list.length === 1 ? "" : "s"} (Finance has been told)` : ""}. The office will follow up if they have questions.</p><p class="muted">You can close this tab.</p>`);
    }
    let status, answer, msg;
    if (a === "none") { status = "no_impact"; answer = { by: String(f.get("by") || "").slice(0, 80) }; msg = "Recorded: <b>no fiscal impact</b>. Thank you!"; }
    else if (a === "wrong") {
      const sugg = String(f.get("suggest") || "");
      if (!(cfg.divisions || []).some((d) => d.id === sugg) && sugg !== "unknown") return page("Pick a section", `<h1>Pick who should get it</h1>${billBox}<p>Please go back and choose a section from the list.</p>`, 400);
      status = "wrong"; answer = { suggest: sugg, note: String(f.get("note") || "").trim().slice(0, 1000), by: String(f.get("by") || "").slice(0, 80) };
      msg = `Thanks. We’ve told the office this should go to <b>${esc(sugg === "unknown" ? "another section" : divName(sugg))}</b>. They’ll send it on.`;
    } else return page("Unknown answer", "<h1>Something went wrong</h1>", 400);
    await db.batch([
      db.prepare("UPDATE hive_requests SET status = ?, answer = ?, answered_at = ? WHERE id = ?").bind(status, JSON.stringify(answer), t, req.id),
      logFn(db, req.card_id, `${divName(req.division)}${answer.by ? " (" + answer.by + ")" : ""}`, `answered ${status}${answer.suggest ? " → " + answer.suggest : ""}`),
    ]);
    await settleCard(db, req.card_id);
    return page("Thank you", `<h1 class="ok">Thank you</h1>${billBox}<p>${msg}</p><p class="muted">You can close this tab.</p>`);
  }

  const a = url.searchParams.get("a");
  const byField = `<label for="by">Your name (optional)</label><input id="by" name="by" maxlength="80" autocomplete="name">`;
  if (a === "none") {
    // Some email security tools open links automatically; a script-free scanner won't submit this form.
    return page("No impact", `<h1>No fiscal impact</h1>${billBox}${already}<form method="post" id="f"><input type="hidden" name="a" value="none"><p>Recording your answer…</p><noscript><p>Tap the button to confirm.</p></noscript><button>Confirm: no impact</button></form>
      <script>setTimeout(()=>document.getElementById('f').submit(),400)</script>`);
  }
  if (a === "impact") {
    const rates = await getRates(db);
    const sug = await suggestions(env, url.origin, card);
    return page("Probable impact", impactForm({ billBox, already, sug, rates }, blankFrom(sug, prior), []), 200, formScript(rates));
  }
  if (a === "wrong") {
    const groups = {};
    const dept = Object.fromEntries((cfg.departments || []).map((d) => [d.id, d.name]));
    for (const d of cfg.divisions || []) if (d.id !== req.division) (groups[dept[d.dept] || "Other"] = groups[dept[d.dept] || "Other"] || []).push(d);
    return page("Wrong section", `<h1>Wrong section?</h1>${billBox}${already}<p>Tell us who should get this instead. The office will check and send it on.</p><form method="post"><input type="hidden" name="a" value="wrong">
      <label for="suggest">Who should receive it</label><select id="suggest" name="suggest" required><option value="">Choose a section…</option>${Object.entries(groups).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</optgroup>`).join("")}<option value="unknown">Not sure, but not us</option></select>
      <label for="note">Note for the office (optional)</label><textarea id="note" name="note"></textarea>${byField}<button>Send back to the office</button></form>`);
  }
  return page("Impact check", `<h1>Impact check</h1>${billBox}${already}<p>Choose an answer:</p><p><a href="?a=none">No impact</a> · <a href="?a=impact">Probable impact</a> · <a href="?a=wrong">Wrong section</a></p>`);
}
