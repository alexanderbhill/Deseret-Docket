// Hive: the fiscal note request workflow (shared by the API, the sign-out handler and the
// response pages that division staff open from their email).
//
//   hive_cards     one row per bill version the point of contact (POC) has routed or cleared
//   hive_requests  one row per division asked about a card; holds the email token and the answer
//   hive_contacts  who receives requests for each division: {send:[{n,e}], cc:[{n,e}]} (an older plain list = send)
//   hive_activity  when each POC last used the dashboard (their queue is emailed after 10 idle minutes)
//   hive_log       audit trail of every action
//   outbox       every email the site has written; until Outlook (or Resend) is set up, emails wait here
//   fins_mail    every email read from the FiNS intake mailbox and what became of it (lib/fins.js)
import { graphMailReady, graphSend } from "./graph.js";
import { foldRoutes } from "./routes.js";
import { SEED_VERSION, SEED_CUSTOM_DIVS, SEED_CONTACTS, SEED_CODE_ROUTES } from "./hive-seed.js";
import "../site/search.js";
import "../site/assess.js";
import { orgDivs, applyOrgDivs } from "./orgdivs.js"; // sets globalThis.HiveAssess (the same assessment the Inbox shows)
const now = () => new Date().toISOString();
export const rand = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const arr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const obj = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
export const IDLE_MINUTES = 10;
export const REMIND_HOURS = 24;
export const MAX_AUTO_REMINDERS = 7; // automatic reminders stop after a week of no answer; the Remind button still works

