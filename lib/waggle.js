// Waggle: the lead intern's desk for sending interns to committee meetings and floor time.
//
// Each session day has one plan (table waggle_days), made by the lead intern (or an admin) the day before:
//   which committee meetings get an intern (most don't), who goes to each, the agenda items flagged as likely to
//   matter to the AG's office, and which chamber each intern watches during floor time. The rotation itself is
//   worked out in the browser (site/waggle.js) from earlier plans; the server stores the plan and sends emails.
// Interns see their sent assignments on the Waggle tab and write one report per assignment (table waggle_reports).
// The lead intern sees the reports come in, compiled with who wrote each, and submits the compilation to the
// Chief Deputy Attorney General and the Director of External Relations (always included, found by their accounts'
// sections) plus anyone else with an account picked under Waggle → Settings.
import { ensureHive, sendEmail, renameOld } from "./hive.js";
import { INTERN_SECTIONS, LEADERSHIP_SECTIONS } from "./auth.js";

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLOTS = ["am", "pm", "floor", "media", "extra"];
const now = () => new Date().toISOString();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clip = (v, n) => String(v ?? "").slice(0, n);
const one = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const obj = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
const arr = (v) => (Array.isArray(v) ? v : []);
const KEY_RE = /^\d{4}[A-Z0-9]{2,4}\/[A-Z0-9-]{2,24}$/;
const USER_RE = /^[a-z0-9._-]{2,40}$/;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;
const CHAMBER = { H: "House", S: "Senate" };
const shortNum = (n) => String(n || "").replace(/^([A-Z]+)0*(\d+)$/, "$1 $2");

let ready = false;
export async function ensureWaggle(db) {
  if (ready) return;
  await renameOld(db, [["bee_days", "waggle_days"], ["bee_reports", "waggle_reports"]], [["beeline", "waggle"]]);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS waggle_days (day TEXT PRIMARY KEY, session TEXT, plan TEXT, by TEXT, at TEXT, sent TEXT, delivered TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS waggle_reports (id TEXT PRIMARY KEY, day TEXT, username TEXT, slot TEXT, title TEXT, data TEXT, status TEXT,
      created_at TEXT, updated_at TEXT, submitted_at TEXT)`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS waggle_reports_one ON waggle_reports (day, username, slot)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS waggle_reports_day ON waggle_reports (day)`),
    // Committee requests: the day before, each intern asks for the committee(s) they'd like, with an optional note.
    db.prepare(`CREATE TABLE IF NOT EXISTS waggle_requests (day TEXT, username TEXT, mtgs TEXT, note TEXT, at TEXT, PRIMARY KEY (day, username))`),
    // Swaps and hand-offs, with every step logged (log: [{at, by, what}]).
    db.prepare(`CREATE TABLE IF NOT EXISTS waggle_swaps (id TEXT PRIMARY KEY, day TEXT, kind TEXT, from_user TEXT, to_user TEXT, ref TEXT, ref2 TEXT, note TEXT,
      status TEXT, at TEXT, done_at TEXT, done_by TEXT, log TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS waggle_swaps_day ON waggle_swaps (day)`),
  ]);
  ready = true;
}

// Who may do what. Interns are accounts in Executive → Intern or Lead Intern; the lead is anyone with the Waggle
// permission (the Lead Intern section starts with it) and every admin.
export const isLead = (user) => !!user && (user.role === "admin" || !!(user.perms && user.perms.waggle));
export const isIntern = (user) => !!user && (INTERN_SECTIONS.includes(user.section) || isLead(user));

