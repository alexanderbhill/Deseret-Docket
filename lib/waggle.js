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
const CFG_DEFAULT = { to: null, floorTime: "11:00 a.m.", floorWhen: "between", rooms: { H: "House chamber, Capitol 3rd floor", S: "Senate chamber, Capitol 3rd floor" } };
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
  const cfg = { ...CFG_DEFAULT, ...v, rooms: { ...CFG_DEFAULT.rooms, ...(v.rooms || {}) } };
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
    cover: !!m.cover, who: users(m.who), flags: keys(m.flags), unflags: keys(m.unflags),
    fx: arr(m.fx).map(cleanFlag).filter(Boolean).slice(0, 60), items: Math.max(0, Math.min(200, +m.items || 0)),
  })).filter((m) => m.id && m.committee);
  const fw = p.floor && typeof p.floor === "object" ? p.floor : {};
  const fwho = {};
  for (const [u, c] of Object.entries(fw.who || {})) if (USER_RE.test(u) && ["H", "S"].includes(c)) fwho[u] = c;
  return {
    session: one(p.session, 10), mtgs,
    floor: { on: fw.on !== false, time: one(fw.time, 40), when: ["before", "between", "after"].includes(fw.when) ? fw.when : "between", who: fwho },
    // Media availabilities: who watches the House and/or Senate leaders' media availability and reports on it.
    media: (() => { const md = p.media && typeof p.media === "object" ? p.media : {}; return { on: !!md.on || users(md.who).length > 0, who: users(md.who), time: one(md.time, 40), note: one(md.note, 300) }; })(),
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
    return { day: r.day, sent: Object.keys(obj(r.sent)).length > 0, media: p.media.who, mtgs: p.mtgs.filter((m) => m.cover && m.who.length).map((m) => ({ committee: m.committee, chamber: m.chamber, slot: m.slot, who: m.who })), floor: p.floor.on ? p.floor.who : {} };
  });
}

// One intern's part of a day's plan, in the order it happens.
export function scheduleFor(plan, username, cfg) {
  const out = [];
  const media = plan.media && plan.media.who.includes(username)
    ? { slot: "media", kind: "media", committee: "Media availability", time: plan.media.time || "", place: "Streamed live on the House and Senate Facebook pages", note: plan.media.note, partners: plan.media.who.filter((u) => u !== username) } : null;
  for (const m of plan.mtgs) if (m.cover && m.who.includes(username)) out.push({ slot: m.slot, kind: "committee", ...m, partners: m.who.filter((u) => u !== username) });
  const fc = plan.floor.on && plan.floor.who[username];
  if (fc) {
    const f = { slot: "floor", kind: "floor", chamber: fc, committee: `${CHAMBER[fc]} floor time`, time: plan.floor.time || cfg.floorTime, place: cfg.rooms[fc] || "", when: plan.floor.when };
    const am = out.filter((x) => x.slot === "am"), pm = out.filter((x) => x.slot === "pm");
    const list = f.when === "before" ? [f, ...am, ...pm] : f.when === "after" ? [...am, ...pm, f] : [...am, f, ...pm];
    return media ? [...list, media] : list;
  }
  return media ? [...out, media] : out;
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
  <div style="background:#002147;color:#fff;padding:14px 18px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">🐝 Waggle · Deseret Docket</div>
  <div style="padding:6px 18px 18px;background:#fffdf2;border:1px solid #dbe3ea;border-top:0;border-radius:0 0 8px 8px">
  <p style="font-size:18px;color:#002147;font-weight:700;margin:14px 0 6px">${esc(title)}</p>${inner}
  <p style="color:#8a929b;font-size:11px;letter-spacing:.03em;text-align:center;margin-top:18px">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
const billLink = (origin, f) => { const [s, n] = f.key.split("/"); return `${origin}/#bill-${s}-${n}`; };

export function assignmentEmail(origin, day, name, sched, note, from) {
  const blocks = sched.map((x) => {
    const head = x.kind === "floor" ? `${x.time ? esc(x.time) + " · " : ""}${esc(x.committee)}` : `${esc(x.time)} · ${esc(x.committee)}`;
    const flags = x.kind === "committee" && x.fx && x.fx.length
      ? `<div style="margin-top:8px;font-size:14px"><b style="color:#78081c">⚑ Flagged for the office (${x.fx.length})</b><ul style="margin:4px 0 0;padding-left:20px">${x.fx.map((f) =>
          `<li style="margin:3px 0"><a href="${billLink(origin, f)}" style="color:#2e4d6d;font-weight:600">${esc(shortNum(f.num) || "Bill")}</a> ${esc(f.title)}${f.why ? `<div style="color:#5b6672;font-size:13px">${esc(f.why)}</div>` : ""}</li>`).join("")}</ul></div>`
      : x.kind === "committee" ? `<div style="margin-top:6px;font-size:13px;color:#5b6672">Nothing on this agenda is flagged; note anything that touches the office.</div>`
      : x.kind === "media" ? `<div style="margin-top:6px;font-size:14px">${x.note ? esc(x.note) + "<br>" : ""}Watch it live or the recording, then open your report in Waggle: it pulls in the media availability summary, the bills that came up, and what was said about them.</div>` : "";
    const partners = x.partners && x.partners.length ? `<div style="font-size:13px;color:#5b6672">With ${esc(x.partners.join(", "))}</div>` : "";
    return `<div style="border:1px solid #dbe3ea;border-left:4px solid ${x.kind === "floor" ? "#e9d8a6" : "#3c5a78"};border-radius:6px;padding:10px 14px;margin:10px 0;background:#fff">
      <div style="font-weight:700;color:#002147;font-size:16px">${head}</div>
      ${x.place ? `<div style="font-size:14px">📍 ${esc(x.place)}</div>` : ""}${partners}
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
      ${items.length ? `<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:6px">${items.map((x, i) => `<tr style="background:${i % 2 ? "#eef6fa" : "#fff"}"><td style="padding:6px 8px;vertical-align:top;white-space:nowrap">${x.flag ? '<span style="color:#78081c">⚑</span> ' : ""}${x.key ? `<a href="${billLink(origin, x)}" style="color:#2e4d6d;font-weight:600">${esc(shortNum(x.num))}</a>` : esc(x.num)}</td>
        <td style="padding:6px 8px"><b>${esc(x.title)}</b>${x.auto ? `<div style="color:#333">${nl(x.auto)}</div>` : ""}${x.note ? `<div style="margin-top:4px;padding:4px 8px;background:#fffdf2;border-left:3px solid #e9d8a6"><b>${esc(who.split(" ")[0])}:</b> ${nl(x.note)}</div>` : ""}</td></tr>`).join("")}</table>` : ""}
      ${d.notes ? `<p style="margin:10px 0 0"><b>Notes:</b> ${nl(d.notes)}</p>` : ""}
      ${d.follow ? `<p style="margin:6px 0 0;color:#78081c"><b>Follow up:</b> ${nl(d.follow)}</p>` : ""}</div>`;
  }).join("");
  const authors = [...new Set(sub.map((r) => names[r.username] || r.username))];
  const html = shell(`Intern reports for ${fmtDay(day)}`, `${note ? `<div style="background:#ebf4f8;border-left:3px solid #3c5a78;padding:8px 12px;margin:8px 0;white-space:pre-wrap">${esc(note)}</div>` : ""}
    <p>${sub.length} report${sub.length === 1 ? "" : "s"} from ${esc(authors.join(", ") || "the interns")}. Items marked ⚑ were flagged as likely to affect the office.</p>${body}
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
