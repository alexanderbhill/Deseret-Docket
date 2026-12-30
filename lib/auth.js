// Shared sign-in helpers for Deseret Docket (Cloudflare Pages Functions).
//
// Two kinds of accounts:
//   * Admins listed in the DOCKET_USERS secret (made with make_password.py). They can see and change
//     everything and manage the other accounts. Their passwords are changed in Cloudflare.
//   * Accounts an admin makes on the site's Admin page. Stored in the D1 database (table "users") with
//     the permissions the admin picks. Their passwords are changed on the site.
// Anyone who isn't signed in is a guest: they can read all public bill information, nothing else.

export const COOKIE = "docket_session";
export const USER_COOKIE = "docket_user";
const enc = new TextEncoder();
export const ITER = 100000; // Cloudflare's PBKDF2 limit

export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const unhex = (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)));

export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const FIELDS = ["position", "departments", "divisions", "designations", "priority", "note", "assignees", "agAction"];
export const ADMIN_PERMS = { edit: true, fields: FIELDS, seePriority: true, seeNotes: true, hive: true, csv: true, tracker: true, outreach: true, interim: true, outreachView: true, testimony: true, waggle: true, scope: "all", departments: [], bills: [] };
// Executive and Administration sections start here: they can change the office's information on bills.
export const DEFAULT_PERMS = { edit: true, fields: ["position", "departments", "divisions", "designations", "note", "assignees", "agAction"], seePriority: true, seeNotes: true, hive: false, tracker: false, outreach: false, interim: false, outreachView: true, testimony: true, scope: "all", departments: [], bills: [] };
// Every other section (Civil, Criminal, …): sees all the office's information on Bills and what Outreach has done on each
// bill (not the Outreach tab), can add notes, and can build testimony and a prep packet on a bill. Nothing else.
export const STAFF_PERMS = { ...DEFAULT_PERMS, fields: ["note"] };

// The Intern section (Executive → Intern): sees the office priority, adds notes, sets association positions, and works in
// Outreach (the activity log says who did what). Waggle assignments and reports come with the section. It's the starting
// point when an admin approves, invites or adds an intern; the admin can still change any of it.
export const INTERN_SECTION = "ex-intern";
export const INTERN_PERMS = { edit: true, fields: ["designations", "note"], seePriority: true, seeNotes: true, hive: false, tracker: false, outreach: true, interim: true, outreachView: true, testimony: true, waggle: false, scope: "all", departments: [], bills: [] };
// Executive → Lead Intern: the intern permissions plus Waggle (planning each day's committee and floor assignments,
// sending them, and compiling the interns' reports for the Chief Deputy Attorney General and the Director of External Relations).
export const LEAD_INTERN_SECTION = "ex-lead-intern";
export const LEAD_INTERN_PERMS = { ...INTERN_PERMS, waggle: true };
export const INTERN_SECTIONS = [INTERN_SECTION, LEAD_INTERN_SECTION];
// Executive → Chief Deputy Attorney General and Executive → Director of External Relations: access to everything,
// including Outreach. Enforced in findUser, whatever the saved permissions say.
export const CDAG_SECTION = "ex-cdag";
export const DER_SECTION = "ex-der";
export const LEADERSHIP_SECTIONS = [CDAG_SECTION, DER_SECTION];
// Executive → Aide-de-camp: whoever holds it gets the Apis tab, and nobody else does (admins included). One person at a
// time: giving it to someone takes it off whoever had it. Apis holds students' records, so only an admin can set it.
export const AIDE_SECTION = "ex-aide";
export const ADMIN_ONLY_SECTIONS = [...LEADERSHIP_SECTIONS, AIDE_SECTION];
// The permissions an account starts with when an admin approves, invites or adds someone in this section.
// The rest of the Executive Team (every Executive section except Intern and Lead Intern) gets the Hive automatically,
// to see who has answered each fiscal note and remind whoever hasn't. Interns see only the Hive panels an admin turns on
// (Admin → Hive for interns; settings key hive_intern).
export const isExecSection = (section) => /^ex-/.test(String(section || "")) && !INTERN_SECTIONS.includes(section);
// dept: the section's department, for sections added under Hive → Settings (theirs isn't in the id).
export const presetPerms = (section, dept) => (LEADERSHIP_SECTIONS.includes(section) ? ADMIN_PERMS : section === LEAD_INTERN_SECTION ? LEAD_INTERN_PERMS : section === INTERN_SECTION ? INTERN_PERMS
  : isExecSection(section) || dept === "executive" ? { ...DEFAULT_PERMS, hive: isExecSection(section) } : /^(ad|fi)-/.test(String(section || "")) || dept === "admin" ? DEFAULT_PERMS : STAFF_PERMS);
