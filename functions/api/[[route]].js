// Deseret Docket API (Cloudflare Pages Functions + D1 database bound as "DB").
//
// Signed in (permissions apply):
//   GET  /api/me                 who is signed in, their permissions, the people list
//   GET  /api/state              the office's information for the bills this account may see
//   POST /api/bill               { key, departments?, divisions?, designations?, priority?, addNote?, delNote?, assignees?, auto?, from? }
//   POST /api/watching           { keys, on }  the bills this person is watching (the eye on the Bills page)
//   GET  /api/log?key=…          recent office activity for one bill
//   POST /api/prefs              { cols, … }  this account's display settings (column order)
//   POST /api/password           { old, new }
// Waggle (interns, the lead intern and admins; lib/waggle.js):
//   GET  /api/waggle?day=…      my assignments; for the lead, the interns, settings and that day's plan
//   GET  /api/waggle/history    earlier plans, for the rotation (lead)
//   POST /api/waggle/plan       { day, plan }  save a day's plan (lead)
//   POST /api/waggle/send       { day, plan?, only? }  email interns their assignments (lead)
//   GET  /api/waggle/reports?day=…   POST /api/waggle/report { day, slot, data, status }
//   GET  /api/waggle/preview?day=…   POST /api/waggle/deliver { day, to, note }  submit the compiled reports (lead)
//   POST /api/waggle/settings   { to: [usernames], floorTime, floorWhen, rooms } (lead)
// Hive (accounts that can open it; Executive sections get it automatically; interns see what Admin allows):
//   GET  /api/hive/state?session=  cards, requests, contacts, settings      GET /api/hive/summary?session=  per-bill status for the Bills column
//   POST /api/hive/route           { id, divisions }  queue a bill; the server works out its assessment, title and PDF
//   POST /api/hive/clear           { id, out: true } leave a bill out  ·  { id, undo: true } put it back in the Inbox
//   POST /api/hive/opts            { summaries }  Hive settings (full Hive access)
//   POST /api/hive/remind          { id, mode: "replace" | "add" }           POST /api/hive/finsdone { id, done }
//   GET/POST /api/hive/fins        FiNS email intake: settings, log, check now, test a pasted email (admin)
//   POST /api/bills/import       { rows, file } the office's Excel bill tracker → office fields (admin); { undo: true } reverses the last one
// Admins only:
//   GET  /api/users              every account
//   POST /api/users              { action: save|disable|enable|delete, username, … }
//   POST /api/people             { names }  extra names for the "Assigned to" list
// Anyone (guests too):
//   POST /api/subscribe          { email, opts }  sends a confirmation email
//   GET  /api/confirm?t=…        confirms an email (link in that email)
//   GET  /api/sub?t=…            read email settings;  POST /api/sub { t, opts | action:"delete" }
//   GET  /api/unsubscribe?t=…    one-click unsubscribe
// The email job (GitHub Actions, header X-Cron-Key):
//   GET  /api/cron/subs          confirmed subscriptions and the bills each one covers
//   POST /api/cron/send          { emails: [...] } sends through Resend and records what went out
import { ensureHive, flushQueue, sendReminders, hiveTick, contactsFor, contactSet, refreshOpenRequests, logFn, emailCfg, cleanDomains, EMAIL_DEFAULT, rand as frand, settleCard, mailReady, mailVia, customUnits, keptUnits, putKept, keepUnits, siteConfig, permSections, routeUnits, unitConfig, assessCard, hiveOpts, unitNamer, MAX_AUTO_REMINDERS, hiveUnit, isExecTitle, EXEC_UNIT, FTE_POSITIONS, listedUnits, hiddenUnits, currentPdf, billPdfs, OFFICE_UNIT } from "../../lib/hive.js";
import { finsTick, finsCfg, parseFinsEmail, cardFromFins, finsKindColumn } from "../../lib/fins.js";
import { finsReady, graphMailReady, graphSend } from "../../lib/graph.js";
import { loadSections, sectionPrefs, putSections, effective, autoMap, FIXED_SECTIONS, DEPT_ID, NEW_DEPT_COLORS } from "../../lib/sections.js";
import { draftEml, outlookDraft, draftsReady } from "../../lib/draft.js";
import { UTAH_CODE, UTAH_CHAPTERS } from "../../lib/utah-code.js";
import { codeRef, codeName, foldRoutes, byCode } from "../../lib/routes.js";
import { saveFile, fileMeta, fileBase64, fileResponse, filesFor, deleteFile } from "../../lib/files.js";
import { KINDS as OUT_KINDS, INTERIM_KINDS, cleanItem, listOutreach, ensureOutreach, outreachTick, bdayTick, bdayCfg, saveBdayCfg, derHolders, BDAY_MODES, DER_SECTION } from "../../lib/outreach.js";
import { keepServer, addLog, sendRequests, sendReviewReminders, ensureReview } from "../../lib/review.js";
import { roleOf, AIDE_SECTION, ADMIN_ONLY_SECTIONS, onlyAideOps, aideOf, ensureUsersTable, findUser, checkPassword, hashPassword, cleanPerms, DEFAULT_PERMS, INTERN_PERMS, INTERN_SECTION, presetPerms, parseEnvAdmins, FIELDS, LEADERSHIP_SECTIONS, INTERN_SECTIONS, isExecSection, cleanPhone, setPhoneOp } from "../../lib/auth.js";
import { ensureActivity, logActivity, listActivity, itemActivity, SOURCES as ACT_SOURCES } from "../../lib/activity.js";
import { ensureWaggle, isLead, isIntern, internList, beeCfg, saveCfg, getDay, savePlan, history as beeHistory, myDays, sendAssignments, listReports, saveReport, compiledHTML, deliver as beeDeliver, DAY_RE, listRequests, saveRequest, requestsOpen, listSwaps, swapRequest, swapAct, assignmentsOf } from "../../lib/waggle.js";

const PRIORITIES = new Set(["high", "priority", "watching", "notrelevant"]);
const POSITIONS = new Set(["priority-oppose", "oppose", "neutral", "support", "priority-support"]);
const DESIGNATIONS = new Set(["CCJJ", "SENTENCING", "ULELC", "SWAP", "USAAV", "VICTIMS"]);
const KEY_RE = /^\d{4}[A-Z0-9]{2,4}\/[A-Z0-9-]{2,24}$/;
const DIV_RE = /^[a-z]{2}-[a-z0-9-]{2,40}$/;
const NAME_RE = /^[\p{L}\p{N} .,'()_-]{1,60}$/u;
let ready = false;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const arr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const obj = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };

// The shared bill tracker workbook (admin sets the link; the data update writes to it four times a day).
const TRACKER_DEFAULT = { url: "", name: "2027 Bill Tracker (Draft)", sheet: "Deseret Docket", scope: "office", session: "" };
async function trackerCfg(db) {
  const s = await db.prepare("SELECT v, by, at FROM settings WHERE k = 'tracker'").first();
  return { ...TRACKER_DEFAULT, ...(s ? obj(s.v) : {}), by: s ? s.by : "", at: s ? s.at : "" };
}
async function trackerSync(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'tracker_sync'").first();
  return s ? obj(s.v) : null;
}
const canTracker = (user) => !!user && (user.role === "admin" || !!(user.perms && user.perms.tracker));

