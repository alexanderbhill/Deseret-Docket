// Pages division staff open from a Hive email. No sign-in: the link's token identifies the
// request, and it only works for that request.
//   /respond/<token>?a=none     records "no impact" (confirms with one tap if the browser blocks scripts)
//   /respond/<token>?a=impact   the impact form: Regulatory impact (FiNS's regulatory burden question, with a Burden
//                               Estimate and explanation) and State Fiscal Impact. A yes on State Fiscal Impact opens
//                               Personnel (each new position, as hours a year or a share of an FTE), Other expenses and
//                               an explanation, and emails Finance for review. Suggested answers come from the bill.
//                               Then a confirm page; nothing is saved until they press "Confirm and send".
//   /respond/<token>?a=wrong    form: which division should get it instead
import { ensureHive, unitConfig, logFn, settleCard, getRates, fteEstimate, fteWords, financeEmail, FTE_POSITIONS, FTE_LOCATIONS, FTE_HOURS, IMPACT_TYPES, billPdfUrl } from "../../lib/hive.js";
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
.note{background:#fffbea;border:1px solid var(--gold);border-radius:8px;padding:10px 14px;margin:10px 0;font-size:14.5px}
h3{font-size:15.5px;color:var(--navy);margin:20px 0 2px}.prow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:8px 10px;align-items:end;border:1px solid var(--line);border-radius:8px;padding:10px;margin:8px 0;background:#fcfdfe}.prow>.x{grid-column:3;grid-row:1}.prow>div:nth-child(3){grid-column:1}.prow>div:nth-child(4){grid-column:2}
.orow{display:grid;grid-template-columns:minmax(180px,2fr) minmax(110px,1fr) minmax(110px,1fr) auto;gap:8px;align-items:end;border:1px solid var(--line);border-radius:8px;padding:10px;margin:8px 0;background:#fcfdfe}
.prow label,.orow label{margin:0 0 3px;font-size:12.5px}.prow .time{display:flex;gap:6px}.prow .time select{width:auto;flex:0 0 auto}.prow .time input{flex:1;min-width:70px}.x{background:#fff;color:var(--maroon);border:1px solid var(--field);margin:0;padding:9px 11px;font-size:14px}
@media(max-width:640px){.prow,.orow{grid-template-columns:1fr}.prow>*,.prow>.x{grid-column:auto!important;grid-row:auto!important}}
ul.kinds{margin:8px 0;padding-left:20px}ul.kinds li{margin:4px 0}
</style></head><body><header>${BEE}Hive · Deseret Docket</header><main><div class="card">${body}</div></main>
<footer>Attorney Work Product / Attorney-Client Communication</footer>${script}</body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" } });
}

// ---------------------------------------------------------------- suggestions
// The Hive card stores suggestions worked out in the browser when the bill was routed (ai.fins: Code sections, a
// burden estimate and explanations drawn from the bill's provisions, its fiscal note and what it asks of the AG).
// Cards from before that, or from a FiNS email, get a plainer version worked out here from the bill's summary.
const UP = /\b(licens(?:e|ing|ure)|permit|registration|register with|certif(?:y|ication)|fee|penalt(?:y|ies)|civil fine|report to|shall (?:submit|maintain|disclose|notify|file)|inspection|bond requirement)\b/i;
const DOWN = /\b(repeal(?:s|ed)?|exempt(?:s|ion)?|no longer (?:required|requires)|eliminat(?:es|ing) (?:the )?requirement|removes? (?:the )?requirement|reduc(?:es|ing) (?:the )?fee)\b/i;
const provisions = (gd) => String(gd || "").replace(/^This bill:?\s*/i, "").split(/;\s*(?:and\s+)?|\.\s+(?=[A-Z])/).map((x) => x.trim().replace(/\.$/, "")).filter((x) => x.length > 8);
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
  const prov = provisions(gd);
  let burden = f.burden, burdenWhy = f.burdenWhy;
  if (!burden) {
    const up = prov.filter((p) => UP.test(p)), down = prov.filter((p) => DOWN.test(p));
    burden = up.length > down.length ? (up.length >= 3 ? "med-inc" : "low-inc") : down.length > up.length ? "low-dec" : "none";
    const l = up.length > down.length ? up : down;
    burdenWhy = burden === "none" ? "" : `The bill ${up.length > down.length ? "adds" : "removes"} requirements for businesses or individuals: ${l.slice(0, 4).map((x) => `“${x}”`).join("; ")}.`;
  }
  const expWhy = f.expWhy || (prov.length ? `What the bill does: ${prov.slice(0, 4).map((x) => `“${x}”`).join("; ")}.${secs.length ? ` It changes Utah Code ${secs.slice(0, 8).join(", ")}${secs.length > 8 ? " and others" : ""}.` : ""} Estimate the attorney and staff time, and any other costs, the office would need to carry this out.` : "");
  return { secs: secs.slice(0, 40), burden, burdenWhy: burdenWhy || "", expWhy, fte: !!f.fte, impact: f.impact || "" };
}

// ---------------------------------------------------------------- reading and checking the form
const dollars = (v) => { const n = +String(v ?? "").replace(/[$,\s]/g, ""); return Number.isFinite(n) ? Math.round(n) : NaN; };
const numv = (v) => { const n = +String(v ?? "").replace(/[,%\s]/g, ""); return Number.isFinite(n) ? n : NaN; };
// The share of a full-time position: from a percent of an FTE, or from hours in a fiscal year (2,080 = 1 FTE).
const shareOf = (p) => { const n = numv(p.amt); if (!(n > 0)) return 0; return Math.round((p.mode === "hours" ? n / FTE_HOURS : n / 100) * 10000) / 10000; };
const MAXROWS = 30;
function readForm(f) {
  const g = (k) => String(f.get(k) ?? "").trim();
  const all = (k) => f.getAll(k).map((x) => String(x ?? "").trim());
  const pos = all("p_pos"), title = all("p_title"), mode = all("p_mode"), amt = all("p_amt"), loc = all("p_loc");
  const people = pos.map((_, i) => ({ pos: pos[i] || "", title: (title[i] || "").slice(0, 80), mode: mode[i] === "hours" ? "hours" : "pct", amt: (amt[i] || "").slice(0, 12), loc: loc[i] || "" }))
    .filter((p) => p.pos || p.title || p.amt).slice(0, MAXROWS);
  const od = all("o_desc"), oa = all("o_amt"), ok = all("o_kind");
  const other = od.map((_, i) => ({ desc: (od[i] || "").slice(0, 200), amt: (oa[i] || "").slice(0, 16), kind: ok[i] === "one-time" ? "one-time" : "ongoing" })).filter((o) => o.desc || o.amt).slice(0, MAXROWS);
  return {
    any: { reg: g("reg"), burden: g("burden"), why: g("burden_why").slice(0, MAXC) },
    state: { yes: g("st"), people, other, why: g("st_why").slice(0, MAXC), secs: g("st_secs").slice(0, 600) },
    notes: g("notes").slice(0, 2000), by: g("by").slice(0, 80),
  };
}
function check(d) {
  const e = [];
  if (!["yes", "no"].includes(d.any.reg)) e.push("Answer “Does this bill change the regulatory burden for business?”");
  if (d.any.reg === "yes") {
    if (!BNAME[d.any.burden]) e.push("Pick a Burden Estimate.");
    if (d.any.why.length < 5) e.push("Write an Impact Explanation for the regulatory burden (at least 5 characters).");
  }
  if (!["yes", "no"].includes(d.state.yes)) e.push("Answer “Does this bill affect the state’s finances?”");
  if (d.state.yes === "yes") {
    d.state.people.forEach((p, i) => {
      const n = numv(p.amt);
      if (!POS[p.pos]) e.push(`Position ${i + 1}: pick the position.`);
      if (p.pos === "other" && !p.title) e.push(`Position ${i + 1}: write in the expected title for “Other.”`);
      if (!(n > 0)) e.push(`Position ${i + 1}: enter ${p.mode === "hours" ? "the hours in a fiscal year" : "the percent of a full-time position"}.`);
      else if (p.mode === "hours" && n > FTE_HOURS * 1.5) e.push(`Position ${i + 1}: ${n.toLocaleString("en-US")} hours is more than one person works in a year (${FTE_HOURS.toLocaleString("en-US")} hours = 1 FTE). Add another position instead.`);
      else if (p.mode === "pct" && n > 100) e.push(`Position ${i + 1}: one position can be at most 100% of an FTE. Add another position for the rest.`);
      if (p.loc && !LOC[p.loc]) e.push(`Position ${i + 1}: pick where the employee will work.`);
    });
    d.state.other.forEach((o, i) => {
      if (!o.desc) e.push(`Other expense ${i + 1}: say what it’s for.`);
      if (o.amt === "" || Number.isNaN(dollars(o.amt))) e.push(`Other expense ${i + 1}: “${o.amt || "(blank)"}” isn’t a dollar amount.`);
    });
    if (!d.state.people.length && !d.state.other.length && d.state.why.length < 5) e.push("You said the bill affects the state’s finances: add a position, another expense, or an explanation.");
  }
  return e;
}

// ---------------------------------------------------------------- the form
const yn = (name, cur, label, hint) => `<div class="q" id="q-${name}">${label}</div>${hint ? `<p class="hint">${hint}</p>` : ""}<div class="yn" role="radiogroup" aria-labelledby="q-${name}"><label><input type="radio" name="${name}" value="yes" ${cur === "yes" ? "checked" : ""}>Yes</label><label><input type="radio" name="${name}" value="no" ${cur === "no" ? "checked" : ""}>No</label></div>`;
const area = (name, val, label, sug, rows = 5) => `<label for="${name}">${label}${sug ? '<span class="sug">Suggested</span>' : ""}</label><textarea id="${name}" name="${name}" maxlength="${MAXC}" rows="${rows}" data-count>${esc(val)}</textarea><div class="cnt" aria-live="polite"><span data-left="${name}">${MAXC - String(val || "").length}</span> of ${MAXC} characters left</div>`;
function personRow(p, i) {
  return `<div class="prow" data-row="p"><div><label>Position</label><select name="p_pos" aria-label="Position"><option value="">Choose…</option>${FTE_POSITIONS.map(([v, l]) => `<option value="${v}" ${p.pos === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    <div><label>Title <span class="tiny">(needed for Other)</span></label><input name="p_title" maxlength="80" value="${esc(p.title)}" placeholder="e.g. Data Analyst" aria-label="Title"></div>
    <div><label>Time in a fiscal year</label><div class="time"><select name="p_mode" aria-label="Enter time as"><option value="pct" ${p.mode !== "hours" ? "selected" : ""}>% of an FTE</option><option value="hours" ${p.mode === "hours" ? "selected" : ""}>Hours</option></select><input name="p_amt" inputmode="decimal" value="${esc(p.amt)}" placeholder="${p.mode === "hours" ? "e.g. 520" : "e.g. 25"}" aria-label="Amount of time"></div><div class="tiny" data-share></div></div>
    <div><label>Work location <span class="tiny">(optional)</span></label><select name="p_loc" aria-label="Work location"><option value="">Not sure</option>${FTE_LOCATIONS.map(([v, l]) => `<option value="${v}" ${p.loc === v ? "selected" : ""}>${l.replace(/^The employee will (have a |share a |be )/, "").replace(/^./, (c) => c.toUpperCase())}</option>`).join("")}</select></div>
    <button type="button" class="x" data-rm aria-label="Remove this position">✕</button></div>`;
}
function otherRow(o) {
  return `<div class="orow" data-row="o"><div><label>What it’s for</label><input name="o_desc" maxlength="200" value="${esc(o.desc)}" placeholder="e.g. expert witness, case software, travel" aria-label="What the expense is for"></div>
    <div><label>Amount</label><input name="o_amt" inputmode="numeric" value="${esc(o.amt)}" placeholder="$0" aria-label="Amount"></div>
    <div><label>Kind</label><select name="o_kind" aria-label="Ongoing or one-time"><option value="ongoing" ${o.kind !== "one-time" ? "selected" : ""}>Ongoing (every year)</option><option value="one-time" ${o.kind === "one-time" ? "selected" : ""}>One-time</option></select></div>
    <button type="button" class="x" data-rm aria-label="Remove this expense">✕</button></div>`;
}
function stateBlock(d, sug, rates) {
  const s = d.state;
  return `<h2>State fiscal impact</h2>
   ${yn("st", s.yes, "Does this bill affect the state’s finances?", "Costs to the office (staff time, new positions, equipment, contracts, travel or other expenses) or money the state would take in or lose.")}
   <div data-show="st"><div class="note">Your answers go to <b>Finance</b> for review. Fill in everything you can; estimates are fine.</div>
    <h3>Personnel</h3><p class="hint">Add each new position the bill would need. Enter the time as a percent of a full-time position (FTE) or as hours in a fiscal year (${FTE_HOURS.toLocaleString("en-US")} hours = 1 FTE). Add as many as you need.</p>
    <div id="people">${(s.people.length ? s.people : [{}]).map(personRow).join("")}</div>
    <button type="button" class="sec sm" id="addP">+ Add a position</button>
    <h3>Other expenses</h3><p class="hint">Anything that isn’t a position: equipment, software, contracts, outside counsel, expert witnesses, travel, training.</p>
    <div id="others">${(s.other.length ? s.other : [{}]).map(otherRow).join("")}</div>
    <button type="button" class="sec sm" id="addO">+ Add an expense</button>
    <template id="pTpl">${personRow({})}</template><template id="oTpl">${otherRow({})}</template>
    ${estimateBlock(rates)}
    <label for="st_secs">Affected Code sections${sug.secs.length && s.secs === sug.secs.join(", ") ? '<span class="sug">Suggested</span>' : ""}</label><input id="st_secs" name="st_secs" value="${esc(s.secs)}" placeholder="e.g. 67-5-1">
    ${area("st_why", s.why, "Explain the fiscal impact", !!sug.expWhy && s.why === sug.expWhy)}</div>`;
}
function estimateBlock(rates) {
  return `<div class="est" id="est" aria-live="polite"><b>Running total</b>${rates ? ` <span class="tiny">positions priced with Finance’s ${esc(rates.fy)} rates</span>` : ""}
    <div id="estBody"><p class="muted">Add a position or an expense to see the total.</p></div>
    ${rates ? "" : '<p class="tiny">Finance’s rates spreadsheet hasn’t been uploaded yet, so positions aren’t priced. Finance will price them.</p>'}</div>`;
}
function impactForm(ctx, d, errors) {
  const { billBox, already, sug, rates } = ctx;
  return `<h1>Probable impact</h1>${billBox}${already}
   <p class="muted">Two questions: does the bill change the burden on businesses, and does it affect the state’s finances? Answers marked <span class="sug">Suggested</span> were filled in from the bill; check and change them. You’ll see everything before it’s sent.</p>
   ${errors && errors.length ? `<div class="err" role="alert"><b>Please fix ${errors.length === 1 ? "this" : "these"}:</b><ul>${errors.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
   <form method="post" id="fx" novalidate><input type="hidden" name="a" value="impact"><input type="hidden" name="step" value="review">
   <h2 style="border:0;padding:0;margin-top:10px">Regulatory impact</h2>
   ${yn("reg", d.any.reg, "Does this bill change the regulatory burden for business?", "New or removed licenses, permits, fees, penalties, reports or other requirements for businesses or individuals.")}
   <div data-show="reg"><div class="lab" id="bq">Burden Estimate${d.any.burden === sug.burden && sug.burden !== "none" ? '<span class="sug">Suggested</span>' : ""}</div>
    <div class="burden" role="radiogroup" aria-labelledby="bq">${BURDEN.map(([v, l, ic, cls]) => `<label class="${cls}"><input type="radio" name="burden" value="${v}" ${d.any.burden === v ? "checked" : ""}><span class="ic" aria-hidden="true">${ic}</span>${l}</label>`).join("")}</div>
    ${area("burden_why", d.any.why, "Impact Explanation", !!sug.burdenWhy && d.any.why === sug.burdenWhy)}</div>
   ${stateBlock(d, sug, rates)}
   <h2>Anything else</h2><label for="notes">Notes for the office <span class="tiny">(optional)</span></label><textarea id="notes" name="notes" maxlength="2000">${esc(d.notes)}</textarea>
   <label for="by">Your name (optional)</label><input id="by" name="by" maxlength="80" autocomplete="name" value="${esc(d.by)}">
   <button>Review before sending →</button></form>`;
}
function formScript(rates) {
  return `<script>
${fteEstimate.toString()}
const RATES=${JSON.stringify(rates || null).replace(/</g, "\\u003c")};
const HRS=${FTE_HOURS};
const F=document.getElementById('fx');
const val=n=>{const c=F.querySelector('input[name="'+n+'"]:checked');return c?c.value:''};
const num=v=>{const n=+String(v||'').replace(/[$,%\\s]/g,'');return isFinite(n)?n:0};
const money=n=>'$'+Math.round(+n||0).toLocaleString('en-US');
const clean=s=>String(s).replace(/[<&]/g,'');
function shows(){F.querySelectorAll('[data-show]').forEach(el=>{el.classList.toggle('hidden',val(el.dataset.show)!=='yes')})}
function counts(){F.querySelectorAll('[data-count]').forEach(t=>{const s=F.querySelector('[data-left="'+t.name+'"]');if(s)s.textContent=${MAXC}-t.value.length})}
function people(){return [...F.querySelectorAll('[data-row=p]')].map(r=>{const q=n=>r.querySelector('[name='+n+']').value;const a=num(q('p_amt'));const share=a>0?(q('p_mode')==='hours'?a/HRS:a/100):0;
  const s=r.querySelector('[data-share]');if(s)s.textContent=a>0?(q('p_mode')==='hours'?Math.round(share*1000)/1000+' FTE':Math.round(share*HRS).toLocaleString('en-US')+' hours a year'):'';
  r.querySelector('[name=p_amt]').placeholder=q('p_mode')==='hours'?'e.g. 520':'e.g. 25';
  return {pos:q('p_pos'),title:q('p_title'),loc:q('p_loc'),fte:share}}).filter(p=>p.pos&&p.fte>0)}
function est(){const b=document.getElementById('estBody');if(!b)return;const ps=people();
  const os=[...F.querySelectorAll('[data-row=o]')].map(r=>({desc:r.querySelector('[name=o_desc]').value,amt:num(r.querySelector('[name=o_amt]').value),kind:r.querySelector('[name=o_kind]').value})).filter(o=>o.amt);
  if(!ps.length&&!os.length){b.innerHTML='<p class="muted">Add a position or an expense to see the total.</p>';return}
  const E=RATES&&ps.length?fteEstimate(RATES,ps):null;let on=E?E.on:0,one=E?E.one:0;const rows=[];
  const fte=ps.reduce((s,p)=>s+p.fte,0);
  if(ps.length)rows.push('<tr><td>Personnel: '+Math.round(fte*1000)/1000+' FTE ('+Math.round(fte*HRS).toLocaleString('en-US')+' hours a year)</td><td class="r">'+(E?money(E.on)+' ongoing':'priced by Finance')+'</td><td class="r">'+(E&&E.one?money(E.one)+' one-time':'')+'</td></tr>');
  os.forEach(o=>{if(o.kind==='one-time')one+=o.amt;else on+=o.amt;rows.push('<tr><td>'+clean(o.desc||'Other expense')+'</td><td class="r">'+(o.kind==='one-time'?'':money(o.amt)+' ongoing')+'</td><td class="r">'+(o.kind==='one-time'?money(o.amt)+' one-time':'')+'</td></tr>')});
  b.innerHTML='<table><tbody>'+rows.join('')+'<tr><td><b>Total</b></td><td class="r"><b>'+money(on)+' ongoing</b></td><td class="r"><b>'+money(one)+' one-time</b></td></tr></tbody></table>'+(E&&E.missing.length?'<p class="tiny" style="color:var(--maroon)">No rate in Finance’s spreadsheet for '+clean(E.missing.join(', '))+'. Finance will price it.</p>':'')}
function add(box,tpl){document.getElementById(box).insertAdjacentHTML('beforeend',document.getElementById(tpl).innerHTML);const l=document.getElementById(box).lastElementChild;const f=l.querySelector('select,input');if(f)f.focus();est()}
document.getElementById('addP').onclick=()=>add('people','pTpl');document.getElementById('addO').onclick=()=>add('others','oTpl');
F.addEventListener('click',e=>{const x=e.target.closest('[data-rm]');if(!x)return;const row=x.closest('[data-row]');const box=row.parentElement;if(box.children.length>1)row.remove();else row.querySelectorAll('input').forEach(i=>i.value='');est()});
F.addEventListener('input',()=>{counts();est()});F.addEventListener('change',()=>{shows();est()});
shows();counts();est();
</script>`;
}
// The confirm page: everything they entered, in full.
function totals(d, rates) {
  const st = d.state;
  const list = st.yes === "yes" ? st.people.map((p) => ({ pos: p.pos, title: p.title, loc: p.loc, mode: p.mode, amt: p.amt, fte: shareOf(p) })) : [];
  const est = list.length && rates ? { ...fteEstimate(rates, list), fy: rates.fy } : null;
  let on = est ? est.on : 0, one = est ? est.one : 0;
  const other = st.yes === "yes" ? st.other.map((o) => ({ desc: o.desc, amt: dollars(o.amt) || 0, kind: o.kind })) : [];
  for (const o of other) if (o.kind === "one-time") one += o.amt; else on += o.amt;
  return { list, est, other, on, one };
}
function confirmPage(ctx, d, T) {
  const st = d.state;
  return `<h1>Check your answers</h1>${ctx.billBox}<p class="muted">This is everything you’re sending. Nothing has been sent yet. If it all looks right, press <b>Confirm and send</b>.</p>
   <h2 style="border:0;padding:0;margin-top:10px">Regulatory impact</h2><dl class="sum"><dt>Changes regulatory burden?</dt><dd>${d.any.reg === "yes" ? "Yes" : "No"}</dd>
   ${d.any.reg === "yes" ? `<dt>Burden Estimate</dt><dd>${esc((BURDEN.find((b) => b[0] === d.any.burden) || [])[2] || "")} ${esc(BNAME[d.any.burden])}</dd><dt>Impact Explanation</dt><dd>${esc(d.any.why)}</dd>` : ""}</dl>
   <h2>State fiscal impact</h2><dl class="sum"><dt>Affects state finances?</dt><dd>${st.yes === "yes" ? "Yes (Finance will be emailed to review it)" : "No"}</dd>
   ${st.yes === "yes" ? `<dt>Personnel</dt><dd>${T.list.length ? T.list.map((p, i) => `${i + 1}. ${esc(p.pos === "other" ? `Other: ${p.title}` : POS[p.pos] + (p.title ? ` (${p.title})` : ""))}, ${esc(fteWords(p))}${p.loc ? `, ${esc(LOC[p.loc])}` : ""}`).join("\n") : "No new positions"}</dd>
    <dt>Other expenses</dt><dd>${T.other.length ? T.other.map((o) => `${esc(o.desc)}: ${money(o.amt)} ${o.kind === "one-time" ? "one-time" : "ongoing"}`).join("\n") : "None"}</dd>
    ${T.est ? `<dt>Personnel estimate</dt><dd>${money(T.est.on)} ongoing, ${money(T.est.one)} one-time (Finance’s ${esc(T.est.fy)} rates)${T.est.missing.length ? `\nNo rate for ${esc(T.est.missing.join(", "))}` : ""}</dd>` : ""}
    <dt>Total</dt><dd><b>${money(T.on)} ongoing, ${money(T.one)} one-time</b>${T.list.length && !T.est ? " plus personnel, which Finance will price" : ""}</dd>
    <dt>Code sections</dt><dd>${esc(st.secs || "None given")}</dd><dt>Explanation</dt><dd>${esc(st.why || "—")}</dd>` : ""}</dl>
   ${d.notes || d.by ? `<h2>Anything else</h2><dl class="sum">${d.notes ? `<dt>Notes</dt><dd>${esc(d.notes)}</dd>` : ""}${d.by ? `<dt>Your name</dt><dd>${esc(d.by)}</dd>` : ""}</dl>` : ""}
   <form method="post" style="display:flex;gap:10px;flex-wrap:wrap"><input type="hidden" name="a" value="impact"><input type="hidden" name="data" value="${esc(JSON.stringify(d))}">
    <button name="step" value="edit" class="sec">← Edit</button><button name="step" value="send">Confirm and send</button></form>`;
}
// Back from a stored answer (or the confirm page's hidden copy) to the form's shape. Answers from the older form
// (State Revenue and State Expenditure with FTEs) come back as a State Fiscal Impact answer.
function fromData(o) {
  const s = (x) => (x == null ? "" : String(x));
  const any = { reg: s(o.any && o.any.reg), burden: s(o.any && o.any.burden), why: s(o.any && o.any.why) };
  if (o.state) {
    const st = o.state;
    return { any, state: { yes: s(st.yes), why: s(st.why), secs: s(st.secs),
      people: (Array.isArray(st.people) ? st.people : []).slice(0, MAXROWS).map((p) => ({ pos: s(p.pos), title: s(p.title).slice(0, 80), mode: p.mode === "hours" ? "hours" : "pct", amt: s(p.amt).slice(0, 12), loc: s(p.loc) })),
      other: (Array.isArray(st.other) ? st.other : []).slice(0, MAXROWS).map((x) => ({ desc: s(x.desc).slice(0, 200), amt: s(x.amt).slice(0, 16), kind: x.kind === "one-time" ? "one-time" : "ongoing" })) }, notes: s(o.notes), by: s(o.by) };
  }
  const exp = o.exp || {}, amt = exp.amt || {};
  const other = [];
  if (exp.yes === "yes") { if (+amt.on) other.push({ desc: "Ongoing cost (earlier answer)", amt: s(amt.on), kind: "ongoing" }); for (const c of ["y1", "y2", "y3"]) if (+amt[c]) other.push({ desc: "One-time cost (earlier answer)", amt: s(amt[c]), kind: "one-time" }); }
  const people = ((o.fte && o.fte.yes === "yes" && o.fte.list) || []).map((f) => ({ pos: s(f.pos), title: s(f.title), mode: "pct", amt: "100", loc: s(f.loc) }));
  return { any, state: { yes: exp.yes === "yes" || people.length ? "yes" : s(exp.yes), people, other, why: s(exp.why), secs: s(exp.secs) }, notes: s(o.notes), by: s(o.by) };
}
function blankFrom(sug, prior) {
  if (prior && prior.form) return fromData(prior.form);
  return { any: { reg: sug.burden && sug.burden !== "none" ? "yes" : "", burden: sug.burden || "none", why: sug.burdenWhy || "" },
    state: { yes: sug.impact === "yes" ? "yes" : "", people: [], other: [], why: (prior && prior.covers) || sug.expWhy || "", secs: sug.secs.join(", ") },
    notes: (prior && prior.notes) || "", by: "" };
}
// What "No impact" covers, in full, wherever it's recorded.
const NONE_LIST = `<ul class="kinds">${IMPACT_TYPES.map(([, n, d]) => `<li><b>${esc(n)}</b>: ${esc(d)}</li>`).join("")}</ul>`;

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
      const T = totals(d, rates);
      if (step !== "send") return page("Check your answers", confirmPage(ctx, d, T));
      // Saved: the whole answer, plus the totals the dashboard, Finance and the Appropriations check use. "fte" keeps the
      // older shape ({ yes, list }) so the Bills column, wrap-up and testimony keep working.
      const fiscal = d.state.yes === "yes";
      const answer = {
        amount: Math.abs(T.on) + Math.abs(T.one), on: T.on, one: T.one, kind: T.on && T.one ? "both" : T.on ? "ongoing" : T.one ? "one-time" : "",
        covers: (fiscal && d.state.why) || d.any.why || "", notes: d.notes, by: d.by,
        any: { impact: fiscal ? "yes" : "no", ...d.any }, fiscal,
        state: fiscal ? { yes: "yes", other: T.other, why: d.state.why, secs: d.state.secs } : { yes: "no" },
        fte: { yes: T.list.length > 0, list: T.list }, estimate: T.est, form: d,
      };
      const status = fiscal || d.any.reg === "yes" ? "impact" : "no_impact";
      await db.batch([
        db.prepare("UPDATE hive_requests SET status = ?, answer = ?, answered_at = ?, fin_review = NULL WHERE id = ?").bind(status, JSON.stringify(answer), t, req.id),
        logFn(db, req.card_id, `${divName(req.division)}${d.by ? " (" + d.by + ")" : ""}`, `answered ${status}${fiscal ? " · state fiscal impact" : ""}${answer.amount ? " $" + answer.amount : ""}${d.any.reg === "yes" ? " · burden " + BNAME[d.any.burden] : ""}${T.list.length ? " · " + T.list.length + " position" + (T.list.length === 1 ? "" : "s") : ""}`),
      ]);
      await settleCard(db, req.card_id);
      if (fiscal) { try { await financeEmail(env, db, url.origin, card, divName(req.division), answer); } catch { /* logged in the outbox */ } }
      const what = [fiscal ? "a state fiscal impact" : "", d.any.reg === "yes" ? "a change in the regulatory burden" : ""].filter(Boolean).join(" and ");
      return page("Thank you", `<h1 class="ok">Thank you</h1>${billBox}<p>Recorded: <b>${status === "impact" ? "probable impact" : "no impact"}</b>${what ? ` (${what})` : ""}${answer.amount ? `, about ${money(T.on)} ongoing and ${money(T.one)} one-time` : ""}.${fiscal ? " Finance has been sent your answers to review." : ""} The office will follow up if they have questions.</p><p class="muted">You can close this tab.</p>`);
    }
    let status, answer, msg;
    if (a === "none") { status = "no_impact"; answer = { by: String(f.get("by") || "").slice(0, 80) }; msg = `Recorded: <b>no impact</b> of any kind for your section:${NONE_LIST}Thank you!`; }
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
    return page("No impact", `<h1>No impact</h1>${billBox}${already}<p>This records that the bill has none of these for your section:</p>${NONE_LIST}<form method="post" id="f"><input type="hidden" name="a" value="none"><p>Recording your answer…</p><noscript><p>Tap the button to confirm.</p></noscript><button>Confirm: no impact</button></form>
      <script>setTimeout(()=>document.getElementById('f').submit(),1800)</script>`);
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