export function cleanPerms(p) {
  p = p && typeof p === "object" ? p : {};
  const arr = (a, re, max) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && re.test(x)).slice(0, max) : []);
  return {
    edit: !!p.edit,
    fields: arr(p.fields, /^[a-zA-Z]+$/, 12).filter((f) => FIELDS.includes(f)),
    seePriority: !!p.seePriority,
    seeNotes: p.seeNotes !== false,
    hive: !!(p.hive ?? p.fiscal), // can use the Hive (the fiscal note dashboard); older accounts saved this as "fiscal"
    hivePanels: arr(p.hivePanels, /^(inbox|status|board|accuracy|log|billcol|finance)$/, 7), // parts of the Hive they can look at without full access (interns)
    csv: !!p.csv, // can download the bill list as a spreadsheet
    tracker: !!p.tracker, // can see the shared bill tracker workbook link (Updates page)
    outreach: !!p.outreach, // can use the Outreach tab
    outreachView: !!(p.outreachView || p.outreach), // sees what Outreach has done on each bill's page, without the Outreach tab
    testimony: !!(p.testimony || p.outreach), // can build and save testimony on a bill
    interim: p.interim === undefined ? !!p.outreach : !!p.interim, // the between-sessions part of Outreach (wish list, rumored bills, study items); comes with Outreach. It used to be its own Interim tab, so an older account can have this without the rest
    waggle: !!(p.waggle ?? p.beeline), // runs Waggle (older accounts saved this as "beeline"): plans interns' committee and floor assignments, sends them, compiles reports (the lead intern)
    scope: ["all", "departments", "bills", "assigned"].includes(p.scope) ? p.scope : "all",
    departments: arr(p.departments, /^[a-z0-9-]{1,30}$/, 20),
    bills: arr(p.bills, /^\d{4}[A-Z0-9]{2,4}\/[A-Z0-9-]{2,24}$/, 2000),
  };
}

// Two roles: "member" and "admin". ("admin-apis" is from an older version; it's an admin.)
export const roleOf = (role) => (role === "admin" || role === "admin-apis" ? "admin" : "member");
// Take the Aide-de-camp position off everyone but this person. Run it whenever someone is given the position.
export const onlyAideOps = (db, username) => [
  db.prepare("UPDATE users SET section = '' WHERE section = ? AND username <> ?").bind(AIDE_SECTION, String(username).toLowerCase()),
  db.prepare("UPDATE profiles SET section = '' WHERE section = ? AND username <> ?").bind(AIDE_SECTION, String(username).toLowerCase()),
];
// Who the aide-de-camp is right now: { name, email }, both blank when nobody has the position.
export async function aideOf(env) {
  if (!env.DB) return { name: "", email: "" };
  await ensureUsersTable(env.DB);
  const row = await env.DB.prepare("SELECT username FROM users WHERE section = ? AND disabled = 0 ORDER BY username LIMIT 1").bind(AIDE_SECTION).first();
  let u = row ? row.username : null;
  if (!u) { // an admin set in Cloudflare keeps their section in their profile
    const admins = parseEnvAdmins(env);
    const l = (await env.DB.prepare("SELECT username FROM profiles WHERE section = ? ORDER BY username").bind(AIDE_SECTION).all()).results || [];
    u = (l.find((x) => admins.has(x.username)) || {}).username || null;
  }
  const a = u ? await findUser(env, u) : null;
  return a ? { name: a.display || a.name, email: a.email || "" } : { name: "", email: "" };
}