async function ensureSchema(db) {
  if (ready) return;
  await ensureUsersTable(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS bills (key TEXT PRIMARY KEY, division TEXT, flag TEXT, note TEXT,
      div_by TEXT, div_at TEXT, flag_by TEXT, flag_at TEXT, note_by TEXT, note_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, by TEXT, key TEXT, what TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS log_key ON log (key, id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS prefs (username TEXT PRIMARY KEY, v TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS watching (username TEXT, key TEXT, at TEXT, PRIMARY KEY (username, key))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS email_subs (id TEXT PRIMARY KEY, email TEXT UNIQUE, token TEXT UNIQUE, confirmed INTEGER DEFAULT 0,
      username TEXT, opts TEXT, pending TEXT, created_at TEXT, confirm_sent_at TEXT, last TEXT)`),
  ]);
  // Columns added in this version of the site (older databases only have division/flag/note).
  for (const col of ["departments", "divisions", "designations", "priority", "assignees", "meta", "position", "ag_action", "cpos", "notes"]) {
    try { await db.prepare(`ALTER TABLE bills ADD COLUMN ${col} TEXT`).run(); } catch { /* already there */ }
  }
  // An email sign-up's link to an account, waiting for the confirmation link to be clicked (SEC-003).
  try { await db.prepare("ALTER TABLE email_subs ADD COLUMN pending_user TEXT").run(); } catch { /* already there */ }
  // Carry over the old single division (now a department) and flag (now the office priority).
  await db.batch([
    db.prepare(`UPDATE bills SET departments = json_array(division) WHERE departments IS NULL AND division IS NOT NULL AND division <> ''`),
    db.prepare(`UPDATE bills SET priority = flag WHERE priority IS NULL AND flag IS NOT NULL AND flag <> ''`),
  ]);
  ready = true;
}

// ---------------------------------------------------------------- permissions
// eff: what the bill shows (lib/sections.js effective), for accounts limited to departments or to their own bills. A bill the
// Routing Table sends to a department counts as that department's, and one assigned by default counts as assigned.
function inScope(user, row, key, eff) {
  const p = user.perms; row = eff ? { departments: JSON.stringify(eff.departments), assignees: JSON.stringify(eff.assignees) } : row;
  if (user.role === "admin" || p.scope === "all") return true;
  if (p.scope === "bills") return p.bills.includes(key);
  if (p.scope === "departments") return arr(row && row.departments).some((d) => p.departments.includes(d));
  if (p.scope === "assigned") return arr(row && row.assignees).some((a) => [user.name, (user.display || "").toLowerCase()].includes(String(a).toLowerCase()));
  return false;
}
async function scopeEff(env, db, origin, user) {
  if (user.role === "admin" || !["departments", "assigned"].includes(user.perms.scope)) return async () => null;
  const S = await loadSections(env, db, origin);
  return async (row, key) => { const [ses, num] = String(key).split("/"); return effective(S, await autoMap(env, origin, S, ses), row, num); };
}
// ---- Notes: each one keeps who wrote it and when. A note from before notes were kept one by one is the first in the list.
function notesOf(r) {
  const l = arr(r.notes).filter((n) => n && n.t);
  if (l.length || !r.note) return l;
  const m = obj(r.meta).note || {};
  return [{ id: "first", by: m.by || "", at: m.at || "", t: r.note }];
}
const noteText = (l) => l.map((n) => n.t).join("\n\n");
function canEdit(user, field) {
  if (user.role === "admin") return true;
  return user.perms.edit && user.perms.fields.includes(field) && (field !== "priority" || user.perms.seePriority) && (field !== "note" || user.perms.seeNotes);
}
function rowOut(user, r) {
  const meta = obj(r.meta);
  const o = {
    departments: arr(r.departments), divisions: arr(r.divisions), designations: arr(r.designations),
    assignees: arr(r.assignees), position: r.position || null, agAction: r.ag_action || "", cpos: obj(r.cpos), meta: {},
  };
  const show = (f) => (f === "priority" ? user.perms.seePriority || user.role === "admin" : f === "note" ? user.perms.seeNotes || user.role === "admin" : true);
  if (show("priority")) o.priority = r.priority || null;
  if (show("note")) { o.notes = notesOf(r); o.note = noteText(o.notes); }
  for (const [f, v] of Object.entries(meta)) if (show(f)) o.meta[f] = v;
  return o;
}
async function people(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'people'").first();
  const extra = s ? arr(s.v) : [];
  const users = ((await db.prepare("SELECT username, name FROM users WHERE disabled = 0").all()).results || []).map((u) => u.username);
  return { extra, all: [...new Set([...users, ...extra])].sort((a, b) => a.localeCompare(b)) };
}
// extra: people bills can be assigned to who don't have an account (a section's To people, by name)
async function allPeople(env, db, more = []) {
  const p = await people(db);
  const admins = [...parseEnvAdmins(env).keys()];
  const have = new Set(Object.values(await nameMap(env, db)).map((n) => n.toLowerCase()));
  return { extra: p.extra, all: [...new Set([...admins, ...p.all, ...more.filter((n) => !have.has(n.toLowerCase()))])].sort((a, b) => a.localeCompare(b)) };
}
const toPeople = (S) => [...new Set(Object.values(S.to).flat())];
// What a signed-in browser needs to route bills itself and to list sections. No email addresses.
const sectionsOut = (S) => ({ from: S.from, depts: S.depts, list: S.list, routes: S.routes, to: S.to });
// Everyone's full name by username, so the site shows "Jane Doe", not "jdoe", wherever it names a person.
async function nameMap(env, db) {
  const out = {};
  try {
    for (const u of (await db.prepare("SELECT username, name, first, last FROM users").all()).results || []) {
      const n = (u.name || [u.first, u.last].filter(Boolean).join(" ")).trim(); if (n) out[u.username] = n;
    }
    for (const pr of (await db.prepare("SELECT username, first, last FROM profiles").all()).results || []) {
      const n = [pr.first, pr.last].filter(Boolean).join(" ").trim(); if (n && !out[pr.username]) out[pr.username] = n;
    }
  } catch { /* older databases */ }
  return out;
}
// The Microsoft account someone has signed in with, which is the only mailbox a draft of theirs can go to. Never the email in
// their profile: people type that in themselves.
async function msIdOf(db, user) {
  try { const r = await db.prepare("SELECT ms_oid FROM users WHERE username = ?").bind(user.name).first(); return /^[0-9a-f-]{36}$/i.test((r && r.ms_oid) || "") ? r.ms_oid : ""; }
  catch { return ""; }
}
// Who bug reports and feature requests go to: the email under Executive → Aide-de-camp in Hive → Settings → Sections and
// their emails, or the email of whoever's account holds the position.
async function aideContact(env, db) {
  try {
    const c = await db.prepare("SELECT emails FROM hive_contacts WHERE division = ?").bind(AIDE_SECTION).first();
    const x = c ? contactSet(c.emails).send[0] : null;
    if (x) return { name: x.n || "", email: x.e };
  } catch { /* no Hive tables yet */ }
  const a = await aideOf(env);
  return { name: a.name, email: a.email };
}
// The office staff with accounts, for the hover cards and contact lists: name, section, title, phone and email from
// each person's account and profile (Your account → Your profile). Signed-in accounts only.
async function staffList(env, db) {
  const out = new Map();
  try {
    const prs = new Map(((await db.prepare("SELECT username, first, last, email, section, title, phone FROM profiles").all()).results || []).map((p) => [p.username, p]));
    for (const u of (await db.prepare("SELECT username, name, first, last, email, section FROM users WHERE disabled = 0").all()).results || []) {
      const p = prs.get(u.username) || {};
      out.set(u.username, { u: u.username, name: (u.name || [u.first, u.last].filter(Boolean).join(" ") || [p.first, p.last].filter(Boolean).join(" ") || u.username).trim(),
        section: u.section || p.section || "", title: p.title || "", phone: p.phone || "", email: u.email || p.email || "" });
    }
    for (const a of parseEnvAdmins(env).keys()) {
      const p = prs.get(a); if (!p || out.has(a)) continue;
      out.set(a, { u: a, name: [p.first, p.last].filter(Boolean).join(" ") || a, section: p.section || "", title: p.title || "", phone: p.phone || "", email: p.email || "" });
    }
  } catch { /* older databases */ }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
// When each person last used the site (at most one write an hour per person).
async function touchSeen(db, user) {
  try {
    await db.prepare("CREATE TABLE IF NOT EXISTS seen (username TEXT PRIMARY KEY, first_at TEXT, last_at TEXT, days INTEGER DEFAULT 0, last_day TEXT)").run();
    const now = new Date(), t = now.toISOString(), day = new Date(now.getTime() - 7 * 3600e3).toISOString().slice(0, 10);
    const r = await db.prepare("SELECT last_at, last_day FROM seen WHERE username = ?").bind(user.name).first();
    if (r && r.last_at && now - new Date(r.last_at) < 3600e3) return;
    if (!r) await db.prepare("INSERT INTO seen (username, first_at, last_at, days, last_day) VALUES (?, ?, ?, 1, ?)").bind(user.name, t, t, day).run();
    else await db.prepare("UPDATE seen SET last_at = ?, days = days + ?, last_day = ? WHERE username = ?").bind(t, r.last_day === day ? 0 : 1, day, user.name).run();
  } catch { /* never block sign-in */ }
}

async function readState(db, user, eff = async () => null) {
  const rows = (await db.prepare("SELECT * FROM bills").all()).results || [];
  const bills = {};
  for (const r of rows) {
    const has = arr(r.departments).length || arr(r.divisions).length || arr(r.designations).length || r.priority || r.note || arr(r.assignees).length || r.position || r.ag_action || Object.keys(obj(r.cpos)).length || arr(r.notes).length || Object.keys(obj(r.meta)).some((f) => ["divisions", "departments", "assignees"].includes(f));
    if (!has || !inScope(user, r, r.key, await eff(r, r.key))) continue;
    bills[r.key] = rowOut(user, r);
  }
  const watching = ((await db.prepare("SELECT key FROM watching WHERE username = ? ORDER BY key").bind(user.name).all()).results || []).map((r) => r.key);
  const pr = await db.prepare("SELECT v FROM prefs WHERE username = ?").bind(user.name).first();
  return { bills, watching, prefs: pr ? obj(pr.v) : {} };
}

async function setBill(db, user, body, peopleAll, S, eff = async () => null) {
  const key = String(body.key || "");
  if (!KEY_RE.test(key)) throw new Error("bad key");
  const now = new Date().toISOString();
  let cur = await db.prepare("SELECT * FROM bills WHERE key = ?").bind(key).first();
  // The first change to a numbered bill whose information is still on its bill file: it all comes along, with who set it and when.
  if (!cur && typeof body.from === "string" && /^\d{4}[A-Z0-9]{2,4}\/F-[A-Z0-9-]{1,20}$/.test(body.from) && body.from.split("/")[0] === key.split("/")[0]) {
    const f = await db.prepare("SELECT * FROM bills WHERE key = ?").bind(body.from).first();
    if (f && inScope(user, f, body.from, await eff(f, body.from))) cur = { ...f, key };
  }
  cur = cur || { key };
  const next = { ...cur };
  const meta = obj(cur.meta);
  const logs = [];
  const listField = (f, valid, max) => {
    if (!(f in body)) return;
    if (!canEdit(user, f)) throw new Error("not allowed: " + f);
    const v = [...new Set((Array.isArray(body[f]) ? body[f] : []).map(String))].filter(valid).slice(0, max);
    if (JSON.stringify(v) !== JSON.stringify(arr(cur[f])) || (S && ["divisions", "departments", "assignees"].includes(f) && !(meta[f] && meta[f].at >= S.from))) {
      next[f] = JSON.stringify(v); meta[f] = { by: user.name, at: now }; logs.push(`${f}:${v.join(",") || "none"}`);
    }
  };
  // Back to what the Routing Table says (and, for assignments, to each section's To people).
  if (body.auto === "route" || body.auto === "assignees") {
    const fs = body.auto === "route" ? ["divisions", "departments"] : ["assignees"];
    if (!canEdit(user, fs[0])) throw new Error("not allowed: " + fs[0]);
    for (const f of fs) if (meta[f]) { delete meta[f]; next[f] = null; logs.push(`${f}:auto`); }
  }
  // Only departments and sections on the Hive's list (Settings → Sections and their emails), plus any the bill already has.
  const okDept = new Set([...(S ? S.depts.map((d) => d.id) : []), ...arr(cur.departments)]), okDiv = new Set([...(S ? S.list.filter((x) => x.bills).map((x) => x.id) : []), ...arr(cur.divisions)]);
  listField("departments", (d) => okDept.has(d), 12);
  listField("divisions", (d) => DIV_RE.test(d) && okDiv.has(d), 20);
  // Changing the divisions takes the departments with them, unless the departments were picked by hand too.
  if ("divisions" in body && !("departments" in body) && meta.departments && logs.some((l) => l.startsWith("divisions:"))) { delete meta.departments; next.departments = null; }
  listField("designations", (d) => DESIGNATIONS.has(d), 6);
  listField("assignees", (a) => NAME_RE.test(a) && peopleAll.includes(a), 10);
  if ("priority" in body) {
    if (!canEdit(user, "priority")) throw new Error("not allowed: priority");
    const v = body.priority === null || body.priority === "" || body.priority === "none" ? null : String(body.priority);
    if (v !== null && !PRIORITIES.has(v)) throw new Error("bad priority");
    if (v !== (cur.priority || null)) { next.priority = v; meta.priority = { by: user.name, at: now }; logs.push(`priority:${v || "none"}`); }
  }
  if ("position" in body) {
    if (!canEdit(user, "position")) throw new Error("not allowed: position");
    const v = body.position === null || body.position === "" || body.position === "none" ? null : String(body.position);
    if (v !== null && !POSITIONS.has(v)) throw new Error("bad position");
    if (v !== (cur.position || null)) { next.position = v; meta.position = { by: user.name, at: now }; logs.push(`position:${v || "none"}`); }
  }
  if ("agAction" in body) {
    if (!canEdit(user, "agAction")) throw new Error("not allowed: the AG office action");
    const v = String(body.agAction || "").slice(0, 3000);
    if (v !== (cur.ag_action || "")) { next.ag_action = v; meta.agAction = { by: user.name, at: now }; logs.push(v ? "agAction:edited" : "agAction:cleared"); }
  }
  // Outside committees' positions on the bill: { ULELC: "oppose" | "tagged" | null, ... }
  if ("cpos" in body) {
    if (!canEdit(user, "designations")) throw new Error("not allowed: association positions");
    const curC = obj(cur.cpos), nextC = { ...curC };
    for (const [c, v] of Object.entries(body.cpos && typeof body.cpos === "object" ? body.cpos : {})) {
      if (!DESIGNATIONS.has(c)) continue;
      if (v === null || v === "" || v === "none") { delete nextC[c]; continue; }
      const val = String(v);
      if (val !== "tagged" && val !== "hold" && !POSITIONS.has(val)) throw new Error("bad association position");
      if (!curC[c] || curC[c].pos !== val) nextC[c] = { pos: val, by: user.name, at: now, src: "manual" };
    }
    if (JSON.stringify(nextC) !== JSON.stringify(curC)) {
      next.cpos = JSON.stringify(nextC);
      next.designations = JSON.stringify(Object.keys(nextC));
      meta.designations = { by: user.name, at: now };
      logs.push(`cpos:${Object.entries(nextC).map(([c, x]) => c + "=" + x.pos).join(",") || "none"}`);
    }
  }
  // Notes are added one at a time, signed and dated. "note" (the tracker import) adds it unless the bill already has it.
  if ("addNote" in body || "note" in body || "delNote" in body) {
    if (!canEdit(user, "note")) throw new Error("not allowed: notes");
    let l = notesOf(cur); const n0 = JSON.stringify(l);
    const t = String(("addNote" in body ? body.addNote : body.note) || "").trim().slice(0, 5000);
    if (t && !l.some((n) => n.t === t) && noteText(l) !== t) { l = [...l, { id: hexId(6), by: user.name, at: now, t }].slice(-200); logs.push("note:added"); }
    if (body.delNote) {
      const n = l.find((x) => x.id === String(body.delNote));
      if (n && user.role !== "admin" && n.by !== user.name) throw new Error("not allowed: someone else's note");
      if (n) { l = l.filter((x) => x !== n); logs.push("note:removed"); }
    }
    if (JSON.stringify(l) !== n0) { next.notes = JSON.stringify(l); next.note = noteText(l); meta.note = { by: user.name, at: now }; }
  }
  // limited accounts may only change bills they can see, or add one of their departments to a bill
  if (!inScope(user, cur, key, await eff(cur, key))) {
    const before = arr(cur.departments), after = arr(next.departments);
    const onlyAdding = logs.every((l) => l.startsWith("departments:")) && before.every((d) => after.includes(d)) && inScope(user, next, key);
    if (!onlyAdding) throw new Error("not allowed: this bill");
  }
  if (!logs.length) return { changed: false, row: rowOut(user, cur) };
  next.meta = JSON.stringify(meta);
  const stmts = [db.prepare(`INSERT INTO bills (key, departments, divisions, designations, priority, note, assignees, meta, position, ag_action, cpos, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET departments=excluded.departments, divisions=excluded.divisions, designations=excluded.designations,
        priority=excluded.priority, note=excluded.note, assignees=excluded.assignees, meta=excluded.meta, position=excluded.position, ag_action=excluded.ag_action, cpos=excluded.cpos, notes=excluded.notes`)
    .bind(key, next.departments ?? null, next.divisions ?? null, next.designations ?? null, next.priority ?? null, next.note ?? null, next.assignees ?? null, next.meta,
      next.position ?? null, next.ag_action ?? null, next.cpos ?? null, next.notes ?? null)];
  for (const what of logs) stmts.push(db.prepare("INSERT INTO log (at, by, key, what) VALUES (?, ?, ?, ?)").bind(now, user.name, key, what.slice(0, 300)));
  await db.batch(stmts);
  return { changed: true, row: rowOut(user, next) };
}

// The office's own answer on a card, with its short note, in place of a section's.
const officeAnswer = (db, id, user, yes, note, at) => db.prepare("INSERT INTO hive_requests (id, card_id, division, token, status, answered_at, answer, poc) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(frand(8), id, OFFICE_UNIT, frand(20), yes ? "impact" : "no_impact", at,
  JSON.stringify({ office: true, by: user.display || user.name, notes: note, ...(yes ? { state: { yes: "yes", why: note }, on: 0, one: 0, amount: 0 } : {}) }), user.name);
// How the Hive routed a bill shows on the Bills page as its divisions (and their departments). divs null takes it back off,
// unless someone has set the divisions by hand since.
async function hiveToBill(db, id, divs, by, at) {
  const key = id.split("/").slice(0, 2).join("/");
  const cur = (await db.prepare("SELECT divisions, meta FROM bills WHERE key = ?").bind(key).first()) || {};
  const meta = obj(cur.meta);
  if (!divs) {
    if (!meta.divisions || meta.divisions.src !== "hive") return [];
    delete meta.divisions; delete meta.departments;
  } else { meta.divisions = { by, at, src: "hive" }; delete meta.departments; }
  return [db.prepare("INSERT INTO bills (key, divisions, departments, meta) VALUES (?, ?, NULL, ?) ON CONFLICT(key) DO UPDATE SET divisions=excluded.divisions, departments=NULL, meta=excluded.meta").bind(key, divs ? JSON.stringify(divs) : null, JSON.stringify(meta)),
    db.prepare("INSERT INTO log (at, by, key, what) VALUES (?, ?, ?, ?)").bind(at, by, key, (divs ? `divisions:${divs.join(",")}` : "divisions:auto").slice(0, 300))];
}

// ---------------------------------------------------------------- email
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
const hexId = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const rand = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
function cleanOpts(o, signedIn) {
  o = o && typeof o === "object" ? o : {};
  const time = (t, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : d);
  const days = (Array.isArray(o.days) ? o.days : [1, 2, 3, 4, 5]).map(Number).filter((d) => d >= 0 && d <= 6);
  const scopes = signedIn ? ["all", "list", "mine", "office"] : ["all", "list"];
  return {
    daily: o.daily !== false, time: time(o.time, "07:00"), days: [...new Set(days)].sort(),
    wrap: !!o.wrap, wrapTime: time(o.wrapTime, "18:00"),
    eve: !!o.eve, eveTime: time(o.eveTime, "16:00"),
    files: !!o.files, fiscal: o.fiscal !== false,
    scope: scopes.includes(o.scope) ? o.scope : "all",
    bills: (Array.isArray(o.bills) ? o.bills : []).map((b) => String(b).toUpperCase().replace(/[^A-Z0-9]/g, "")).filter((b) => /^[A-Z]{2,4}\d{1,4}$/.test(b)).slice(0, 200),
    words: (Array.isArray(o.words) ? o.words : []).map((w) => String(w).trim().slice(0, 200)).filter(Boolean).slice(0, 50),
  };
}
// Email updates for a signed-in account always go to the email on the account (checked when the account was approved),
// so they need no confirmation. Someone else's older sign-up for that same address is taken over.
async function accountEmail(db, user) {
  const u = await db.prepare("SELECT email FROM users WHERE username = ?").bind(user.name).first().catch(() => null);
  return String((u && u.email) || user.email || "").trim().toLowerCase();
}
async function accountSub(db, user, opts) {
  const email = await accountEmail(db, user);
  if (!EMAIL_RE.test(email)) return { error: "Your account doesn't have an email yet. Add one under Your account → Your profile." };
  const t = new Date().toISOString();
  const cur = await db.prepare("SELECT * FROM email_subs WHERE username = ? OR email = ? ORDER BY (username = ?) DESC LIMIT 1").bind(user.name, email, user.name).first();
  if (cur) await db.batch([db.prepare("DELETE FROM email_subs WHERE email = ? AND id <> ?").bind(email, cur.id), db.prepare("UPDATE email_subs SET email = ?, username = ?, opts = ?, pending = NULL, pending_user = NULL, confirmed = 1 WHERE id = ?").bind(email, user.name, JSON.stringify(opts), cur.id)]);
  else {
    await db.prepare("DELETE FROM email_subs WHERE email = ?").bind(email).run();
    await db.prepare("INSERT INTO email_subs (id, email, token, confirmed, username, opts, pending, created_at, confirm_sent_at, last) VALUES (?, ?, ?, 1, ?, ?, NULL, ?, NULL, '{}')")
      .bind(rand(8), email, rand(20), user.name, JSON.stringify(opts), t).run();
  }
  return { email, opts };
}
// Email alerts and confirmations. Outlook (Microsoft Graph, from MAIL_MAILBOX) when it's set up, otherwise Resend.
// The Admin tab's "Send emails" switch covers these too: while it's off they're written to the Outbox, marked
// "Not sent: email is turned off" (with the personal unsubscribe links blanked), and nothing is sent.
async function sendMail(env, db, msgs, kind) {
  const ec = await emailCfg(db);
  if (!ec.on) {
    await ensureHive(db);
    const hide = (s) => String(s || "").replace(/[0-9a-f]{40}/g, "…");
    for (const m of msgs) await db.prepare("INSERT INTO outbox (at, to_addr, subject, html, text, kind, sent, error, note) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)")
      .bind(new Date().toISOString(), String(m.to).replace(/[\r\n]/g, ""), String(m.subject || "").slice(0, 300), hide(m.html), hide(m.text), kind || "alerts", "Not sent: email is turned off").run();
    return { via: "off", n: msgs.length };
  }
  if (graphMailReady(env)) { for (const m of msgs) await graphSend(env, m); return { via: "outlook", n: msgs.length }; }
  const from = env.MAIL_FROM || env.EMAIL_FROM;
  if (!env.RESEND_API_KEY || !from) throw new Error("Email isn't set up yet (Outlook: MAIL_MAILBOX and the MS_* settings; or Resend: RESEND_API_KEY and MAIL_FROM)");
  const batch = msgs.map((m) => ({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: m.headers || {} }));
  const r = await fetch(msgs.length === 1 ? "https://api.resend.com/emails" : "https://api.resend.com/emails/batch", {
    method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(msgs.length === 1 ? batch[0] : batch),
  });
  if (!r.ok) throw new Error("Resend " + r.status + ": " + (await r.text()).slice(0, 200));
  return r.json();
}
function confirmEmail(origin, token, changing) {
  const link = `${origin}/api/confirm?t=${token}`;
  const what = changing ? "change your Deseret Docket email settings" : "get Deseret Docket emails about Utah bills and hearings";
  return {
    subject: changing ? "Confirm your Deseret Docket email settings" : "Confirm your Deseret Docket emails",
    text: `Someone (hopefully you) asked to ${what} at this address.\n\nConfirm: ${link}\n\nIf this wasn't you, ignore this email and nothing will be sent.`,
    html: `<div style="font:16px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#1d1d1b;max-width:560px"><p>Someone (hopefully you) asked to ${what} at this address.</p>
      <p><a href="${link}" style="display:inline-block;background:#1d1d1b;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">Confirm</a></p>
      <p style="color:#6b6b66;font-size:14px">If this wasn't you, ignore this email and nothing will be sent.</p></div>`,
  };
}

// ---------------------------------------------------------------- Hive: who sees what, FiNS suggestions, Bills-page summary
// Parts of the Hive an admin can let an account look at without full access (Admin → Edit, usually for interns): the Inbox cards, response status
// (Waiting / Needs attention / Answered), the leaderboard, the accuracy bar, each card's
// history, and the fiscal note column on the Bills page.
// "finance" is the Finance permission level: every account in the Finance section gets it automatically, and an admin can
// give it to anyone else on the Admin tab. Finance enters probable fiscal notes into FiNS, so it sees every Probable impact
// answer in full, downloads the answered fiscal notes (.csv), checks Entered in FiNS and Reviewed by Finance. It can't
// route bills, send reminders, change settings, or see division contact lists, recipient emails or tokens.
const HIVE_PANELS = ["inbox", "status", "board", "accuracy", "log", "billcol", "finance"];
async function hivePanelsFor(db, user) {
  if (!user) return [];
  if (user.role === "admin" || (user.perms && user.perms.hive)) return "all";
  const l = ((user.perms && user.perms.hivePanels) || []).filter((x) => HIVE_PANELS.includes(x));
  if (user.section === "fi-finance" && !l.includes("finance")) l.push("finance");
  return l;
}
// "full" (admins, Can use the Hive, the Executive Team), "finance", "limited" (only the panels an admin turned on), "none".
const hiveLevel = (panels) => (panels === "all" ? "full" : panels.includes("finance") ? "finance" : panels.length ? "limited" : "none");

// ---- What each level is sent (SEC-004c). Every Hive response is built here from the person's permissions, so nothing
// they aren't allowed to see is in the data at all.
//   full     everything (tokens never leave the server).
//   finance  every card; each request's status, dates and Finance review mark; the whole answer for every Probable impact
//            answer (Any Impact, regulatory burden and explanation, State Revenue and State Expenditure amounts, Code
//            sections, line numbers, positions, notes, who answered and when); who answered the others.
//            No division contact lists, recipient email addresses or tokens.
//   limited  only what the panels an admin turned on display:
//              inbox     cards with the automatic assessment and FiNS email details, the Code routing table, each
//                        request's status (for an earlier version's answers)
//              status    cards; each request's status, dates, reminders, and for Wrong section the division suggested
//              accuracy  cards' suggested divisions and each request's status
//              board     response times by division
//              log       each card's history, with dollar amounts and answer details taken out
//              billcol   the Bills page column (hive/summary): status only
//            Never dollar amounts, answer text, names typed into answers, recipient emails or tokens.
const REQ_STATUS = ["id", "card_id", "division", "status", "queued_at", "sent_at", "answered_at", "reminders", "last_reminded_at", "last_reminder_by", "last_reminder_kind", "reroute_of", "poc"];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
function hiveAnswerFor(level, status, a) {
  if (level === "full") return a;
  if (level === "finance") return status === "impact" ? a : { by: a.by || "", suggest: a.suggest || "" };
  return status === "wrong" && a.suggest ? { suggest: a.suggest } : {};
}
function hiveReqOut(r, level) {
  const a = obj(r.answer);
  if (level === "full") {
    let e; try { e = JSON.parse(r.emails || "[]"); } catch { e = []; }
    return { ...r, emails: Array.isArray(e) ? e : [...(e.to || []), ...(e.cc || [])], answer: a, token: undefined };
  }
  const o = { ...pick(r, REQ_STATUS), emails: [], answer: hiveAnswerFor(level, r.status, a) };
  if (level === "finance") o.fin_review = r.fin_review || null; else o.lim = true;
  return o;
}
function hiveCardOut(c, level, panels) {
  const o = { ...c, ai: obj(c.ai), divisions: arr(c.divisions), meta: obj(c.meta) };
  if (level === "full" || level === "finance" || panels.includes("inbox")) return o;
  o.meta = {};
  o.ai = panels.includes("accuracy") ? { divs: o.ai.divs || [] } : {};
  return o;
}
// History lines for limited accounts: "answered impact $5000 · burden Low Increase" becomes "answered impact".
const hiveLogLine = (what, level) => (level === "full" || level === "finance" ? what : String(what).replace(/^(answered \w+).*$/, "$1").replace(/\$[\d,]+(?:\.\d+)?/g, "$…"));
// …and "Tax Commission (Ann Smith)", the name a division typed into its answer, becomes "Tax Commission".
const hiveLogRow = (l, level) => (level === "full" || level === "finance" ? l : { ...l, by: String(l.by || "").replace(/\s*\(.*\)$/, ""), what: hiveLogLine(l.what, level) });
// The Routing Table: every title of the Utah Code (lib/utah-code.js), with its divisions if it has any, plus the chapters
// someone gave a row of their own. Names are always the Legislature's own.
async function codeRoutes(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'hive_coderoutes'").first();
  const o = obj(s && s.v);
  const rows = (Array.isArray(o.rows) ? o.rows : []).map((r) => ({ c: codeRef(r.c), d: codeName(codeRef(r.c), r.d), divs: r.divs || [] })).filter((r) => r.c);
  const have = new Set(rows.map((r) => r.c.toLowerCase()));
  for (const [c, d] of UTAH_CODE) if (!have.has(c.toLowerCase())) rows.push({ c, d, divs: [] });
  rows.sort(byCode);
  return { rows, file: o.file || "", by: o.by || "", at: o.at || "" };
}
// Only what someone set is stored: titles with a division, and chapters with their own row.
const setRows = (rows) => rows.filter((r) => (r.divs || []).length || /-/.test(r.c)).sort(byCode);
const putRoutes = (db, rows, file, by, at) => db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_coderoutes', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify({ rows: setRows(rows), file, by, at }), by, at);
// Keyword rules in the Routing Table, settings key hive_wordroutes: { rows: [{ k, c, divs, full }], by, at }. c is the part
// of the Code a bill also has to change for the rule to count ("" for any bill that uses the words).
const ruleKey = (r) => `${String((r && r.k) || "").toLowerCase()}|${String((r && r.c) || "").toLowerCase()}`;
async function wordRoutes(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'hive_wordroutes'").first();
  const o = obj(s && s.v);
  return { rows: (Array.isArray(o.rows) ? o.rows : []).map((r) => ({ ...r, c: r.c || "" })), by: o.by || "", at: o.at || "" };
}
const putWords = (db, rows, by, at) => db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_wordroutes', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify({ rows, by, at }), by, at);
// Everything the Bills page's fiscal note column needs: per bill, each card (version) and each division's request.
async function fnSummary(env, db, origin, session, level = "full") {
  if (!/^\d{4}[A-Z0-9]{2,4}$/.test(session)) return { bills: {} };
  const cards = (await db.prepare("SELECT id, num, version, title, status, poc, routed_at, sent_at, fins_done, src, created_at FROM hive_cards WHERE session = ?").bind(session).all()).results || [];
  if (!cards.length) return { bills: {} };
  const reqs = (await db.prepare("SELECT r.card_id, r.division, r.emails, r.status, r.sent_at, r.answered_at, r.answer, r.reminders, r.last_reminded_at, r.last_reminder_by, r.last_reminder_kind, r.reroute_of FROM hive_requests r JOIN hive_cards c ON c.id = r.card_id WHERE c.session = ?").bind(session).all()).results || [];
  const logs = (await db.prepare("SELECT card_id, at, by, what FROM hive_log WHERE card_id LIKE ? ORDER BY id DESC LIMIT 4000").bind(session + "/%").all()).results || [];
  const names = {};
  for (const r of (await db.prepare("SELECT division, emails FROM hive_contacts").all()).results || []) { const c = contactSet(r.emails); for (const x of [...c.send, ...c.cc, ...c.dir]) if (x.n) names[x.e.toLowerCase()] = x.n; }
  for (const u of (await db.prepare("SELECT email, name FROM users WHERE email <> ''").all()).results || []) if (u.name) names[String(u.email).toLowerCase()] = names[String(u.email).toLowerCase()] || u.name;
  const who = (l) => (l || []).map((e) => names[String(e).toLowerCase()] || e);
  const out = {};
  for (const c of cards) {
    const rs = reqs.filter((r) => r.card_id === c.id).map((r) => { let e; try { e = JSON.parse(r.emails || "[]"); } catch { e = []; } const em = Array.isArray(e) ? { to: e, cc: [] } : { to: e.to || [], cc: e.cc || [] }; const a = hiveAnswerFor(level, r.status, obj(r.answer));
      // Who the request went to: full Hive access only. Everyone else sees which division and its status.
      return { division: r.division, to: level === "full" ? who(em.to) : [], cc: level === "full" ? who(em.cc) : [], status: r.status, sent_at: r.sent_at, answered_at: r.answered_at, reminders: r.reminders || 0, last_reminded_at: r.last_reminded_at, last_reminder_by: r.last_reminder_by, last_reminder_kind: r.last_reminder_kind,
        answer: level !== "full" && level !== "finance" ? { suggest: a.suggest || "" } : { amount: a.amount || 0, on: a.on || 0, one: a.one || 0, kind: a.kind || "", covers: a.covers || "", notes: a.notes || "", note: a.note || "", suggest: a.suggest || "", by: a.by || "", fte: a.fte && a.fte.yes ? (a.fte.list || []).length : 0,
          ftes: a.fte && a.fte.yes ? (a.fte.list || []).map((f) => (f.pos === "other" ? f.title || "Other" : ({ aag: "AAG", investigator: "Investigator", paralegal: "Paralegal", "legal-assistant": "Legal Assistant" })[f.pos] || f.pos)) : [],
          burden: (a.any && a.any.burden) || "", burdenWhy: (a.any && a.any.reg === "yes" && a.any.why) || "" } }; });
    (out[c.num] = out[c.num] || []).push({ ...c, reqs: rs, log: logs.filter((l) => l.card_id === c.id).slice(0, 12).map((l) => hiveLogRow(l, level)) });
  }
  return { bills: out };
}

// The session the site is on (the first one in data/index.json).
async function firstSession(env, origin) {
  try { const j = await (await env.ASSETS.fetch(new Request(origin + "/data/index.json"))).json(); return String(((j.sessions || [])[0] || {}).id || ""); } catch { return ""; }
}

// ---------------------------------------------------------------- handler
export async function onRequest(context) {
  const { request, env, data } = context;
  const user = data && data.user;
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const method = request.method;

  if (!env.DB) return bad("The database isn't set up yet: bind a D1 database named DB to this Pages project.", 503);
  const db = env.DB;
  await ensureSchema(db);

  // Links clicked in emails
  if (method === "GET" && route === "confirm") {
    const t = url.searchParams.get("t") || "";
    const s = /^[0-9a-f]{40}$/.test(t) ? await db.prepare("SELECT * FROM email_subs WHERE token = ?").bind(t).first() : null;
    if (!s) return Response.redirect(new URL("/#email-invalid", url), 302);
    // The account link waits in pending_user until now, and never replaces a sign-up's existing account.
    await db.prepare("UPDATE email_subs SET confirmed = 1, opts = COALESCE(pending, opts), pending = NULL, username = COALESCE(username, pending_user), pending_user = NULL WHERE id = ?").bind(s.id).run();
    return Response.redirect(new URL(`/#email-${t}`, url), 302);
  }
  if (route === "unsubscribe") {
    const t = url.searchParams.get("t") || "";
    if (/^[0-9a-f]{40}$/.test(t)) await db.prepare("DELETE FROM email_subs WHERE token = ?").bind(t).run();
    return method === "POST" ? new Response("Unsubscribed", { status: 200 }) : Response.redirect(new URL("/#email-unsubscribed", url), 302);
  }

  // Files on Outreach items (redlines, the office's marked-up drafts, proposed language): download and upload.
  if (route === "file" || route.startsWith("file/")) {
    if (!user || (user.role !== "admin" && !(user.perms && (user.perms.outreach || user.perms.interim)))) return bad("Sign in with Outreach access to open files.", 403);
    const fid = route.split("/")[1] || "";
    if (method === "GET" && fid) return fileResponse(db, fid);
    if (method === "POST" && request.headers.get("X-Docket") === "1") {
      const f = await request.formData().catch(() => null);
      if (!f) return bad("Send the file as a form.");
      const itemId = String(f.get("item") || "");
      const item = /^[0-9a-f]{16}$/.test(itemId) ? await db.prepare("SELECT id, kind, data FROM outreach WHERE id = ?").bind(itemId).first() : null;
      if (f.get("action") === "delete") {
        const m = await fileMeta(db, String(f.get("id") || ""));
        if (!m) return bad("Already removed.", 404);
        if (user.role !== "admin" && m.by !== (user.display || user.name)) return bad("Only the person who attached it, or an admin, can remove it.", 403);
        await deleteFile(db, m.id);
        return json({ ok: true, files: await filesFor(db, m.item_id) });
      }
      if (!item) return bad("Save the item first, then attach files.", 404);
      const up = f.get("file");
      if (!up || typeof up !== "object" || !up.size) return bad("Choose a file.");
      const div = String(f.get("division") || "");
      try { await saveFile(db, up, item.id, DIV_RE.test(div) ? div : "", user.display || user.name); }
      catch (e) { return bad(e.message); }
      return json({ ok: true, files: await filesFor(db, item.id) });
    }
    if (method === "GET") {
      const itemId = url.searchParams.get("item") || "";
      return json({ files: /^[0-9a-f]{16}$/.test(itemId) ? await filesFor(db, itemId) : [] });
    }
    return bad("Bad request");
  }

  // Everything else that changes something must be a same-site JSON request.
  let body = {};
  if (method === "POST") {
    // navigator.sendBeacon can't add headers, so the "send my queue" call on leaving the page checks the Origin instead.
    const beacon = route === "hive/flush" && request.headers.get("Origin") === url.origin;
    if (!(request.headers.get("Content-Type") || "").includes("application/json") || (request.headers.get("X-Docket") !== "1" && !route.startsWith("cron/") && !beacon)) return bad("Bad request");
    try { body = await request.json(); } catch { return bad("Send JSON"); }
  }

  try {
    // ---------------- the email job
    if (route.startsWith("cron/")) {
      const key = request.headers.get("X-Cron-Key") || "";
      const want = env.CRON_KEY || env.CRON_SECRET || "";
      if (!want || key.length < 20 || key !== want) return bad("Not allowed", 403);
      if (route === "cron/tracker" && method === "GET") {
        // Everything the workbook sync needs: where to write and the office's information on each bill.
        const rows = (await db.prepare("SELECT key, departments, divisions, designations, priority, note, notes, meta, assignees, position, ag_action, cpos FROM bills").all()).results || [];
        // Each bill's departments, divisions and people as the Bills page shows them: set by hand or in the Hive, or from the Routing Table.
        const cfg = await trackerCfg(db), S = await loadSections(env, db, url.origin), who = await nameMap(env, db), pn = (u) => who[String(u).toLowerCase()] || u;
        const ses = cfg.session || await firstSession(env, url.origin), auto = await autoMap(env, url.origin, S, ses), byKey = new Map(rows.map((r) => [r.key, r]));
        const eff = {};
        for (const k of new Set([...rows.map((r) => r.key).filter((k) => k.startsWith(ses + "/")), ...[...auto.keys()].map((n) => `${ses}/${n}`)])) { const e = effective(S, auto, byKey.get(k), k.split("/")[1]); eff[k] = { ...e, assignees: e.assignees.map(pn) }; }
        const signed = (r) => notesOf(r).map((n) => `${n.t}${n.by ? ` (${pn(n.by)}${n.at ? ", " + n.at.slice(0, 10) : ""})` : ""}`).join("\n");
        return json({ cfg, eff, names: { departments: Object.fromEntries(S.depts.map((d) => [d.id, d.name])), divisions: Object.fromEntries(S.list.map((d) => [d.id, d.name])) }, office: rows.map((r) => ({ key: r.key, departments: arr(r.departments), divisions: arr(r.divisions), designations: arr(r.designations),
          note: signed(r), assignees: arr(r.assignees), position: r.position || null, agAction: r.ag_action || "", cpos: obj(r.cpos), priority: r.priority || null })) });
      }
      if (route === "cron/tracker-status" && method === "POST") {
        const v = { at: new Date().toISOString(), ok: !!body.ok, connected: !!body.connected, rows: Math.max(0, +body.rows || 0), error: String(body.error || "").slice(0, 400),
          session: String(body.session || "").slice(0, 12), head: (Array.isArray(body.head) ? body.head : []).slice(0, 30).map((x) => String(x).slice(0, 60)),
          preview: (Array.isArray(body.preview) ? body.preview : []).slice(0, 8).map((r) => (Array.isArray(r) ? r : []).slice(0, 30).map((x) => String(x ?? "").slice(0, 160))),
          counts: body.counts && typeof body.counts === "object" ? Object.fromEntries(Object.entries(body.counts).slice(0, 12).map(([k, n]) => [String(k).slice(0, 40), +n || 0])) : {} };
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('tracker_sync', ?, 'job', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(v), v.at).run();
        return json({ ok: true });
      }
      if (route === "cron/hive-tracker" && method === "GET") {
        await ensureHive(db);
        const wb = await db.prepare("SELECT v FROM settings WHERE k = 'hive_workbook'").first();
        const rows = (await db.prepare("SELECT r.division, r.status, r.sent_at, r.answered_at, r.answer, r.reminders, r.fin_review, c.num, c.version, c.title, c.session, c.fins_done, c.meta FROM hive_requests r JOIN hive_cards c ON c.id = r.card_id WHERE r.answered_at IS NOT NULL AND r.status IN ('impact', 'no_impact', 'wrong') ORDER BY c.session DESC, r.answered_at LIMIT 8000").all()).results || [];
        const names = await unitNamer(env, db, url.origin);
        return json({ cfg: obj(wb && wb.v), units: Object.fromEntries([...new Set(rows.map((r) => r.division))].map((d) => [d, names.name(d)])),
          rows: rows.map((r) => ({ ...r, answer: obj(r.answer), meta: undefined, sponsor: obj(r.meta).sponsor || "" })) });
      }
      if (route === "cron/hive-tracker-status" && method === "POST") {
        const v = { at: new Date().toISOString(), ok: !!body.ok, connected: !!body.connected, rows: Math.max(0, +body.rows || 0), error: String(body.error || "").slice(0, 400) };
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_workbook_sync', ?, 'job', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(v), v.at).run();
        return json({ ok: true });
      }
      if (route === "cron/subs" && method === "GET") {
        const subs = (await db.prepare("SELECT * FROM email_subs WHERE confirmed = 1").all()).results || [];
        const rows = (await db.prepare("SELECT key, departments, divisions, designations, priority, assignees, meta FROM bills").all()).results || [];
        const S = await loadSections(env, db, url.origin), ses = await firstSession(env, url.origin), auto = await autoMap(env, url.origin, S, ses);
        const have = new Set(rows.map((r) => r.key)), all = [...rows, ...[...auto.keys()].map((n) => ({ key: `${ses}/${n}`, only: true })).filter((r) => !have.has(r.key))]
          .map((r) => ({ ...r, eff: r.key.startsWith(ses + "/") ? effective(S, auto, r, r.key.split("/")[1]) : null }));
        const out = [];
        for (const s of subs) {
          const o = cleanOpts(obj(s.opts), !!s.username);
          const rec = { id: s.id, email: s.email, token: s.token, opts: o, last: obj(s.last) };
          if (s.username && (o.scope === "mine" || o.scope === "office")) {
            const u = await findUser(env, s.username);
            if (u) {
              const names = [u.name, (u.display || "").toLowerCase()].filter(Boolean);
              rec.bills = all.filter((r) => inScope(u, r, r.key, r.eff) && (o.scope === "mine"
                ? (r.eff ? r.eff.assignees : arr(r.assignees)).some((a) => names.includes(String(a).toLowerCase()))
                : arr(r.departments).length || arr(r.divisions).length || arr(r.designations).length || (r.priority && r.priority !== "notrelevant"))).map((r) => r.key);
            } else rec.bills = [];
          }
          out.push(rec);
        }
        return json({ subs: out });
      }
      // Media availability recordings waiting to be analyzed (an admin pasted the link)
      if (route === "cron/media-queue" && method === "GET") {
        const s = await db.prepare("SELECT v FROM settings WHERE k = 'media_queue'").first();
        return json({ queue: s ? arr(s.v) : [] });
      }
      if (route === "cron/media-done" && method === "POST") {
        const s = await db.prepare("SELECT v FROM settings WHERE k = 'media_queue'").first();
        const q = (s ? arr(s.v) : []).map((x) => (x.url === body.url ? { ...x, status: body.ok ? "done" : "failed", note: String(body.note || "").slice(0, 300) } : x));
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('media_queue', ?, 'job', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, at=excluded.at").bind(JSON.stringify(q.slice(-40)), new Date().toISOString()).run();
        return json({ ok: true });
      }
      if (route === "cron/activity" && method === "POST") {
        // For the Outlook sync, once it's connected: calendar meetings and emails with legislators and drafters, one line each.
        // { events: [{ at, by, src: "outlook-cal"|"outlook-mail", kind, what, title, legs, bills, ext }] }; ext (the Graph id) keeps repeats out.
        const ev = (Array.isArray(body.events) ? body.events : []).slice(0, 200).filter((e) => e && e.what && e.ext && ["outlook-cal", "outlook-mail", "auto"].includes(e.src));
        return json({ ok: true, added: await logActivity(db, ev) });
      }
      if (route === "cron/hive-tick" && method === "POST") {
        let fins = null; try { fins = await finsTick(env, db); } catch (e) { fins = { error: String(e.message || e) }; }
        const r = { ...(await hiveTick(env, db, url.origin)), fins };
        let outreach = 0; try { outreach = await outreachTick(env, db, url.origin); } catch (e) { outreach = String(e.message || e); }
        let birthdays = null; try { birthdays = await bdayTick(env, db, url.origin); } catch (e) { birthdays = { error: String(e.message || e) }; }
        return json({ ...r, outreach, birthdays });
      }
      if (route === "cron/send" && method === "POST") {
        const emails = (Array.isArray(body.emails) ? body.emails : []).slice(0, 100);
        const quiet = (Array.isArray(body.marks) ? body.marks : []).slice(0, 2000); // checked, nothing to send
        const subs = new Map(((await db.prepare("SELECT id, email, token, last FROM email_subs WHERE confirmed = 1").all()).results || []).map((s) => [s.id, s]));
        const msgs = [], marks = [];
        for (const e of emails) {
          const s = subs.get(e.id);
          if (!s || typeof e.subject !== "string" || typeof e.html !== "string") continue;
          const unsub = `${url.origin}/api/unsubscribe?t=${s.token}`;
          msgs.push({ to: s.email, subject: e.subject.slice(0, 200), html: e.html.replace(/\{\{UNSUB\}\}/g, unsub).replace(/\{\{MANAGE\}\}/g, `${url.origin}/#email-${s.token}`),
            text: String(e.text || "").replace(/\{\{UNSUB\}\}/g, unsub).replace(/\{\{MANAGE\}\}/g, `${url.origin}/#email-${s.token}`),
            headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
          marks.push([s, e.type, e.stamp]);
        }
        for (const q of quiet) { const s = subs.get(q.id); if (s && /^[a-z]{2,8}$/.test(q.type || "")) marks.push([s, q.type, q.stamp]); }
        if (msgs.length) await sendMail(env, db, msgs, "alerts");
        const stmts = [];
        for (const [s, type, stamp] of marks) {
          const last = obj(s.last); last[type] = String(stamp || new Date().toISOString()); s.last = JSON.stringify(last);
          stmts.push(db.prepare("UPDATE email_subs SET last = ? WHERE id = ?").bind(s.last, s.id));
        }
        if (stmts.length) await db.batch(stmts);
        return json({ sent: msgs.length });
      }
      return bad("Not found", 404);
    }

    // ---------------- email sign-up (guests too)
    if (route === "subscribe" && method === "POST") {
      // Signed in: alerts go to the email on the account (checked when the account was approved). Any typed address
      // is ignored, so nobody can tie someone else's address to their account.
      if (user) {
        const r = await accountSub(db, user, cleanOpts(body.opts, true));
        return r.error ? bad(r.error) : json({ ok: true, account: true, email: r.email, opts: r.opts });
      }
      // Guests, by email only. If the address belongs to an account, that link is kept in pending_user and applied
      // only when the confirmation link (sent to that address) is clicked. This route never changes a sign-up's account.
      const email = String(body.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return bad("That doesn't look like an email address.");
      const opts = cleanOpts(body.opts, false);
      const now = new Date();
      const cur = await db.prepare("SELECT * FROM email_subs WHERE email = ?").bind(email).first();
      if (cur && cur.confirm_sent_at && now - new Date(cur.confirm_sent_at) < 5 * 60e3) return json({ ok: true, wait: true });
      const acct = await db.prepare("SELECT username FROM users WHERE lower(email) = ? AND disabled = 0").bind(email).first().catch(() => null);
      const token = cur ? cur.token : rand(20);
      if (cur) {
        await db.prepare("UPDATE email_subs SET pending = ?, confirm_sent_at = ?, pending_user = ? WHERE id = ?")
          .bind(JSON.stringify(opts), now.toISOString(), acct ? acct.username : null, cur.id).run();
      } else {
        await db.prepare("INSERT INTO email_subs (id, email, token, confirmed, username, opts, pending, created_at, confirm_sent_at, last, pending_user) VALUES (?, ?, ?, 0, NULL, ?, ?, ?, ?, '{}', ?)")
          .bind(rand(8), email, token, JSON.stringify(opts), JSON.stringify(opts), now.toISOString(), now.toISOString(), acct ? acct.username : null).run();
      }
      const m = confirmEmail(url.origin, token, !!(cur && cur.confirmed));
      await sendMail(env, db, [{ to: email, ...m }], "subscribe-confirm");
      return json({ ok: true });
    }
    if (route === "sub") {
      const t = (method === "GET" ? url.searchParams.get("t") : body.t) || "";
      const s = /^[0-9a-f]{40}$/.test(t) ? await db.prepare("SELECT * FROM email_subs WHERE token = ?").bind(t).first() : null;
      if (!s) return bad("That email link has expired or was already used to unsubscribe.", 404);
      if (method === "GET") return json({ email: s.email, confirmed: !!s.confirmed, opts: cleanOpts(obj(s.opts), !!s.username), linked: !!s.username });
      if (body.action === "delete") { await db.prepare("DELETE FROM email_subs WHERE id = ?").bind(s.id).run(); return json({ ok: true, deleted: true }); }
      const opts = cleanOpts(body.opts, !!s.username);
      await db.prepare("UPDATE email_subs SET opts = ?, confirmed = 1, pending = NULL WHERE id = ?").bind(JSON.stringify(opts), s.id).run();
      return json({ ok: true, opts });
    }

    // ---------------- email updates for signed-in accounts: they go to the email on the account, which was checked when
    // the account was approved, so there's no confirmation email. Settings can change any time; "off" stops them all.
    //   GET /api/mysub  { email, on, opts }      POST /api/mysub { opts } | { off: true }
    if (route === "mysub") {
      if (!user) return bad("Sign in first.", 401);
      const email = await accountEmail(db, user);
      if (!EMAIL_RE.test(email)) return method === "GET" ? json({ email: "", on: false, opts: null }) : bad("Your account doesn't have an email yet. Add one under Your account → Your profile.");
      const cur = await db.prepare("SELECT * FROM email_subs WHERE username = ? OR email = ? ORDER BY (username = ?) DESC LIMIT 1").bind(user.name, email, user.name).first();
      if (method === "GET") return json({ email, on: !!(cur && cur.confirmed), opts: cur ? cleanOpts(obj(cur.opts), true) : null });
      if (body.off) { if (cur) await db.prepare("DELETE FROM email_subs WHERE id = ?").bind(cur.id).run(); return json({ ok: true, on: false }); }
      const r = await accountSub(db, user, cleanOpts(body.opts, true));
      return r.error ? bad(r.error) : json({ ok: true, on: true, email: r.email, opts: r.opts });
    }

    // ---------------- everything below needs a signed-in account
    if (route === "profile" && method === "POST") {
      // Your account → Your profile: the same details people give when they create an account, plus title and phone.
      if (!user) return bad("Sign in first.", 401);
      await ensureUsersTable(db);
      const clean = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
      const first = clean(body.first, 40), last = clean(body.last, 60), title = clean(body.title, 100), phone = cleanPhone(body.phone);
      const email = clean(body.email, 200).toLowerCase(), section = String(body.section || "");
      if (!first || !last) return bad("Add your first and last name.");
      if (email && !/^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/.test(email)) return bad("That email address doesn't look right.");
      if (section && section !== "other" && !DIV_RE.test(section)) return bad("Pick your section from the list.");
      // The leadership sections carry access to everything, and Aide-de-camp opens Apis, so only an admin can put someone in one.
      if (ADMIN_ONLY_SECTIONS.includes(section) && section !== (user.section || "") && user.role !== "admin") return bad("Only an admin can set that section. Ask an admin to change it on the Admin tab.");
      const t = new Date().toISOString();
      const ops = [db.prepare(`INSERT INTO profiles (username, first, last, email, section, title, phone, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET first=excluded.first, last=excluded.last, email=excluded.email, section=excluded.section, title=excluded.title, phone=excluded.phone, at=excluded.at`)
        .bind(user.name, first, last, email, section, title, phone, t)];
      if (user.source === "db") ops.push(db.prepare("UPDATE users SET name = ?, first = ?, last = ?, email = ?, section = ? WHERE username = ?").bind(`${first} ${last}`, first, last, email, section, user.name));
      if (section === AIDE_SECTION) ops.push(...onlyAideOps(db, user.name));
      await db.batch(ops);
      return json({ ok: true, display: `${first} ${last}`, email, section, first, last, title, phone, apis: section === AIDE_SECTION });
    }
    if (route === "profile/phone" && method === "POST") {
      // Just the phone number (Waggle asks interns for it), without touching the rest of the profile.
      if (!user) return bad("Sign in first.", 401);
      await ensureUsersTable(db);
      const phone = cleanPhone(body.phone);
      if (phone && phone.replace(/\D/g, "").length < 7) return bad("That phone number looks too short.");
      await setPhoneOp(db, user.name, phone).run();
      return json({ ok: true, phone });
    }
    if (route === "me" && method === "GET") {
      if (!user) return json({ user: null });
      await touchSeen(db, user);
      const pr = await db.prepare("SELECT v FROM prefs WHERE username = ?").bind(user.name).first();
      const fw = await db.prepare("SELECT v FROM settings WHERE k = 'wrap_on'").first();
      const tc = canTracker(user) ? await trackerCfg(db) : null;
      const S = await loadSections(env, db, url.origin);
      return json({ hivePanels: await hivePanelsFor(db, user), flags: { wrap: !!(fw && fw.v === "1") }, tracker: tc && tc.url ? { url: tc.url, name: tc.name } : null, user: user.name, display: user.display || "", email: user.email || "", first: user.first || "", last: user.last || "", title: user.title || "", phone: user.phone || "", role: user.role, perms: user.perms, source: user.source, section: user.section || "", names: await nameMap(env, db), staff: await staffList(env, db), sections: sectionsOut(S), aide: await aideContact(env, db), drafts: draftsReady(env) && !!(await msIdOf(db, user)), people: (await allPeople(env, db, toPeople(S))).all, prefs: pr ? obj(pr.v) : {} });
    }
    if (!user) return bad("Sign in required", 401);

    if (route === "state" && method === "GET") {
      const S = await loadSections(env, db, url.origin);
      return json({ me: user.name, role: user.role, perms: user.perms, names: await nameMap(env, db), sections: sectionsOut(S), aide: await aideContact(env, db), people: (await allPeople(env, db, toPeople(S))).all, ...(await readState(db, user, await scopeEff(env, db, url.origin, user))) });
    }
    if (route === "outreach") {
      // Everything on the Outreach tab, for admins and accounts with "Can use Outreach". An older account can have only the
      // between-sessions part (wish list, rumored bills, study items). Everyone else with outreachView sees what was done on
      // each bill, on the bill's page, and with testimony can build testimony there; they can't change anything else.
      const canOut = user.role === "admin" || !!user.perms.outreach, canInt = canOut || !!user.perms.interim;
      const canView = canOut || !!user.perms.outreachView, canTest = canOut || !!user.perms.testimony;
      if (!canInt && !canView && !canTest) return bad("Ask an admin to turn on Outreach for your account.", 403);
      const allowed = (k) => (k === "testimony" ? canTest : INTERIM_KINDS.includes(k) ? canInt : k === "review" ? canOut || canInt : canOut);
      const onBill = (x) => !!x.bill || (x.bills || []).length > 0;
      const visible = async () => (await listOutreach(db)).filter((x) => allowed(x.kind) || (canView && !["todo", ...INTERIM_KINDS].includes(x.kind) && onBill(x)));
      if (method === "GET") return json({ items: await visible() });
      await ensureOutreach(db);
      const t = new Date().toISOString();
      const id0 = String(body.id || "");
      const who0 = user.display || user.name;
      if (body.action === "delete") {
        const cur = await db.prepare("SELECT by, kind, data FROM outreach WHERE id = ?").bind(id0).first();
        if (!cur) return bad("Already deleted.", 404);
        if (!allowed(cur.kind)) return bad("Your account can't change that.", 403);
        if (user.role !== "admin" && cur.by !== user.name) return bad("Only the person who added it, or an admin, can delete it.", 403);
        await db.prepare("DELETE FROM outreach WHERE id = ?").bind(id0).run();
        const LBL = { meet: "a meeting", ask: "an ask", amend: "an amendment request", interim: "an interim study item", wish: "a wish list idea", rumor: "a rumored bill", review: "a draft review", testimony: "testimony", other: "an entry", todo: "a to-do" };
        await logActivity(db, [{ by: who0, kind: cur.kind, item: id0, what: `Deleted ${LBL[cur.kind] || "an item"}`, title: "" }]);
        return json({ ok: true, items: await visible() });
      }
      // A to-do that was checked off: take its line back out of the activity log (or put it back).
      if (body.action === "todo-log") {
        const cur = /^[0-9a-f]{16}$/.test(id0) ? await db.prepare("SELECT kind, data FROM outreach WHERE id = ?").bind(id0).first() : null;
        if (!cur || !allowed(cur.kind)) return bad("That to-do is gone.", 404);
        const d = obj(cur.data);
        if (cur.kind === "todo") await db.prepare("UPDATE outreach SET data = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ ...d, nolog: !body.on }), t, id0).run();
        await ensureActivity(db);
        await db.prepare("DELETE FROM activity WHERE item = ? AND what LIKE 'Finished%'").bind(id0).run();
        if (body.on) await logActivity(db, itemActivity(cur.kind, { ...d, done: false, dueDone: false }, { ...d, nolog: false }, who0, id0).filter((x) => /^Finished/.test(x.what)));
        return json({ ok: true, items: await visible() });
      }
      // Something logged under a title of its own, once the bill is out: tie every entry under that title to the bill.
      if (body.action === "link") {
        const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => /^[0-9a-f]{16}$/.test(x)).slice(0, 200), bill = String(body.bill || "");
        if (!ids.length || !KEY_RE.test(bill)) return bad("Pick the bill.");
        const file = /\/F-/.test(bill), lines = []; let n = 0;
        for (const id of ids) {
          const cur = await db.prepare("SELECT kind, data FROM outreach WHERE id = ?").bind(id).first();
          if (!cur || !allowed(cur.kind)) continue;
          const d = obj(cur.data);
          if (["meet", "other"].includes(cur.kind)) d.bills = [...new Set([...(d.bills || []), bill])]; else d.bill = bill;
          if (["wish", "rumor"].includes(cur.kind)) d.status = file ? "filed" : "numbered";
          if (cur.kind === "review") addLog(d, who0, "Linked to a bill");
          await db.prepare("UPDATE outreach SET data = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(d), user.name, t, id).run();
          if (!n++) lines.push({ by: who0, kind: cur.kind, item: id, title: String(body.title || "").slice(0, 200), what: "Linked to a bill", bills: [bill] });
        }
        await logActivity(db, lines);
        return json({ ok: true, linked: n, items: await visible() });
      }
      // An email from Outreach: { to, cc, subject, body, bill, files: [ids], pdf }. how "eml": a file that opens in Outlook as a
      // draft with everything attached. how "draft": saved straight into the person's own Outlook Drafts (once IT has set that up).
      if (body.action === "email") {
        if (!canOut && !canInt) return bad("Ask an admin to turn on Outreach for your account.", 403);
        const m = { to: String(body.to || ""), cc: String(body.cc || ""), subject: String(body.subject || "").slice(0, 300), body: String(body.body || "").slice(0, 40000), attachments: [] }, missed = [];
        const key = String(body.bill || "");
        if (body.pdf && KEY_RE.test(key) && !/\/F-/.test(key)) {
          const [ses, num] = key.split("/"), cp = await currentPdf(env, url.origin, ses, num);
          const got = cp.pdf ? (await billPdfs([{ id: "x", session: ses, num, version: cp.version, meta: JSON.stringify({ pdf: cp.pdf }) }])).x : null;
          if (got) m.attachments.push(got); else missed.push("the bill’s PDF");
        }
        const ids = (Array.isArray(body.files) ? body.files : []).map(String).filter((x) => /^[0-9a-f]{24}$/.test(x)).slice(0, 10);
        for (const id of ids) { const f = await fileMeta(db, id); if (f) m.attachments.push({ filename: f.name, content: await fileBase64(db, id), type: f.type }); else missed.push("a file that was removed"); }
        if (body.how === "files") return json({ ok: true, files: m.attachments, missed });
        if (body.how === "draft") {
          if (!draftsReady(env)) return bad("Saving to Outlook Drafts isn't set up yet.", 503);
          const oid = await msIdOf(db, user);
          if (!oid) return bad("Sign in with your office Microsoft account to save to your Outlook Drafts.", 403);
          const d = await outlookDraft(env, oid, m);
          return json({ ok: true, link: d.link, missed: [...missed, ...d.missed], attached: d.attached });
        }
        return json({ ok: true, eml: draftEml(m), missed, attached: m.attachments.map((x) => x.filename) });
      }
      if (String(body.action || "").startsWith("review-")) {
        if (!allowed("review")) return bad("Your account can't change that.", 403);
        // Draft review steps: send to divisions, remind, record an answer or a reply, mark it sent back, start the next version.
        await ensureReview(db);
        const row = /^[0-9a-f]{16}$/.test(id0) ? await db.prepare("SELECT id, kind, data FROM outreach WHERE id = ?").bind(id0).first() : null;
        if (!row || row.kind !== "review") return bad("That draft review is gone.", 404);
        const d = obj(row.data), who = user.display || user.name, a = body.action;
        const logN = (Array.isArray(d.log) ? d.log : []).length;
        const divs = (Array.isArray(body.divisions) ? body.divisions : []).map(String).filter((x) => DIV_RE.test(x));
        let info = {};
        if (a === "review-send") {
          if (!(d.divisions || []).length) return bad("Pick the divisions first (Edit).");
          info = await sendRequests(env, db, url.origin, row.id, d, who, divs);
          if (!info.sent && !info.outbox && !info.none.length) return bad("Every division on this review has already been asked.");
        } else if (a === "review-remind") {
          info = { reminded: await sendReviewReminders(env, db, url.origin, d, who, divs.length ? divs : null) };
        } else if (a === "review-answer") {
          // A division answered some other way (a call, a reply email, the hallway): the POC records it.
          const v = divs[0]; const st = ["none", "comments", "waiting"].includes(body.status) ? body.status : "";
          if (!v || !st || !(d.divisions || []).includes(v)) return bad("Pick the division and the answer.");
          const prev = (d.reqs || {})[v] || {}; const vn = (await unitNamer(env, db, url.origin)).name(v);
          d.reqs = { ...(d.reqs || {}), [v]: { ...prev, status: st, comments: String(body.comments || "").trim().slice(0, 6000), lang: String(body.lang || "").trim().slice(0, 6000), by: String(body.by || who).slice(0, 80), at: new Date().toISOString(), sent: prev.sent || "" } };
          addLog(d, who, st === "waiting" ? `Reopened ${vn}` : `Recorded ${vn}: ${st === "none" ? "no concerns" : "comments"}${body.by ? " (from " + String(body.by).slice(0, 80) + ")" : ""}`);
        } else if (a === "review-sent") {
          const summary = String(body.summary || "").trim().slice(0, 20000);
          const to = String(body.to || "").trim().slice(0, 600);
          d.sent = { at: new Date().toISOString(), by: who, to, summary, via: ["outlook", "web", "copy", "graph"].includes(body.via) ? body.via : "outlook" };
          addLog(d, who, `Sent the office's feedback back${to ? " to " + to : ""}`);
        } else if (a === "review-unsend") {
          delete d.sent; addLog(d, who, "Marked not sent back yet");
        } else if (a === "review-log") {
          const text = String(body.text || "").trim();
          if (!text) return bad("Write what happened.");
          addLog(d, who, text);
        } else if (a === "review-close") {
          d.closed = !!body.closed; addLog(d, who, d.closed ? "Closed" : "Reopened");
        } else if (a === "review-next") {
          // A new version came in: close this round and start the next one with the same people and divisions.
          const t = new Date().toISOString();
          const nd = { bill: d.bill || "", label: d.label || "", title: d.title || "", version: String(body.version || "").trim().slice(0, 60), from: d.from || "", fromRole: d.fromRole || "drafter",
            fromEmail: d.fromEmail || "", legs: d.legs || [], received: /^\d{4}-\d{2}-\d{2}$/.test(body.received || "") ? body.received : t.slice(0, 10),
            link: /^https:\/\/[^\s"<>]{4,600}$/.test(String(body.link || "")) ? String(body.link) : "", owner: d.owner || "", divisions: d.divisions || [], due: "", backBy: "", notes: "", closed: false, prev: row.id, log: [] };
          addLog(nd, who, `New version received${nd.version ? " (" + nd.version + ")" : ""}${nd.from ? " from " + nd.from : ""}`);
          d.closed = true; addLog(d, who, `New version received${nd.version ? " (" + nd.version + ")" : ""}; this round is closed`);
          const nid = frand(8);
          await db.prepare("INSERT INTO outreach (id, kind, data, by, created_at, updated_by, updated_at) VALUES (?, 'review', ?, ?, ?, ?, ?)").bind(nid, JSON.stringify(nd), user.name, t, user.name, t).run();
          info = { next: nid };
        } else return bad("Unknown step.");
        await db.prepare("UPDATE outreach SET data = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(d), user.name, new Date().toISOString(), row.id).run();
        // Every step the draft's own trail recorded also goes in the office's activity log.
        const bills0 = d.bill ? [d.bill] : [], title0 = [d.label, d.title].filter(Boolean).join(" ");
        await logActivity(db, (d.log || []).slice(logN).map((x) => ({ by: x.by || who, kind: "review", item: row.id, title: title0, what: x.what, legs: d.legs || [], bills: bills0 })));
        return json({ ok: true, info, items: await visible() });
      }
      if (body.action === "bulk") {
        // Importing a spreadsheet (the wish list): up to 300 new items in one go.
        if (body.kind !== "wish") return bad("Only wish list items can be imported.");
        if (!canInt) return bad("Ask an admin to turn on Outreach for your account.", 403);
        const list = (Array.isArray(body.items) ? body.items : []).slice(0, 300).map((x) => cleanItem("wish", x)).filter((d) => d.summary);
        if (!list.length) return bad("Nothing to import: every row needs a summary.");
        await db.batch(list.map((d) => db.prepare("INSERT INTO outreach (id, kind, data, by, created_at, updated_by, updated_at) VALUES (?, 'wish', ?, ?, ?, ?, ?)").bind(frand(8), JSON.stringify(d), user.name, t, user.name, t)));
        await logActivity(db, [{ by: who0, kind: "wish", what: `Imported ${list.length} wish list idea${list.length === 1 ? "" : "s"} from a spreadsheet` }]);
        return json({ ok: true, added: list.length, items: await visible() });
      }
      const kind = String(body.kind || "");
      if (!OUT_KINDS[kind]) return bad("Unknown kind.");
      if (!allowed(kind)) return bad("Ask an admin to turn on Outreach for your account.", 403);
      const d = cleanItem(kind, body.item || {});
      if (kind === "meet" && !d.legs.length && !d.others) return bad("Add who you met with.");
      if (kind === "ask" && (!d.leg || !d.ask)) return bad("Pick the legislator and write the ask.");
      if (kind === "testimony" && !d.bill) return bad("Pick the bill.");
      if (kind === "amend" && ((!d.bill && !d.subj) || !d.change)) return bad("Pick the bill (or give it a title) and describe the change.");
      if (kind === "other" && !d.what) return bad("Write what happened.");
      if (kind === "todo" && !d.text) return bad("Write what needs doing.");
      if (kind === "interim" && (!d.com || !d.topic)) return bad("Pick the interim committee and the topic.");
      if (kind === "wish" && !d.summary) return bad("Write a short summary of the idea.");
      if (kind === "rumor" && !d.summary) return bad("Write what the bill would do, in a line.");
      if (kind === "review" && !d.bill && !d.title) return bad("Pick the bill or bill file, or name the draft.");
      const cur = /^[0-9a-f]{16}$/.test(id0) ? await db.prepare("SELECT id, kind, data FROM outreach WHERE id = ?").bind(id0).first() : null;
      if (cur && cur.kind !== kind) return bad("That item is a different kind.");
      if (kind === "todo") { const was = cur ? obj(cur.data) : {}; d.doneAt = d.done ? (was.done && was.doneAt) || t : ""; d.doneBy = d.done ? (was.done && was.doneBy) || who0 : ""; d.nolog = !!was.nolog && d.done; }
      if (kind === "review") {
        if (cur) keepServer(d, obj(cur.data));
        else { if (!d.received) d.received = t.slice(0, 10); addLog(d, user.display || user.name, `Draft received${d.version ? " (" + d.version + ")" : ""}${d.from ? " from " + d.from : ""}`); }
      }
      const newId = cur ? cur.id : frand(8);
      if (cur) await db.prepare("UPDATE outreach SET data = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(d), user.name, t, cur.id).run();
      else await db.prepare("INSERT INTO outreach (id, kind, data, by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(newId, kind, JSON.stringify(d), user.name, t, user.name, t).run();
      // The activity log writes itself: one line for a new item, or for what changed (status, follow-up, bill, POC).
      const lines = itemActivity(kind, cur ? obj(cur.data) : null, d, who0, newId);
      if (kind === "review" && !cur && d.wish) lines.forEach((x) => { x.what = "Sent a wish list idea’s language to Draft review"; });
      if (kind === "review" && !cur && d.rumor) lines.forEach((x) => { x.what = "Sent a rumored bill to Draft review"; });
      await logActivity(db, lines);
      return json({ ok: true, id: newId, items: await visible() });
    }
    if (route === "tracker") {
      if (method === "GET") {
        if (!canTracker(user)) return bad("Ask an admin for access to the bill tracker.", 403);
        const cfg = await trackerCfg(db);
        return json({ cfg: user.role === "admin" ? cfg : { url: cfg.url, name: cfg.name, sheet: cfg.sheet }, sync: await trackerSync(db) });
      }
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      const url0 = String(body.url || "").trim();
      if (url0 && !/^https:\/\/([a-z0-9-]+\.)*(sharepoint\.com|onedrive\.live\.com|1drv\.ms|office\.com)\//i.test(url0)) return bad("Paste the Share link to the Excel workbook (a sharepoint.com or OneDrive link).");
      const v = { url: url0.slice(0, 600), name: String(body.name || TRACKER_DEFAULT.name).trim().slice(0, 80) || TRACKER_DEFAULT.name,
        sheet: String(body.sheet || TRACKER_DEFAULT.sheet).replace(/[\\/?*\[\]:]/g, "").trim().slice(0, 31) || TRACKER_DEFAULT.sheet,
        scope: body.scope === "all" ? "all" : "office", session: /^\d{4}[A-Z0-9]{2,4}$/.test(String(body.session || "")) ? body.session : "" };
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('tracker', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(v), user.name, new Date().toISOString()).run();
      return json({ ok: true });
    }
    if (route === "bill" && method === "POST") {
      const S = await loadSections(env, db, url.origin);
      const r = await setBill(db, user, body, (await allPeople(env, db, toPeople(S))).all, S, await scopeEff(env, db, url.origin, user));
      return json({ ok: true, ...r });
    }
    // ---------------- Admin → Import bill tracker: the office's Excel tracker into the office fields, with undo
    if (route === "bills/import" && method === "POST") {
      if (user.role !== "admin") return bad("Only an admin can import the bill tracker.", 403);
      const COLS = ["departments", "divisions", "designations", "priority", "note", "assignees", "meta", "position", "ag_action", "cpos", "notes"];
      const t = new Date().toISOString();
      if (body.undo) {
        const s = await db.prepare("SELECT v FROM settings WHERE k = 'import_undo'").first();
        const u = obj(s && s.v);
        if (!Array.isArray(u.prev) || !u.prev.length) return bad("There's no import to undo.");
        const stmts = [];
        for (const p of u.prev) {
          if (!KEY_RE.test(p.key || "")) continue;
          if (!p.row) stmts.push(db.prepare("DELETE FROM bills WHERE key = ?").bind(p.key));
          else stmts.push(db.prepare(`INSERT INTO bills (key, ${COLS.join(", ")}) VALUES (?, ${COLS.map(() => "?").join(", ")}) ON CONFLICT(key) DO UPDATE SET ${COLS.map((c) => `${c}=excluded.${c}`).join(", ")}`).bind(p.key, ...COLS.map((c) => p.row[c] ?? null)));
          stmts.push(db.prepare("INSERT INTO log (at, by, key, what) VALUES (?, ?, ?, ?)").bind(t, user.name, p.key, "import undone"));
        }
        stmts.push(db.prepare("DELETE FROM settings WHERE k = 'import_undo'"));
        for (let i = 0; i < stmts.length; i += 80) await db.batch(stmts.slice(i, i + 80));
        return json({ ok: true, undone: u.prev.length, file: u.file || "" });
      }
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 3000).filter((r) => r && KEY_RE.test(String(r.key || "")) && r.patch && typeof r.patch === "object");
      if (!rows.length) return bad("Nothing to import.");
      const S = await loadSections(env, db, url.origin);
      const people = (await allPeople(env, db, toPeople(S))).all;
      const prev = [], results = { changed: 0, same: 0, errors: [] };
      for (const r of rows) {
        const cur = await db.prepare(`SELECT key, ${COLS.join(", ")} FROM bills WHERE key = ?`).bind(r.key).first();
        const allowed = ["position", "departments", "divisions", "cpos", "assignees", "note", "agAction", "priority"];
        const patch = Object.fromEntries(Object.entries(r.patch).filter(([k]) => allowed.includes(k)));
        try {
          const out = await setBill(db, user, { key: r.key, ...patch }, people, S);
          if (out.changed === false) results.same++; else { results.changed++; prev.push({ key: r.key, row: cur || null }); }
        } catch (e) { results.errors.push(`${r.key}: ${String(e.message || e).slice(0, 120)}`); }
      }
      if (prev.length) await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('import_undo', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at")
        .bind(JSON.stringify({ at: t, by: user.name, file: String(body.file || "").slice(0, 120), prev }), user.name, t).run();
      if (body.mapping && typeof body.mapping === "object") await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('import_map', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at")
        .bind(JSON.stringify(body.mapping).slice(0, 20000), user.name, t).run();
      await db.prepare("INSERT INTO log (at, by, key, what) VALUES (?, ?, ?, ?)").bind(t, user.name, "import", `imported ${results.changed} bills from ${String(body.file || "a spreadsheet").slice(0, 80)}`).run();
      return json({ ok: true, ...results, errors: results.errors.slice(0, 40) });
    }
    if (route === "bills/import" && method === "GET") {
      if (user.role !== "admin") return bad("Admins only.", 403);
      const u = obj(((await db.prepare("SELECT v FROM settings WHERE k = 'import_undo'").first()) || {}).v);
      const m = obj(((await db.prepare("SELECT v FROM settings WHERE k = 'import_map'").first()) || {}).v);
      return json({ undo: u.prev ? { at: u.at, by: u.by, file: u.file, n: u.prev.length } : null, mapping: m });
    }
    // ---------------- session wrap-up: implementation tracker and personal season stats
    if (route === "impl") {
      await db.prepare(`CREATE TABLE IF NOT EXISTS impl (id TEXT PRIMARY KEY, key TEXT, item TEXT, division TEXT, due TEXT, status TEXT, notes TEXT,
        by TEXT, at TEXT, r30 INTEGER DEFAULT 0, r7 INTEGER DEFAULT 0)`).run();
      try { await db.prepare("ALTER TABLE impl ADD COLUMN src TEXT").run(); } catch { /* already there */ } // "hive" for items made from Hive answers
      if (method === "GET") {
        const ses = String(url.searchParams.get("session") || "");
        const rows = (await db.prepare("SELECT * FROM impl WHERE key LIKE ? ORDER BY due").bind(ses + "/%").all()).results || [];
        return json({ items: rows });
      }
      if (!canEdit(user, "agAction")) return bad("Your account can't change the implementation tracker.", 403);
      const t = new Date().toISOString();
      if (body.action === "delete") { await db.prepare("DELETE FROM impl WHERE id = ?").bind(String(body.id || "")).run(); return json({ ok: true }); }
      const items = (Array.isArray(body.items) ? body.items : [body]).slice(0, 50);
      const stmts = [];
      for (const it of items) {
        const key = String(it.key || "");
        if (!KEY_RE.test(key) || !String(it.item || "").trim()) continue;
        const id = /^[0-9a-f]{16}$/.test(String(it.id || "")) ? it.id : frand(8);
        const due = /^\d{4}-\d{2}-\d{2}$/.test(String(it.due || "")) ? it.due : null;
        const cur = await db.prepare("SELECT due FROM impl WHERE id = ?").bind(id).first();
        const reset = cur && cur.due !== due; // a new due date gets fresh reminders
        stmts.push(db.prepare(`INSERT INTO impl (id, key, item, division, due, status, notes, by, at, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET item=excluded.item, division=excluded.division, due=excluded.due, status=excluded.status, notes=excluded.notes, by=excluded.by, at=excluded.at${reset ? ", r30=0, r7=0" : ""}`)
          .bind(id, key, String(it.item).trim().slice(0, 500), DIV_RE.test(String(it.division || "")) ? it.division : null, due,
            ["todo", "doing", "done"].includes(it.status) ? it.status : "todo", String(it.notes || "").slice(0, 1000), user.name, t, it.src === "hive" ? "hive" : null));
      }
      if (stmts.length) await db.batch(stmts);
      return json({ ok: true, saved: stmts.length });
    }
    if (route === "mystats" && method === "GET") {
      const rows = (await db.prepare("SELECT key, what, at FROM log WHERE by = ? AND key <> '*'").bind(user.name).all()).results || [];
      const pr = await db.prepare("SELECT v FROM prefs WHERE username = ?").bind(user.name).first();
      return json({ log: rows.map((r) => [r.key, r.what.split(":")[0], r.at.slice(0, 10)]), prefs: pr ? obj(pr.v) : {} });
    }
    if (route === "media/queue") {
      if (method === "GET") { const s = await db.prepare("SELECT v FROM settings WHERE k = 'media_queue'").first(); return json({ queue: s ? arr(s.v) : [] }); }
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      const u = String(body.url || "").trim();
      if (!/^https:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.watch)\//.test(u)) return bad("Paste a Facebook video link (facebook.com/… or fb.watch/…).");
      const s = await db.prepare("SELECT v FROM settings WHERE k = 'media_queue'").first();
      const q = s ? arr(s.v) : [];
      if (!q.some((x) => x.url === u)) q.push({ url: u, label: String(body.label || "").slice(0, 80), by: user.name, at: new Date().toISOString(), status: "waiting" });
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('media_queue', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(q.slice(-40)), user.name, new Date().toISOString()).run();
      return json({ ok: true, queue: q });
    }
    if (route === "watching" && method === "POST") {
      const keys = [...new Set((Array.isArray(body.keys) ? body.keys : []).map(String))];
      if (!keys.length || keys.length > 10 || !keys.every((k) => KEY_RE.test(k))) return bad("bad key");
      const now = new Date().toISOString();
      await db.batch(keys.map((k) => body.on
        ? db.prepare("INSERT INTO watching (username, key, at) VALUES (?, ?, ?) ON CONFLICT(username, key) DO NOTHING").bind(user.name, k, now)
        : db.prepare("DELETE FROM watching WHERE username = ? AND key = ?").bind(user.name, k)));
      return json({ ok: true });
    }
    if (route === "log" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      if (!KEY_RE.test(key)) return bad("bad key");
      const row = await db.prepare("SELECT * FROM bills WHERE key = ?").bind(key).first();
      if (!inScope(user, row, key, await (await scopeEff(env, db, url.origin, user))(row, key))) return json({ log: [] });
      let rows = (await db.prepare("SELECT at, by, what FROM log WHERE key = ? ORDER BY id DESC LIMIT 50").bind(key).all()).results || [];
      if (user.role !== "admin" && !user.perms.seePriority) rows = rows.filter((r) => !/^(priority|flag):/.test(r.what));
      if (user.role !== "admin" && !user.perms.seeNotes) rows = rows.filter((r) => !/^note:/.test(r.what));
      return json({ log: rows });
    }
    if (route === "prefs" && method === "POST") {
      const cols = (Array.isArray(body.cols) ? body.cols : []).filter((c) => typeof c === "string" && /^[a-zA-Z0-9]{1,20}$/.test(c)).slice(0, 40);
      const hidden = (Array.isArray(body.hidden) ? body.hidden : []).filter((c) => typeof c === "string" && /^[a-zA-Z0-9]{1,20}$/.test(c)).slice(0, 40);
      const pr = await db.prepare("SELECT v FROM prefs WHERE username = ?").bind(user.name).first();
      const cur = pr ? obj(pr.v) : {};
      const next = { ...cur };
      if (Array.isArray(body.cols)) { next.cols = cols; next.hidden = hidden; next.v = Number.isInteger(body.v) ? body.v : 1; }
      if ("tourDone" in body) next.tourDone = !!body.tourDone;
      if ("guideSeen" in body) next.guideSeen = !!body.guideSeen; // the intern guide pop-up, shown once after an intern's account is approved
      if (Array.isArray(body.learnSeen)) next.learnSeen = [...new Set(body.learnSeen.filter((k) => typeof k === "string" && /^[a-z0-9:/._-]{1,120}$/i.test(k)))].slice(0, 60); // Learn tiles opened
      if ("fav" in body) next.fav = String(body.fav || "").slice(0, 40);
      if ("billView" in body) { const v = String(body.billView || ""); if (/^[a-z]{2,12}$/.test(v)) next.billView = v; else delete next.billView; } // Bills page default view (gear menu)
      if ("session" in body) { const v = String(body.session || ""); if (/^\d{4}[A-Z0-9]{2,4}$/.test(v)) next.session = v; else delete next.session; }
      if (body.pred && typeof body.pred === "object" && KEY_RE.test(String(body.pred.key || ""))) {
        next.pred = { ...(next.pred || {}) };
        if (["pass", "fail"].includes(body.pred.v)) next.pred[body.pred.key] = body.pred.v; else delete next.pred[body.pred.key];
      }
      await db.prepare("INSERT INTO prefs (username, v) VALUES (?, ?) ON CONFLICT(username) DO UPDATE SET v=excluded.v").bind(user.name, JSON.stringify(next)).run();
      return json({ ok: true });
    }
    if (route === "password" && method === "POST") {
      if (user.source !== "db") return bad("Your password is set in Cloudflare (DOCKET_USERS). Make a new line with make_password.py to change it.");
      const u = await findUser(env, user.name);
      if (!(await checkPassword(u, String(body.old || "")))) return bad("Your current password isn't right.");
      const pw = String(body.new || "");
      if (pw.length < 10) return bad("Use at least 10 characters.");
      await db.prepare("UPDATE users SET pass = ?, ver = ver + 1 WHERE username = ?").bind(await hashPassword(pw), user.name).run();
      return json({ ok: true, signedOut: true });
    }

    // ---------------- Admin → Email: the "Send emails" master switch, allowed domains and the recipient limit.
    //   GET /api/email      POST /api/email { on?, domains?, max? }   (admins; every change is logged)
    if (route === "email") {
      if (user.role !== "admin") return bad("Admins only.", 403);
      await ensureHive(db);
      const cur = await emailCfg(db);
      if (method === "GET") return json({ ...cur, mailReady: mailReady(env), mailVia: mailVia(env), log: ((await db.prepare("SELECT at, by, what FROM hive_log WHERE card_id = '_email' ORDER BY id DESC LIMIT 20").all()).results || []) });
      const next = { on: body.on === undefined ? cur.on : body.on === true, domains: body.domains === undefined ? cur.domains : cleanDomains(body.domains), max: body.max === undefined ? cur.max : Math.max(1, Math.min(100, Math.round(+body.max || EMAIL_DEFAULT.max))) };
      if (!next.domains.length) return bad("Add at least one allowed domain (for example agutah.gov). With none, no email could go to anyone.");
      const t = new Date().toISOString();
      const changes = [next.on !== cur.on ? `turned email sending ${next.on ? "ON" : "OFF"}` : "", next.domains.join(",") !== cur.domains.join(",") ? `allowed domains: ${next.domains.join(", ")}` : "", next.max !== cur.max ? `recipient limit per email: ${next.max}` : ""].filter(Boolean);
      await db.batch([db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('email_cfg', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(next), user.name, t),
        ...(changes.length ? [logFn(db, "_email", user.name, changes.join("; "))] : [])]);
      return json({ ok: true, ...(await emailCfg(db)) });
    }

    // ---------------- Hive (accounts the admin has given access)
    if (route.startsWith("hive/")) {
      const panels = await hivePanelsFor(db, user);
      // The Bills page's fiscal note column: everyone signed in except interns the admin hasn't given that panel.
      const level = hiveLevel(panels);
      if (route === "hive/summary" && method === "GET") {
        if (panels !== "all" && !(panels.includes("billcol") || panels.includes("finance") || !INTERN_SECTIONS.includes(user.section))) return json({ bills: {} });
        await ensureHive(db);
        // Signed-in accounts without Hive access see the column at the "limited" level: status only.
        return json(await fnSummary(env, db, url.origin, String(url.searchParams.get("session") || ""), level === "none" ? "limited" : level));
      }
      if (level === "none") return bad("Your account can't use the Hive. Ask an admin.", 403);
      // Without full access: look at what's turned on, never route, remind or change settings. Finance can also
      // mark answers reviewed and entered in FiNS, and download the answered fiscal notes.
      const limited = level !== "full";
      const ask = `${method} ${route}`;
      const lookOk = ask === "GET hive/state" || (ask === "GET hive/log" && (panels.includes("log") || level === "finance")) || (ask === "POST hive/responses" && (panels.includes("status") || level === "finance"));
      const finOk = level === "finance" && (ask === "POST hive/finreview" || ask === "POST hive/finsdone");
      if (limited && !lookOk && !finOk) return bad(level === "finance" ? "Finance can review answers, mark them entered in FiNS and download them, but can't route bills, send reminders or change settings." : "Interns can look at the parts of the Hive an admin turned on, but can't change anything.", 403);
      await ensureHive(db);
      const t = new Date().toISOString();
      const touch = () => db.prepare("INSERT INTO hive_activity (username, at) VALUES (?, ?) ON CONFLICT(username) DO UPDATE SET at=excluded.at").bind(user.name, t);
      // session/bill/version. Resolutions have three digits (HJR001), bills four (HB0001).
      const ID_RE = /^\d{4}[A-Z0-9]{2,4}\/[A-Z]{2,4}\d{3,4}\/[A-Za-z0-9 .\-]{1,40}$/;
      // The assessment, title and PDF for a card, worked out here from the site's own data (the browser sends only the id).
      const cardFacts = async (id) => {
        const [session, num, version] = id.split("/");
        const [cr, wr, opts] = await Promise.all([codeRoutes(db), wordRoutes(db), hiveOpts(db)]);
        // Suggestions (from the routing table, or failing that the bill's subject) only name the listed sections.
        const listed = await listedUnits(env, db, url.origin, [...cr.rows, ...wr.rows]), units = await routeUnits(env, db, url.origin);
        return { session, num, version, units, ...(await assessCard(env, url.origin, { session, num, version, rows: cr.rows, words: wr.rows, textWords: (Array.isArray(body.words) ? body.words : []).slice(0, 40).map(String), known: listed, units: listed, summaries: opts.summaries })) };
      };
      if (route === "hive/state" && method === "GET") {
        const session = String(url.searchParams.get("session") || "");
        const see = (p) => level === "full" || panels.includes(p);
        const needCards = level !== "limited" || ["inbox", "status", "accuracy", "log"].some(see);
        const needReqs = level !== "limited" || ["inbox", "status", "accuracy"].some(see);
        const cards = needCards ? (await db.prepare("SELECT * FROM hive_cards WHERE session = ?").bind(session).all()).results || [] : [];
        const reqs = cards.length && needReqs ? ((await db.prepare("SELECT r.* FROM hive_requests r JOIN hive_cards c ON c.id = r.card_id WHERE c.session = ?").bind(session).all()).results || []) : [];
        const allReqs = see("board") ? (await db.prepare("SELECT division, status, sent_at, answered_at FROM hive_requests WHERE sent_at IS NOT NULL").all()).results || [] : [];
        await touch().run();
        const out = {
          sections: sectionsOut(await loadSections(env, db, url.origin)),
          cards: cards.map((c) => hiveCardOut(c, level, panels)),
          requests: reqs.map((r) => hiveReqOut(r, level)),
          stats: allReqs, contacts: {}, sectionEmails: {},
          mailReady: mailReady(env), mailVia: mailVia(env), finsConnected: finsReady(env), me: user.name, customDivs: await customUnits(db, await siteConfig(env, url.origin)), hidden: [...await hiddenUnits(db)], listed: [...await keptUnits(db)], opts: await hiveOpts(db), codeRoutes: see("inbox") ? await codeRoutes(db) : { rows: [] }, wordRoutes: see("inbox") ? await wordRoutes(db) : { rows: [] },
          panels, level, maxAuto: MAX_AUTO_REMINDERS,
        };
        // Division contact lists and section emails: full Hive access only.
        if (level === "full") {
          const crow = (await db.prepare("SELECT division, emails FROM hive_contacts").all()).results || [];
          const users = (await db.prepare("SELECT email, section FROM users WHERE disabled = 0 AND email <> '' AND section <> ''").all()).results || [];
          out.contacts = Object.fromEntries(crow.map((r) => [r.division, contactSet(r.emails)]));
          out.sectionEmails = users.reduce((m, u) => { (m[hiveUnit(u.section)] = m[hiveUnit(u.section)] || []).push(u.email); return m; }, {});
          out.email = await emailCfg(db);
        }
        if (level === "full" || level === "finance" || panels.includes("status")) {
          const wb = await db.prepare("SELECT v, by, at FROM settings WHERE k = 'hive_workbook'").first();
          const sy = await db.prepare("SELECT v FROM settings WHERE k = 'hive_workbook_sync'").first();
          const w = obj(wb && wb.v);
          out.workbook = level === "full" ? { ...w, by: wb ? wb.by : "", at: wb ? wb.at : "", sync: sy ? obj(sy.v) : null } : { url: w.url || "" };
        }
        return json(out);
      }
      if (route === "hive/ping" && method === "POST") { await touch().run(); return json({ ok: true }); }
      if (route === "hive/route" && method === "POST") {
        const id = String(body.id || "");
        if (!ID_RE.test(id)) return bad("Bad card");
        const raw = Array.isArray(body.divisions) ? body.divisions : [];
        if (raw.length > 30 || raw.some((d) => typeof d !== "string" || !DIV_RE.test(d))) return bad("Pick divisions from the list.");
        const cur = await db.prepare("SELECT * FROM hive_cards WHERE id = ?").bind(id).first();
        if (cur && !["new", "cleared", "excluded", "queued"].includes(cur.status)) return bad("That bill was already sent. Use Reroute or Remind to follow up.", 409);
        const f = await cardFacts(id);
        const divs = [...new Set(raw.map(hiveUnit))];
        const unknown = divs.filter((d) => !f.units.has(d));
        if (unknown.length) return bad("One of those divisions isn't on the Hive's list anymore. Reload the page and pick again.");
        if (!divs.length) return bad("Pick at least one division.");
        // The same bill queued again for the same divisions (a double click or a held-down Enter): nothing to change.
        if (cur && cur.status === "queued" && cur.poc === user.name) {
          const was = arr(cur.divisions);
          const open = ((await db.prepare("SELECT division FROM hive_requests WHERE card_id = ? AND status IN ('queued', 'sending')").bind(id).all()).results || []).map((r) => r.division);
          if (was.length === divs.length && divs.every((d) => was.includes(d)) && open.length === divs.length) return json({ ok: true, already: true });
        }
        if (!f.found && !cur) return bad("That bill isn't in the site's data yet. Try again after the next data update.", 404);
        const ai = f.ai;
        const kept = ai.divs.length && ai.divs.length === divs.length && ai.divs.every((d) => divs.includes(d)) ? 1 : 0;
        const title = (f.title || (cur && cur.title) || "").slice(0, 300);
        const prev = await db.prepare("SELECT id FROM hive_cards WHERE session = ? AND num = ? AND id <> ? AND status <> 'new' ORDER BY COALESCE(routed_at, updated_at) DESC LIMIT 1").bind(f.session, f.num, id).first();
        // The PDF: the bill version's own, from the site's data; a FiNS card keeps the one its email named.
        const meta = { ...obj(cur && cur.meta) };
        if (f.pdf) meta.pdf = f.pdf;
        const stmts = [
          db.prepare(`INSERT INTO hive_cards (id, session, num, version, title, status, ai, divisions, kept_ai, poc, routed_at, prev, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET status='queued', title=excluded.title, ai=excluded.ai, divisions=excluded.divisions, kept_ai=excluded.kept_ai, poc=excluded.poc, routed_at=excluded.routed_at, prev=excluded.prev, updated_at=excluded.updated_at`)
            .bind(id, f.session, f.num, f.version, title, JSON.stringify(ai), JSON.stringify(divs), kept, user.name, t, prev ? prev.id : null, t, t),
          db.prepare("UPDATE hive_cards SET meta = ? WHERE id = ?").bind(JSON.stringify(meta), id),
          db.prepare("DELETE FROM hive_requests WHERE card_id = ? AND status = 'queued'").bind(id),
        ];
        for (const d of divs) stmts.push(db.prepare("INSERT INTO hive_requests (id, card_id, division, token, status, queued_at, poc) VALUES (?, ?, ?, ?, 'queued', ?, ?)").bind(frand(8), id, d, frand(20), t, user.name));
        stmts.push(logFn(db, id, user.name, `routed to ${divs.join(", ")}${kept ? " (kept the suggestion)" : ai.divs.length ? " (changed the suggestion " + ai.divs.join(", ") + ")" : ""}`), touch(), ...await hiveToBill(db, id, divs, user.name, t));
        await db.batch(stmts);
        return json({ ok: true });
      }
      if (route === "hive/clear" && method === "POST") {
        const id = String(body.id || "");
        if (!ID_RE.test(id)) return bad("Bad card");
        const undo = body.undo === true;
        const cur = await db.prepare("SELECT status, src FROM hive_cards WHERE id = ?").bind(id).first();
        if (cur && !["new", "cleared", "excluded", "queued"].includes(cur.status)) return bad("That bill was already sent.", 409);
        if (undo) {
          if (!cur || !["cleared", "excluded"].includes(cur.status)) return json({ ok: true, already: true });
          await db.batch([db.prepare("DELETE FROM hive_requests WHERE card_id = ? AND status = 'queued'").bind(id), db.prepare("DELETE FROM hive_cards WHERE id = ? AND COALESCE(src, '') <> 'fins'").bind(id), db.prepare("UPDATE hive_cards SET status = 'new' WHERE id = ? AND src = 'fins'").bind(id), logFn(db, id, user.name, "put back in the inbox"), touch(), ...await hiveToBill(db, id, null, user.name, t)]);
          return json({ ok: true });
        }
        // Left out → Put it in Answered: the office answers for itself, with a short note on whether there was an impact.
        if (body.answered === true) {
          if (!cur || !["cleared", "excluded"].includes(cur.status)) return bad("Only a bill that was left out can be answered this way.", 409);
          if (!["yes", "no"].includes(body.impact)) return bad("Pick whether there was an impact.");
          const note = String(body.note || "").trim().slice(0, 2000);
          if (!note) return bad("Write a quick note.");
          const yes = body.impact === "yes";
          await db.batch([db.prepare("DELETE FROM hive_requests WHERE card_id = ? AND (status = 'queued' OR division = ?)").bind(id, OFFICE_UNIT),
            officeAnswer(db, id, user, yes, note, t),
            db.prepare("UPDATE hive_cards SET status = 'answered', poc = ?, updated_at = ? WHERE id = ?").bind(user.name, t, id),
            logFn(db, id, user.name, `moved from Left out to Answered: ${yes ? "there was an impact" : "no impact"}. ${note}`), touch()]);
          return json({ ok: true });
        }
        // "out": leave the bill out of the fiscal note process entirely (flagged, kept off the Inbox until put back).
        // Older cards can be "cleared" (no request needed); the Inbox only offers Leave out now.
        const st = body.out === false ? "cleared" : "excluded";
        if (cur && cur.status === st) return json({ ok: true, already: true });
        const f = await cardFacts(id);
        if (!f.found && !cur) return bad("That bill isn't in the site's data yet. Try again after the next data update.", 404);
        await db.batch([
          db.prepare(`INSERT INTO hive_cards (id, session, num, version, title, status, ai, divisions, poc, routed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET status=excluded.status, poc=excluded.poc, updated_at=excluded.updated_at`).bind(id, f.session, f.num, f.version, String(f.title || "").slice(0, 300), st, JSON.stringify(f.ai), user.name, t, t, t),
          db.prepare("DELETE FROM hive_requests WHERE card_id = ? AND status = 'queued'").bind(id),
          logFn(db, id, user.name, st === "excluded" ? "left out of the fiscal note process" : "no fiscal note request needed"), touch(), ...await hiveToBill(db, id, null, user.name, t)]);
        return json({ ok: true });
      }
      if (route === "hive/opts" && method === "POST") {
        const cur = await hiveOpts(db);
        const next = { ...cur, ...(typeof body.summaries === "boolean" ? { summaries: body.summaries } : {}), ...(typeof body.hideAcc === "boolean" ? { hideAcc: body.hideAcc } : {}),
          ...(typeof body.accFrom === "string" && (body.accFrom === "" || !isNaN(Date.parse(body.accFrom))) ? { accFrom: body.accFrom ? new Date(body.accFrom).toISOString() : "" } : {}) };
        await db.batch([db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_opts', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(next), user.name, t),
          ...(next.summaries !== cur.summaries ? [logFn(db, "_settings", user.name, `automatic summaries turned ${next.summaries ? "on" : "off"}`)] : []),
          ...(next.hideAcc !== cur.hideAcc ? [logFn(db, "_settings", user.name, `accuracy meter ${next.hideAcc ? "hidden" : "shown"}`)] : []),
          ...(next.accFrom !== cur.accFrom ? [logFn(db, "_settings", user.name, next.accFrom ? "accuracy meter started over" : "accuracy meter counts every bill again")] : [])]);
        return json({ ok: true, opts: next });
      }
      if (route === "hive/flush" && method === "POST") return json(await flushQueue(env, db, url.origin, user.name));
      // Needs attention → Remove: the row goes away; with nothing else open or answered on the card, the bill goes back
      // to the Inbox (a FiNS card turns back into a new card; any other card is removed so the Inbox offers it again).
      // With { to: "answered", impact: "yes" | "no", note } the office answers in that section's place instead: the card is
      // Answered, or stays under Waiting until the other sections that have it answer.
      if (route === "hive/drop" && method === "POST") {
        const id = String(body.id || ""), rid = String(body.req || "");
        if (!ID_RE.test(id) || !/^[a-f0-9]{8,40}$/.test(rid)) return bad("Bad row");
        const r = await db.prepare("SELECT id, division, status FROM hive_requests WHERE id = ? AND card_id = ?").bind(rid, id).first();
        if (!r) return json({ ok: true, already: true });
        if (!["wrong", "nocontact"].includes(r.status)) return bad("Only rows that need attention can be removed.", 409);
        if (body.to === "answered") {
          if (!["yes", "no"].includes(body.impact)) return bad("Pick whether there was an impact.");
          const note = String(body.note || "").trim().slice(0, 2000);
          if (!note) return bad("Write a quick note.");
          // The section's row is kept, closed, so the card's history and the accuracy meter still count it. A section that
          // said the bill wasn't theirs comes off the bill on the Bills page too.
          const rest = ((await db.prepare("SELECT division FROM hive_requests WHERE card_id = ? AND id <> ? AND status NOT IN ('rerouted', 'wrong')").bind(id, rid).all()).results || []).map((x) => x.division).filter((d) => d !== OFFICE_UNIT);
          await db.batch([db.prepare("UPDATE hive_requests SET status = 'rerouted' WHERE id = ?").bind(rid), db.prepare("DELETE FROM hive_requests WHERE card_id = ? AND division = ?").bind(id, OFFICE_UNIT),
            ...(r.status === "wrong" ? await hiveToBill(db, id, [...new Set(rest)], user.name, t) : []),
            officeAnswer(db, id, user, body.impact === "yes", note, t),
            logFn(db, id, user.name, `the office answered in place of ${r.division}: ${body.impact === "yes" ? "there was an impact" : "no impact"}. ${note}`), touch()]);
          return json({ ok: true, status: await settleCard(db, id) });
        }
        await db.batch([db.prepare("DELETE FROM hive_requests WHERE id = ?").bind(rid), logFn(db, id, user.name, `removed the ${r.status === "wrong" ? "wrong-section" : "no-contact"} row for ${r.division}`), touch()]);
        const left = ((await db.prepare("SELECT status FROM hive_requests WHERE card_id = ? AND status <> 'rerouted'").bind(id).all()).results || []);
        if (!left.length) {
          await db.batch([db.prepare("DELETE FROM hive_requests WHERE card_id = ?").bind(id), db.prepare("DELETE FROM hive_cards WHERE id = ? AND COALESCE(src, '') <> 'fins'").bind(id),
            db.prepare("UPDATE hive_cards SET status = 'new', divisions = '[]', updated_at = ? WHERE id = ? AND src = 'fins'").bind(t, id), logFn(db, id, user.name, "back in the Inbox"), ...await hiveToBill(db, id, null, user.name, t)]);
          return json({ ok: true, inbox: true });
        }
        await settleCard(db, id);
        return json({ ok: true, inbox: false });
      }
      // Pause a bill's automatic reminders: for a number of days, or until someone turns them back on ({ days: 0 } resumes).
      if (route === "hive/pause" && method === "POST") {
        const id = String(body.id || "");
        if (!ID_RE.test(id)) return bad("Bad card");
        const days = body.days === "off" ? "off" : Math.max(0, Math.min(60, Math.round(+body.days || 0)));
        const until = days === "off" ? "off" : days ? new Date(Date.now() + days * 864e5).toISOString() : null;
        await db.batch([db.prepare("UPDATE hive_cards SET rem_pause = ?, updated_at = ? WHERE id = ?").bind(until, t, id),
          logFn(db, id, user.name, until === "off" ? "automatic reminders paused until turned back on" : until ? `automatic reminders paused for ${days} day${days === 1 ? "" : "s"}` : "automatic reminders back on"), touch()]);
        return json({ ok: true, until });
      }
      // The Hive's shared Excel workbook: the Share link, the sheet and which columns. Written by sync_tracker.py.
      if (route === "hive/workbook" && method === "POST") {
        const u = String(body.url || "").trim();
        if (u && !/^https:\/\/[a-z0-9.-]+\.(sharepoint\.com|onedrive\.live\.com|1drv\.ms|office\.com)\//i.test(u)) return bad("Paste the workbook’s Share link from SharePoint or OneDrive.");
        const fields = (Array.isArray(body.fields) ? body.fields : []).map(String).filter((f) => /^[a-z]{2,12}$/.test(f)).slice(0, 40);
        const v = { url: u.slice(0, 600), sheet: String(body.sheet || "Hive").replace(/[\\/?*[\]:]/g, "").trim().slice(0, 31) || "Hive", scope: body.scope === "fiscal" ? "fiscal" : "all", fields };
        await db.batch([db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_workbook', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(v), user.name, t),
          logFn(db, "_settings", user.name, u ? "Hive workbook link saved" : "Hive workbook link removed")]);
        return json({ ok: true });
      }
      if (route === "hive/reroute" && method === "POST") {
        const id = String(body.id || ""), div = hiveUnit(String(body.division || ""));
        if (!ID_RE.test(id) || !DIV_RE.test(div) || !(await routeUnits(env, db, url.origin)).has(div)) return bad("Pick a division.");
        if (!(await db.prepare("SELECT id FROM hive_cards WHERE id = ?").bind(id).first())) return bad("That card is gone.", 404);
        const wrongs = (await db.prepare("SELECT id FROM hive_requests WHERE card_id = ? AND status IN ('wrong','nocontact')").bind(id).all()).results || [];
        const from = String(body.from || "");
        const stmts = [];
        for (const w of wrongs) if (!from || w.id === from) stmts.push(db.prepare("UPDATE hive_requests SET status = 'rerouted' WHERE id = ?").bind(w.id));
        stmts.push(db.prepare("INSERT INTO hive_requests (id, card_id, division, token, status, queued_at, poc, reroute_of) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?)").bind(frand(8), id, div, frand(20), t, user.name, from || null));
        stmts.push(db.prepare("UPDATE hive_cards SET status = 'queued', updated_at = ? WHERE id = ?").bind(t, id));
        stmts.push(logFn(db, id, user.name, `rerouted to ${div}`), touch());
        // The Bills page follows: the section that said it was the wrong place comes off, the new one goes on.
        const still = ((await db.prepare("SELECT id, division, status FROM hive_requests WHERE card_id = ?").bind(id).all()).results || []).filter((q) => q.status !== "rerouted" && !wrongs.some((w) => (!from || w.id === from) && w.id === q.id)).map((q) => q.division);
        stmts.push(...await hiveToBill(db, id, [...new Set([...still, div])], user.name, t));
        await db.batch(stmts);
        return json({ ok: true });
      }
      if (route === "hive/remind" && method === "POST") {
        const id = String(body.id || "");
        if (!ID_RE.test(id)) return bad("Bad card");
        const r = await sendReminders(env, db, url.origin, { cardId: id, by: user.name, mode: body.mode === "add" ? "add" : "replace" });
        return json({ ok: true, ...r });
      }
      if (route === "hive/contacts" && method === "POST") {
        // Each unit: { send: [{n, e}], cc: [{n, e}] }. A plain list or comma-separated string still works (all Send).
        const EMAIL_ONE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
        const clean = (l) => {
          const items = Array.isArray(l) ? l : String(l || "").split(/[,;\s]+/);
          const seen = new Set(), out = [];
          for (const x of items) {
            const e = String(typeof x === "object" && x ? x.e : x).trim().toLowerCase(), n = String((typeof x === "object" && x && x.n) || "").trim().slice(0, 80);
            if (EMAIL_ONE.test(e) && !seen.has(e)) { seen.add(e); out.push({ n, e }); }
          }
          return out.slice(0, 15);
        };
        const stmts = [];
        const replace = !!body.replace;
        if (replace) stmts.push(db.prepare("DELETE FROM hive_contacts"));
        for (const [div, v] of Object.entries(body.contacts || {}).slice(0, 200)) {
          if (!DIV_RE.test(div)) continue;
          const val = v && typeof v === "object" && !Array.isArray(v) ? { send: clean(v.send), cc: clean(v.cc), dir: clean(v.dir) } : { send: clean(v), cc: [], dir: [] };
          stmts.push(db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(division) DO UPDATE SET emails=excluded.emails, by=excluded.by, at=excluded.at").bind(div, JSON.stringify(val), user.name, t));
        }
        if (stmts.length) await db.batch(stmts);
        // Requests already sent to these divisions pick up the new addresses (card and reminders).
        await refreshOpenRequests(db, replace ? ((await db.prepare("SELECT DISTINCT division FROM hive_requests WHERE status = 'pending'").all()).results || []).map((r) => r.division) : Object.keys(body.contacts || {}).filter((d) => DIV_RE.test(d)));
        return json({ ok: true });
      }
      // Sections and their emails → Remove: the section comes off the routing table and the list, and its emails go.
      // Requests already sent to it keep their answers (and their reminders go to the addresses they were sent to).
      if (route === "hive/section" && method === "POST" && body.action === "remove") {
        const id = String(body.id || "");
        if (!DIV_RE.test(id)) return bad("Bad section");
        if (FIXED_SECTIONS.includes(id)) return bad("The site gives this position its own access, so it can't be removed. You can rename it, or turn off its bills.");
        let inIt = []; try { inIt = (await db.prepare("SELECT name, username FROM users WHERE section = ? AND disabled = 0 LIMIT 3").bind(id).all()).results || []; } catch { /* no accounts yet */ }
        if (inIt.length) return bad(`${inIt.map((u) => u.name || u.username).join(", ")} ${inIt.length === 1 ? "has" : "have"} this section on their account. Move ${inIt.length === 1 ? "them" : "those accounts"} first (Admin → Accounts → Edit).`, 409);
        const scfg = await siteConfig(env, url.origin);
        const cus = await customUnits(db, scfg), hid = await hiddenUnits(db), cr = await codeRoutes(db);
        const stmts = [db.prepare("DELETE FROM hive_contacts WHERE division = ?").bind(id)];
        if (cus.some((d) => d.id === id)) stmts.push(db.prepare("UPDATE settings SET v = ?, by = ?, at = ? WHERE k = 'hive_customdivs'").bind(JSON.stringify(cus.filter((d) => d.id !== id).map(({ id: i, name }) => ({ id: i, name }))), user.name, t));
        if (permSections(scfg).some((d) => d.id === id) || (scfg.divisions || []).some((d) => d.id === id && ["executive", "admin"].includes(d.dept))) { hid.add(id); stmts.push(db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_hidden', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify([...hid]), user.name, t)); }
        const kept = cr.rows.map((r) => ({ ...r, divs: (r.divs || []).filter((d) => d !== id) }));
        const n = cr.rows.filter((r) => (r.divs || []).includes(id)).length;
        if (n) stmts.push(putRoutes(db, kept, cr.file, user.name, t));
        const kl = await keptUnits(db);
        if (kl.delete(id)) stmts.push(putKept(db, kl, user.name, t));
        const sp = await sectionPrefs(db);
        if (sp.sec[id]) { delete sp.sec[id]; stmts.push(putSections(db, sp, user.name, t)); }
        const wr = await wordRoutes(db);
        if (wr.rows.some((r) => (r.divs || []).includes(id))) stmts.push(putWords(db, wr.rows.map((r) => ({ ...r, divs: (r.divs || []).filter((d) => d !== id) })), user.name, t));
        stmts.push(logFn(db, "_settings", user.name, `removed the section ${id}${n ? ` (off ${n} routing row${n === 1 ? "" : "s"})` : ""}`));
        await db.batch(stmts);
        return json({ ok: true, rows: n });
      }
      // Sections and their emails: add a section or change one. { id?, name, dept, bills, send, cc }. A section can be one that
      // bills are routed to (it needs someone on the To line) or one that never gets bills, for accounts and contacts.
      if (route === "hive/section" && method === "POST") {
        const EMAIL_ONE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
        const ppl = (l) => { const seen = new Set(), out = []; for (const x of Array.isArray(l) ? l : []) { const e = String((x && x.e) || "").trim().toLowerCase(), n = String((x && x.n) || "").trim().slice(0, 80); if (EMAIL_ONE.test(e) && !seen.has(e)) { seen.add(e); out.push({ n, e }); } } return out.slice(0, 15); };
        const S = await loadSections(env, db, url.origin), scfg = await siteConfig(env, url.origin), prefs = await sectionPrefs(db), stmts = [];
        const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 80), dept = String(body.dept || ""), bills = body.bills === true, send = ppl(body.send), cc = ppl(body.cc);
        let id = String(body.id || "");
        if (!name) return bad("Give the section a name.");
        if (dept && !S.depts.some((d) => d.id === dept)) return bad("Pick a department.");
        if (S.list.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return bad("There's already a section with that name.");
        const cur = S.list.find((x) => x.id === id), hid = await hiddenUnits(db), cus = await customUnits(db, scfg);
        if (id && !cur) return bad("That section is gone. Reload the page.", 404);
        if (bills && !send.length && !(cur && cur.bills)) return bad("Add at least one email address to send requests to, or choose “Doesn’t get bills.”");
        if (bills && /^ex-/.test(id) && id !== EXEC_UNIT) return bad("Bills for the Executive Team go to the Executive section. Put this person on its To line instead.");
        if (!cur) {
          // A name the site already knows (a section someone removed, or one of the office's divisions) comes back as itself.
          const base = [...permSections(scfg), ...(scfg.divisions || [])].find((d) => String(d.name).toLowerCase() === name.toLowerCase());
          if (base) id = base.id;
          else {
            if (cus.length >= 80) return bad("That's the most sections this list holds.");
            id = `cu-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "unit"}-${frand(2)}`;
            cus.push({ id, name });
          }
          if (hid.delete(id)) stmts.push(db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_hidden', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify([...hid]), user.name, t));
        }
        const cu = cus.find((d) => d.id === id);
        if (cu) { cu.name = name; stmts.push(db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_customdivs', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(cus.map(({ id: i, name: n }) => ({ id: i, name: n }))), user.name, t)); }
        const orig = [...permSections(scfg), ...(scfg.divisions || [])].find((d) => d.id === id);
        prefs.sec[id] = { dept, bills, ...(orig && orig.name !== name ? { name } : {}) };
        stmts.push(putSections(db, prefs, user.name, t));
        stmts.push(db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(division) DO UPDATE SET emails=excluded.emails, by=excluded.by, at=excluded.at").bind(id, JSON.stringify({ send, cc }), user.name, t));
        let rowsOff = 0;
        if (cur && cur.bills && !bills) { // no bills anymore: it comes off the Routing Table
          const cr = await codeRoutes(db), wr = await wordRoutes(db), off = (l) => l.map((x) => ({ ...x, divs: (x.divs || []).filter((d) => d !== id) }));
          rowsOff = [...cr.rows, ...wr.rows].filter((x) => (x.divs || []).includes(id)).length;
          if (rowsOff) stmts.push(putRoutes(db, off(cr.rows), cr.file, user.name, t), putWords(db, off(wr.rows), user.name, t));
        }
        stmts.push(logFn(db, "_settings", user.name, `${cur ? "changed" : "added"} the section ${name}: ${dept ? (S.depts.find((d) => d.id === dept) || {}).name : "no department"}, ${bills ? "gets bills" : "doesn't get bills"}`));
        await db.batch(stmts);
        await refreshOpenRequests(db, [id]);
        return json({ ok: true, id, rows: rowsOff });
      }
      // The departments sections belong to: rename, recolor, reorder, add or remove. { depts: [{ id?, name, color }] }
      if (route === "hive/depts" && method === "POST") {
        const S = await loadSections(env, db, url.origin), prefs = await sectionPrefs(db), seen = new Set(), names = new Set(), out = [];
        for (const d of (Array.isArray(body.depts) ? body.depts : []).slice(0, 20)) {
          const name = String((d && d.name) || "").replace(/\s+/g, " ").trim().slice(0, 60);
          if (!name) return bad("Every department needs a name.");
          if (names.has(name.toLowerCase())) return bad(`There are two departments named ${name}.`);
          names.add(name.toLowerCase());
          let id = String((d && d.id) || "");
          if (!S.depts.some((x) => x.id === id)) { const b0 = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 24) || "dept"; id = b0; for (let n = 2; seen.has(id) || S.depts.some((x) => x.id === id); n++) id = `${b0}-${n}`; }
          if (!DEPT_ID.test(id) || seen.has(id)) continue;
          seen.add(id);
          out.push({ id, name, color: /^#[0-9a-f]{6}$/i.test((d && d.color) || "") ? d.color.toLowerCase() : NEW_DEPT_COLORS[out.length % NEW_DEPT_COLORS.length] });
        }
        if (!out.length) return bad("Keep at least one department.");
        const gone = S.depts.filter((d) => !seen.has(d.id)), used = gone.find((d) => S.list.some((x) => x.dept === d.id));
        if (used) return bad(`${used.name} still has sections in it. Move them to another department first.`, 409);
        prefs.depts = out;
        await db.batch([putSections(db, prefs, user.name, t), logFn(db, "_settings", user.name, `departments: ${out.map((d) => d.name).join(", ")}`)]);
        return json({ ok: true, depts: out });
      }
      // Waiting → Remove: take a sent bill back out (its open requests are withdrawn, so their email links stop
      // working, and any answers already in are cleared) and put it back in the Inbox to route again.
      if (route === "hive/pullback" && method === "POST") {
        const id = String(body.id || "");
        if (!ID_RE.test(id)) return bad("Bad card");
        const c = await db.prepare("SELECT status FROM hive_cards WHERE id = ?").bind(id).first();
        if (!c) return json({ ok: true, already: true });
        // A bill the office answered itself (from Left out) can go back too; one a section answered can't.
        const own = c.status === "answered" && !((await db.prepare("SELECT COUNT(*) AS n FROM hive_requests WHERE card_id = ? AND division <> ? AND status <> 'rerouted'").bind(id, OFFICE_UNIT).first()) || {}).n;
        if (!own && !["sent", "queued", "attention"].includes(c.status)) return bad("Only bills that are still waiting can be sent back.", 409);
        const n = ((await db.prepare("SELECT COUNT(*) AS n FROM hive_requests WHERE card_id = ? AND answered_at IS NOT NULL AND status <> 'rerouted'").bind(id).first()) || {}).n || 0;
        await db.batch([db.prepare("DELETE FROM hive_requests WHERE card_id = ?").bind(id), db.prepare("DELETE FROM hive_cards WHERE id = ? AND COALESCE(src, '') <> 'fins'").bind(id),
          db.prepare("UPDATE hive_cards SET status = 'new', divisions = '[]', sent_at = NULL, rem_pause = NULL, updated_at = ? WHERE id = ? AND src = 'fins'").bind(t, id),
          logFn(db, id, user.name, `${own ? "taken out of Answered" : "taken back from Waiting"} and put back in the Inbox${n ? ` (${n} answer${n === 1 ? "" : "s"} cleared)` : ""}`), touch(), ...await hiveToBill(db, id, null, user.name, t)]);
        return json({ ok: true });
      }
      if (route === "hive/customdiv" && method === "POST") {
        // Custom divisions: a name plus who gets its requests. Stored in settings; contacts in hive_contacts like any division.
        const scfg = await siteConfig(env, url.origin);
        const list = await customUnits(db, scfg);
        const EMAIL_ONE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
        const people = (l) => { const seen = new Set(), out = []; for (const x of Array.isArray(l) ? l : []) { const e = String((x && x.e) || "").trim().toLowerCase(), n = String((x && x.n) || "").trim().slice(0, 80); if (EMAIL_ONE.test(e) && !seen.has(e)) { seen.add(e); out.push({ n, e }); } } return out.slice(0, 15); };
        const save = (l) => db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_customdivs', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(l.map(({ id, name }) => ({ id, name }))), user.name, t);
        if (body.action === "delete") {
          const id = String(body.id || "");
          if (!list.some((d) => d.id === id)) return bad("That division is already gone.", 404);
          await db.batch([save(list.filter((d) => d.id !== id)), db.prepare("DELETE FROM hive_contacts WHERE division = ?").bind(id)]);
          return json({ ok: true });
        }
        const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
        if (!name) return bad("Give the division a name.");
        const send = people(body.send), cc = people(body.cc);
        let id = String(body.id || "");
        const cur = list.find((d) => d.id === id);
        if (!cur) {
          if (list.length >= 40) return bad("That's the most custom divisions the Hive holds (40).");
          if (list.some((d) => d.name.toLowerCase() === name.toLowerCase())) return bad("There's already a custom division with that name.");
          const back = permSections(scfg).find((d) => String(d.name).toLowerCase() === name.toLowerCase());
          if (back && !(await hiddenUnits(db)).has(back.id)) return bad("There's already a section with that name.");
          if (back) { // a permanent section someone removed: bring it back with these emails
            if (!send.length) return bad("Add at least one email address to send requests to.");
            const hid = await hiddenUnits(db); hid.delete(back.id);
            await db.batch([db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_hidden', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify([...hid]), user.name, t),
              db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(division) DO UPDATE SET emails=excluded.emails, by=excluded.by, at=excluded.at").bind(back.id, JSON.stringify({ send, cc }), user.name, t)]);
            return json({ ok: true, id: back.id });
          }
          const own = (scfg.divisions || []).find((d) => String(d.name).toLowerCase() === name.toLowerCase() && (d.dept !== "executive" || d.id === hiveUnit(d.id)));
          if (own) { // one of the office's own divisions: put it on the list with these emails
            const kl = await keptUnits(db);
            if (kl.has(own.id)) return bad("There's already a section with that name.");
            if (!send.length) return bad("Add at least one email address to send requests to.");
            await db.batch([putKept(db, kl.add(own.id), user.name, t), db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(division) DO UPDATE SET emails=excluded.emails, by=excluded.by, at=excluded.at").bind(own.id, JSON.stringify({ send, cc }), user.name, t)]);
            return json({ ok: true, id: own.id });
          }
          if (!send.length) return bad("Add at least one email address to send requests to.");
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "unit";
          id = `cu-${slug}-${frand(2)}`;
          list.push({ id, name });
        } else cur.name = name;
        await db.batch([save(list), db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(division) DO UPDATE SET emails=excluded.emails, by=excluded.by, at=excluded.at").bind(id, JSON.stringify({ send, cc }), user.name, t)]);
        if (cur) await refreshOpenRequests(db, [id]);
        return json({ ok: true, id });
      }
      // Every title's chapters, for the Routing Table's drop-downs: { "13": [["13-1", "Department of Commerce"], …] }.
      if (route === "hive/code" && method === "GET") return json({ chapters: UTAH_CHAPTERS });
      // The Routing Table (Hive → Settings), settings key hive_coderoutes: { rows: [{ c, d, divs }], file, by, at }.
      //   { action: "set", row: { c, divs } }  a title's or chapter's divisions (a chapter gets a row of its own)
      //   { action: "delete", c }              a chapter goes back under its title; a title loses its divisions
      //   { action: "replace" | "merge", rows, file }  an uploaded spreadsheet. Chapters that go where their title goes are
      //                                        folded into it; anything that isn't in the Utah Code is skipped.
      if (route === "hive/coderoutes" && method === "POST") {
        const clean = (r) => { r = r && typeof r === "object" ? r : {}; const c = codeRef(r.c); if (!c) return null;
          return { c, d: codeName(c, String(r.d || "").replace(/\s+/g, " ").slice(0, 200)), divs: [...new Set((Array.isArray(r.divs) ? r.divs : []).map(String).filter((d) => DIV_RE.test(d)).map(hiveUnit))].slice(0, 12) }; };
        const cur = await codeRoutes(db);
        let map = new Map(cur.rows.map((r) => [r.c.toLowerCase(), r]));
        let file = cur.file || "", folded = 0, skipped = [], note = "";
        if (body.action === "delete") { map.delete(codeRef(body.c).toLowerCase()); note = `${String(body.c || "").slice(0, 40)} put back under its title`; }
        else if (body.action === "set") { const r = clean(body.row); if (!r) return bad("That isn’t in the Utah Code. Enter a title or chapter, like 67 or 67-5."); map.set(r.c.toLowerCase(), r); note = `${r.c} → ${r.divs.join(", ") || "no division of its own"}`; }
        else if (body.action === "replace" || body.action === "merge") {
          const given = (Array.isArray(body.rows) ? body.rows : []).slice(0, 4000);
          skipped = [...new Set(given.filter((r) => r && r.c && !codeRef(r.c)).map((r) => String(r.c).slice(0, 20)))];
          const rows = given.map(clean).filter(Boolean);
          if (!rows.length) return bad("No Utah Code references in that file.");
          // Chapters that already have their own row keep it.
          const keep = new Set(body.action === "merge" ? cur.rows.filter((r) => /-/.test(r.c)).map((r) => r.c.toLowerCase()) : []);
          if (body.action === "replace") map = new Map();
          for (const r of rows) { const o = map.get(r.c.toLowerCase()); map.set(r.c.toLowerCase(), { ...r, divs: r.divs.length ? r.divs : (o ? o.divs : []) }); }
          const f = foldRoutes([...map.values()], keep); folded = f.folded;
          map = new Map(f.rows.map((r) => [r.c.toLowerCase(), r]));
          file = String(body.file || "").slice(0, 120); note = `${body.action === "replace" ? "replaced the table with" : "imported"} ${file}`;
        } else return bad("Unknown action");
        const rows = [...map.values()], kl = await keepUnits(db, [...cur.rows, ...rows], user.name, t);
        await db.batch([putRoutes(db, rows, file, user.name, t), ...(kl ? [kl] : []), logFn(db, "_settings", user.name, `routing: ${note}`)]);
        return json({ ok: true, count: setRows(rows).length, folded, skipped });
      }
      // Keyword rules: { action: "set", row: { k, c, divs, full }, was: { k, c } } adds or changes one ("was" is the rule it
      //   replaces); { action: "merge", rows } adds an uploaded list; { action: "delete", k, c }
      if (route === "hive/wordroutes" && method === "POST") {
        const HA = globalThis.HiveAssess;
        const clean = (r) => { r = r && typeof r === "object" ? r : {}; const terms = [...new Map(HA.wordTerms(String(r.k || "").slice(0, 400)).map((x) => [x.toLowerCase(), x])).values()].slice(0, 20); if (!terms.length) return null;
          const c = codeRef(r.c); if (r.c && !c) return null;
          return { k: terms.join(", "), c, divs: [...new Set((Array.isArray(r.divs) ? r.divs : []).map(String).filter((d) => DIV_RE.test(d)).map(hiveUnit))].slice(0, 12), full: r.full === true }; };
        const cur = await wordRoutes(db), map = new Map(cur.rows.map((r) => [ruleKey(r), r]));
        const say = (r) => `“${String(r.k || "").slice(0, 120)}”${r.c ? ` in ${String(r.c).slice(0, 20)}` : ""}`;
        const was = typeof body.was === "string" ? { k: body.was } : body.was;
        let note = "";
        if (body.action === "delete") { map.delete(ruleKey(body)); note = `deleted ${say(body)}`; }
        else if (body.action === "set") {
          if (body.row && body.row.c && !codeRef(body.row.c)) return bad("That section isn’t in the Utah Code. Enter one like 13 or 13-10, or leave it blank.");
          const wrong = HA.wordError(String((body.row && body.row.k) || "").slice(0, 400)); if (wrong) return bad(`${wrong}.`);
          const r = clean(body.row); if (!r) return bad("Enter a word or phrase, like drone or student loan.");
          if (was && was.k) map.delete(ruleKey(was));
          map.set(ruleKey(r), r); note = `${say(r)} → ${r.divs.join(", ") || "no division"}`;
        } else if (body.action === "merge") {
          const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 1000).map(clean).filter((r) => r && r.divs.length && !HA.wordError(r.k));
          if (!rows.length) return bad("No keywords with a division in that file.");
          for (const r of rows) { const o = map.get(ruleKey(r)); map.set(ruleKey(r), o ? { ...o, divs: [...new Set([...o.divs, ...r.divs])].slice(0, 12), full: o.full || r.full } : r); }
          note = `imported ${rows.length} rows`;
        } else return bad("Unknown action");
        if (map.size > 1500) return bad("That’s more keywords than the Hive holds (1,500).");
        const rows = [...map.values()].sort((a, b) => a.k.localeCompare(b.k, "en", { sensitivity: "base" }) || byCode(a, b));
        const kl = await keepUnits(db, [...cur.rows, ...rows], user.name, t);
        await db.batch([putWords(db, rows, user.name, t), ...(kl ? [kl] : []), logFn(db, "_settings", user.name, `keyword rule: ${note}`)]);
        return json({ ok: true, count: rows.length });
      }
      // Finance review: mark a division's state fiscal impact answer reviewed (Finance accounts and full Hive access).
      if (route === "hive/finreview" && method === "POST") {
        const id = String(body.id || "");
        const r = await db.prepare("SELECT id, card_id, division, status, answered_at FROM hive_requests WHERE id = ?").bind(id).first();
        if (!r) return bad("That answer is gone.", 404);
        if (!r.answered_at || !["impact", "no_impact", "wrong"].includes(r.status)) return bad("This division hasn't answered yet.", 409);
        await db.batch([db.prepare("UPDATE hive_requests SET fin_review = ? WHERE id = ?").bind(body.done ? `${t}|${user.name}` : null, id), logFn(db, r.card_id, user.name, body.done ? `Finance reviewed ${r.division}'s answer` : `Finance un-marked ${r.division}'s answer as reviewed`)]);
        return json({ ok: true });
      }
      if (route === "hive/log" && method === "GET") {
        const id = url.searchParams.get("id") || "";
        if (limited && !ID_RE.test(id)) return bad("Bad card"); // the settings and export logs: full access only
        const rows = (await db.prepare("SELECT at, by, what FROM hive_log WHERE card_id = ? ORDER BY id DESC LIMIT 100").bind(id).all()).results || [];
        return json({ log: rows.map((r) => hiveLogRow(r, level)) });
      }
      // Answered fiscal notes → Download .csv: every division response in a time range (or the whole session), one row
      // each. Only accounts that can see who has answered (full Hive, or an intern with the status panel). Each
      // download goes in the Hive audit log (hive_log, card "_export"). The browser adds the sponsor and writes the file.
      if (route === "hive/responses" && method === "POST") {
        if (level === "limited" && !panels.includes("status")) return bad("Your account can't see the Hive's response status.", 403);
        const session = String(body.session || "");
        if (!/^\d{4}[A-Z0-9]{2,4}$/.test(session)) return bad("Pick a session.");
        const range = ["24h", "7d", "session", "custom"].includes(body.range) ? body.range : "7d";
        const day = /^\d{4}-\d{2}-\d{2}$/;
        let from = "", to = "";
        if (range === "24h") from = new Date(Date.now() - 864e5).toISOString();
        else if (range === "7d") from = new Date(Date.now() - 7 * 864e5).toISOString();
        else if (range === "custom") {
          if (!day.test(String(body.from || "")) || !day.test(String(body.to || ""))) return bad("Pick a start and an end date.");
          if (body.from > body.to) return bad("The start date is after the end date.");
          // Whole Mountain-time days (UTC−7 or −6): pad by 7 hours, the browser trims the edges with the exact dates.
          from = new Date(Date.parse(body.from + "T00:00:00Z") + 6 * 36e5).toISOString(); to = new Date(Date.parse(body.to + "T23:59:59Z") + 7 * 36e5).toISOString();
        }
        let q = "SELECT r.id, r.card_id, r.division, r.status, r.sent_at, r.answered_at, r.answer, r.reminders, r.fin_review, c.num, c.version, c.title, c.session, c.fins_done, c.meta FROM hive_requests r JOIN hive_cards c ON c.id = r.card_id WHERE c.session = ? AND r.answered_at IS NOT NULL AND r.status IN ('impact', 'no_impact', 'wrong')";
        const args = [session];
        if (from) { q += " AND r.answered_at >= ?"; args.push(from); }
        if (to) { q += " AND r.answered_at <= ?"; args.push(to); }
        q += " ORDER BY r.answered_at, c.num LIMIT 5000";
        const rows = (await db.prepare(q).bind(...args).all()).results || [];
        const POSN = Object.fromEntries(FTE_POSITIONS), LOCN = { dedicated: "Dedicated office workspace", shared: "Shared office workspace", remote: "Fully remote" };
        const out = rows.map((r) => { const m = obj(r.meta); const a = hiveAnswerFor(level, r.status, obj(r.answer)); const fl = (a.fte && a.fte.list) || [];
          if (fl.length) {
            a.fteText = fl.map((f, i) => `Position ${i + 1}: ${f.pos === "other" ? "Other (" + (f.title || "no title") + ")" : (POSN[f.pos] || f.pos || "?") + (f.title ? " (" + f.title + ")" : "")}, ${Math.round((f.fte == null ? 1 : +f.fte || 0) * 1000) / 1000} FTE, ${LOCN[f.loc] || f.loc || "location not given"}`).join("; ");
            a.fteTotal = Math.round(fl.reduce((s, f) => s + (f.fte == null ? 1 : +f.fte || 0), 0) * 1000) / 1000;
          }
          return { id: r.id, num: r.num, version: r.version, title: r.title, sponsor: m.sponsor || "", division: r.division, status: r.status, sent_at: r.sent_at, answered_at: r.answered_at, reminders: r.reminders || 0, fins_done: r.fins_done || "", fin_review: level === "limited" ? "" : r.fin_review || "", answer: a }; });
        await logFn(db, "_export", user.name, `downloaded Hive responses (.csv): ${session}, ${range === "custom" ? body.from + " to " + body.to : range}, ${out.length} rows`).run();
        return json({ rows: out });
      }
      if (route === "hive/finsdone" && method === "POST") {
        const id = String(body.id || "");
        if (!ID_RE.test(id)) return bad("Bad card");
        if (!(await db.prepare("SELECT id FROM hive_cards WHERE id = ?").bind(id).first())) return bad("That card is gone.", 404);
        // A manual mark, made by whoever entered it in FiNS: who and when are kept on the card and in its history.
        await db.batch([db.prepare("UPDATE hive_cards SET fins_done = ?, updated_at = ? WHERE id = ?").bind(body.done ? `${t}|${user.name}` : null, t, id), logFn(db, id, user.name, body.done ? "marked the office's answer entered in FiNS" : "unmarked “entered in FiNS”"), touch()]);
        return json({ ok: true });
      }
      if (route === "hive/fins") {
        if (user.role !== "admin") return bad("Admins only.", 403);
        if (method === "GET") {
          await finsKindColumn(db);
          const log = (await db.prepare("SELECT id, at, received, subject, session, num, card_id, status, note, kind FROM fins_mail ORDER BY received DESC LIMIT 100").all()).results || [];
          return json({ cfg: await finsCfg(db), connected: finsReady(env), log: log.map((x) => ({ ...x, id: undefined })) });
        }
        if (body.action === "toggle") {
          const c = await finsCfg(db); c.on = !!body.on;
          await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('fins_cfg', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(c), user.name, t).run();
          return json({ ok: true, cfg: c });
        }
        if (body.action === "check") return json({ ok: true, ...(await finsTick(env, db, { force: true })) });
        if (body.action === "test") {
          // Paste a FiNS email (subject + body) to see what the site reads from it; "create" also makes the card.
          const p = parseFinsEmail({ subject: String(body.subject || ""), html: String(body.body || "").slice(0, 50000).replace(/\n/g, "<br>"), received: t });
          if (!p) return json({ ok: true, parsed: null });
          let made = null;
          if (body.create) made = await cardFromFins(db, p, { subject: String(body.subject || ""), received: t });
          return json({ ok: true, parsed: p, made });
        }
        return bad("Bad request");
      }
      if (route === "hive/outbox" && method === "GET") {
        const rows = (await db.prepare("SELECT id, at, to_addr, subject, kind, sent, error, note FROM outbox ORDER BY id DESC LIMIT 100").all()).results || [];
        return json({ outbox: rows, mailReady: mailReady(env), email: await emailCfg(db) });
      }
      if (route === "hive/outbox-one" && method === "GET") {
        const r = await db.prepare("SELECT * FROM outbox WHERE id = ?").bind(+url.searchParams.get("id") || 0).first();
        if (!r) return bad("Not found", 404);
        return json({ mail: r });
      }
      return bad("Not found", 404);
    }

    // ---------------- Waggle: the lead intern plans each day's committee and floor assignments; interns report back
    if (route === "waggle" || route.startsWith("waggle/")) {
      if (!isIntern(user)) return bad("Waggle is for interns and the lead intern.", 403);
      await ensureWaggle(db);
      const lead = isLead(user);
      const sender = { name: user.display || user.name, email: user.email || "" };
      const day = String(url.searchParams.get("day") || body.day || "");
      const today = new Date(Date.now() - 7 * 3600e3).toISOString().slice(0, 10);
      const leadOnly = () => (lead ? null : bad("Only the lead intern can do that.", 403));
      if (route === "waggle" && method === "GET") {
        const cfg = await beeCfg(db);
        const week = new Date(Date.now() - 7 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10);
        const out = { lead, me: user.name, cfg: lead ? cfg : { floorTime: cfg.floorTime, rooms: cfg.rooms, reqCutoff: cfg.reqCutoff }, mine: await myDays(db, user.name, cfg, week), today };
        out.interns = out.interns || (await internList(env, db)).map((i) => ({ username: i.username, name: i.name, phone: i.phone, lead: i.lead })); // for swaps and partners
        if (lead) {
          out.interns = await internList(env, db);
          if (DAY_RE.test(day)) out.day = await getDay(db, day);
        }
        return json(out);
      }
      if (route === "waggle/history" && method === "GET") {
        const no = leadOnly(); if (no) return no;
        return json({ days: await beeHistory(db, DAY_RE.test(day) ? day : "9999-12-31") });
      }
      if (route === "waggle/plan" && method === "POST") {
        const no = leadOnly(); if (no) return no;
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        // An intern's swap or hand-off changed the saved plan after this copy was loaded: don't overwrite it.
        const cur = await getDay(db, day);
        if (body.base && cur && cur.at > String(body.base) && /\((via|reversed)/.test(cur.by || "")) return bad("An intern swap or hand-off changed this day after you opened it. Reloading the plan.", 409);
        return json({ day: await savePlan(db, day, body.plan, sender.name) });
      }
      if (route === "waggle/send" && method === "POST") {
        const no = leadOnly(); if (no) return no;
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        if (body.plan) await savePlan(db, day, body.plan, sender.name);
        const only = Array.isArray(body.only) ? body.only.map(String) : null;
        const r = await sendAssignments(env, db, url.origin, day, sender, only);
        return json({ ...r, day: await getDay(db, day) });
      }
      if (route === "waggle/settings" && method === "POST") {
        const no = leadOnly(); if (no) return no;
        return json({ cfg: await saveCfg(db, body, sender.name) });
      }
      if (route === "waggle/reports" && method === "GET") {
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        const d = lead ? await getDay(db, day) : null;
        return json({ reports: await listReports(db, day, lead ? "" : user.name), delivered: d ? d.delivered : {}, names: lead ? await nameMap(env, db) : {} });
      }
      if (route === "waggle/report" && method === "POST") {
        try { return json({ report: await saveReport(db, user, body) }); } catch (e) { return bad(e.message); }
      }
      if (route === "waggle/preview" && method === "GET") {
        const no = leadOnly(); if (no) return no;
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        const m = compiledHTML(url.origin, day, await listReports(db, day), await nameMap(env, db), url.searchParams.get("note") || "");
        return json({ html: m.html, count: m.count, subject: m.subject });
      }
      // Committee requests for a day: the lead sees everyone's, an intern their own.
      if (route === "waggle/requests" && method === "GET") {
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        const cfg = await beeCfg(db);
        return json({ requests: await listRequests(db, day, lead ? "" : user.name), open: requestsOpen(day, cfg), cutoff: cfg.reqCutoff });
      }
      if (route === "waggle/request" && method === "POST") {
        try { return json({ request: await saveRequest(db, user, body, await beeCfg(db)) }); } catch (e) { return bad(e.message); }
      }
      // Swaps and hand-offs
      if (route === "waggle/assignments" && method === "GET") {
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        const d = await getDay(db, day);
        if (!d || (!lead && !Object.keys(d.sent || {}).length)) return json({ list: [] }); // interns see a day once it's been sent
        return json({ list: assignmentsOf(d.plan) });
      }
      if (route === "waggle/swaps" && method === "GET") {
        return json({ swaps: await listSwaps(db, DAY_RE.test(day) ? { day } : { since: new Date(Date.now() - 7 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10) }) });
      }
      if (route === "waggle/swap" && method === "POST") {
        try { return json({ swap: await swapRequest(env, db, url.origin, user, body) }); } catch (e) { return bad(e.message); }
      }
      if (route === "waggle/swap/act" && method === "POST") {
        try { return json({ swap: await swapAct(env, db, url.origin, user, body, lead) }); } catch (e) { return bad(e.message); }
      }
      if (route === "waggle/deliver" && method === "POST") {
        const no = leadOnly(); if (no) return no;
        if (!DAY_RE.test(day)) return bad("Pick a day.");
        try { return json(await beeDeliver(env, db, url.origin, day, sender, body.to, body.note, await nameMap(env, db))); } catch (e) { return bad(e.message); }
      }
      return bad("Not found", 404);
    }
    if (route === "agpeople") {
      // Org chart photos and bio edits (Learn → the AG's Office): { id: { photo: "data:image/jpeg;base64,…", bio } }
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'agpeople'").first();
      const people = f ? obj(f.v) : {};
      if (method === "POST") {
        if (user.role !== "admin") return bad("Only an admin can do that.", 403);
        const id = String(body.id || "");
        if (!/^[a-z]{2,20}$/.test(id)) return bad("Unknown person.");
        const cur = people[id] || {};
        if ("photo" in body) {
          const ph = String(body.photo || "");
          if (ph && !/^https:\/\/[^\s"'<>]{8,600}$/.test(ph) && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(ph) || ph.length > 120000)) return bad("That photo is too big or isn't an image or an https link.");
          if (ph) cur.photo = ph; else delete cur.photo;
        }
        if ("bio" in body) { const b = String(body.bio || "").trim().slice(0, 1500); if (b) cur.bio = b; else delete cur.bio; }
        if (Object.keys(cur).length) people[id] = cur; else delete people[id];
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('agpeople', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(people), user.name, new Date().toISOString()).run();
      }
      return json({ people });
    }
    if (route === "legfacts") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'legfacts'").first();
      const facts = f ? obj(f.v) : {};
      if (method === "GET") return json({ facts });
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      const id = String(body.id || ""), fact = String(body.fact || "").trim().slice(0, 200);
      if (!/^[A-Z]{3,10}$/.test(id) || !fact) return bad("Pick a legislator and write a fact.");
      facts[id] = [...(facts[id] || []), fact].slice(-10);
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('legfacts', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(facts), user.name, new Date().toISOString()).run();
      return json({ ok: true, facts });
    }
    // ---------------- Learn: quotes people add to "Who said it?"
    if (route === "wsquotes") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'wsquotes'").first();
      let quotes = f ? arr(f.v) : [];
      if (method === "GET") return json({ quotes });
      if (body.del) {
        const q = quotes.find((x) => x.at === body.del);
        if (!q) return bad("That quote is already gone.");
        if (user.role !== "admin" && q.by !== user.name) return bad("You can only remove quotes you added.", 403);
        quotes = quotes.filter((x) => x.at !== body.del);
      } else {
        const id = String(body.id || ""), q = String(body.q || "").trim().slice(0, 400), ctx = String(body.ctx || "").trim().slice(0, 120);
        if (!/^[A-Z]{3,10}$/.test(id) || q.split(/\s+/).length < 5) return bad("Pick a legislator and write a quote of at least five words.");
        if (quotes.filter((x) => x.by === user.name).length >= 50) return bad("You've added 50 quotes. Remove one to add another.");
        quotes = [...quotes, { id, q, ctx, by: user.name, at: new Date().toISOString() }].slice(-500);
      }
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('wsquotes', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(quotes), user.name, new Date().toISOString()).run();
      return json({ ok: true, quotes });
    }
    // ---------------- Learn: flagged game questions (two people flagging one hides it)
    if (route === "lgflags") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'lgflags'").first();
      const flags = f ? obj(f.v) : {};
      if (method === "POST") {
        const qid = String(body.qid || "").slice(0, 80);
        if (!/^[a-z]{3,8}:[A-Za-z0-9:]+$/.test(qid)) return bad("That question can't be flagged.");
        const who = new Set(flags[qid] || []);
        if (body.undo) who.delete(user.name); else who.add(user.name);
        if (who.size) flags[qid] = [...who]; else delete flags[qid];
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('lgflags', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(flags), user.name, new Date().toISOString()).run();
      }
      return json({ flags });
    }
    // ---------------- Learn: game leaderboard (each person's best streak per game)
    if (route === "lgboard") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'lgboard'").first();
      const board = f ? obj(f.v) : {};
      if (method === "POST") {
        const game = String(body.game || ""), score = Math.floor(+body.score || 0);
        if (!/^[a-z]{2,12}$/.test(game) || score < 1 || score > 10000) return bad("That score doesn't look right.");
        const me = board[user.name] || { s: {} };
        me.n = user.display || user.name;
        if (score > (me.s[game] || 0)) { me.s[game] = score; me.at = new Date().toISOString(); }
        board[user.name] = me;
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('lgboard', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(board), user.name, new Date().toISOString()).run();
      }
      return json({ board, me: user.name });
    }

    // ---------------- Outreach and Interim: the activity log
    if (route === "activity" && method === "GET") {
      // Without Outreach itself: only one bill's lines, for its page.
      const only = user.role !== "admin" && !user.perms.outreach && !user.perms.interim;
      if (only && !(user.perms.outreachView && KEY_RE.test(url.searchParams.get("bill") || ""))) return bad("Ask an admin to turn on Outreach for your account.", 403);
      const tab = url.searchParams.get("tab") || "";
      const kinds = tab === "interim" ? INTERIM_KINDS.concat(["review"]) : tab === "outreach" ? ["meet", "ask", "amend", "testimony", "review", "other", "todo"] : null;
      let rows = await listActivity(db, { leg: url.searchParams.get("leg") || "", bill: url.searchParams.get("bill") || "", item: url.searchParams.get("item") || "", kinds, limit: +url.searchParams.get("limit") || 200, before: url.searchParams.get("before") || "" });
      const canOut = user.role === "admin" || !!user.perms.outreach || only, canInt = user.role === "admin" || !!user.perms.outreach || !!user.perms.interim;
      rows = rows.filter((r) => (INTERIM_KINDS.includes(r.kind) ? canInt : r.kind === "review" || !r.kind ? true : canOut));
      return json({ activity: rows });
    }
    // ---------------- Learn: the birthday hunt (everyone signed in finds legislators' birthdays together)
    // Stored by chamber, district and last name, so a birthday found for an incoming legislator attaches to them
    // as soon as the Legislature's data lists them. { "H-3-belmont": { name, house, district, md: "04-21", src, by, at } }
    // Month and day only: no birth year is collected or shown (any year saved earlier is dropped on read).
    // Outreach → Birthdays: how the Director of External Relations gets birthday reminders, and who holds that title now.
    // Anyone with Outreach (or an admin) can look; the Director (or an admin) changes it.
    if (route === "bdays/reminders") {
      const isDer = user.section === DER_SECTION;
      if (!(user.role === "admin" || isDer || (user.perms && user.perms.outreach))) return bad("Ask an admin to turn on Outreach for your account.", 403);
      const cfg = await bdayCfg(db);
      if (method === "POST") {
        if (!(isDer || user.role === "admin")) return bad("Only the Director of External Relations (or an admin) can change the birthday reminders.", 403);
        if (!BDAY_MODES.includes(body.mode)) return bad("Pick how the reminders work.");
        cfg.mode = body.mode;
        await saveBdayCfg(db, cfg, user.name);
      }
      const holders = await derHolders(db);
      return json({ mode: cfg.mode, last: cfg.last, by: cfg.by, at: cfg.at, holders: holders.map((h) => ({ name: h.name, hasEmail: !!h.email })), canEdit: isDer || user.role === "admin" });
    }
    if (route === "bdays") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'bdays'").first();
      const all = f ? obj(f.v) : {};
      for (const v of Object.values(all)) { delete v.year; if (v.prev) delete v.prev.year; }
      if (method === "GET") return json({ bdays: all });
      const K_RE = /^[HS]-\d{1,2}-[a-z'-]{2,40}$/;
      const clean = (x) => {
        const k = String(x.k || ""), md = String(x.md || "");
        if (!K_RE.test(k) || !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(md)) return null;
        return { k, v: { name: String(x.name || "").trim().slice(0, 80), house: k[0], district: k.split("-")[1], md, src: String(x.src || "").trim().slice(0, 400) } };
      };
      if (body.action === "import") {
        if (user.role !== "admin") return bad("Only an admin can import birthdays.", 403);
        let n = 0;
        for (const x of (Array.isArray(body.items) ? body.items : []).slice(0, 300)) {
          const c = clean(x); if (!c) continue;
          if (all[c.k] && !body.overwrite) continue;
          all[c.k] = { ...c.v, src: c.v.src || "Office contacts workbook", by: user.display || user.name, at: new Date().toISOString() }; n++;
        }
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('bdays', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(all), user.name, new Date().toISOString()).run();
        return json({ ok: true, added: n, bdays: all });
      }
      if (body.action === "delete") {
        const k = String(body.k || ""), cur = all[k];
        if (!cur) return bad("Already removed.");
        if (user.role !== "admin" && cur.byUser !== user.name) return bad("Only the person who added it, or an admin, can remove it.", 403);
        delete all[k];
      } else {
        const c = clean(body);
        if (!c) return bad("Pick the month and day.");
        if (!c.v.src) return bad("Add where you found it (a link, a post, or who told you).");
        const cur = all[c.k];
        if (cur && cur.byUser && cur.byUser !== user.name && user.role !== "admin" && cur.md !== c.v.md) c.v.prev = { md: cur.md, src: cur.src, by: cur.by };
        all[c.k] = { ...c.v, by: user.display || user.name, byUser: user.name, at: new Date().toISOString() };
      }
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('bdays', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(all), user.name, new Date().toISOString()).run();
      return json({ ok: true, bdays: all });
    }
    // ---------------- Legislators: each legislator's intern(s), from the list the Legislature sends each session.
    // Signed-in people can read it (guests can't). Only an admin can upload or change it. Stored by chamber, district
    // and last name, like the birthdays: { list: { "H-3-belmont": [{ name, email, phone }] }, file, by, at }
    if (route === "interns") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'interns'").first();
      const all = f ? obj(f.v) : {};
      all.list = all.list && typeof all.list === "object" ? all.list : {};
      if (method === "GET") return json(all);
      if (user.role !== "admin") return bad("Only an admin can change intern contacts.", 403);
      const K_RE = /^[HS]-\d{1,2}-[a-z'-]{2,40}$/;
      const one = (x) => {
        const name = String((x && x.name) || "").trim().slice(0, 80);
        let email = String((x && x.email) || "").trim().toLowerCase().slice(0, 120);
        if (email && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(email)) email = "";
        const phone = String((x && x.phone) || "").replace(/[^0-9()+.\-x ]/gi, "").trim().slice(0, 30);
        return name || email || phone ? { name, email, phone } : null;
      };
      const stamp = () => { all.by = user.display || user.name; all.at = new Date().toISOString(); };
      if (body.action === "import") {
        const next = body.replace ? {} : { ...all.list };
        const touched = new Set();
        let n = 0;
        for (const x of (Array.isArray(body.items) ? body.items : []).slice(0, 600)) {
          const k = String(x.k || ""), c = one(x);
          if (!K_RE.test(k) || !c) continue;
          // A new upload replaces what that legislator had before; several rows for one legislator are all kept.
          if (!touched.has(k)) { next[k] = []; touched.add(k); }
          if (next[k].length < 6) { next[k].push(c); n++; }
        }
        all.list = next; all.file = String(body.file || "").slice(0, 120); stamp();
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('interns', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(all), user.name, new Date().toISOString()).run();
        return json({ ...all, added: n });
      }
      if (body.action === "clear") { all.list = {}; all.file = ""; stamp(); }
      else {
        const k = String(body.k || "");
        if (!K_RE.test(k)) return bad("Pick a legislator.");
        const list = (Array.isArray(body.interns) ? body.interns : []).map(one).filter(Boolean).slice(0, 6);
        if (list.length) all.list[k] = list; else delete all.list[k];
        stamp();
      }
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('interns', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(all), user.name, new Date().toISOString()).run();
      return json(all);
    }
    // ---------------- Learn: Meet the Legislature (each person marks the legislators they've talked with)
    if (route === "lgmet") {
      const f = await db.prepare("SELECT v FROM settings WHERE k = 'lgmet'").first();
      const all = f ? obj(f.v) : {};
      if (method === "POST") {
        const id = String(body.id || "");
        if (!/^[A-Z0-9]{2,12}$/.test(id)) return bad("Pick a legislator.");
        const me = all[user.name] || { n: "", m: {} };
        me.n = user.display || user.name;
        if (body.met) me.m[id] = { at: new Date().toISOString(), note: String(body.note || "").trim().slice(0, 140) }; else delete me.m[id];
        all[user.name] = me;
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('lgmet', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(all), user.name, new Date().toISOString()).run();
      }
      return json({ met: all, me: user.name });
    }
    // ---------------- Help → About: how the site is being used (counts only, no names)
    if (route === "stats" && method === "GET") {
      const one = async (sql, ...a) => { try { const r = await db.prepare(sql).bind(...a).first(); return r ? Object.values(r)[0] || 0 : 0; } catch { return 0; } };
      const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
      await ensureActivity(db);
      const envAdmins = parseEnvAdmins(env).size;
      const kinds = {};
      try { for (const r of (await db.prepare("SELECT kind, COUNT(*) n FROM outreach GROUP BY kind").all()).results || []) kinds[r.kind] = r.n; } catch { /* none yet */ }
      const daily = [];
      try { for (const r of (await db.prepare("SELECT substr(at,1,10) d, COUNT(*) n, COUNT(DISTINCT by) p FROM log WHERE at >= ? GROUP BY d ORDER BY d").bind(ago(30)).all()).results || []) daily.push([r.d, r.n, r.p]); } catch { /* none */ }
      const lgm = await db.prepare("SELECT v FROM settings WHERE k = 'lgmet'").first(), bd = await db.prepare("SELECT v FROM settings WHERE k = 'bdays'").first(), lb = await db.prepare("SELECT v FROM settings WHERE k = 'lgboard'").first();
      const met = lgm ? obj(lgm.v) : {};
      return json({
        accounts: (await one("SELECT COUNT(*) FROM users WHERE disabled = 0")) + envAdmins,
        pending: await one("SELECT COUNT(*) FROM account_requests WHERE status = 'pending'"),
        active7: await one("SELECT COUNT(*) FROM seen WHERE last_at >= ?", ago(7)),
        active30: await one("SELECT COUNT(*) FROM seen WHERE last_at >= ?", ago(30)),
        activeToday: await one("SELECT COUNT(*) FROM seen WHERE last_at >= ?", ago(1)),
        visitDays: await one("SELECT SUM(days) FROM seen"),
        officeBills: await one("SELECT COUNT(*) FROM bills WHERE (position IS NOT NULL AND position <> '') OR (departments IS NOT NULL AND departments <> '[]') OR (assignees IS NOT NULL AND assignees <> '[]')"),
        positions: await one("SELECT COUNT(*) FROM bills WHERE position IS NOT NULL AND position <> ''"),
        notes: await one("SELECT COUNT(*) FROM bills WHERE note IS NOT NULL AND note <> ''"),
        edits7: await one("SELECT COUNT(*) FROM log WHERE at >= ? AND key <> '*'", ago(7)),
        edits: await one("SELECT COUNT(*) FROM log WHERE key <> '*'"),
        editors7: await one("SELECT COUNT(DISTINCT by) FROM log WHERE at >= ?", ago(7)),
        fiscalAsked: await one("SELECT COUNT(*) FROM hive_requests"),
        fiscalAnswered: await one("SELECT COUNT(*) FROM hive_requests WHERE answered_at IS NOT NULL AND answered_at <> ''"),
        outreach: kinds,
        activity7: await one("SELECT COUNT(*) FROM activity WHERE at >= ?", ago(7)),
        emailSubs: await one("SELECT COUNT(*) FROM email_subs WHERE confirmed = 1"),
        gamers: lb ? Object.keys(obj(lb.v)).length : 0,
        metPeople: Object.values(met).filter((x) => Object.keys(x.m || {}).length).length,
        metTotal: Object.values(met).reduce((n, x) => n + Object.keys(x.m || {}).length, 0),
        bdays: bd ? Object.keys(obj(bd.v)).length : 0,
        daily,
      });
    }
    if (route === "flags" && method === "POST") {
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('wrap_on', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(body.wrap ? "1" : "0", user.name, new Date().toISOString()).run();
      return json({ ok: true });
    }
    // ---------------- admins: outside committees' positions from a spreadsheet
    if (route === "cpos/import" && method === "POST") {
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 5000);
      const src = String(body.source || "upload").slice(0, 120);
      const t = new Date().toISOString();
      const byKey = {};
      for (const r of rows) {
        const key = String(r.key || ""), c = String(r.committee || ""), pos = String(r.pos || "");
        if (!KEY_RE.test(key) || !DESIGNATIONS.has(c) || !(POSITIONS.has(pos) || pos === "tagged" || pos === "hold")) continue;
        // raw: the association's own wording ("Support in Concept"); note: its notes and follow-up columns
        const raw = String(r.raw || "").trim().slice(0, 80), note = String(r.note || "").trim().slice(0, 600);
        (byKey[key] = byKey[key] || {})[c] = { pos, by: user.name, at: t, src, ...(raw ? { raw } : {}), ...(note ? { note } : {}) };
      }
      const keys = Object.keys(byKey);
      const stmts = [];
      for (const key of keys) {
        const cur = (await db.prepare("SELECT cpos, designations, meta FROM bills WHERE key = ?").bind(key).first()) || {};
        const merged = { ...obj(cur.cpos), ...byKey[key] };
        const desig = [...new Set([...arr(cur.designations), ...Object.keys(merged)])];
        const meta = obj(cur.meta); meta.designations = { by: user.name, at: t };
        stmts.push(db.prepare(`INSERT INTO bills (key, cpos, designations, meta) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET cpos=excluded.cpos, designations=excluded.designations, meta=excluded.meta`)
          .bind(key, JSON.stringify(merged), JSON.stringify(desig), JSON.stringify(meta)));
        stmts.push(db.prepare("INSERT INTO log (at, by, key, what) VALUES (?, ?, ?, ?)").bind(t, user.name, key, `cpos:imported from ${src}`.slice(0, 300)));
      }
      for (let i = 0; i < stmts.length; i += 80) await db.batch(stmts.slice(i, i + 80));
      return json({ ok: true, bills: keys.length, positions: Object.values(byKey).reduce((n, o) => n + Object.keys(o).length, 0) });
    }
    if (route === "cpos/sheet" && method === "POST") {
      // A Google Sheet shared as "anyone with the link can view": read it as CSV.
      // An Excel workbook on OneDrive or SharePoint: download it (works when the link lets anyone open it).
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      const u0 = String(body.url || "").trim();
      if (/^https:\/\/([a-z0-9-]+\.)*(sharepoint\.com|onedrive\.live\.com|1drv\.ms)\//i.test(u0)) {
        const dl = new URL(u0); dl.searchParams.set("download", "1");
        let r; try { r = await fetch(dl.toString(), { redirect: "follow" }); } catch { r = null; }
        const type = r ? r.headers.get("Content-Type") || "" : "";
        if (!r || !r.ok || /text\/html/i.test(type)) return bad("Couldn't open that Excel link from here: it probably needs an office sign-in. In Excel choose File → Save a copy (or Download), then upload the file instead.");
        const buf = new Uint8Array(await r.arrayBuffer());
        if (buf.length > 8e6) return bad("That workbook is too big to read from a link. Upload the file instead.");
        let bin = ""; for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode(...buf.subarray(i, i + 32768));
        return json({ xlsx: btoa(bin) });
      }
      const m = u0.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
      if (!m) return bad("Paste a link to a Google Sheet (docs.google.com/spreadsheets/…) or an Excel workbook on OneDrive or SharePoint.");
      const gid = (u0.match(/[#&?]gid=(\d+)/) || [])[1];
      const r = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? "&gid=" + gid : ""}`, { redirect: "follow" });
      const text = await r.text();
      if (!r.ok || /^\s*<!doctype html|<html/i.test(text)) return bad("Couldn't read that sheet. In Google Sheets, choose Share → General access → Anyone with the link (Viewer), or download it as .csv or .xlsx and upload the file.");
      return json({ csv: text.slice(0, 3e6) });
    }
    if (route === "budgetreq") {
      if (method === "GET") {
        const s = await db.prepare("SELECT v, by, at FROM settings WHERE k = 'budget_request'").first();
        return json(s ? { ...obj(s.v), by: s.by, at: s.at } : { items: [] });
      }
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      const items = (Array.isArray(body.items) ? body.items : []).slice(0, 200).map((x) => ({
        cat: String(x.cat || "").trim().slice(0, 120), req: Math.max(0, Math.round(+x.req || 0)), got: x.got === "" || x.got == null ? null : Math.max(0, Math.round(+x.got || 0)),
      })).filter((x) => x.cat);
      const v = { items, label: String(body.label || "").slice(0, 120), file: String(body.file || "").slice(0, 160) };
      await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('budget_request', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at").bind(JSON.stringify(v), user.name, new Date().toISOString()).run();
      return json({ ok: true });
    }

    // ---------------- admins: invitations (permissions chosen up front, no approval needed)
    const deptOf = async (id) => ((await loadSections(env, db, url.origin)).list.find((x) => x.id === String(id || "")) || {}).dept;
    if (route === "invites") {
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      await ensureUsersTable(db);
      const now = new Date().toISOString();
      if (method === "GET") {
        const rows = (await db.prepare("SELECT token, email, first, last, section, role, created_by, created_at, expires_at FROM invites WHERE used_at IS NULL AND expires_at > ? ORDER BY created_at DESC").bind(now).all()).results || [];
        return json({ invites: rows });
      }
      if (body.revoke) {
        await db.prepare("DELETE FROM invites WHERE token = ? AND used_at IS NULL").bind(String(body.revoke)).run();
        return json({ ok: true });
      }
      const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
      const first = String(body.first || "").trim().slice(0, 40), last = String(body.last || "").trim().slice(0, 40);
      if (!/^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/.test(email)) return bad("That email address doesn't look right.");
      if (!first) return bad("Add their first name.");
      if (await db.prepare("SELECT 1 FROM users WHERE lower(email) = ?").bind(email).first()) return bad("Someone with that email already has an account.");
      const role = roleOf(body.role);
      const token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const expires = new Date(Date.now() + 14 * 864e5).toISOString();
      await db.prepare("DELETE FROM invites WHERE lower(email) = ? AND used_at IS NULL").bind(email).run();
      await db.prepare("INSERT INTO invites (token, email, first, last, section, role, perms, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(token, email, first, last, String(body.section || "").slice(0, 60), role, JSON.stringify(cleanPerms(body.perms || presetPerms(String(body.section || ""), await deptOf(body.section)))), user.name, now, expires).run();
      return json({ ok: true, token, expires });
    }
    // ---------------- admins: account requests from the landing page
    if (route === "requests") {
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      if (method === "GET") {
        const rows = (await db.prepare("SELECT id, first, last, email, section, username, phone, created_at FROM account_requests WHERE status = 'pending' ORDER BY created_at").all()).results || [];
        return json({ requests: rows });
      }
      const r = await db.prepare("SELECT * FROM account_requests WHERE id = ? AND status = 'pending'").bind(String(body.id || "")).first();
      if (!r) return bad("That request was already handled.", 404);
      const now = new Date().toISOString();
      if (body.action === "deny") {
        await db.prepare("UPDATE account_requests SET status = 'denied', decided_by = ?, decided_at = ?, pass = NULL WHERE id = ?").bind(user.name, now, r.id).run();
        return json({ ok: true });
      }
      if (body.action === "approve") {
        if (parseEnvAdmins(env).has(r.username) || await db.prepare("SELECT 1 FROM users WHERE username = ?").bind(r.username).first()) return bad("Someone already has that username.");
        const role = roleOf(body.role), section = String(body.section ?? r.section ?? "").slice(0, 60); // the admin can correct the section they asked for
        const perms = JSON.stringify(cleanPerms(body.perms || presetPerms(section, await deptOf(section))));
        await db.batch([
          db.prepare("INSERT INTO users (username, pass, role, perms, name, email, ver, disabled, created_at, created_by, first, last, section) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?, ?)")
            .bind(r.username, r.pass, role, perms, `${r.first} ${r.last}`.trim(), r.email, now, user.name, r.first, r.last, section),
          db.prepare("UPDATE account_requests SET status = 'approved', decided_by = ?, decided_at = ?, pass = NULL WHERE id = ?").bind(user.name, now, r.id),
          ...(body.phone !== undefined || r.phone ? [setPhoneOp(db, r.username, body.phone !== undefined ? body.phone : r.phone)] : []),
          ...(section === AIDE_SECTION ? onlyAideOps(db, r.username) : []),
        ]);
        return json({ ok: true });
      }
      return bad("Unknown action");
    }

    // ---------------- admins
    if (route === "users" || route === "people") {
      if (user.role !== "admin") return bad("Only an admin can do that.", 403);
      if (route === "people" && method === "POST") {
        const names = [...new Set((Array.isArray(body.names) ? body.names : []).map((n) => String(n).trim()).filter((n) => NAME_RE.test(n)))].slice(0, 300);
        await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('people', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at")
          .bind(JSON.stringify(names), user.name, new Date().toISOString()).run();
        return json({ ok: true, people: await allPeople(env, db) });
      }
      if (method === "GET") {
        const rows = (await db.prepare("SELECT u.username, u.name, u.email, u.role, u.perms, u.disabled, u.created_at, u.created_by, u.section, (u.ms_oid IS NOT NULL AND u.ms_oid <> '') AS ms, p.title FROM users u LEFT JOIN profiles p ON p.username = u.username ORDER BY u.username").all()).results || [];
        const phones = Object.fromEntries((((await db.prepare("SELECT username, phone FROM profiles WHERE phone <> ''").all()).results) || []).map((x) => [x.username, x.phone]));
        const pending = (await db.prepare("SELECT COUNT(*) AS n FROM account_requests WHERE status = 'pending'").first() || {}).n || 0;
        return json({
          admins: [...parseEnvAdmins(env).keys()],
          adminSections: Object.fromEntries((((await db.prepare("SELECT username, section FROM profiles WHERE section <> ''").all()).results) || []).map((x) => [x.username, x.section])),
          users: rows.map((r) => ({ ...r, ms: !!r.ms, perms: cleanPerms(obj(r.perms)), disabled: !!r.disabled, phone: phones[r.username] || "" })),
          adminPhones: Object.fromEntries([...parseEnvAdmins(env).keys()].map((a) => [a, phones[a] || ""])),
          people: await allPeople(env, db),
          pending,
        });
      }
      if (method === "POST") {
        const username = String(body.username || "").trim().toLowerCase();
        if (!/^[a-z0-9._-]{2,40}$/.test(username)) return bad("Usernames are 2-40 letters, numbers, dots, dashes, or underscores.");
        if (body.action === "phone") {
          // Any account's phone number, including admins set in Cloudflare.
          const phone = cleanPhone(body.phone);
          if (phone && phone.replace(/\D/g, "").length < 7) return bad("That phone number looks too short.");
          if (!parseEnvAdmins(env).has(username) && !await db.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first()) return bad("No account with that username.", 404);
          await setPhoneOp(db, username, phone).run();
          return json({ ok: true, phone });
        }
        if (parseEnvAdmins(env).has(username)) return bad("That account is set in Cloudflare (DOCKET_USERS) and can't be changed here.");
        const cur = await db.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
        if (body.action === "save") {
          const role = roleOf(body.role);
          const perms = JSON.stringify(cleanPerms(body.perms || presetPerms(String(body.section || ""), await deptOf(body.section))));
          const name = String(body.name || "").slice(0, 80), email = String(body.email || "").slice(0, 120);
          const section = String(body.section || "").slice(0, 60);
          const pw = body.password ? String(body.password) : "";
          if (pw && pw.length < 10) return bad("Passwords need at least 10 characters.");
          if (!cur) {
            if (!pw) return bad("Give the new account a starting password.");
            await db.prepare("INSERT INTO users (username, pass, role, perms, name, email, ver, disabled, created_at, created_by, section) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)")
              .bind(username, await hashPassword(pw), role, perms, name, email, new Date().toISOString(), user.name, section).run();
          } else if (pw) {
            await db.prepare("UPDATE users SET pass = ?, role = ?, perms = ?, name = ?, email = ?, section = ?, ver = ver + 1 WHERE username = ?").bind(await hashPassword(pw), role, perms, name, email, section, username).run();
          } else {
            await db.prepare("UPDATE users SET role = ?, perms = ?, name = ?, email = ?, section = ? WHERE username = ?").bind(role, perms, name, email, section, username).run();
          }
          if (section === AIDE_SECTION) await db.batch(onlyAideOps(db, username));
          if (body.phone !== undefined) await setPhoneOp(db, username, body.phone).run();
          return json({ ok: true });
        }
        if (!cur) return bad("No account with that username.", 404);
        if (body.action === "disable" || body.action === "enable") {
          await db.prepare("UPDATE users SET disabled = ?, ver = ver + 1 WHERE username = ?").bind(body.action === "disable" ? 1 : 0, username).run();
          return json({ ok: true });
        }
        if (body.action === "delete") {
          await db.batch([db.prepare("DELETE FROM users WHERE username = ?").bind(username), db.prepare("DELETE FROM watching WHERE username = ?").bind(username)]);
          return json({ ok: true });
        }
        return bad("Unknown action");
      }
    }
    return bad("Not found", 404);
  } catch (e) {
    const m = String(e.message || e);
    if (m.startsWith("bad ") || m.startsWith("not allowed")) return bad(m.replace("not allowed: ", "Your account can't change ").replace(/^bad /, "Bad "), m.startsWith("not allowed") ? 403 : 400);
    if (m.startsWith("Email isn't set up") || m.startsWith("Resend")) return bad(m, 503);
    if (env.DEBUG_ERRORS) console.error(e);
    return bad("Something went wrong saving that", 500);
  }
}
