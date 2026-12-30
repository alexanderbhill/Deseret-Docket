// The office's departments and sections, for the whole site. Hive → Settings → Sections and their emails is the only place
// they're set: the lists people pick from (Bills, accounts, sign-up, Outreach, wrap-up) all come from here.
//
//   settings key `sections`: { depts: [{ id, name, color }], sec: { "<section id>": { dept, bills } } }
//     depts  the departments, in order (Executive, Civil, Appellate, Public Protection, Criminal, Administration to start)
//     sec    what someone chose for a section: its department, and whether bills are routed to it. Anything not chosen uses
//            the defaults below.
//   settings key `auto_from`: when this database started routing bills automatically. Divisions typed in before then are kept
//     in the database but the Bills page shows what the Routing Table says; anything set after it wins over the table.
//
// Two kinds of sections: ones bills are routed to (the Hive's list: lib/hive.js listedUnits), and ones that never get bills
// (the Executive and Administration positions, plus any added that way), which are for accounts and contact emails.
import { ensureHive, listedUnits, hiddenUnits, unitConfig, contactSet, rawRoutes, OFFICE_UNIT } from "./hive.js";

const obj = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
export const DEPT_ID = /^[a-z][a-z0-9-]{1,29}$/;
export const DEPT_ORDER = ["executive", "civil", "appellate", "pp", "criminal", "admin"];
export const NEW_DEPT_COLORS = ["#3b7a78", "#8a5a83", "#7a6a2f", "#5a6b8c", "#a0522d", "#4a7a4a"];
// Positions the site gives something to by their id (leadership access, Apis, Waggle, the Hive's Finance level).
// They can be renamed or moved to another department, but not removed.
export const FIXED_SECTIONS = ["ex-executive", "ex-cdag", "ex-der", "ex-aide", "ex-intern", "ex-lead-intern", "fi-finance"];

// Where a section from the routing sheet belongs until someone picks its department.
const GUESS = [[/medicaid fraud|justice|investigat|swap|children.?s justice|crimin|prosecut|victim|\bicac\b/i, "criminal"], [/antitrust|commercial enforcement|consumer|securities|real estate|data privacy/i, "pp"],
  [/appeal|federalism|constitutional|solicitor/i, "appellate"], [/tax|state agency|environment|natural resource|highway|utilit|education|grama|litigation|child|water|health/i, "civil"], [/finance|administration|human resources|budget/i, "admin"]];
export const guessDept = (name) => (GUESS.find(([re]) => re.test(String(name || ""))) || [, ""])[1];

export async function sectionPrefs(db) {
  let row = null; try { row = await db.prepare("SELECT v FROM settings WHERE k = 'sections'").first(); } catch { /* no settings yet */ }
  const o = obj(row && row.v);
  return { depts: Array.isArray(o.depts) ? o.depts.filter((d) => d && DEPT_ID.test(d.id) && d.name) : null, sec: o.sec && typeof o.sec === "object" ? o.sec : {} };
}
export const putSections = (db, v, by, at) => db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('sections', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(v), by, at);

// When this database switched to automatic routing (set once, the first time it's asked for).
export async function autoFrom(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'auto_from'").first();
  if (s && s.v) return s.v;
  const t = new Date().toISOString();
  await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('auto_from', ?, 'setup', ?) ON CONFLICT(k) DO NOTHING").bind(t, t).run();
  return (await db.prepare("SELECT v FROM settings WHERE k = 'auto_from'").first()).v;
}

export function deptsOf(cfg, prefs) {
  const base = new Map((cfg.departments || []).filter((d) => !["hive-sections", "custom"].includes(d.id)).map((d) => [d.id, d]));
  if (prefs.depts) return prefs.depts.map((d) => ({ id: d.id, name: String(d.name).slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(d.color || "") ? d.color : (base.get(d.id) || {}).color || "#5b6672" }));
  return [...DEPT_ORDER.filter((x) => base.has(x)), ...[...base.keys()].filter((x) => !DEPT_ORDER.includes(x))].map((id) => ({ id, name: base.get(id).name, color: base.get(id).color || "#5b6672" }));
}