export function parseEnvAdmins(env) {
  // Forgiving: ignores quotes, spaces and line breaks, and any extra text pasted around the login lines.
  const users = new Map();
  const flat = String(env.DOCKET_USERS || "").replace(/["'\s]+/g, "");
  const re = /([a-z0-9._-]{2,40}):pbkdf2:(\d+):([0-9a-f]{32}):([0-9a-f]{64})/gi;
  let m;
  while ((m = re.exec(flat))) users.set(m[1].toLowerCase(), { iter: +m[2], salt: m[3].toLowerCase(), hash: m[4].toLowerCase() });
  return users;
}

export async function pbkdf2(password, saltHex, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: iter }, key, 256);
  return hex(bits);
}

export async function hashPassword(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `pbkdf2:${ITER}:${salt}:${await pbkdf2(password, salt, ITER)}`;
}

export async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

export function cookies(req) {
  const out = {};
  for (const c of (req.headers.get("Cookie") || "").split(/;\s*/)) {
    const i = c.indexOf("=");
    if (i > 0) out[c.slice(0, i)] = c.slice(i + 1);
  }
  return out;
}

let schemaReady = false;
export async function ensureUsersTable(db) {
  if (schemaReady || !db) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, pass TEXT, role TEXT, perms TEXT, name TEXT, email TEXT,
      ver INTEGER DEFAULT 1, disabled INTEGER DEFAULT 0, created_at TEXT, created_by TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS account_requests (id TEXT PRIMARY KEY, first TEXT, last TEXT, email TEXT, section TEXT,
      username TEXT, pass TEXT, status TEXT DEFAULT 'pending', created_at TEXT, decided_by TEXT, decided_at TEXT)`),
    // Invitations an admin sends with the permissions already chosen; the person picks a username and password.
    db.prepare(`CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, email TEXT, first TEXT, last TEXT, section TEXT, role TEXT, perms TEXT,
      created_by TEXT, created_at TEXT, expires_at TEXT, used_at TEXT, used_by TEXT)`),
    // Each person's own details (Your account → Your profile). Admins whose login is in DOCKET_USERS keep their
    // name, email and section here; everyone keeps their job title and phone here.
    db.prepare(`CREATE TABLE IF NOT EXISTS profiles (username TEXT PRIMARY KEY, first TEXT, last TEXT, email TEXT, section TEXT, title TEXT, phone TEXT, at TEXT)`),
  ]);
  for (const col of ["first", "last", "section", "ms_oid"]) {
    try { await db.prepare(`ALTER TABLE users ADD COLUMN ${col} TEXT`).run(); } catch { /* already there */ }
  }
  try { await db.prepare("ALTER TABLE account_requests ADD COLUMN phone TEXT").run(); } catch { /* already there */ }
  schemaReady = true;
}
// A phone number as people type it, tidied: digits, spaces, ( ) + - . and an extension.
export const cleanPhone = (v) => String(v || "").replace(/[^0-9()+.\-x ]/gi, "").replace(/\s+/g, " ").trim().slice(0, 30);
// Set someone's phone number (it lives with their profile, so it works for every kind of account).
export function setPhoneOp(db, username, phone) {
  return db.prepare("INSERT INTO profiles (username, phone, at) VALUES (?, ?, ?) ON CONFLICT(username) DO UPDATE SET phone=excluded.phone, at=excluded.at")
    .bind(String(username).toLowerCase(), cleanPhone(phone), new Date().toISOString());
}

export async function profileOf(db, username) {
  try { return await db.prepare("SELECT * FROM profiles WHERE username = ?").bind(String(username || "").toLowerCase()).first(); } catch { return null; }
}
// Who someone is, from a username or a display name: { name, email, title } (blank when unknown).
export async function personFor(env, db, who) {
  const w = String(who || "").trim().toLowerCase();
  if (!w || !db) return { name: String(who || ""), email: "", title: "" };
  await ensureUsersTable(db);
  const pr = await db.prepare("SELECT * FROM profiles WHERE username = ? OR lower(trim(coalesce(first,'') || ' ' || coalesce(last,''))) = ?").bind(w, w).first();
  const u = await db.prepare("SELECT username, name, email FROM users WHERE disabled = 0 AND (lower(username) = ? OR lower(name) = ?)").bind(w, w).first();
  const name = (u && u.name) || (pr && [pr.first, pr.last].filter(Boolean).join(" ")) || String(who);
  return { name, email: (u && u.email) || (pr && pr.email) || "", title: (pr && pr.title) || "", username: (u && u.username) || (pr && pr.username) || "" };
}

// Look up an account by name. Returns {name, role, perms, ver, source, pass} or null.
export async function findUser(env, username) {
  username = String(username || "").toLowerCase();
  const admins = parseEnvAdmins(env);
  if (admins.has(username)) {
    const a = admins.get(username);
    const pr = env.DB ? await profileOf(env.DB, username) : null;
    return { name: username, role: "admin", perms: { ...ADMIN_PERMS, apis: !!pr && pr.section === AIDE_SECTION }, ver: 0, source: "env", check: a,
      display: pr ? [pr.first, pr.last].filter(Boolean).join(" ") : "", email: (pr && pr.email) || "", section: (pr && pr.section) || "",
      first: (pr && pr.first) || "", last: (pr && pr.last) || "", title: (pr && pr.title) || "", phone: (pr && pr.phone) || "" };
  }
  if (!env.DB) return null;
  await ensureUsersTable(env.DB);
  const r = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
  if (!r || r.disabled) return null;
  const [, iter, salt, hash] = String(r.pass || "").split(":");
  const pr = await profileOf(env.DB, r.username);
  return {
    name: r.username, display: r.name || "", email: r.email || "", section: r.section || "", role: r.role === "admin" ? "admin" : "member",
    first: r.first || "", last: r.last || "", title: (pr && pr.title) || "", phone: (pr && pr.phone) || "",
    perms: { ...(r.role === "admin" || LEADERSHIP_SECTIONS.includes(r.section) ? ADMIN_PERMS : ((p) => (isExecSection(r.section) ? { ...p, hive: true } : p))(cleanPerms(JSON.parse(r.perms || "{}")))), apis: r.section === AIDE_SECTION },
    ver: r.ver || 1, source: "db", check: { iter: +iter, salt, hash },
  };
}

export async function checkPassword(user, password) {
  const c = user && user.check;
  const got = await pbkdf2(password, c && c.salt ? c.salt : "00", c && c.iter ? c.iter : ITER);
  return !!(c && c.hash && safeEqual(got, c.hash));
}

export async function makeSession(env, user, days) {
  const exp = Date.now() + days * 864e5;
  const userEnc = encodeURIComponent(user.name);
  const sig = await hmac(env.SESSION_SECRET, `${userEnc}|${exp}|${user.ver}`);
  return { value: encodeURIComponent(`${userEnc}|${exp}|${user.ver}|${sig}`), maxAge: days * 86400 };
}

export async function sessionUser(req, env) {
  if (!env.SESSION_SECRET) return null;
  const raw = cookies(req)[COOKIE];
  if (!raw) return null;
  const parts = decodeURIComponent(raw).split("|");
  let userEnc, exp, ver, sig;
  if (parts.length === 4) [userEnc, exp, ver, sig] = parts;
  else if (parts.length === 3) { [userEnc, exp, sig] = parts; ver = null; } // sessions from the old version of the site
  else return null;
  if (!userEnc || !exp || !sig || Date.now() > +exp) return null;
  const msg = ver === null ? `${userEnc}|${exp}` : `${userEnc}|${exp}|${ver}`;
  const good = await hmac(env.SESSION_SECRET, msg);
  if (!safeEqual(good, sig)) return null;
  const user = await findUser(env, decodeURIComponent(userEnc));
  if (!user) return null; // removed or disabled accounts are signed out
  if (ver === null ? user.source !== "env" : String(user.ver) !== String(ver)) return null; // password reset signs out
  return user;
}