export async function internList(env, db) {
  const rows = (await db.prepare(`SELECT username, name, first, last, email, section, perms FROM users WHERE disabled = 0 AND section IN (${INTERN_SECTIONS.map(() => "?").join(",")})`)
    .bind(...INTERN_SECTIONS).all()).results || [];
  let phones = {};
  try { phones = Object.fromEntries(((await db.prepare("SELECT username, phone FROM profiles WHERE phone <> ''").all()).results || []).map((x) => [x.username, x.phone])); } catch { /* older databases */ }
  return rows.map((r) => ({ username: r.username, name: (r.name || [r.first, r.last].filter(Boolean).join(" ") || r.username).trim(), email: r.email || "", phone: phones[r.username] || "",
    lead: r.section === "ex-lead-intern" || !!(obj(r.perms).waggle ?? obj(r.perms).beeline) })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- settings
// events: the day plan's extra events the lead intern adds, renames, retimes or removes under Waggle → Settings (lunch,
// which holds the House and Senate media availabilities; specialty meetings like SWAP and ULELC; anything else). Each new
// day plan starts with them. reqCutoff: when committee requests close, the day before (24-hour time, Mountain).
export const EVENT_KINDS = ["lunch", "specialty", "custom"];
const EVENTS_DEFAULT = [{ id: "lunch", name: "Lunch", time: "12:00 p.m.", kind: "lunch" }, { id: "swap", name: "SWAP", time: "", kind: "specialty" }, { id: "ulelc", name: "ULELC", time: "", kind: "specialty" }];
const CFG_DEFAULT = { to: null, floorTime: "11:00 a.m.", floorWhen: "between", rooms: { H: "House chamber, Capitol 3rd floor", S: "Senate chamber, Capitol 3rd floor" }, events: EVENTS_DEFAULT, reqCutoff: "17:00" };
const EV_ID = /^[a-z0-9-]{2,30}$/;
function cleanEvents(l) {
  const seen = new Set();
  return arr(l).slice(0, 20).map((e) => ({ id: one(e && e.id, 30).toLowerCase(), name: one(e && e.name, 60), time: one(e && e.time, 40), kind: EVENT_KINDS.includes(e && e.kind) ? e.kind : "custom" }))
    .filter((e) => EV_ID.test(e.id) && e.name && !seen.has(e.id) && seen.add(e.id));
}
// Everyone with an account and an email address: the people the compiled reports can go to.
// Admins whose login is in DOCKET_USERS count once they've filled in Your account → Your profile.
async function accountsWithEmail(db) {
  const out = new Map();
  try {
    const prs = ((await db.prepare("SELECT username, first, last, email, section FROM profiles").all()).results || []);
    const pm = new Map(prs.map((p) => [p.username, p]));
    for (const u of (await db.prepare("SELECT username, name, first, last, email, section FROM users WHERE disabled = 0").all()).results || []) {
      const p = pm.get(u.username) || {};
      const email = (u.email || p.email || "").toLowerCase();
      if (EMAIL_RE.test(email)) out.set(u.username, { username: u.username, name: (u.name || [u.first, u.last].filter(Boolean).join(" ") || u.username).trim(), email, section: u.section || p.section || "" });
    }
    const gone = new Set(((await db.prepare("SELECT username FROM users").all()).results || []).map((r) => r.username));
    for (const p of prs) {
      if (out.has(p.username) || gone.has(p.username) || !EMAIL_RE.test(p.email || "")) continue; // DOCKET_USERS admins only have a profile
      out.set(p.username, { username: p.username, name: [p.first, p.last].filter(Boolean).join(" ") || p.username, email: p.email.toLowerCase(), section: p.section || "" });
    }
  } catch { /* older databases */ }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export async function beeCfg(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'waggle'").first();
  const v = s ? obj(s.v) : {};
  const cfg = { ...CFG_DEFAULT, ...v, rooms: { ...CFG_DEFAULT.rooms, ...(v.rooms || {}) }, events: Array.isArray(v.events) ? cleanEvents(v.events) : EVENTS_DEFAULT, reqCutoff: /^([01]\d|2[0-3]):[0-5]\d$/.test(v.reqCutoff || "") ? v.reqCutoff : CFG_DEFAULT.reqCutoff };
  const all = await accountsWithEmail(db);
  // On by default: whoever is listed as Chief Deputy Attorney General and Director of External Relations,
  // unless the lead intern unchecked them (cfg.skip). Anyone else is on only if picked (cfg.to).
  const skip = arr(cfg.skip).filter((u) => USER_RE.test(u));
  const auto = all.filter((a) => LEADERSHIP_SECTIONS.includes(a.section) && !skip.includes(a.username)).map((a) => ({ ...a, auto: true }));
  const chosen = arr(cfg.to).filter((u) => USER_RE.test(u));
  const extra = all.filter((a) => chosen.includes(a.username) && !auto.some((x) => x.username === a.username));
  cfg.to = chosen;
  cfg.skip = skip;
  cfg.recipients = [...auto, ...extra];
  cfg.accounts = all;
  return cfg;
}
export async function saveCfg(db, body, by) {
  const cur = await beeCfg(db);
  const next = {
    to: Array.isArray(body.to) ? [...new Set(body.to.map(String).filter((u) => USER_RE.test(u)))].slice(0, 30) : cur.to,
    skip: Array.isArray(body.skip) ? [...new Set(body.skip.map(String).filter((u) => USER_RE.test(u)))].slice(0, 30) : cur.skip,
    floorTime: body.floorTime !== undefined ? one(body.floorTime, 40) : cur.floorTime,
    floorWhen: ["before", "between", "after"].includes(body.floorWhen) ? body.floorWhen : cur.floorWhen,
    rooms: { H: one((body.rooms || {}).H ?? cur.rooms.H, 80), S: one((body.rooms || {}).S ?? cur.rooms.S, 80) },
    events: Array.isArray(body.events) ? cleanEvents(body.events) : cur.events,
    reqCutoff: /^([01]\d|2[0-3]):[0-5]\d$/.test(body.reqCutoff || "") ? body.reqCutoff : cur.reqCutoff,
  };
  await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('waggle', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at")
    .bind(JSON.stringify(next), by, now()).run();
  return beeCfg(db);
}

// ---------------------------------------------------------------- plans
function cleanFlag(f) {
  const key = String((f && f.key) || "");
  if (!KEY_RE.test(key)) return null;
  return { key, num: one(f.num, 12), title: one(f.title, 200), why: one(f.why, 200), sponsor: one(f.sponsor, 80) };
}
export function cleanPlan(p) {
  p = p && typeof p === "object" ? p : {};
  const users = (a) => [...new Set(arr(a).map(String).filter((u) => USER_RE.test(u)))].slice(0, 12);
  const keys = (a) => [...new Set(arr(a).map(String).filter((k) => KEY_RE.test(k)))].slice(0, 80);
  const mtgs = arr(p.mtgs).slice(0, 60).map((m) => ({
    id: one(m.id, 40), committee: one(m.committee, 120), chamber: ["H", "S", "J"].includes(m.chamber) ? m.chamber : "J",
    slot: m.slot === "pm" ? "pm" : "am", date: one(m.date, 20), time: one(m.time, 20), place: one(m.place, 120),
    url: /^https:\/\/[^\s"<>]+$/.test(String(m.url || "")) ? clip(m.url, 300) : "",
    cover: !!m.cover, manual: !!m.manual, who: users(m.who), flags: keys(m.flags), unflags: keys(m.unflags),
    fx: arr(m.fx).map(cleanFlag).filter(Boolean).slice(0, 60), items: Math.max(0, Math.min(200, +m.items || 0)),
  })).filter((m) => m.id && m.committee);
  const fw = p.floor && typeof p.floor === "object" ? p.floor : {};
  const fwho = {};
  for (const [u, c] of Object.entries(fw.who || {})) if (USER_RE.test(u) && ["H", "S"].includes(c)) fwho[u] = c;
  return {
    session: one(p.session, 10), mtgs,
    floor: { on: fw.on !== false, time: one(fw.time, 40), when: ["before", "between", "after"].includes(fw.when) ? fw.when : "between", who: fwho },
    // Media availabilities, scheduled under lunch: who watches the House and the Senate leaders' media availability. who is
    // everyone on either (older plans have only who and time).
    media: (() => { const md = p.media && typeof p.media === "object" ? p.media : {};
      const ch = (x) => ({ on: !!(x && x.on) || users(x && x.who).length > 0, who: users(x && x.who), time: one(x && x.time, 40) });
      const house = ch(md.house), senate = ch(md.senate);
      const who = [...new Set([...users(md.who), ...house.who, ...senate.who])];
      return { on: !!md.on || who.length > 0, who, time: one(md.time, 40), note: one(md.note, 300), house, senate }; })(),
    // The day plan's extra events (lunch, specialty meetings, anything the lead intern adds): name, time and who goes.
    events: arr(p.events).slice(0, 20).map((e) => ({ id: one(e && e.id, 30).toLowerCase(), name: one(e && e.name, 60), time: one(e && e.time, 40), kind: EVENT_KINDS.includes(e && e.kind) ? e.kind : "custom", who: users(e && e.who), note: one(e && e.note, 200) }))
      .filter((e) => EV_ID.test(e.id) && e.name),
    topDog: USER_RE.test(String(p.topDog || "")) ? String(p.topDog) : "", // Top Dog for the Day: off every other assignment unless added back by hand
    // The suggested kind of day and the committee calendar it was based on ({ id: time }), to flag later changes.
    dayType: p.dayType && typeof p.dayType === "object" ? { type: one(p.dayType.type, 30), why: one(p.dayType.why, 200), sig: Object.fromEntries(Object.entries(p.dayType.sig || {}).slice(0, 60).map(([k, v]) => [one(k, 40), one(v, 30)])) } : null,
    off: users(p.off), // interns who aren't coming in that day
    note: clip(String(p.note || "").trim(), 1500),
  };
}
export async function getDay(db, day) {
  const r = await db.prepare("SELECT * FROM waggle_days WHERE day = ?").bind(day).first();
  return r ? { day, plan: cleanPlan(obj(r.plan)), by: r.by, at: r.at, sent: obj(r.sent), delivered: obj(r.delivered) } : null;
}
export async function savePlan(db, day, plan, by) {
  const p = cleanPlan(plan);
  await db.prepare(`INSERT INTO waggle_days (day, session, plan, by, at, sent, delivered) VALUES (?, ?, ?, ?, ?, '{}', '{}')
    ON CONFLICT(day) DO UPDATE SET session=excluded.session, plan=excluded.plan, by=excluded.by, at=excluded.at`).bind(day, p.session, JSON.stringify(p), by, now()).run();
  return getDay(db, day);
}
// Earlier days, for the rotation (who's been where, and in which chamber).
export async function history(db, before, days = 90) {
  const rows = (await db.prepare("SELECT day, plan, sent FROM waggle_days WHERE day < ? ORDER BY day DESC LIMIT ?").bind(before, days).all()).results || [];
  return rows.map((r) => {
    const p = cleanPlan(obj(r.plan));
    return { day: r.day, sent: Object.keys(obj(r.sent)).length > 0, media: p.media.who, mediaH: p.media.house.who, mediaS: p.media.senate.who, events: p.events.filter((e) => e.who.length).map((e) => ({ id: e.id, name: e.name, kind: e.kind, who: e.who })), topDog: p.topDog, mtgs: p.mtgs.filter((m) => m.cover && m.who.length).map((m) => ({ committee: m.committee, chamber: m.chamber, slot: m.slot, who: m.who })), floor: p.floor.on ? p.floor.who : {} };
  });
}

// One intern's part of a day's plan, in the order it happens.
export function scheduleFor(plan, username, cfg) {
  const out = [];
  const md = plan.media || { who: [], house: { who: [] }, senate: { who: [] } };
  const chs = [["H", md.house], ["S", md.senate]].filter(([, x]) => x && x.who.includes(username));
  const media = md.who.includes(username)
    ? { slot: "media", kind: "media", committee: chs.length === 2 ? "House and Senate media availabilities" : chs.length ? `${CHAMBER[chs[0][0]]} media availability` : "Media availability",
      time: chs.map(([c, x]) => x.time && (chs.length > 1 ? `${CHAMBER[c]} ${x.time}` : x.time)).filter(Boolean).join(", ") || md.time || "", place: "Streamed live on the House and Senate Facebook pages", note: md.note,
      partners: [...new Set([...(chs.length ? chs.flatMap(([, x]) => x.who) : md.who)])].filter((u) => u !== username), ref: { t: "media", ch: chs.length ? chs[0][0] : "A" } } : null;
  // Extra events (lunch, specialty meetings, …) and Top Dog have no report.
  const extras = (plan.events || []).filter((e) => e.who.includes(username)).map((e) => ({ slot: "ev-" + e.id, kind: "event", noReport: true, ref: { t: "ev", id: e.id }, committee: e.name, time: e.time, note: e.note, partners: e.who.filter((u) => u !== username) }));
  if (plan.topDog === username) extras.unshift({ slot: "topdog", kind: "event", noReport: true, committee: "Top Dog for the Day", time: "", note: "You’re Top Dog today: the lead intern will tell you what that day’s job is.", partners: [] });
  const done = (list) => [...list, ...(media ? [media] : []), ...extras];
  for (const m of plan.mtgs) if (m.cover && m.who.includes(username)) out.push({ slot: m.slot, kind: "committee", ...m, partners: m.who.filter((u) => u !== username), ref: { t: "mtg", id: m.id } });
  const fc = plan.floor.on && plan.floor.who[username];
  if (fc) {
    const f = { slot: "floor", kind: "floor", ref: { t: "floor" }, chamber: fc, committee: `${CHAMBER[fc]} floor time`, time: plan.floor.time || cfg.floorTime, place: cfg.rooms[fc] || "", when: plan.floor.when };
    const am = out.filter((x) => x.slot === "am"), pm = out.filter((x) => x.slot === "pm");
    const list = f.when === "before" ? [f, ...am, ...pm] : f.when === "after" ? [...am, ...pm, f] : [...am, f, ...pm];
    return done(list);
  }
  return done(out);
}

// What an intern sees on the Waggle tab: their sent assignments from the last week on.
export async function myDays(db, username, cfg, fromDay) {
  // Everything from the last week on, plus their three most recent sent days even if older (practice runs on past days).
  const rows = (await db.prepare("SELECT day, plan, sent FROM waggle_days ORDER BY day DESC LIMIT 120").all()).results || [];
  const out = [];
  let older = 0;
  for (const r of rows) {
    const sent = obj(r.sent);
    if (!sent[username]) continue;
    if (r.day < fromDay && ++older > 3) continue;
    const p = cleanPlan(obj(r.plan));
    const sched = scheduleFor(p, username, cfg);
    if (sched.length) out.push({ day: r.day, session: p.session, note: p.note, sentAt: sent[username], sched });
  }
  return out;
}

// ---------------------------------------------------------------- emails
const fmtDay = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }); };
const shell = (title, inner) => `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333;max-width:660px">
  <div style="background:#002147;color:#fff;padding:14px 18px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Waggle · Deseret Docket</div>
  <div style="padding:6px 18px 18px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px">
  <p style="font-size:18px;color:#002147;font-weight:700;margin:14px 0 6px">${esc(title)}</p>${inner}
  <p style="color:#8a929b;font-size:11px;letter-spacing:.03em;text-align:center;margin-top:18px">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
const billLink = (origin, f) => { const [s, n] = f.key.split("/"); return `${origin}/#bill-${s}-${n}`; };

export function assignmentEmail(origin, day, name, sched, note, from) {
  const blocks = sched.map((x) => {
    const head = x.kind === "floor" ? `${x.time ? esc(x.time) + " · " : ""}${esc(x.committee)}` : `${esc(x.time)} · ${esc(x.committee)}`;
    const flags = x.kind === "committee" && x.fx && x.fx.length
      ? `<div style="margin-top:8px;font-size:14px"><b style="color:#78081c">Flagged for the office (${x.fx.length})</b><ul style="margin:4px 0 0;padding-left:20px">${x.fx.map((f) =>
          `<li style="margin:3px 0"><a href="${billLink(origin, f)}" style="color:#2e4d6d;font-weight:600">${esc(shortNum(f.num) || "Bill")}</a> ${esc(f.title)}${f.why ? `<div style="color:#5b6672;font-size:13px">${esc(f.why)}</div>` : ""}</li>`).join("")}</ul></div>`
      : x.kind === "committee" ? `<div style="margin-top:6px;font-size:13px;color:#5b6672">Nothing on this agenda is flagged; note anything that touches the office.</div>`
      : x.kind === "media" ? `<div style="margin-top:6px;font-size:14px">${x.note ? esc(x.note) + "<br>" : ""}Watch it live or the recording, then open your report in Waggle: it pulls in the media availability summary, the bills that came up, and what was said about them.</div>`
      : x.kind === "event" && x.note ? `<div style="margin-top:6px;font-size:14px">${esc(x.note)}</div>` : "";
    const partners = x.partners && x.partners.length ? `<div style="font-size:13px;color:#5b6672">With ${esc(x.partners.join(", "))}</div>` : "";
    return `<div style="border:1px solid #dbe3ea;border-left:4px solid ${x.kind === "floor" ? "#e9d8a6" : "#3c5a78"};border-radius:6px;padding:10px 14px;margin:10px 0;background:#fff">
      <div style="font-weight:700;color:#002147;font-size:16px">${head}</div>
      ${x.place ? `<div style="font-size:14px">Room: ${esc(x.place)}</div>` : ""}${partners}
      ${x.url ? `<div style="font-size:14px;margin-top:4px"><a href="${esc(x.url)}" style="color:#2e4d6d">Open the agenda</a></div>` : ""}${flags}</div>`;
  }).join("");
  const html = shell(`Your assignments for ${fmtDay(day)}`, `<p>Hi ${esc((name || "").split(" ")[0] || "there")},</p>
    ${note ? `<div style="background:#ebf4f8;border-left:3px solid #3c5a78;padding:8px 12px;margin:8px 0;white-space:pre-wrap">${esc(note)}</div>` : ""}
    <p>Here’s where you’re headed. After each one, write your report in Deseret Docket: it starts filled in from the agenda and transcript, and you check it and add your notes.</p>
    ${blocks}
    <p><a href="${origin}/#waggle" style="display:inline-block;padding:9px 14px;border-radius:6px;background:#002147;color:#fff;text-decoration:none;font-weight:600">Open Waggle</a></p>
    <p style="color:#5b6672;font-size:13px">Sent by ${esc(from || "the lead intern")}. Reply to this email with questions.</p>`);
  const text = `Your assignments for ${fmtDay(day)}\n\n${note ? note + "\n\n" : ""}` + sched.map((x) => `${x.time || ""} ${x.committee}\n${x.place ? "Where: " + x.place + "\n" : ""}${x.url ? "Agenda: " + x.url + "\n" : ""}${(x.fx || []).map((f) => `  * ${shortNum(f.num)} ${f.title}${f.why ? " (" + f.why + ")" : ""}`).join("\n")}`).join("\n\n") + `\n\nBeeline: ${origin}/#waggle\n\nAttorney Work Product / Attorney-Client Communication\n`;
  return { subject: `Your Waggle assignments for ${fmtDay(day)}`, html, text };
}

export async function sendAssignments(env, db, origin, day, sender, only) {
  await ensureHive(db);
  const d = await getDay(db, day);
  if (!d) throw new Error("Save the plan first.");
  const cfg = await beeCfg(db);
  const interns = await internList(env, db);
  const sent = d.sent || {}, results = [];
  for (const it of interns) {
    if (only && only.length && !only.includes(it.username)) continue;
    const sched = scheduleFor(d.plan, it.username, cfg);
    if (!sched.length) continue;
    if (!it.email) { results.push({ username: it.username, name: it.name, error: "No email on their account" }); continue; }
    const m = assignmentEmail(origin, day, it.name, sched, d.plan.note, sender.name);
    const [r] = await sendEmail(env, db, [{ to: it.email, ...m, fromName: sender.name, replyTo: sender.email || undefined }], "waggle");
    sent[it.username] = now();
    results.push({ username: it.username, name: it.name, sent: r.sent, error: r.error });
  }
  await db.prepare("UPDATE waggle_days SET sent = ? WHERE day = ?").bind(JSON.stringify(sent), day).run();
  return { results, sent };
}

// ---------------------------------------------------------------- reports
function cleanReport(d) {
  d = d && typeof d === "object" ? d : {};
  const items = arr(d.items).slice(0, 80).map((x) => ({
    key: KEY_RE.test(String(x.key || "")) ? String(x.key) : "", num: one(x.num, 12), title: one(x.title, 200), flag: !!x.flag,
    auto: clip(String(x.auto || ""), 3000), ok: !!x.ok, note: clip(String(x.note || ""), 3000),
  }));
  const ref = d.ref && typeof d.ref === "object" ? d.ref : {};
  return {
    kind: ["floor", "media"].includes(d.kind) ? d.kind : "committee",
    ref: { committee: one(ref.committee, 120), chamber: one(ref.chamber, 2), time: one(ref.time, 40), place: one(ref.place, 120), url: /^https:\/\//.test(ref.url || "") ? clip(ref.url, 300) : "", mtg: one(ref.mtg, 60) },
    overview: clip(String(d.overview || ""), 3000), overviewOk: !!d.overviewOk,
    items, notes: clip(String(d.notes || ""), 6000), follow: clip(String(d.follow || ""), 3000),
  };
}
export async function listReports(db, day, username) {
  const rows = (await db.prepare(`SELECT * FROM waggle_reports WHERE day = ?${username ? " AND username = ?" : ""} ORDER BY submitted_at, updated_at`).bind(...(username ? [day, username] : [day])).all()).results || [];
  return rows.map((r) => ({ id: r.id, day: r.day, username: r.username, slot: r.slot, title: r.title, status: r.status, data: cleanReport(obj(r.data)), created_at: r.created_at, updated_at: r.updated_at, submitted_at: r.submitted_at }));
}
export async function saveReport(db, user, body) {
  const day = String(body.day || ""), slot = String(body.slot || "");
  if (!DAY_RE.test(day) || !SLOTS.includes(slot)) throw new Error("Pick the assignment first.");
  const data = cleanReport(body.data);
  const submit = body.status === "submitted";
  if (submit) {
    const left = data.items.filter((x) => !x.ok).length + (data.overview && !data.overviewOk ? 1 : 0);
    if (left) throw new Error(`Check off ${left === 1 ? "the last filled-in section" : `the ${left} filled-in sections`} before you send it.`);
  }
  const t = now();
  const cur = await db.prepare("SELECT id, status, submitted_at FROM waggle_reports WHERE day = ? AND username = ? AND slot = ?").bind(day, user.name, slot).first();
  const id = cur ? cur.id : [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const status = submit ? "submitted" : cur && cur.status === "submitted" ? "submitted" : "draft";
  const sub = submit ? (cur && cur.submitted_at) || t : cur ? cur.submitted_at : null;
  await db.prepare(`INSERT INTO waggle_reports (id, day, username, slot, title, data, status, created_at, updated_at, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(day, username, slot) DO UPDATE SET title=excluded.title, data=excluded.data, status=excluded.status, updated_at=excluded.updated_at, submitted_at=excluded.submitted_at`)
    .bind(id, day, user.name, slot, one(body.title || data.ref.committee, 160), JSON.stringify(data), status, t, t, sub).run();
  return (await listReports(db, day, user.name)).find((r) => r.slot === slot);
}

const nl = (s) => esc(s).replace(/\n/g, "<br>");
export function compiledHTML(origin, day, reports, names, note) {
  const order = { am: 0, floor: 1, pm: 2, media: 3, extra: 4 };
  const sub = reports.filter((r) => r.status === "submitted").sort((a, b) => order[a.slot] - order[b.slot] || a.title.localeCompare(b.title));
  const body = sub.map((r) => {
    const d = r.data, who = names[r.username] || r.username;
    const items = d.items.filter((x) => x.flag || x.note).concat(d.items.filter((x) => !x.flag && !x.note));
    return `<div style="border:1px solid #dbe3ea;border-left:4px solid ${d.kind === "floor" ? "#e9d8a6" : d.kind === "media" ? "#78081c" : "#3c5a78"};border-radius:6px;padding:10px 14px;margin:12px 0;background:#fff">
      <div style="font-weight:700;color:#002147;font-size:16px">${esc(d.ref.committee || r.title)}</div>
      <div style="font-size:13px;color:#5b6672">${esc([d.ref.time, d.ref.place].filter(Boolean).join(" · "))} · Report by <b>${esc(who)}</b>${d.ref.url ? ` · <a href="${esc(d.ref.url)}" style="color:#2e4d6d">${d.kind === "media" ? "Watch" : "Agenda"}</a>` : ""}</div>
      ${d.overview ? `<p style="margin:8px 0">${nl(d.overview)}</p>` : ""}
      ${items.length ? `<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:6px">${items.map((x, i) => `<tr style="background:${i % 2 ? "#eef6fa" : "#fff"}"><td style="padding:6px 8px;vertical-align:top;white-space:nowrap">${x.flag ? '<span style="color:#78081c;font-weight:700">Flagged:</span> ' : ""}${x.key ? `<a href="${billLink(origin, x)}" style="color:#2e4d6d;font-weight:600">${esc(shortNum(x.num))}</a>` : esc(x.num)}</td>
        <td style="padding:6px 8px"><b>${esc(x.title)}</b>${x.auto ? `<div style="color:#333">${nl(x.auto)}</div>` : ""}${x.note ? `<div style="margin-top:4px;padding:4px 8px;background:#fffdf2;border-left:3px solid #e9d8a6"><b>${esc(who.split(" ")[0])}:</b> ${nl(x.note)}</div>` : ""}</td></tr>`).join("")}</table>` : ""}
      ${d.notes ? `<p style="margin:10px 0 0"><b>Notes:</b> ${nl(d.notes)}</p>` : ""}
      ${d.follow ? `<p style="margin:6px 0 0;color:#78081c"><b>Follow up:</b> ${nl(d.follow)}</p>` : ""}</div>`;
  }).join("");
  const authors = [...new Set(sub.map((r) => names[r.username] || r.username))];
  const html = shell(`Intern reports for ${fmtDay(day)}`, `${note ? `<div style="background:#ebf4f8;border-left:3px solid #3c5a78;padding:8px 12px;margin:8px 0;white-space:pre-wrap">${esc(note)}</div>` : ""}
    <p>${sub.length} report${sub.length === 1 ? "" : "s"} from ${esc(authors.join(", ") || "the interns")}. Items marked “Flagged” were flagged as likely to affect the office.</p>${body}
    <p><a href="${origin}/#waggle-reports-${day}" style="color:#2e4d6d">See them in Deseret Docket</a></p>`);
  const text = `Intern reports for ${fmtDay(day)}\n\n${note ? note + "\n\n" : ""}` + sub.map((r) => {
    const d = r.data;
    return `${d.ref.committee || r.title} (${names[r.username] || r.username})\n${d.overview ? d.overview + "\n" : ""}${d.items.map((x) => `  ${x.flag ? "[flag] " : ""}${shortNum(x.num)} ${x.title}${x.auto ? "\n    " + x.auto : ""}${x.note ? "\n    Note: " + x.note : ""}`).join("\n")}${d.notes ? "\nNotes: " + d.notes : ""}${d.follow ? "\nFollow up: " + d.follow : ""}`;
  }).join("\n\n") + "\n\nAttorney Work Product / Attorney-Client Communication\n";
  return { subject: `Intern reports for ${fmtDay(day)}`, html, text, count: sub.length };
}

export async function deliver(env, db, origin, day, sender, to, note, names) {
  await ensureHive(db);
  const list = [...new Set(arr(to).map((e) => one(e, 120).toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, 10);
  if (!list.length) throw new Error("Pick who gets the reports (Waggle → Settings). The Chief Deputy Attorney General and the Director of External Relations are on the list by default once their accounts have that section and an email.");
  const reports = await listReports(db, day);
  const m = compiledHTML(origin, day, reports, names, clip(String(note || "").trim(), 1500));
  if (!m.count) throw new Error("No reports have been sent in for this day yet.");
  const res = await sendEmail(env, db, [{ to: list, subject: m.subject, html: m.html, text: m.text, fromName: sender.name, replyTo: sender.email || undefined }], "waggle-reports");
  const d = (await getDay(db, day)) || { delivered: {} };
  const delivered = { at: now(), by: sender.name, to: list, count: m.count };
  if (await db.prepare("SELECT day FROM waggle_days WHERE day = ?").bind(day).first()) await db.prepare("UPDATE waggle_days SET delivered = ? WHERE day = ?").bind(JSON.stringify(delivered), day).run();
  else await db.prepare("INSERT INTO waggle_days (day, session, plan, by, at, sent, delivered) VALUES (?, '', '{}', ?, ?, '{}', ?)").bind(day, sender.name, now(), JSON.stringify(delivered)).run();
  return { delivered, results: res, prev: d.delivered };
}

// ---------------------------------------------------------------- committee requests
// The day before, each intern can ask for the committee(s) they'd like the next day, with an optional note, until the
// cutoff (Waggle → Settings, default 5 p.m. the day before, Mountain time). The lead intern sees them when assigning, and
// Auto-rotate gives them to whoever asked when that doesn't throw off the fairness balance.
function mtParts(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
const prevDay = (day) => new Date(Date.parse(day + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
export function requestsOpen(day, cfg, now = new Date()) {
  const t = mtParts(now), cut = prevDay(day);
  return t.ymd < cut || (t.ymd === cut && t.hm < (cfg.reqCutoff || "17:00"));
}
export async function listRequests(db, day, username) {
  const rows = (await db.prepare(`SELECT * FROM waggle_requests WHERE day = ?${username ? " AND username = ?" : ""}`).bind(...(username ? [day, username] : [day])).all()).results || [];
  return rows.map((r) => ({ day: r.day, username: r.username, mtgs: arr(JSON.parse(r.mtgs || "[]")).map(String).slice(0, 10), note: r.note || "", at: r.at }));
}
export async function saveRequest(db, user, body, cfg) {
  const day = String(body.day || "");
  if (!DAY_RE.test(day)) throw new Error("Pick a day.");
  if (!requestsOpen(day, cfg)) throw new Error(`Requests for that day closed at ${cfg.reqCutoff} the day before.`);
  const mtgs = [...new Set(arr(body.mtgs).map((x) => one(x, 40)).filter(Boolean))].slice(0, 10);
  if (!mtgs.length) { await db.prepare("DELETE FROM waggle_requests WHERE day = ? AND username = ?").bind(day, user.name).run(); return null; }
  await db.prepare(`INSERT INTO waggle_requests (day, username, mtgs, note, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(day, username) DO UPDATE SET mtgs=excluded.mtgs, note=excluded.note, at=excluded.at`)
    .bind(day, user.name, JSON.stringify(mtgs), one(body.note, 300), now()).run();
  return (await listRequests(db, day, user.name))[0] || null;
}

// ---------------------------------------------------------------- swaps and hand-offs
// An intern who can't make an assignment offers it to the whole intern group (a hand-off: the first to accept takes it
// over and everyone else's copy closes) or asks one intern to trade (a swap: it changes only when that intern accepts).
// The lead intern and both interns are emailed when it changes hands; the lead can cancel an open request or reverse a
// finished one. Every step is logged. ref = which assignment: { t: "mtg", id } · { t: "floor" } · { t: "media", ch } · { t: "ev", id }
function cleanRef(r) {
  r = r && typeof r === "object" ? r : {};
  if (r.t === "mtg" || r.t === "ev") return one(r.id, 40) ? { t: r.t, id: one(r.id, 40) } : null;
  if (r.t === "floor") return { t: "floor" };
  if (r.t === "media" && ["H", "S", "A"].includes(r.ch)) return { t: "media", ch: r.ch };
  return null;
}
export function refHolds(plan, ref, u) {
  if (!ref) return false;
  if (ref.t === "mtg") { const m = plan.mtgs.find((x) => x.id === ref.id); return !!m && m.cover && m.who.includes(u); }
  if (ref.t === "floor") return plan.floor.on && !!plan.floor.who[u];
  if (ref.t === "media") return ref.ch === "A" ? plan.media.who.includes(u) && !plan.media.house.who.includes(u) && !plan.media.senate.who.includes(u) : (ref.ch === "H" ? plan.media.house : plan.media.senate).who.includes(u);
  if (ref.t === "ev") { const e = plan.events.find((x) => x.id === ref.id); return !!e && e.who.includes(u); }
  return false;
}
export function refName(plan, ref) {
  if (!ref) return "an assignment";
  if (ref.t === "mtg") { const m = plan.mtgs.find((x) => x.id === ref.id); return m ? `${m.time ? m.time + " " : ""}${m.committee}` : "a committee meeting"; }
  if (ref.t === "floor") return "floor time";
  if (ref.t === "media") return ref.ch === "H" ? "the House media availability" : ref.ch === "S" ? "the Senate media availability" : "the media availability";
  const e = plan.events.find((x) => x.id === ref.id); return e ? e.name : "an event";
}
// Moves one assignment from one intern to another (floor time keeps its chamber).
function moveRef(plan, ref, from, to) {
  const swapIn = (l) => [...new Set(l.map((u) => (u === from ? to : u)))];
  if (ref.t === "mtg") { const m = plan.mtgs.find((x) => x.id === ref.id); if (m) m.who = swapIn(m.who); }
  else if (ref.t === "floor") { const c = plan.floor.who[from]; delete plan.floor.who[from]; if (c) plan.floor.who[to] = c; }
  else if (ref.t === "media") {
    if (ref.ch === "H") plan.media.house.who = swapIn(plan.media.house.who);
    else if (ref.ch === "S") plan.media.senate.who = swapIn(plan.media.senate.who);
    plan.media.who = ref.ch === "A" ? swapIn(plan.media.who) : [...new Set([...plan.media.who.filter((u) => u !== from || plan.media.house.who.includes(from) || plan.media.senate.who.includes(from)), ...plan.media.house.who, ...plan.media.senate.who])];
  } else if (ref.t === "ev") { const e = plan.events.find((x) => x.id === ref.id); if (e) e.who = swapIn(e.who); }
}
const rowSwap = (r) => ({ id: r.id, day: r.day, kind: r.kind, from: r.from_user, to: r.to_user || "", ref: obj(r.ref), ref2: obj(r.ref2), note: r.note || "", status: r.status, at: r.at, done_at: r.done_at, done_by: r.done_by, log: arr(JSON.parse(r.log || "[]")) });
export async function listSwaps(db, { day = "", since = "" } = {}) {
  const rows = day ? (await db.prepare("SELECT * FROM waggle_swaps WHERE day = ? ORDER BY at DESC").bind(day).all()).results || []
    : (await db.prepare("SELECT * FROM waggle_swaps WHERE day >= ? ORDER BY at DESC LIMIT 200").bind(since || "0000").all()).results || [];
  return rows.map(rowSwap);
}
async function getSwap(db, id) { const r = await db.prepare("SELECT * FROM waggle_swaps WHERE id = ?").bind(id).first(); return r ? rowSwap(r) : null; }
async function putSwap(db, x) {
  await db.prepare(`INSERT INTO waggle_swaps (id, day, kind, from_user, to_user, ref, ref2, note, status, at, done_at, done_by, log) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status, to_user=excluded.to_user, done_at=excluded.done_at, done_by=excluded.done_by, log=excluded.log`)
    .bind(x.id, x.day, x.kind, x.from, x.to || null, JSON.stringify(x.ref), JSON.stringify(x.ref2 || {}), x.note, x.status, x.at, x.done_at || null, x.done_by || null, JSON.stringify(x.log.slice(-40))).run();
}
async function writePlan(db, day, plan, by) {
  await db.prepare("UPDATE waggle_days SET plan = ?, by = ?, at = ? WHERE day = ?").bind(JSON.stringify(cleanPlan(plan)), by, now(), day).run();
}
async function leadEmails(env, db) {
  const all = await accountsWithEmail(db);
  const rows = (await db.prepare("SELECT username, section, perms, role FROM users WHERE disabled = 0").all()).results || [];
  const leads = new Set(rows.filter((r) => r.section === "ex-lead-intern" || !!obj(r.perms).waggle).map((r) => r.username));
  return all.filter((a) => leads.has(a.username)).map((a) => a.email);
}
async function swapMail(env, db, origin, to, subject, lines) {
  const list = [...new Set(to.filter((e) => EMAIL_RE.test(e || "")))];
  if (!list.length) return;
  const html = shell(subject, `${lines.map((l) => `<p>${esc(l)}</p>`).join("")}<p><a href="${origin}/#waggle-mine" style="display:inline-block;padding:9px 14px;border-radius:6px;background:#002147;color:#fff;text-decoration:none;font-weight:600">Open Waggle</a></p>`);
  try { await sendEmail(env, db, list.map((e) => ({ to: [e], cc: [], subject, html, text: lines.join("\n\n") + `\n\n${origin}/#waggle-mine` })), "waggle-swap"); } catch { /* the Outbox keeps it */ }
}
export async function swapRequest(env, db, origin, user, body) {
  const day = String(body.day || "");
  if (!DAY_RE.test(day)) throw new Error("Pick a day.");
  const d = await getDay(db, day);
  if (!d) throw new Error("There’s no plan for that day.");
  const ref = cleanRef(body.ref);
  if (!refHolds(d.plan, ref, user.name)) throw new Error("That assignment isn’t yours anymore.");
  const kind = body.kind === "swap" ? "swap" : "handoff";
  const interns = await internList(env, db);
  const nm = (u) => (interns.find((i) => i.username === u) || {}).name || u;
  let to = "", ref2 = null;
  if (kind === "swap") {
    to = String(body.to || ""); ref2 = cleanRef(body.ref2);
    if (!interns.some((i) => i.username === to) || to === user.name) throw new Error("Pick the intern to trade with.");
    if (!refHolds(d.plan, ref2, to)) throw new Error(`${nm(to)} doesn’t have that assignment.`);
  }
  if (await db.prepare("SELECT 1 FROM waggle_swaps WHERE day = ? AND from_user = ? AND ref = ? AND status = 'open'").bind(day, user.name, JSON.stringify(ref)).first()) throw new Error("You already asked about that one. Cancel it first to ask again.");
  const t = now();
  const x = { id: [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join(""), day, kind, from: user.name, to, ref, ref2, note: one(body.note, 300), status: "open", at: t,
    log: [{ at: t, by: user.name, what: kind === "swap" ? `asked ${nm(to)} to trade ${refName(d.plan, ref)} for ${refName(d.plan, ref2)}` : `offered ${refName(d.plan, ref)} to the intern group` }] };
  await putSwap(db, x);
  const what = refName(d.plan, ref);
  if (kind === "swap") {
    const it = interns.find((i) => i.username === to);
    await swapMail(env, db, origin, [it && it.email], `${nm(user.name)} asks to trade assignments on ${fmtDay(day)}`, [`${nm(user.name)} would like to trade: you take ${what}, and they take your ${refName(d.plan, ref2)}.`, x.note ? `Their note: ${x.note}` : "", "Accept or decline it in Waggle. Nothing changes unless you accept."].filter(Boolean));
  } else {
    await swapMail(env, db, origin, interns.filter((i) => i.username !== user.name && i.email).map((i) => i.email), `Can you take ${what} on ${fmtDay(day)}?`, [`${nm(user.name)} needs someone to take over ${what} on ${fmtDay(day)}.`, x.note ? `Their note: ${x.note}` : "", "The first intern to accept it in Waggle takes it over."].filter(Boolean));
  }
  return x;
}
export async function swapAct(env, db, origin, user, body, lead) {
  const x = await getSwap(db, String(body.id || ""));
  if (!x) throw new Error("That request is gone.");
  const act = String(body.action || "");
  const d = await getDay(db, x.day);
  if (!d) throw new Error("There’s no plan for that day.");
  const interns = await internList(env, db);
  const nm = (u) => (interns.find((i) => i.username === u) || {}).name || u;
  const em = (u) => (interns.find((i) => i.username === u) || {}).email || "";
  const t = now(), plan = d.plan, what = refName(plan, x.ref);
  if (act === "accept") {
    if (x.status !== "open") throw new Error(x.status === "accepted" ? `${nm(x.done_by)} already took it.` : "That request is closed.");
    if (x.kind === "swap" && user.name !== x.to) throw new Error("Only the intern it was sent to can accept a trade.");
    if (x.kind === "handoff" && (user.name === x.from || !interns.some((i) => i.username === user.name))) throw new Error("Another intern has to take it over.");
    if (!refHolds(plan, x.ref, x.from)) { x.status = "closed"; x.log.push({ at: t, by: "Waggle", what: "closed: the assignment changed in the meantime" }); await putSwap(db, x); throw new Error("That assignment changed in the meantime, so the request was closed."); }
    if (x.kind === "swap") {
      if (!refHolds(plan, x.ref2, x.to)) throw new Error("Your side of the trade changed in the meantime. Ask the lead intern.");
      moveRef(plan, x.ref, x.from, "__tmp__"); moveRef(plan, x.ref2, x.to, x.from); moveRef(plan, x.ref, "__tmp__", x.to);
    } else {
      if (refHolds(plan, x.ref, user.name)) throw new Error("You already have that assignment.");
      moveRef(plan, x.ref, x.from, user.name); x.to = user.name;
    }
    x.status = "accepted"; x.done_at = t; x.done_by = user.name;
    x.log.push({ at: t, by: user.name, what: x.kind === "swap" ? "accepted the trade" : `took over ${what}` });
    await writePlan(db, x.day, plan, `${user.name} (via ${x.kind === "swap" ? "trade" : "hand-off"})`);
    // The new holder sees the day on My assignments even if nothing else was sent to them.
    const sent = d.sent || {}; if (!sent[user.name]) { sent[user.name] = t; await db.prepare("UPDATE waggle_days SET sent = ? WHERE day = ?").bind(JSON.stringify(sent), x.day).run(); }
    await putSwap(db, x);
    const line = x.kind === "swap" ? `${nm(x.to)} and ${nm(x.from)} traded on ${fmtDay(x.day)}: ${nm(x.to)} now has ${what}; ${nm(x.from)} now has ${refName(plan, x.ref2)}.` : `${nm(user.name)} took over ${what} on ${fmtDay(x.day)} from ${nm(x.from)}.`;
    await swapMail(env, db, origin, [...(await leadEmails(env, db)), em(x.from), em(x.to)], x.kind === "swap" ? "Trade accepted" : `${what}: handed off`, [line]);
    return x;
  }
  if (act === "cancel") {
    if (x.status !== "open") throw new Error("That request is already closed.");
    if (!(lead || user.name === x.from || (x.kind === "swap" && user.name === x.to))) throw new Error("Only the intern who asked, or the lead intern, can cancel it.");
    x.status = user.name === x.to && x.kind === "swap" ? "declined" : "cancelled"; x.done_at = t; x.done_by = user.name;
    x.log.push({ at: t, by: user.name, what: x.status === "declined" ? "declined the trade" : "cancelled the request" });
    await putSwap(db, x);
    if (x.status === "declined") await swapMail(env, db, origin, [em(x.from)], "Trade declined", [`${nm(x.to)} declined your trade for ${what} on ${fmtDay(x.day)}.`]);
    return x;
  }
  if (act === "reverse") {
    if (!lead) throw new Error("Only the lead intern can reverse a swap.");
    if (x.status !== "accepted") throw new Error("Only an accepted swap or hand-off can be reversed.");
    if (x.kind === "swap") {
      if (!refHolds(plan, x.ref, x.to) || !refHolds(plan, x.ref2, x.from)) throw new Error("The plan changed since, so it can’t be reversed automatically. Change the assignments on Plan a day.");
      moveRef(plan, x.ref, x.to, "__tmp__"); moveRef(plan, x.ref2, x.from, x.to); moveRef(plan, x.ref, "__tmp__", x.from);
    } else {
      if (!refHolds(plan, x.ref, x.to)) throw new Error("The plan changed since, so it can’t be reversed automatically. Change the assignments on Plan a day.");
      moveRef(plan, x.ref, x.to, x.from);
    }
    x.status = "reversed"; x.done_at = t; x.done_by = user.name;
    x.log.push({ at: t, by: user.name, what: "reversed it" });
    await writePlan(db, x.day, plan, `${user.name} (reversed a ${x.kind === "swap" ? "trade" : "hand-off"})`);
    await putSwap(db, x);
    await swapMail(env, db, origin, [em(x.from), em(x.to)], "The lead intern reversed a change", [`The lead intern put ${what} on ${fmtDay(x.day)} back the way it was: ${x.kind === "swap" ? `${nm(x.from)} and ${nm(x.to)} have their original assignments again` : `${nm(x.from)} has it again`}.`]);
    return x;
  }
  throw new Error("Unknown action");
}

// Everyone's assignments for a day, for the trade picker: [{ username, items: [{ ref, name }] }].
export function assignmentsOf(plan) {
  const by = {};
  const add = (u, ref) => { (by[u] = by[u] || []).push({ ref, name: refName(plan, ref) }); };
  for (const m of plan.mtgs) if (m.cover) for (const u of m.who) add(u, { t: "mtg", id: m.id });
  if (plan.floor.on) for (const u of Object.keys(plan.floor.who)) add(u, { t: "floor" });
  for (const u of plan.media.house.who) add(u, { t: "media", ch: "H" });
  for (const u of plan.media.senate.who) add(u, { t: "media", ch: "S" });
  for (const u of plan.media.who) if (!plan.media.house.who.includes(u) && !plan.media.senate.who.includes(u)) add(u, { t: "media", ch: "A" });
  for (const e of plan.events) for (const u of e.who) add(u, { t: "ev", id: e.id });
  return Object.entries(by).map(([username, items]) => ({ username, items }));
}