// The Hive was called the Fiscal Hive, and Waggle was called Beeline. Databases from then have the old table and
// setting names; rename them once, the first time the new code runs.
export async function renameOld(db, tables, settings) {
  const has = async (n) => !!(await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").bind(n).first());
  for (const [from, to] of tables) {
    try { if ((await has(from)) && !(await has(to))) await db.prepare(`ALTER TABLE ${from} RENAME TO ${to}`).run(); } catch { /* another request did it */ }
  }
  if (settings.length && (await has("settings"))) for (const [from, to] of settings) {
    try { await db.prepare("UPDATE settings SET k = ? WHERE k = ? AND NOT EXISTS (SELECT 1 FROM settings WHERE k = ?)").bind(to, from, to).run(); } catch { /* already moved */ }
  }
}
let ready = false;
export async function ensureHive(db) {
  if (ready) return;
  await renameOld(db, [["fn_cards", "hive_cards"], ["fn_requests", "hive_requests"], ["fn_contacts", "hive_contacts"], ["fn_activity", "hive_activity"], ["fn_log", "hive_log"]],
    [["fn_customdivs", "hive_customdivs"]]);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS hive_cards (id TEXT PRIMARY KEY, session TEXT, num TEXT, version TEXT, title TEXT, status TEXT,
      ai TEXT, divisions TEXT, kept_ai INTEGER, poc TEXT, routed_at TEXT, sent_at TEXT, prev TEXT, note TEXT, created_at TEXT, updated_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hive_requests (id TEXT PRIMARY KEY, card_id TEXT, division TEXT, emails TEXT, token TEXT UNIQUE, status TEXT,
      queued_at TEXT, sent_at TEXT, reminders INTEGER DEFAULT 0, last_reminded_at TEXT, answered_at TEXT, answer TEXT, poc TEXT, reroute_of TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS hive_req_card ON hive_requests (card_id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hive_contacts (division TEXT PRIMARY KEY, emails TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hive_activity (username TEXT PRIMARY KEY, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hive_log (id INTEGER PRIMARY KEY AUTOINCREMENT, card_id TEXT, at TEXT, by TEXT, what TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS hive_log_card ON hive_log (card_id, id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, to_addr TEXT, subject TEXT, html TEXT, text TEXT,
      kind TEXT, sent INTEGER DEFAULT 0, error TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS fins_mail (id TEXT PRIMARY KEY, at TEXT, received TEXT, subject TEXT, session TEXT, num TEXT, card_id TEXT, status TEXT, note TEXT, parsed TEXT)`),
  ]);
  // Columns added later: the automatic-reminder clock and who sent the last reminder; where a card came from (the
  // data update or a FiNS email), what the email said, and whether the office's answer was entered in FiNS; when Finance reviewed
  // a division's state fiscal impact answer ("at|by").
  // The outbox's note says why an email wasn't sent (email turned off, not set up, no valid recipients) and which
  // addresses were skipped.
  const add = { hive_requests: [["auto_base", "TEXT"], ["auto_n", "INTEGER DEFAULT 0"], ["last_reminder_by", "TEXT"], ["last_reminder_kind", "TEXT"], ["fin_review", "TEXT"], ["claim", "TEXT"], ["claim_at", "TEXT"]], hive_cards: [["src", "TEXT"], ["meta", "TEXT"], ["fins_done", "TEXT"], ["rem_pause", "TEXT"]], outbox: [["note", "TEXT"]] };
  for (const [tbl, cols] of Object.entries(add)) {
    const have = new Set((((await db.prepare(`PRAGMA table_info(${tbl})`).all()).results) || []).map((c) => c.name));
    // Several requests can arrive at once on a cold start; if another one added the column first, that's fine.
    for (const [c, type] of cols) if (!have.has(c)) { try { await db.prepare(`ALTER TABLE ${tbl} ADD COLUMN ${c} ${type}`).run(); } catch (e) { if (!/duplicate column/i.test(String(e.message || e))) throw e; } }
  }
  await seedHive(db);
  await titlesOnly(db);
  ready = true;
}

// Starting routing data (lib/hive-seed.js), copied in once per database. Each part is only filled in when it's empty:
// the custom divisions and the Code routing table when their setting doesn't exist yet, and the contacts when no
// division has any. So a new install (the office's own servers) starts with the routing sheet, and a database that
// already has entries, or where someone has since edited or removed one, keeps its own. "hive_seeded" records it ran.
export async function seedHive(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT, by TEXT, at TEXT)`).run();
  if (await db.prepare("SELECT k FROM settings WHERE k = 'hive_seeded'").first()) return false;
  const t = now(), by = "setup";
  const stmts = [
    db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_customdivs', ?, ?, ?) ON CONFLICT(k) DO NOTHING").bind(JSON.stringify(SEED_CUSTOM_DIVS), by, t),
    db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_coderoutes', ?, ?, ?) ON CONFLICT(k) DO NOTHING")
      .bind(JSON.stringify({ rows: SEED_CODE_ROUTES, file: "Bill_Routing_by_Division_with_Emails.xlsx (starting data)", by, at: t }), by, t),
  ];
  const hasContacts = await db.prepare("SELECT division FROM hive_contacts LIMIT 1").first();
  if (!hasContacts) for (const [division, v] of Object.entries(SEED_CONTACTS))
    stmts.push(db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(division) DO NOTHING").bind(division, JSON.stringify(v), by, t));
  stmts.push(db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_seeded', ?, ?, ?) ON CONFLICT(k) DO NOTHING").bind(SEED_VERSION, by, t));
  stmts.push(logFn(db, "_settings", by, `starting routing data (${SEED_VERSION}) checked: ${hasContacts ? "contacts already set, kept" : Object.keys(SEED_CONTACTS).length + " divisions' contacts added"}; custom divisions and Code routing added only if empty`));
  await db.batch(stmts);
  return true;
}

// Once per database: the Routing Table used to list every chapter from the routing sheet; now it lists the Code's titles.
// Chapters that went where their title goes are folded into it, chapters that go somewhere else keep a row of their own,
// and rows that aren't in the Utah Code are dropped. The table as it was is kept under hive_coderoutes_before.
export async function titlesOnly(db) {
  if (await db.prepare("SELECT k FROM settings WHERE k = 'hive_routes_titles'").first()) return false;
  const s = await db.prepare("SELECT v, by, at FROM settings WHERE k = 'hive_coderoutes'").first();
  const o = obj(s && s.v), old = Array.isArray(o.rows) ? o.rows : [], t = now(), f = foldRoutes(old);
  const put = (k, v, by) => db.prepare("INSERT INTO settings (k, v, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO NOTHING").bind(k, v, by, t);
  const stmts = [put("hive_routes_titles", "1", "setup")];
  if (s) {
    const kl = await keepUnits(db, old, "setup", t);
    stmts.unshift(put("hive_coderoutes_before", s.v, s.by || "setup"), db.prepare("UPDATE settings SET v = ? WHERE k = 'hive_coderoutes' AND v = ?").bind(JSON.stringify({ ...o, rows: f.rows }), s.v), ...(kl ? [kl] : []));
    stmts.push(logFn(db, "_settings", "setup", `routing table now lists titles: ${f.folded} chapters folded into their titles, ${f.rows.filter((r) => /-/.test(r.c)).length} kept their own row${f.skipped.length ? `, not in the Utah Code and dropped: ${f.skipped.join(", ")}` : ""}`));
  }
  await db.batch(stmts);
  return true;
}

export const logFn = (db, card, by, what) => db.prepare("INSERT INTO hive_log (card_id, at, by, what) VALUES (?, ?, ?, ?)").bind(card, now(), by, String(what).slice(0, 400));

// Whenever a division's answer is recorded or changed (any answer: probable impact, no impact or wrong section),
// Finance's "Reviewed" mark on that request is cleared, and if the card was already marked "Entered in FiNS",
// that mark is cleared too and the card's history says so, so whoever enters answers in FiNS checks it again.
export const ANSWER_CHANGED_FINS = "Answer changed after it was entered in FiNS. Check FiNS.";
export function answerStmts(db, req, card, status, answer, at) {
  const stmts = [db.prepare("UPDATE hive_requests SET status = ?, answer = ?, answered_at = ?, fin_review = NULL WHERE id = ?").bind(status, JSON.stringify(answer), at, req.id)];
  if (card && card.fins_done) {
    stmts.push(db.prepare("UPDATE hive_cards SET fins_done = NULL, updated_at = ? WHERE id = ?").bind(at, card.id));
    stmts.push(logFn(db, card.id, "system", ANSWER_CHANGED_FINS));
  }
  return stmts;
}

// ------------------------------------------------------------------ email
export const resendReady = (env) => !!(env.RESEND_API_KEY && (env.MAIL_FROM || env.EMAIL_FROM));
export const mailReady = (env) => graphMailReady(env) || resendReady(env);
export const mailVia = (env) => (graphMailReady(env) ? "outlook" : resendReady(env) ? "resend" : "");
// Every email goes through here: it is written to the outbox and, once Outlook (Microsoft Graph, from MAIL_MAILBOX) or
// Resend is set up, sent. Outlook wins when both are set.
// Emails go out from the site's verified address, but under the name of the person who sent them
// ("Jane Doe (AG's Office)"), and replies go straight to that person.
function fromLine(base, name) {
  if (!name) return base;
  const addr = (String(base || "").match(/<([^>]+)>/) || [, String(base || "").trim()])[1];
  return `${String(name).replace(/[<>"\r\n]/g, "").slice(0, 60)} (AG's Office) <${addr}>`;
}
// ------------------------------------------------------------------ email controls (Admin tab → Email)
// settings key email_cfg: { on, domains, max }. Off until an admin turns it on: while it's off every email is written to
// the Outbox marked "Not sent: email is turned off" and nothing is sent, even when Outlook or Resend is set up.
// Every To, CC and Reply-To address is checked before anything is sent (format, no line breaks, no duplicates, the
// allowed domains, a limit per email); skipped addresses are recorded in the Outbox.
export const EMAIL_DEFAULT = { on: false, domains: ["agutah.gov"], max: 25 };
const ADDR_RE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
const DOMAIN_RE = /^(?=.{3,120}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
export const cleanDomains = (l) => [...new Set((Array.isArray(l) ? l : String(l || "").split(/[\s,;]+/)).map((d) => String(d).trim().toLowerCase().replace(/^@/, "")).filter((d) => DOMAIN_RE.test(d)))].slice(0, 30);
export async function emailCfg(db) {
  let row = null;
  try { row = await db.prepare("SELECT v, by, at FROM settings WHERE k = 'email_cfg'").first(); } catch { /* no settings table yet */ }
  const v = obj(row && row.v);
  const domains = cleanDomains(v.domains);
  return { on: v.on === true, domains: Array.isArray(v.domains) ? domains : EMAIL_DEFAULT.domains, max: Math.max(1, Math.min(100, Math.round(+v.max || EMAIL_DEFAULT.max))), by: (row && row.by) || "", at: (row && row.at) || "" };
}
// Checks one email's recipients. Returns the cleaned lists and every skipped address with the reason.
export function checkRecipients(m, cfg) {
  const seen = new Set(), skipped = [];
  let count = 0;
  const allowed = (addr) => { const d = addr.split("@")[1]; return cfg.domains.some((x) => d === x || d.endsWith("." + x)); };
  const one = (raw) => {
    const s = String(raw ?? "");
    if (/[\r\n]/.test(s)) { skipped.push({ addr: s.replace(/[\r\n]+/g, " ").trim().slice(0, 120), why: "line break in the address" }); return null; }
    const a = ((s.match(/<([^>]+)>/) || [, s])[1]).trim().toLowerCase(); // "Name <name@agutah.gov>" counts as the address
    if (!a) return null;
    if (!ADDR_RE.test(a)) { skipped.push({ addr: a.slice(0, 120), why: "not a valid email address" }); return null; }
    if (seen.has(a)) return null; // duplicates are dropped quietly
    if (!allowed(a)) { skipped.push({ addr: a, why: `not on an allowed domain (${cfg.domains.join(", ") || "none set"})` }); return null; }
    if (count >= cfg.max) { skipped.push({ addr: a, why: `more than ${cfg.max} recipients` }); return null; }
    seen.add(a); count++; return a;
  };
  const list = (v) => [].concat(v || []).map(one).filter(Boolean);
  const to = list(m.to), cc = list(m.cc);
  let replyTo;
  if (m.replyTo) {
    const s = String(m.replyTo);
    if (/[\r\n]/.test(s) || !ADDR_RE.test(s.trim().toLowerCase())) skipped.push({ addr: s.replace(/[\r\n]+/g, " ").slice(0, 120), why: "Reply-To isn't a valid email address" });
    else if (!allowed(s.trim().toLowerCase())) skipped.push({ addr: s.trim().toLowerCase(), why: "Reply-To isn't on an allowed domain" });
    else replyTo = s.trim().toLowerCase();
  }
  return { to, cc, replyTo, skipped };
}
// What happened to an email, in words for the Hive log, the Outreach activity log and the Draft review trail.
export function emailWords(r) {
  if (!r) return "failed: nothing was sent";
  if (r.status === "sent") return "emailed";
  if (r.status === "off") return "saved to Outbox (email is off)";
  if (r.status === "notsetup") return "saved to Outbox (email isn't set up)";
  if (r.status === "norecipients") return "not sent: no valid recipients";
  return `failed: ${r.error || "unknown error"}`;
}
// Every email goes through here: checked, written to the outbox, and (if email is on and Outlook or Resend is set up) sent.
// Returns one result per message: { to, sent, error, status: sent | off | notsetup | norecipients | failed, skipped }.
export async function sendEmail(env, db, msgs, kind) {
  await ensureHive(db);
  const results = [];
  const cfg = await emailCfg(db);
  for (const m0 of msgs) {
    const chk = checkRecipients(m0, cfg);
    const m = { ...m0, to: chk.to, cc: chk.cc, replyTo: chk.replyTo };
    let sent = 0, error = null, status;
    if (!chk.to.length) status = "norecipients";
    else if (!cfg.on) status = "off";
    else if (graphMailReady(env)) {
      try { await graphSend(env, m); sent = 1; status = "sent"; } catch (e) { error = String(e.message || e).slice(0, 200); status = "failed"; }
    } else if (resendReady(env)) {
      try {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: fromLine(env.MAIL_FROM || env.EMAIL_FROM, m.fromName), to: m.to, ...(m.cc.length ? { cc: m.cc } : {}), ...(m.replyTo ? { reply_to: m.replyTo } : {}),
            ...(m.attachments && m.attachments.length ? { attachments: m.attachments } : {}), subject: m.subject, html: m.html, text: m.text, headers: m.headers || {} }),
        });
        if (r.ok) { sent = 1; status = "sent"; } else { error = `Resend ${r.status}: ${(await r.text()).slice(0, 200)}`; status = "failed"; }
      } catch (e) { error = String(e.message || e).slice(0, 200); status = "failed"; }
    } else status = "notsetup";
    const note = [status === "off" ? "Not sent: email is turned off" : status === "notsetup" ? "Not sent: email isn't set up" : status === "norecipients" ? "Not sent: no valid recipients" : "",
      ...chk.skipped.map((s) => `Skipped ${s.addr}: ${s.why}`)].filter(Boolean).join("\n");
    const shown = m.to.length ? m.to : [].concat(m0.to || []).map((x) => String(x).replace(/[\r\n]+/g, " "));
    await db.prepare("INSERT INTO outbox (at, to_addr, subject, html, text, kind, sent, error, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(now(), shown.join(", ") + (m.cc.length ? ` (cc: ${m.cc.join(", ")})` : "") + (m.fromName ? ` · from ${m.fromName}` : "") + (m.attachments && m.attachments.length ? ` · attached: ${m.attachments.map((a) => a.filename).join(", ")}` : ""), String(m.subject || "").slice(0, 300), m.html, m.text || "", kind || "", sent, error, note || null).run();
    results.push({ to: m.to.join(", "), sent, error, status, skipped: chk.skipped, toList: m.to, ccList: m.cc });
  }
  return results;
}

// ------------------------------------------------------------------ config and contacts
export async function siteConfig(env, origin) {
  let cfg; try { cfg = await (await env.ASSETS.fetch(new Request(origin + "/config.json"))).json(); } catch { return { divisions: [], departments: [] }; }
  return applyOrgDivs(cfg, await orgDivs(env && env.DB));
}
// Who gets a unit's requests: the Send people answer and the CC people are copied. (Older contacts also had a separate
// "division director" list; it is still read and copied like CC, but the Settings page now folds it into CC.)
export function contactSet(v) {
  let o; try { o = JSON.parse(v || "[]"); } catch { o = []; }
  const pick = (l) => (Array.isArray(l) ? l : []).map((x) => (typeof x === "string" ? { e: x, n: "" } : { e: String(x.e || ""), n: String(x.n || "") })).filter((x) => x.e);
  return Array.isArray(o) ? { send: pick(o), cc: [], dir: [] } : { send: pick(o.send), cc: pick(o.cc), dir: pick(o.dir) };
}
// Hive routing has one Executive entry (ex-executive, no title). A request for any Executive section goes to the people
// set on it; accounts keep their own Executive titles (Chief Deputy, Director of External Relations, …) for everything else.
export const EXEC_UNIT = "ex-executive";
// An answer the office gave itself (Left out → Put it in Answered), not one a section sent in.
export const OFFICE_UNIT = "of-office";
export const isExecTitle = (d) => /^ex-/.test(String(d || "")) && d !== "ex-intern" && d !== "ex-lead-intern";
export const hiveUnit = (d) => (isExecTitle(d) ? EXEC_UNIT : d);
// accounts: false for the Hive, which sends only to the people its routing names (no falling back to accounts in a section).
export async function contactsFor(db, divisions, { accounts = true } = {}) {
  const out = {};
  const rows = (await db.prepare("SELECT division, emails FROM hive_contacts").all()).results || [];
  for (const r of rows) { const c = contactSet(r.emails); out[r.division] = { to: c.send.map((x) => x.e), cc: c.cc.map((x) => x.e), dir: c.dir.map((x) => x.e) }; }
  // Nobody named yet? Fall back to approved accounts in that section.
  const users = accounts ? (await db.prepare("SELECT email, section FROM users WHERE disabled = 0 AND email <> '' AND section <> ''").all()).results || [] : [];
  // Older Executive entries (one per title) are read as the single Executive entry when it has nobody yet.
  if (!out[EXEC_UNIT] || !out[EXEC_UNIT].to.length) {
    const old = Object.entries(out).filter(([k]) => k !== EXEC_UNIT && k !== "ex-aide" && isExecTitle(k));
    if (old.length) out[EXEC_UNIT] = { to: [...new Set(old.flatMap(([, v]) => v.to))], cc: [...new Set(old.flatMap(([, v]) => v.cc))], dir: [...new Set(old.flatMap(([, v]) => v.dir))] };
  }
  for (const d0 of divisions) {
    const u = hiveUnit(d0);
    if (!out[u] || !out[u].to.length) out[u] = { to: users.filter((x) => (u === EXEC_UNIT ? isExecTitle(x.section) : x.section === u)).map((x) => x.email), cc: (out[u] || {}).cc || [], dir: (out[u] || {}).dir || [] };
    if (u !== d0) out[d0] = out[u];
  }
  return out;
}
// Custom divisions added under Hive → Settings (settings key hive_customdivs): [{ id: "cu-…", name }].
// Sections that started as custom divisions and are permanent now (site/config.json → hiveSections) aren't listed again.
export async function customUnits(db, cfg) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'hive_customdivs'").first();
  let l; try { l = JSON.parse((s && s.v) || "[]"); } catch { l = []; }
  const perm = new Set(permSections(cfg).map((d) => d.id));
  return (Array.isArray(l) ? l : []).filter((d) => d && /^cu-[a-z0-9-]{2,40}$/.test(d.id) && d.name && !perm.has(d.id)).map((d) => ({ id: d.id, name: String(d.name).slice(0, 80), dept: "custom" }));
}
// The permanent Hive sections from site/config.json (hiveSections), under their own heading.
export const PERM_DEPT = "hive-sections";
export function permSections(cfg) {
  const h = (cfg && cfg.hiveSections) || {};
  return (Array.isArray(h.divisions) ? h.divisions : []).filter((d) => d && /^[a-z]{2}-[a-z0-9-]{2,40}$/.test(d.id) && d.name).map((d) => ({ id: d.id, name: String(d.name).slice(0, 80), dept: PERM_DEPT }));
}
async function sectionNames(db) {
  try { const s = await db.prepare("SELECT v FROM settings WHERE k = 'sections'").first(); const sec = obj(s && s.v).sec || {}; return Object.fromEntries(Object.entries(sec).filter(([, x]) => x && x.name).map(([k, x]) => [k, String(x.name).slice(0, 80)])); } catch { return {}; }
}
// The site's config plus the permanent Hive sections and the custom divisions, each under its own heading.
export async function unitConfig(env, db, origin) {
  const cfg = await siteConfig(env, origin);
  const perm = permSections(cfg);
  const cu = await customUnits(db, cfg).catch(() => []);
  const names = await sectionNames(db); // ones renamed under Hive → Settings → Sections and their emails
  return { ...cfg, departments: [...(cfg.departments || []), ...(perm.length ? [{ id: PERM_DEPT, name: String((cfg.hiveSections || {}).name || "Other sections") }] : []), ...(cu.length ? [{ id: "custom", name: "Custom" }] : [])],
    divisions: [...(cfg.divisions || []), ...perm, ...cu].map((d) => (names[d.id] ? { ...d, name: names[d.id] } : d)).concat([{ id: OFFICE_UNIT, name: "The office", dept: "office" }]) };
}
// The Routing Table as saved: [{ c, divs }] for the Code and [{ k, c, divs, full }] for the keyword rules.
export async function rawRoutes(db) {
  const get = async (k) => { try { const s = await db.prepare("SELECT v FROM settings WHERE k = ?").bind(k).first(); return obj(s && s.v).rows || []; } catch { return []; } };
  const [c, w] = await Promise.all([get("hive_coderoutes"), get("hive_wordroutes")]);
  return { codes: (Array.isArray(c) ? c : []).filter((r) => r && r.c && (r.divs || []).length).map((r) => ({ c: String(r.c), divs: r.divs })),
    words: (Array.isArray(w) ? w : []).filter((r) => r && r.k && (r.divs || []).length).map((r) => ({ k: r.k, c: r.c || "", divs: r.divs, full: !!r.full })) };
}
// Sections someone switched to get bills or not (settings key sections → sec.<id>.bills; lib/sections.js).
export async function billsPrefs(db) {
  let row = null; try { row = await db.prepare("SELECT v FROM settings WHERE k = 'sections'").first(); } catch { /* none yet */ }
  const sec = obj(row && row.v).sec || {};
  return { on: Object.keys(sec).filter((k) => sec[k] && sec[k].bills === true), off: new Set(Object.keys(sec).filter((k) => sec[k] && sec[k].bills === false)) };
}
// Every unit the Hive can send a request to: the office's divisions (one Executive entry, no interns), the permanent
// sections and the custom divisions.
export async function routeUnits(env, db, origin) {
  const cfg = await unitConfig(env, db, origin);
  return new Set((cfg.divisions || []).filter((d) => (d.dept !== "executive" || d.id === EXEC_UNIT) && d.id !== OFFICE_UNIT).map((d) => d.id));
}

// Sections someone removed under Hive → Settings → Sections and their emails (settings key hive_hidden). Only the
// permanent sections need this; an office division leaves the list once no routing table row names it.
export async function hiddenUnits(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'hive_hidden'").first();
  let l; try { l = JSON.parse((s && s.v) || "[]"); } catch { l = []; }
  return new Set((Array.isArray(l) ? l : []).map(String));
}
// The office's own divisions on the list (settings key hive_listed). One joins when the Routing Table names it or someone
// adds it under Sections and their emails, and stays until it's removed there, so it can always be picked again.
export async function keptUnits(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'hive_listed'").first();
  let l; try { l = JSON.parse((s && s.v) || "[]"); } catch { l = []; }
  return new Set((Array.isArray(l) ? l : []).map(String));
}
export const putKept = (db, set, by, at) => db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_listed', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify([...set]), by, at);
// The statement that adds any office division these rows name, or null when they're all on the list already.
export async function keepUnits(db, rows, by, at) {
  const have = await keptUnits(db), n = have.size;
  for (const d of (rows || []).flatMap((r) => r.divs || []).map(hiveUnit)) if (!/^cu-/.test(d)) have.add(d);
  return have.size > n ? putKept(db, have, by, at) : null;
}
// The sections on Hive → Settings → Sections and their emails: every section the routing table names, the office's
// divisions kept on the list, the permanent sections nobody removed, and the custom ones. Bills are routed, guessed and rerouted only to these.
export async function listedUnits(env, db, origin, rows) {
  const cfg = await siteConfig(env, origin);
  const hidden = await hiddenUnits(db);
  const ids = new Set([...(rows || []).flatMap((r) => (r.divs || []).map(hiveUnit)), ...await keptUnits(db)]);
  for (const d of permSections(cfg)) if (!hidden.has(d.id)) ids.add(d.id);
  for (const d of await customUnits(db, cfg).catch(() => [])) ids.add(d.id);
  const all = await routeUnits(env, db, origin), sw = await billsPrefs(db);
  for (const d of sw.on) if (!hidden.has(d)) ids.add(hiveUnit(d));
  return new Set([...ids].filter((d) => all.has(d) && !sw.off.has(d)));
}

// ------------------------------------------------------------------ the automatic assessment, worked out here
// The data update writes one small file per bill (data/<session>/hive/<BILL>.json, tools/build_hive.py). Until it has,
// the bill is read from bills.json (without its highlighted provisions).
export async function hiveBill(env, origin, session, num) {
  if (!/^\d{4}[A-Z0-9]{2,4}$/.test(session) || !/^[A-Z]{2,4}\d{3,4}$/.test(num)) return null;
  try {
    const r = await env.ASSETS.fetch(new Request(`${origin}/data/${session}/hive/${num}.json`));
    if (r.ok) { const j = await r.json(); if (j && j.n === num) return j; }
  } catch { /* not built yet, or the site's fallback page */ }
  try {
    const list = await (await env.ASSETS.fetch(new Request(`${origin}/data/${session}/bills.json`))).json();
    const b = (Array.isArray(list) ? list : []).find((x) => x && x.n === num);
    if (b) return { ...b, hp: "" };
  } catch { /* no data yet */ }
  return null;
}
const billFrom = (session, r) => ({ session, num: r.n, title: r.t || "", sponsor: r.sp || "", version: r.ver || "", description: r.gd || "", docs: Array.isArray(r.docs) ? r.docs : [], secs: Array.isArray(r.secs) ? r.secs : [], sug: Array.isArray(r.sug) ? r.sug : [], fn: r.fn || null, agd: Array.isArray(r.agd) ? r.agd : [] });
// The PDF of the version of a bill the site has now ("" when the bill isn't in the data).
export async function currentPdf(env, origin, session, num) {
  const raw = await hiveBill(env, origin, session, num);
  if (!raw) return { pdf: "", title: "", version: "" };
  const b = billFrom(session, raw), pdf = globalThis.HiveAssess.billPdf(b);
  return { pdf: okPdf(pdf, session, num) ? pdf : "", title: b.title, version: b.version };
}
const verKey = (v) => String(v || "Introduced").replace(/[^A-Za-z0-9 .\-]/g, "").slice(0, 40) || "Introduced";
// Hive settings (Hive → Settings): { summaries } — the automatic assessment on cards, in emails and in the division's form.
export async function hiveOpts(db) {
  let row = null; try { row = await db.prepare("SELECT v FROM settings WHERE k = 'hive_opts'").first(); } catch { /* none yet */ }
  const v = obj(row && row.v);
  return { summaries: v.summaries !== false, hideAcc: v.hideAcc === true, accFrom: typeof v.accFrom === "string" ? v.accFrom : "" };
}
// The assessment stored on a card when it's routed, the bill's title and the version's PDF, all from the site's own data.
// rows: the Code routing table; words: the keyword rows; textWords: full-text keyword rows the browser matched; known: every division id the site knows; units: the ones the Hive can send to.
export async function assessCard(env, origin, { session, num, version, rows, words = [], textWords = [], known, units, summaries = true }) {
  const HA = globalThis.HiveAssess;
  const raw = await hiveBill(env, origin, session, num);
  let ai, title = "", pdf = "";
  if (raw) {
    const b = billFrom(session, raw);
    ai = HA.assess(b, { hp: String(raw.hp || ""), ai: raw.ai && typeof raw.ai === "object" ? raw.ai : null, rows, words, textWords, divOk: (d) => known.has(d), routeOk: (d) => units.has(d) });
    title = b.title;
    // This version's PDF when the bill's documents list it, else the current version's (or the introduced bill).
    const doc = b.docs.find((d) => verKey(d[0]) === version);
    pdf = HA.billPdf(doc ? { ...b, version: doc[0] } : b);
  } else ai = HA.early({ session, num, title: "", description: "", secs: [], sug: [], docs: [], fn: null, agd: [] });
  if (!summaries) ai = { ...ai, why: "", kinds: [], off: true, fins: { ...ai.fins, burdenWhy: "", expWhy: "", revWhy: "" } };
  return { ai, title, pdf: okPdf(pdf, session, num) ? pdf : "", found: !!raw };
}
// Only the Legislature's own PDF for this bill.
export const okPdf = (u, session, num) => /^https:\/\/le\.utah\.gov\/Session\/\d{4}\/bills\/[a-z]+\/[A-Z0-9]+\.pdf$/.test(String(u || "")) && String(u).split("/").pop().startsWith(num) && String(u).includes(`/Session/${String(session).slice(0, 4)}/`);
// Division names for emails and the audit log.
export async function unitNamer(env, db, origin) {
  const cfg = await unitConfig(env, db, origin);
  return { cfg, name: (id) => ((cfg.divisions || []).find((d) => d.id === id) || {}).name || id };
}
// The CC line for a division's email: its CC people (plus any older director entries), never anyone already on the To line.
export const ccLine = (to, cc, dir) => { const lo = new Set(to.map((e) => e.toLowerCase())); const seen = new Set(); return [...(cc || []), ...(dir || [])].filter((e) => { const k = e.toLowerCase(); if (lo.has(k) || seen.has(k)) return false; seen.add(k); return true; }); };
const reqEmails = (v) => { let o; try { o = JSON.parse(v || "[]"); } catch { o = []; } return Array.isArray(o) ? { to: o, cc: [] } : { to: o.to || [], cc: o.cc || [] }; };

// ------------------------------------------------------------------ the request email
const billUrl = (c) => {
  const yr = String(c.session).slice(0, 4);
  return `https://le.utah.gov/~${yr}/bills/static/${c.num}.html`;
};
// The bill's PDF on le.utah.gov: the version's own PDF when the card knows it (from the bill's documents or the FiNS
// email), otherwise the introduced bill.
export const billPdfUrl = (c) => {
  const m = obj(c.meta);
  if (m.pdf && okPdf(m.pdf, c.session, c.num)) return m.pdf;
  return `https://le.utah.gov/Session/${String(c.session).slice(0, 4)}/bills/introduced/${c.num}.pdf`;
};
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const PDF_MAX = 8 * 1024 * 1024, PDF_TOTAL = 18 * 1024 * 1024;
// Download the bill PDFs to attach to a division's first email. A bill whose PDF can't be fetched (or is too big)
// just gets the link.
export async function billPdfs(cards) {
  const out = {}; let total = 0;
  for (const c of cards) {
    try {
      const r = await fetch(billPdfUrl(c), { cf: { cacheTtl: 3600 } });
      if (!r.ok || !/pdf/i.test(r.headers.get("Content-Type") || "pdf")) continue;
      const buf = await r.arrayBuffer();
      if (buf.byteLength > PDF_MAX || total + buf.byteLength > PDF_TOTAL) continue;
      total += buf.byteLength;
      out[c.id] = { filename: `${c.num}${c.version && c.version !== "Introduced" ? " " + String(c.version).replace(/[^A-Za-z0-9 .-]/g, "") : ""}.pdf`, content: b64(buf), type: "application/pdf" };
    } catch { /* link only */ }
  }
  return out;
}
const shortNum = (n) => { const m = String(n || "").match(/^([A-Z]+)0*(\d+)$/); return m ? `${m[1]} ${m[2]}` : n; };
// Every kind of impact the division's form asks about. "No impact" means none of these.
export const IMPACT_TYPES = [
  ["state", "State fiscal impact", "costs to the office: staff time, new positions, equipment, contracts or other expenses"],
  ["reg", "Regulatory burden on business", "new or removed licenses, permits, fees, penalties, reports or other requirements for businesses and individuals"],
  ["duties", "New duties or caseload", "new duties, reports, rules, enforcement, litigation or cases for the office"],
];
const needWords = { likely: "Likely impact", unlikely: "Probably no impact of any kind", unsure: "Not sure: worth a look" };
const levelWords = { likely: "Likely", unlikely: "Not likely", unsure: "Not sure" };
// The three answer buttons, as table cells with empty cells between them: Outlook ignores margins and padding on links,
// so this is what keeps them apart (and each one big enough to hit) there too.
function btns(list) {
  const cell = ([href, label, bg, fg]) => `<td bgcolor="${bg}" style="background:${bg};border-radius:6px;padding:12px 20px;text-align:center"><a href="${href}" style="color:${fg};text-decoration:none;font-weight:600;font-size:15px;display:block">${label}</a></td>`;
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:separate;margin:14px 0 6px"><tr>${list.map(cell).join('<td width="22" style="width:22px;font-size:1px;line-height:1px">&nbsp;</td>')}</tr></table>`;
}
// The automatic assessment, one line per kind of impact (older cards have only an overall line).
function assessHtml(ai) {
  const kinds = Array.isArray(ai.kinds) ? ai.kinds : [];
  const head = `<b>${ai.src === "ai" ? "AI assessment" : "Automatic assessment"}: ${esc(needWords[ai.need] || needWords.unsure)}</b>`;
  if (!kinds.length) return `${head}${ai.why ? `. ${esc(ai.why)}` : ""}`;
  return `${head}<ul style="margin:6px 0 0;padding-left:18px">${kinds.map((k) => `<li style="margin:3px 0"><b>${esc((IMPACT_TYPES.find((t) => t[0] === k.k) || [, k.k])[1])}:</b> ${esc(levelWords[k.level] || levelWords.unsure)}${k.why ? `. ${esc(k.why)}` : ""}</li>`).join("")}</ul>`;
}
function assessText(ai) {
  const kinds = Array.isArray(ai.kinds) ? ai.kinds : [];
  if (!kinds.length) return `Assessment: ${needWords[ai.need] || needWords.unsure}${ai.why ? ". " + ai.why : ""}`;
  return `Assessment: ${needWords[ai.need] || needWords.unsure}\n` + kinds.map((k) => `  - ${(IMPACT_TYPES.find((t) => t[0] === k.k) || [, k.k])[1]}: ${levelWords[k.level] || levelWords.unsure}${k.why ? ". " + k.why : ""}`).join("\n");
}
const NO_IMPACT = "no state fiscal impact, regulatory burden on business, or new duties";
const CHANGES_NOTE = "If this bill needs any substantive changes, please email Daniel Burton and Katie Hass.";
// The automatic assessment is left out when summaries are off, and for a bill that came in by FiNS email.
const showAssess = (card, ai) => !ai.off && card.src !== "fins";
// Every division that has the bill, starting with the one this email is for. Each item's others: the rest of them, by name.
const andList = (l) => (l.length > 2 ? `${l.slice(0, -1).join(", ")}, and ${l[l.length - 1]}` : l.join(" and "));
const gettingText = (divName, others) => { const l = [divName, ...(others || [])]; return l.length === 1 ? `Only ${l[0]} is getting this bill.` : `${andList(l)} are getting this bill.`; };
export function requestEmail(origin, divName, items, poc, reminder, attached) {
  attached = attached || {};
  const one = items.length === 1 ? shortNum(items[0].card.num) : "";
  const head = reminder ? `Reminder: ${one ? `the impact check on ${one} is` : items.length + " impact checks are"} waiting for ${divName}`
    : `${one ? `${one} needs` : items.length + " bills need"} an impact check from ${divName}`;
  const rows = items.map(({ card, req, others }) => {
    const ai = obj(card.ai);
    const r = (a) => `${origin}/respond/${req.token}?a=${a}`;
    return `<tr><td style="padding:16px 0;border-top:1px solid #dbe3ea">
      <div style="font-weight:700;color:#002147;font-size:16px">${esc(shortNum(card.num))}${card.version ? ` <span style="font-weight:500;color:#5b6672">(${esc(card.version)})</span>` : ""}: ${esc(card.title)}</div>
      ${ai.sum ? `<p style="margin:6px 0;color:#333">${esc(ai.sum)}</p>` : ""}
      ${!showAssess(card, ai) ? "" : `<div style="background:#ebf4f8;border-left:3px solid #3c5a78;padding:8px 12px;margin:8px 0;font-size:14px">${assessHtml(ai)}</div>`}
      <p style="margin:8px 0;font-size:14px;color:#5b6672">${esc(gettingText(divName, others))}</p>
      <div style="font-size:14px;margin-bottom:6px"><a href="${billUrl(card)}" style="color:#2e4d6d">Read the bill on le.utah.gov</a> · <a href="${esc(billPdfUrl(card))}" style="color:#2e4d6d">Bill PDF</a>${attached[card.id] ? ` <span style="color:#5b6672">(also attached: ${esc(attached[card.id].filename)})</span>` : ""}</div>
      ${btns([[r("none"), "No impact", "#3c5a78", "#ffffff"], [r("impact"), "Probable impact", "#002147", "#ffffff"], [r("wrong"), "Wrong section", "#e9d8a6", "#002147"]])}
      <p style="margin:8px 0 0;font-size:14px;color:#5b6672">${CHANGES_NOTE}</p>
    </td></tr>`;
  }).join("");
  const html = `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333;max-width:640px">
    <div style="background:#002147;color:#fff;padding:14px 18px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Hive · Deseret Docket</div>
    <div style="padding:6px 18px 18px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px">
    <p style="font-size:17px;color:#002147;font-weight:600">${esc(head)}</p>
    <p>Check ${one ? "the bill" : "each bill"} for any impact on your section, then click one answer:</p>
    <ul style="margin:0 0 8px;padding-left:20px"><li><b>No impact</b>: ${NO_IMPACT}.</li><li><b>Probable impact</b>: opens a short form.</li><li><b>Wrong section</b>: tell us who should get it.</li></ul>
    <table style="width:100%;border-collapse:collapse">${rows}</table>
    <p style="color:#5b6672;font-size:13px">Anyone with these links can answer for your section.</p>
    <p style="color:#8a929b;font-size:11px;letter-spacing:.03em;text-align:center">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
  const text = `${head}\n\nCheck each bill for any impact on your section, then click one answer. No impact means ${NO_IMPACT}.\n\n` + items.map(({ card, req, others }) => {
    const ai = obj(card.ai);
    return `${shortNum(card.num)} ${card.version ? "(" + card.version + ") " : ""}${card.title}\n${ai.sum || ""}\n${showAssess(card, ai) ? assessText(ai) + "\n" : ""}${gettingText(divName, others)}\nBill: ${billUrl(card)}\nBill PDF: ${billPdfUrl(card)}${attached[card.id] ? " (attached)" : ""}\nNo impact: ${origin}/respond/${req.token}?a=none\nProbable impact: ${origin}/respond/${req.token}?a=impact\nWrong section: ${origin}/respond/${req.token}?a=wrong\n${CHANGES_NOTE}\n`;
  }).join("\n") + "\nAnyone with these links can answer for your section.\n\nAttorney Work Product / Attorney-Client Communication\n";
  const ver = one && items[0].card.version && !/^introduced$/i.test(items[0].card.version) ? ` (${items[0].card.version})` : "";
  const what = one ? `${one}${ver}` : `${items.length} bills`;
  return { subject: reminder ? `Reminder: impact check on ${what} for ${divName}` : `Impact check: ${what} for ${divName}`, html, text };
}

// The other divisions that have a bill, by name: everyone it was sent to or is going out to now, except this division, any
// that said it was the wrong section, and any with nobody to email.
async function otherDivs(db, cardId, division, contacts, name) {
  const rows = (await db.prepare("SELECT DISTINCT division, status FROM hive_requests WHERE card_id = ?").bind(cardId).all()).results || [];
  const has = (r) => ["pending", "impact", "no_impact"].includes(r.status) || (["queued", "sending"].includes(r.status) && (!contacts[r.division] || contacts[r.division].to.length > 0));
  return [...new Set(rows.filter((r) => r.division !== division && r.division !== OFFICE_UNIT && has(r)).map((r) => name(r.division)))].sort((a, b) => a.localeCompare(b));
}
// ------------------------------------------------------------------ sending a POC's queue
// Everything one person routed in a sitting goes out when they're done: one email per bill and division, each with
// that bill's PDF attached and its own answer links.
// The queued requests are claimed first (status "sending"), so two flushes at once (Send now, leaving the page and the
// idle timer) can't email the same request twice. A claim left by a flush that failed partway is released after 10 minutes.
export async function flushQueue(env, db, origin, poc) {
  await ensureHive(db);
  const claim = rand(10), t0 = now();
  await db.prepare("UPDATE hive_requests SET status = 'queued', claim = NULL WHERE status = 'sending' AND (claim_at IS NULL OR claim_at < ?)").bind(new Date(Date.now() - 10 * 60e3).toISOString()).run();
  await db.prepare("UPDATE hive_requests SET status = 'sending', claim = ?, claim_at = ? WHERE status = 'queued'" + (poc ? " AND poc = ?" : "")).bind(claim, t0, ...(poc ? [poc] : [])).run();
  const q = (await db.prepare("SELECT * FROM hive_requests WHERE status = 'sending' AND claim = ?").bind(claim).all()).results || [];
  if (!q.length) return { sent: 0, divisions: 0, bills: 0 };
  try { return await flushClaimed(env, db, origin, q); }
  catch (e) { await db.prepare("UPDATE hive_requests SET status = 'queued', claim = NULL WHERE status = 'sending' AND claim = ?").bind(claim).run(); throw e; }
}
async function flushClaimed(env, db, origin, q) {
  const divName = (await unitNamer(env, db, origin)).name;
  const contacts = await contactsFor(db, [...new Set(q.map((r) => r.division))], { accounts: false });
  const cardIds = [...new Set(q.map((r) => r.card_id))];
  const cards = {};
  for (const id of cardIds) cards[id] = await db.prepare("SELECT * FROM hive_cards WHERE id = ?").bind(id).first();
  const t = now(); let sent = 0; const stmts = [], divsSent = new Set(), billsSent = new Set();
  const pdfs = await billPdfs(Object.values(cards).filter(Boolean));
  for (const r of q) {
    // Each email's result is saved before the next one goes out, so a failure later can't resend this one.
    if (stmts.length) { await db.batch(stmts); stmts.length = 0; }
    const card = cards[r.card_id];
    if (!card) { stmts.push(db.prepare("DELETE FROM hive_requests WHERE id = ? AND status = 'sending'").bind(r.id)); continue; } // its card is gone
    const { to = [], cc = [], dir = [] } = contacts[r.division] || {};
    if (!to.length) { // nobody to send to: flag it for the POC
      stmts.push(db.prepare("UPDATE hive_requests SET status = 'nocontact', claim = NULL WHERE id = ?").bind(r.id), logFn(db, r.card_id, "system", `no contact for ${divName(r.division)}`));
      continue;
    }
    const attached = pdfs[card.id] ? { [card.id]: pdfs[card.id] } : {};
    const mail = requestEmail(origin, divName(r.division), [{ card, req: r, others: await otherDivs(db, card.id, r.division, contacts, divName) }], r.poc, false, attached);
    const ccl = ccLine(to, cc, dir);
    const [res] = await sendEmail(env, db, [{ to, cc: ccl, attachments: Object.values(attached), ...mail }], "fiscal");
    // Every address was skipped (bad format, or outside the allowed domains): nobody can answer, so it needs attention.
    if (res.status === "norecipients") {
      stmts.push(db.prepare("UPDATE hive_requests SET status = 'nocontact', claim = NULL WHERE id = ?").bind(r.id), logFn(db, r.card_id, r.poc, `request to ${divName(r.division)}: ${emailWords(res)}`));
      continue;
    }
    sent += 1; divsSent.add(r.division); billsSent.add(r.card_id);
    stmts.push(db.prepare("UPDATE hive_requests SET status = 'pending', sent_at = ?, auto_base = ?, emails = ?, claim = NULL WHERE id = ?").bind(t, t, JSON.stringify({ to, cc: ccl }), r.id));
    stmts.push(logFn(db, r.card_id, r.poc, `request to ${divName(r.division)} (to ${res.toList.length}${res.ccList.length ? ", cc " + res.ccList.length : ""}${attached[r.card_id] ? ", bill PDF attached" : ""}${res.skipped.length ? ", " + res.skipped.length + " address" + (res.skipped.length === 1 ? "" : "es") + " skipped" : ""}): ${emailWords(res)}`));
  }
  for (const id of cardIds) stmts.push(db.prepare("UPDATE hive_cards SET status = 'sent', sent_at = COALESCE(sent_at, ?), updated_at = ? WHERE id = ? AND status IN ('queued','sent','attention')").bind(t, t, id));
  if (stmts.length) await db.batch(stmts);
  return { sent, divisions: divsSent.size, bills: billsSent.size };
}

// After a division's contacts change, its open requests (sent, not answered yet) show and remind the new people.
export async function refreshOpenRequests(db, divisions) {
  const divs = [...new Set((divisions || []).map(hiveUnit))];
  if (!divs.length) return 0;
  const contacts = await contactsFor(db, divs, { accounts: false });
  const stmts = [];
  for (const d of divs) {
    const c = contacts[d] || {};
    if (!(c.to || []).length) continue;
    const to = [...new Set(c.to)], cc = ccLine(to, c.cc || [], c.dir || []);
    stmts.push(db.prepare("UPDATE hive_requests SET emails = ? WHERE division = ? AND status = 'pending'").bind(JSON.stringify({ to, cc }), d));
  }
  if (stmts.length) await db.batch(stmts);
  return stmts.length;
}

// Reminder emails. Automatic: every 24 hours (weekends count) after the request or the last reminder that reset the
// clock, up to MAX_AUTO_REMINDERS. Manual (the Remind button): mode "replace" sends now and restarts the 24-hour clock
// (the next automatic one comes 24 hours from now); mode "add" sends now and leaves the automatic schedule alone.
export async function sendReminders(env, db, origin, { cardId = null, by = "system", mode = "replace" } = {}) {
  await ensureHive(db);
  const cutoff = new Date(Date.now() - REMIND_HOURS * 3600e3).toISOString();
  let rows;
  if (cardId) rows = (await db.prepare("SELECT * FROM hive_requests WHERE card_id = ? AND status = 'pending'").bind(cardId).all()).results || [];
  // Automatic reminders skip a bill whose reminders someone paused (until a date, or "off" until they're turned back on).
  else rows = (await db.prepare("SELECT * FROM hive_requests WHERE status = 'pending' AND COALESCE(auto_base, last_reminded_at, sent_at) < ? AND COALESCE(auto_n, 0) < ? AND card_id NOT IN (SELECT id FROM hive_cards WHERE rem_pause = 'off' OR rem_pause > ?)").bind(cutoff, MAX_AUTO_REMINDERS, now()).all()).results || [];
  if (!rows.length) return { reminded: 0 };
  const divName = (await unitNamer(env, db, origin)).name;
  const contacts = await contactsFor(db, [...new Set(rows.map((r) => r.division))], { accounts: false });
  const t = now(); const stmts = []; let n = 0; const words = [];
  const auto = !cardId;
  const cards = {};
  for (const id of new Set(rows.map((r) => r.card_id))) cards[id] = await db.prepare("SELECT * FROM hive_cards WHERE id = ?").bind(id).first();
  const pdfs = await billPdfs(Object.values(cards).filter(Boolean));
  // One reminder per bill and division, like the request itself.
  for (const r0 of rows) {
    const div = r0.division, reqs = [r0];
    // Reminders go to whoever the division lists now (Hive → Settings → Sections and their emails), so a changed address
    // takes effect on requests already sent. Only a division with nobody listed falls back to the original recipients.
    const cur = contacts[div] || {};
    const live = (cur.to || []).length > 0;
    const to = live ? [...new Set(cur.to)] : [...new Set(reqs.flatMap((r) => reqEmails(r.emails).to))];
    const cc = live ? ccLine(to, cur.cc || [], cur.dir || []) : ccLine(to, [...new Set(reqs.flatMap((r) => reqEmails(r.emails).cc))], cur.dir || []);
    if (!to.length) continue;
    const card = cards[r0.card_id];
    if (!card) continue;
    const attached = pdfs[card.id] ? { [card.id]: pdfs[card.id] } : {};
    const mail = requestEmail(origin, divName(div), [{ card, req: r0, others: await otherDivs(db, card.id, div, contacts, divName) }], r0.poc, true, attached);
    const [res] = await sendEmail(env, db, [{ to, cc, attachments: Object.values(attached), ...mail }], auto ? "fiscal-reminder" : "fiscal-reminder-manual");
    n += 1; words.push(emailWords(res));
    for (const r of reqs) {
      const base = auto || mode === "replace" ? t : (r.auto_base || r.last_reminded_at || r.sent_at || t);
      stmts.push(db.prepare("UPDATE hive_requests SET reminders = reminders + 1, last_reminded_at = ?, auto_base = ?, auto_n = COALESCE(auto_n, 0) + ?, last_reminder_by = ?, last_reminder_kind = ?, emails = ? WHERE id = ?")
        .bind(t, base, auto ? 1 : 0, by, auto ? "auto" : mode === "add" ? "manual-add" : "manual", JSON.stringify({ to, cc }), r.id));
      stmts.push(logFn(db, r.card_id, by, `${auto ? `automatic reminder to ${divName(div)}` : `reminder to ${divName(div)} (${mode === "add" ? "in addition to the automatic reminders" : "replaces the next automatic reminder"})`}: ${emailWords(res)}`));
    }
  }
  if (stmts.length) await db.batch(stmts);
  return { reminded: n, words };
}

// Run by the email job every 15 minutes: send queues left idle and due reminders.
export async function hiveTick(env, db, origin) {
  await ensureHive(db);
  const idle = new Date(Date.now() - IDLE_MINUTES * 60e3).toISOString();
  const pocs = (await db.prepare("SELECT DISTINCT poc FROM hive_requests WHERE status = 'queued'").all()).results || [];
  let flushed = 0;
  for (const { poc } of pocs) {
    const a = await db.prepare("SELECT at FROM hive_activity WHERE username = ?").bind(poc).first();
    if (!a || a.at < idle) { const r = await flushQueue(env, db, origin, poc); flushed += r.sent; }
  }
  const rem = await sendReminders(env, db, origin);
  const impl = await implReminders(env, db, origin);
  return { flushed, reminded: rem.reminded, implReminders: impl };
}

// When every division asked about a card has answered, the card is done.
export async function settleCard(db, cardId) {
  const reqs = (await db.prepare("SELECT status FROM hive_requests WHERE card_id = ?").bind(cardId).all()).results || [];
  const open = reqs.some((r) => ["queued", "sending", "pending", "nocontact"].includes(r.status));
  const wrong = reqs.some((r) => r.status === "wrong");
  const status = wrong ? "attention" : open ? "sent" : "answered";
  await db.prepare("UPDATE hive_cards SET status = ?, updated_at = ? WHERE id = ? AND status NOT IN ('cleared', 'excluded')").bind(status, now(), cardId).run();
  return status;
}

// Implementation tracker: email the owning division 30 and 7 days before an item is due.
export async function implReminders(env, db, origin) {
  try { await db.prepare("SELECT 1 FROM impl LIMIT 1").first(); } catch { return 0; }
  const today = new Date(); const day = (n) => new Date(today.getTime() + n * 864e5).toISOString().slice(0, 10);
  const rows = (await db.prepare("SELECT * FROM impl WHERE status <> 'done' AND due IS NOT NULL AND division IS NOT NULL AND ((r30 = 0 AND due <= ?) OR (r7 = 0 AND due <= ?))").bind(day(30), day(7)).all()).results || [];
  if (!rows.length) return 0;
  const divName = (await unitNamer(env, db, origin)).name;
  const contacts = await contactsFor(db, [...new Set(rows.map((r) => r.division))]);
  let n = 0;
  for (const r of rows) {
    const which = r.due <= day(7) ? 7 : 30;
    const { to = [], cc = [] } = contacts[r.division] || {};
    const [ses, num] = r.key.split("/");
    if (to.length) {
      const subj = `Due in ${which <= 7 ? "a week" : "30 days"}: ${shortNum(num)} implementation for ${divName(r.division)}`;
      const html = `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333;max-width:600px"><div style="background:#002147;color:#fff;padding:12px 16px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Implementation tracker · Deseret Docket</div><div style="padding:14px 16px;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px;background:#fffdf2"><p><b>${esc(shortNum(num))}</b> (${esc(ses)}): ${esc(r.item)}</p><p>Owner: ${esc(divName(r.division))}<br>Due: <b>${esc(r.due)}</b></p>${r.notes ? `<p>${esc(r.notes)}</p>` : ""}<p><a href="${origin}/#postsession-impl">Open the implementation tracker</a></p><p style="color:#8a929b;font-size:11px;text-align:center">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
      await sendEmail(env, db, [{ to, cc: cc.filter((e) => !to.includes(e)), subject: subj, html, text: `${subj}\n${r.item}\nDue ${r.due}\n${origin}/#postsession-impl` }], "impl");
      n += 1;
    }
    await db.prepare(which <= 7 ? "UPDATE impl SET r7 = 1, r30 = 1 WHERE id = ?" : "UPDATE impl SET r30 = 1 WHERE id = ?").bind(r.id).run();
  }
  return n;
}

// ------------------------------------------------------------------ positions (FTEs)
// Positions a division can list under State Fiscal Impact → Personnel. The office doesn't price them: Finance does.
export const FTE_POSITIONS = [["aag", "AAG"], ["investigator", "Investigator"], ["paralegal", "Paralegal"], ["legal-assistant", "Legal Assistant"], ["other", "Other"]];
export const FTE_LOCATIONS = [["dedicated", "The employee will have a dedicated workspace in the office"], ["shared", "The employee will share a workspace in the office"], ["remote", "The employee will be fully remote"]];
export const FTE_HOURS = 2080;
// How much of a full-time position, in words: "0.25 FTE (520 hours a year)".
export const fteWords = (f) => { const x = +f.fte || 0; return `${Math.round(x * 1000) / 1000} FTE (${Math.round(x * FTE_HOURS).toLocaleString("en-US")} hours a year)`; };

// Finance gets an email every time a division says a bill affects the state's finances (the State Fiscal Impact
// question). Recipients: every active account in the Finance section, plus anyone under Hive → Settings → Who gets
// requests → Finance. A division that only marks a regulatory burden doesn't trigger it.
export async function financeRecipients(db) {
  const users = ((await db.prepare("SELECT email FROM users WHERE disabled = 0 AND email <> '' AND section = 'fi-finance'").all()).results || []).map((u) => String(u.email).toLowerCase());
  const row = await db.prepare("SELECT emails FROM hive_contacts WHERE division = 'fi-finance'").first();
  const c = contactSet(row && row.emails);
  const to = [...new Set([...users, ...c.send.map((x) => x.e.toLowerCase())])];
  return { to, cc: ccLine(to, c.cc.map((x) => x.e), c.dir.map((x) => x.e)) };
}
export async function financeEmail(env, db, origin, card, divName, answer) {
  const c = await financeRecipients(db);
  if (!c.to.length) { await logFn(db, card.id, "system", "no Finance account to email about the state fiscal impact").run(); return 0; }
  const posName = Object.fromEntries(FTE_POSITIONS), locName = Object.fromEntries(FTE_LOCATIONS);
  const st = answer.state || {};
  const people = (answer.fte && answer.fte.list) || [];
  const other = Array.isArray(st.other) ? st.other : [];
  const money = (n) => "$" + Math.round(+n || 0).toLocaleString("en-US");
  const totFte = people.reduce((s, f) => s + (+f.fte || 0), 0);
  const subject = `Finance review: ${shortNum(card.num)} affects state finances (${divName})`;
  const td = 'style="padding:4px;border-bottom:1px solid #eef2f5;vertical-align:top"', th = 'style="text-align:left;border-bottom:1px solid #dbe3ea;padding:4px"';
  const html = `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333;max-width:640px">
    <div style="background:#002147;color:#fff;padding:14px 18px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Hive · Finance review</div>
    <div style="padding:6px 18px 18px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px">
    <p style="font-size:17px;color:#002147;font-weight:600">${esc(divName)} says ${esc(shortNum(card.num))} would affect the state's finances</p>
    <p><b>${esc(shortNum(card.num))}${card.version ? ` (${esc(card.version)})` : ""}</b>: ${esc(card.title)} · <a href="${billUrl(card)}" style="color:#2e4d6d">Read the bill</a></p>
    <p style="margin-bottom:4px"><b>Personnel</b>${people.length ? ` (${Math.round(totFte * 1000) / 1000} FTE in all)` : ""}</p>
    ${people.length ? `<table style="border-collapse:collapse;width:100%;font-size:14px"><tr><th ${th}>#</th><th ${th}>Position</th><th ${th}>Time</th><th ${th}>Work location</th></tr>
    ${people.map((f, i) => `<tr><td ${td}>${i + 1}</td><td ${td}>${esc(f.pos === "other" ? `Other: ${f.title || "title not given"}` : (posName[f.pos] || f.pos) + (f.title ? ` (${f.title})` : ""))}</td><td ${td}>${esc(fteWords(f))}</td><td ${td}>${esc(locName[f.loc] || "Not given")}</td></tr>`).join("")}</table>` : `<p style="color:#5b6672;margin-top:0">No new positions.</p>`}
    <p style="margin-bottom:4px"><b>Other expenses</b></p>
    ${other.length ? `<table style="border-collapse:collapse;width:100%;font-size:14px"><tr><th ${th}>What</th><th ${th}>Amount</th><th ${th}>Kind</th></tr>${other.map((o) => `<tr><td ${td}>${esc(o.desc)}</td><td ${td}>${money(o.amt)}</td><td ${td}>${o.kind === "one-time" ? "One-time" : "Ongoing"}</td></tr>`).join("")}</table>` : `<p style="color:#5b6672;margin-top:0">None listed.</p>`}
    <p><b>Other expenses total:</b> ${money(answer.on)} ongoing, ${money(answer.one)} one-time${people.length ? `, plus ${Math.round(totFte * 1000) / 1000} FTE in positions for Finance to price` : ""}</p>
    ${st.why ? `<p><b>Their explanation:</b><br>${esc(st.why).replace(/\n/g, "<br>")}</p>` : ""}
    ${answer.notes ? `<p><b>Notes:</b> ${esc(answer.notes)}</p>` : ""}
    ${answer.by ? `<p style="color:#5b6672;font-size:13px">Answered by ${esc(answer.by)}.</p>` : ""}
    <p><a href="${origin}/#hive" style="color:#2e4d6d">Open Hive → Finance review</a></p>
    <p style="color:#8a929b;font-size:11px;letter-spacing:.03em;text-align:center">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
  const text = `${subject}\n${card.title}\nPersonnel:\n` + (people.length ? people.map((f, i) => `  ${i + 1}. ${f.pos === "other" ? "Other: " + (f.title || "") : posName[f.pos] || f.pos} · ${fteWords(f)} · ${locName[f.loc] || "location not given"}`).join("\n") : "  none") +
    `\nOther expenses:\n` + (other.length ? other.map((o) => `  ${o.desc}: ${money(o.amt)} ${o.kind === "one-time" ? "one-time" : "ongoing"}`).join("\n") : "  none") +
`\nOther expenses total: ${money(answer.on)} ongoing, ${money(answer.one)} one-time${people.length ? `, plus ${Math.round(totFte * 1000) / 1000} FTE in positions` : ""}\n` + (st.why ? `\n${st.why}\n` : "") + `\n${origin}/#hive\n`;
  const [res] = await sendEmail(env, db, [{ to: c.to, cc: c.cc, subject, html, text }], "fiscal-finance");
  await logFn(db, card.id, "system", `Finance review email (${people.length} position${people.length === 1 ? "" : "s"}, ${other.length} other expense${other.length === 1 ? "" : "s"}): ${emailWords(res)}`).run();
  return res.status === "sent" ? 1 : 0;
}