// Everything the site needs to know about sections:
//   { from, depts, list: [{ id, name, dept, bills, fixed }], routes: { codes: [{ c, divs }], words }, to: { id: [names] } }
export async function loadSections(env, db, origin) {
  await ensureHive(db); // the first visit to a new database puts the starting Routing Table in
  const [cfg, prefs, routes, hidden, from] = await Promise.all([unitConfig(env, db, origin), sectionPrefs(db), rawRoutes(db), hiddenUnits(db), autoFrom(db)]);
  const depts = deptsOf(cfg, prefs), known = new Set(depts.map((d) => d.id));
  const listed = await listedUnits(env, db, origin, [...routes.codes, ...routes.words]);
  const list = [];
  for (const d of cfg.divisions || []) {
    if (d.id === OFFICE_UNIT) continue;
    const p = prefs.sec[d.id] || {}, inOffice = d.dept === "executive" || d.dept === "admin";
    const bills = listed.has(d.id);
    // A custom section with no bills, or an Executive or Administration position, is still on the list.
    if (!bills && !((inOffice || d.dept === "custom" || p.bills === false) && !hidden.has(d.id))) continue;
    const own = known.has(d.dept) ? d.dept : "", g = guessDept(d.name);
    const dept = p.dept !== undefined && (p.dept === "" || known.has(p.dept)) ? p.dept : own || (known.has(g) ? g : "");
    list.push({ id: d.id, name: d.name, dept, bills, ...(FIXED_SECTIONS.includes(d.id) ? { fixed: true } : {}) });
  }
  const at = (x) => { const i = depts.findIndex((d) => d.id === x); return i < 0 ? 99 : i; };
  // Executive keeps its own order (most senior first); every other department is A to Z.
  const seq = new Map((cfg.divisions || []).map((d, i) => [d.id, i]));
  list.sort((a, b) => at(a.dept) - at(b.dept) || (a.dept === "executive" && !a.id.startsWith("cu-") && !b.id.startsWith("cu-") ? seq.get(a.id) - seq.get(b.id) : a.name.localeCompare(b.name)));
  return { from, depts, list, routes, to: await toNames(db, list) };
}

// Who's on each section's To line, by name: they're who its bills are assigned to by default. CC people aren't.
// Names only: email addresses stay with accounts that have full Hive access.
export async function toNames(db, list) {
  const ids = new Set(list.filter((x) => x.bills).map((x) => x.id));
  let rows = [], users = [];
  try { rows = (await db.prepare("SELECT division, emails FROM hive_contacts").all()).results || []; } catch { return {}; }
  try { users = (await db.prepare("SELECT username, name, email FROM users WHERE email <> ''").all()).results || []; } catch { users = []; }
  const byMail = new Map(users.map((u) => [String(u.email).toLowerCase(), u.name || u.username]));
  const nice = (e) => String(e).split("@")[0];
  const out = {};
  for (const r of rows) {
    if (!ids.has(r.division)) continue;
    const l = [...new Set(contactSet(r.emails).send.map((x) => String(byMail.get(x.e.toLowerCase()) || x.n || nice(x.e)).replace(/[^\p{L}\p{N} .,'()_-]/gu, "").trim().slice(0, 60)).filter(Boolean))];
    if (l.length) out[r.division] = l;
  }
  return out;
}

// The site's config with these sections as its divisions, for the sign-up page and Microsoft sign-in.
export async function sectionConfig(env, db, origin) {
  const S = await loadSections(env, db, origin);
  return { departments: S.depts, divisions: S.list };
}

// ------------------------------------------------------------------ routing on the server
// The browser works out each bill's divisions itself (site/routing.js). The server needs them for accounts limited to some
// departments or to their own bills, for email alerts, and for the shared workbook.
const CACHE = new Map();
export async function autoMap(env, origin, S, session) {
  if (!/^\d{4}[A-Z0-9]{2,4}$/.test(String(session))) return new Map();
  const sig = JSON.stringify([S.routes, S.list.map((x) => [x.id, x.dept, x.bills]), S.to]);
  const hit = CACHE.get(session);
  if (hit && hit.sig === sig && Date.now() - hit.t < 5 * 60e3) return hit.m;
  const get = async (p) => { try { const r = await env.ASSETS.fetch(new Request(`${origin}/data/${session}/${p}`)); return r.ok ? await r.json() : null; } catch { return null; } };
  const [bills, hp] = await Promise.all([get("bills.json"), get("hive/_hp.json")]);
  const HA = globalThis.HiveAssess, ok = new Set(S.list.filter((x) => x.bills).map((x) => x.id)), m = new Map();
  for (const b of Array.isArray(bills) ? bills : []) {
    const x = { title: b.t || "", description: b.gd || "", secs: b.secs || [] };
    const divs = [...new Set([...HA.codeRoute(x, S.routes.codes, (d) => ok.has(d)).divs, ...HA.wordHits(x, S.routes.words, (hp && hp[b.n]) || "").flatMap((w) => w.divs)])].filter((d) => ok.has(d));
    m.set(b.n, divs);
  }
  CACHE.set(session, { sig, m, t: Date.now() });
  return m;
}
const arr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
export const deptsFrom = (S, divs) => [...new Set(divs.map((d) => (S.list.find((x) => x.id === d) || {}).dept).filter(Boolean))];
// What a bill shows: what someone set (or the Hive's Inbox did) since automatic routing began, otherwise the Routing Table.
export function effective(S, auto, row, num) {
  const meta = obj(row && row.meta), set = (f) => !!(meta[f] && meta[f].at && meta[f].at >= S.from);
  const divisions = set("divisions") ? arr(row.divisions) : auto.get(num) || [];
  const departments = set("departments") ? arr(row.departments) : deptsFrom(S, divisions);
  const own = arr(row && row.assignees);
  const assignees = own.length || (meta.assignees && meta.assignees.at) ? own : [...new Set(divisions.flatMap((d) => S.to[d] || []))];
  return { divisions, departments, assignees, set: set("divisions") || set("departments") };
}
