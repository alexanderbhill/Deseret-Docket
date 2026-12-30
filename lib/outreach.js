// Outreach: the office's relationship work during (and between) sessions.
//   meet       meetings with legislators and staff: when, who, which bills, what was said, a follow-up date
//   ask        what the office asked a legislator for, what they committed to, and when to follow up
//   testimony  committee testimony drafts (built from the bill's office information) and who's testifying
//   amend      amendment language requests tied to specific bill lines
//   other      anything else worth a line in the log
//   todo       the to-do list: something to do, for whom and by when; checking it off puts it in the activity log
//   interim    interim committee study items that touch the office
//   review     a draft out for the divisions' comments and back to the drafter (see review.js)
//   wish       the wish list
//   rumor      bills someone heard are coming
// subj: what an entry is about when it isn't a bill or bill file yet. Entries with the same subj are one line on the
// Outreach page, and are tied to the bill together once there is one (POST /api/outreach { action: "link" }).
// dueDone: the follow-up date on an ask or amendment was checked off the to-do list (the ask itself can still be open).
// Everything is one table (outreach) with a kind and a JSON body; fields are cleaned here.
import { sendEmail } from "./hive.js";
import { stripTokens, reviewTick } from "./review.js";

const KEY_RE = /^\d{4}[A-Z0-9]{2,4}\/[A-Z0-9-]{2,24}$/;
const LEG_RE = /^[A-Z0-9]{2,12}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COM_RE = /^[A-Z0-9]{2,12}$/;
const DIV_RE = /^[a-z]{2}-[a-z0-9-]{2,40}$/;

const txt = (n) => (v) => String(v ?? "").trim().slice(0, n);
const date = (v) => (DATE_RE.test(String(v || "")) ? String(v) : "");
const list = (re, max) => (v) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((x) => re.test(x)))].slice(0, max);
const one = (re) => (v) => (re.test(String(v || "")) ? String(v) : "");
const pick = (opts, dflt) => (v) => (opts.includes(v) ? v : dflt);
const names = (v) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 60)).filter(Boolean))].slice(0, 12);

export const KINDS = {
  meet: { date, mode: pick(["person", "call", "email", "text", "event", "hallway"], "person"), legs: list(LEG_RE, 20), others: txt(300), who: names, bills: list(KEY_RE, 20), topic: txt(200), subj: txt(240), notes: txt(4000), followup: date, done: (v) => !!v },
  ask: { leg: one(LEG_RE), bill: one(KEY_RE), type: pick(["amendment", "hold", "sponsor", "vote", "meeting", "other"], "other"), ask: txt(600),
    status: pick(["open", "committed", "done", "declined"], "open"), committed: txt(600), due: date, dueDone: (v) => !!v, subj: txt(240), owner: txt(60), notes: txt(2000) },
  testimony: { bill: one(KEY_RE), hearing: txt(200), com: txt(160), when: txt(40), testifier: txt(80), text: txt(8000), status: pick(["draft", "final", "given"], "draft"), signup: (v) => !!v },
  amend: { bill: one(KEY_RE), lines: txt(200), change: txt(3000), why: txt(1500), from: txt(120),
    status: pick(["idea", "requested", "drafted", "adopted", "dropped"], "idea"), subj: txt(240), owner: txt(60), due: date, dueDone: (v) => !!v },
  other: { date, bills: list(KEY_RE, 20), subj: txt(240), what: txt(300), notes: txt(4000), owner: txt(60), followup: date, done: (v) => !!v },
  todo: { text: txt(300), bill: one(KEY_RE), subj: txt(240), due: date, owner: txt(60), done: (v) => !!v },
  interim: { com: one(COM_RE), date, topic: txt(300), division: one(DIV_RE), owner: txt(60), notes: txt(3000), link: (v) => (/^https:\/\/[^\s"<>]{4,400}$/.test(String(v || "")) ? String(v) : ""),
    status: pick(["watch", "prepping", "presented", "done"], "watch") },
  review: { bill: one(KEY_RE), wish: one(/^[0-9a-f]{16}$/), rumor: one(/^[0-9a-f]{16}$/), label: txt(40), title: txt(240), version: txt(60), from: txt(120), fromRole: pick(["drafter", "sponsor", "stakeholder", "office"], "drafter"),
    fromEmail: (v) => (/^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}$/.test(String(v || "").trim()) ? String(v).trim() : ""), legs: list(LEG_RE, 6), received: date,
    link: (v) => (/^https:\/\/[^\s"<>]{4,600}$/.test(String(v || "")) ? String(v) : ""), owner: txt(60), divisions: list(DIV_RE, 30), due: date, backBy: date,
    notes: txt(3000), closed: (v) => !!v },
};

// The wish list: what the office (or a client agency, or an outside group) wants changed in a future session, and
// the language for it, from idea to a numbered bill.
KINDS.wish = { list: pick(["office", "client", "outside"], "office"), priority: (v) => !!v, todo: txt(120), team: txt(120), division: one(DIV_RE),
  summary: txt(300), details: txt(4000), next: txt(1000), poc: txt(200),
  status: pick(["idea", "drafting", "ready", "sent", "filed", "numbered", "passed", "parked"], "idea"),
  session: (v) => (/^\d{4}[A-Z0-9]{2,4}$/.test(String(v || "")) ? String(v) : ""), sponsor: one(LEG_RE), drafter: txt(120),
  drafterEmail: (v) => (/^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}$/.test(String(v || "").trim()) ? String(v).trim() : ""),
  bill: one(KEY_RE), language: txt(20000), sent: date, sentTo: txt(400) };

// Rumor bills (Interim → Rumor bills): a bill someone heard is coming, before there's a bill file. Who's
// carrying it, how the office heard, how sure it is, and the divisions it would touch. It can go to the divisions
// through Draft review, and it's linked to the bill file once one opens.
KINDS.rumor = { summary: txt(300), details: txt(3000), heard: date, source: txt(300), confidence: pick(["whisper", "likely", "confirmed"], "whisper"),
  sponsor: one(LEG_RE), legs: list(LEG_RE, 6), divisions: list(DIV_RE, 12), keywords: txt(200),
  status: pick(["heard", "watching", "confirmed", "filed", "numbered", "dead"], "heard"), bill: one(KEY_RE), owner: txt(60),
  session: (v) => (/^\d{4}[A-Z0-9]{2,4}$/.test(String(v || "")) ? String(v) : ""), notes: txt(3000) };
// The between-sessions kinds. They're part of Outreach; an older account can have these without the rest of it.
export const INTERIM_KINDS = ["wish", "rumor", "interim"];

export async function ensureOutreach(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS outreach (id TEXT PRIMARY KEY, kind TEXT, data TEXT, by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT, reminded TEXT)`).run();
}
export function cleanItem(kind, d) {
  const spec = KINDS[kind];
  const out = {};
  for (const [f, fn] of Object.entries(spec)) out[f] = fn(d ? d[f] : undefined);
  return out;
}
export async function listOutreach(db) {
  await ensureOutreach(db);
  const rows = (await db.prepare("SELECT * FROM outreach ORDER BY updated_at DESC LIMIT 3000").all()).results || [];
  return rows.map((r) => { let d; try { d = JSON.parse(r.data || "{}"); } catch { d = {}; } if (r.kind === "review") d = stripTokens(d); return { id: r.id, kind: r.kind, ...d, by: r.by, created_at: r.created_at, updated_by: r.updated_by, updated_at: r.updated_at }; });
}

// Follow-up reminders: an open ask, an unfinished amendment, or a meeting follow-up whose date has come, emailed once
// (on or after that date) to the person it's assigned to when they have an account with an email address.
export async function outreachTick(env, db, origin) {
  await ensureOutreach(db);
  const today = new Date(Date.now() - 7 * 3600e3).toISOString().slice(0, 10); // Mountain time, near enough
  const rows = (await db.prepare("SELECT * FROM outreach WHERE kind IN ('ask','amend','meet','other','todo')").all()).results || [];
  const users = (await db.prepare("SELECT username, name, email FROM users WHERE disabled = 0 AND email <> ''").all()).results || [];
  const emailFor = (who) => { const w = String(who || "").toLowerCase(); const u = users.find((x) => x.username.toLowerCase() === w || (x.name || "").toLowerCase() === w); return u ? u.email : ""; };
  let n = 0;
  for (const r of rows) {
    let d; try { d = JSON.parse(r.data || "{}"); } catch { continue; }
    const due = ["meet", "other"].includes(r.kind) ? d.followup : d.due;
    const open = !d.dueDone && (r.kind === "ask" ? ["open", "committed"].includes(d.status) : r.kind === "amend" ? !["adopted", "dropped"].includes(d.status) : !d.done);
    if (!due || due > today || !open || r.reminded === due) continue;
    const owner = r.kind === "meet" ? (d.who || [])[0] || r.by : d.owner || r.by;
    const to = emailFor(owner);
    if (to) {
      const what = r.kind === "ask" ? `Follow up on the ask: ${d.ask}` : r.kind === "amend" ? `Amendment ${d.lines ? "(" + d.lines + ") " : ""}is ${d.status}: ${d.change}` : r.kind === "todo" ? d.text : `Follow up: ${d.topic || d.what || "(no topic)"}`;
      const subj = `Deseret Docket follow-up due ${due}`;
      const link = `${origin}/#outreach`;
      const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      const html = `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333;max-width:600px"><div style="background:#002147;color:#fff;padding:12px 16px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Outreach follow-up</div><div style="border:1px solid #dbe3ea;border-top:0;padding:16px;border-radius:0 0 8px 8px"><p>${esc(what)}</p><p style="color:#5b6672;font-size:14px">Due ${esc(due)}</p><p><a href="${link}" style="color:#2e4d6d">Open it in Deseret Docket</a></p><p style="color:#8a929b;font-size:11.5px">Attorney Work Product / Attorney-Client Communication</p></div></div>`;
      try { await sendEmail(env, db, [{ to: [to], cc: [], subject: subj, html, text: `${what}\nDue ${due}\n${link}` }], "outreach"); n++; } catch { /* outbox keeps it */ }
    }
    await db.prepare("UPDATE outreach SET reminded = ? WHERE id = ?").bind(due, r.id).run();
  }
  try { n += await reviewTick(env, db, origin); } catch { /* reminders never block the rest */ }
  return n;
}

// ---------------------------------------------------------------- Outreach → Birthdays: reminder emails
// The birthday list is the `bdays` setting (Learn → Birthday hunt plus the Elected Officials Contacts workbook import):
// { "H-3-belmont": { name, house, district, md: "04-21", src } }. Reminders go to whoever holds Executive → Director of
// External Relations (section ex-der) when each one is sent, looked up fresh every time; nobody → nothing is sent and
// Outreach and Admin show a notice; several → each gets it. The Director picks how (settings key `bday_rem`):
//   off · daily (the morning of each birthday) · weekly-mon (Monday: this week) · weekly-fri (Friday: next week)
//   monthly-start (the 1st: this month) · monthly-end (last day: next month) · daybefore (the morning before)
// Sent by the every-15-minute email job from 7 a.m. Mountain on; no email for a period with no birthdays.
export const DER_SECTION = "ex-der";
export const BDAY_MODES = ["off", "daily", "weekly-mon", "weekly-fri", "monthly-start", "monthly-end", "daybefore"];
export async function bdayCfg(db) {
  const s = await db.prepare("SELECT v, by, at FROM settings WHERE k = 'bday_rem'").first();
  let v = {}; try { v = JSON.parse((s && s.v) || "{}") || {}; } catch { v = {}; }
  return { mode: BDAY_MODES.includes(v.mode) ? v.mode : "off", sent: v.sent && typeof v.sent === "object" ? v.sent : {}, last: v.last || null, by: (s && s.by) || "", at: (s && s.at) || "" };
}
export async function saveBdayCfg(db, cfg, by) {
  const keep = Object.fromEntries(Object.entries(cfg.sent || {}).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 40));
  await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('bday_rem', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at")
    .bind(JSON.stringify({ mode: cfg.mode, sent: keep, last: cfg.last || null }), by, new Date().toISOString()).run();
}
// Accounts in that section, plus admins set in Cloudflare (DOCKET_USERS) whose profile says that section.
export async function derHolders(db) {
  let prs = [];
  try { prs = (await db.prepare("SELECT username, first, last, email, section FROM profiles").all()).results || []; } catch { prs = []; }
  const pmap = new Map(prs.map((p) => [p.username, p]));
  const users = (await db.prepare("SELECT username, name, email, section, disabled FROM users").all()).results || [];
  const out = new Map();
  for (const u of users) {
    const p = pmap.get(u.username) || {};
    if (!u.disabled && (u.section || p.section) === DER_SECTION) out.set(u.username, { username: u.username, name: u.name || [p.first, p.last].filter(Boolean).join(" ") || u.username, email: u.email || p.email || "" });
  }
  const known = new Set(users.map((u) => u.username));
  for (const p of prs) if (!known.has(p.username) && p.section === DER_SECTION) out.set(p.username, { username: p.username, name: [p.first, p.last].filter(Boolean).join(" ") || p.username, email: p.email || "" });
  return [...out.values()];
}
// Today's date, weekday and hour in Mountain time (Workers support time zones through Intl).
function mtNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hour: +p.hour, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
const addDays = (ymd, n) => new Date(Date.parse(ymd + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const niceDay = (ymd) => { const d = new Date(ymd + "T12:00:00Z"); return `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()].slice(0, 3)}. ${d.getUTCDate()}`.replace("May.", "May").replace("Jun.", "June").replace("Jul.", "July"); };
// The period a mode covers today, or null when today isn't a sending day: { key, from, to, label }
export function bdayPeriod(mode, ymd, wd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}`;
  if (mode === "daily") return { key: "d:" + ymd, from: ymd, to: ymd, label: "today" };
  if (mode === "daybefore") { const t = addDays(ymd, 1); return { key: "b:" + t, from: t, to: t, label: "tomorrow" }; }
  if (mode === "weekly-mon" && wd === 1) return { key: "wm:" + ymd, from: ymd, to: addDays(ymd, 6), label: "this week" };
  if (mode === "weekly-fri" && wd === 5) { const f = addDays(ymd, 3); return { key: "wf:" + f, from: f, to: addDays(f, 6), label: "next week" }; }
  if (mode === "monthly-start" && d === 1) return { key: "ms:" + ym(y, m), from: `${ym(y, m)}-01`, to: `${ym(y, m)}-${last}`, label: "this month" };
  if (mode === "monthly-end" && d === last) { const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; const nl = new Date(Date.UTC(ny, nm, 0)).getUTCDate(); return { key: "me:" + ym(ny, nm), from: `${ym(ny, nm)}-01`, to: `${ym(ny, nm)}-${nl}`, label: "next month" }; }
  return null;
}
// Birthdays whose month-day falls between from and to (dates as YYYY-MM-DD; the range never spans more than a month).
export function bdaysIn(all, from, to) {
  const out = [];
  for (const [k, v] of Object.entries(all || {})) {
    if (!v || !/^\d{2}-\d{2}$/.test(v.md || "")) continue;
    for (const yr of new Set([from.slice(0, 4), to.slice(0, 4)])) {
      const leap = (+yr % 4 === 0 && +yr % 100 !== 0) || +yr % 400 === 0;
      const dt = `${yr}-${v.md === "02-29" && !leap ? "02-28" : v.md}`; // Feb. 29 birthdays on Feb. 28 in other years
      if (dt >= from && dt <= to) { out.push({ k, ...v, date: dt }); break; }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name)));
}
export async function bdayTick(env, db, origin, { now = new Date() } = {}) {
  const cfg = await bdayCfg(db);
  if (cfg.mode === "off") return { skipped: "off" };
  const t = mtNow(now);
  if (t.hour < 7) return { skipped: "before 7 a.m." };
  const per = bdayPeriod(cfg.mode, t.ymd, t.wd);
  if (!per || cfg.sent[per.key]) return { skipped: "nothing due" };
  const f = await db.prepare("SELECT v FROM settings WHERE k = 'bdays'").first();
  let all = {}; try { all = JSON.parse((f && f.v) || "{}") || {}; } catch { all = {}; }
  const list = bdaysIn(all, per.from, per.to);
  const holders = (await derHolders(db)).filter((u) => u.email);
  if (!list.length) { cfg.sent[per.key] = new Date().toISOString(); cfg.last = { at: cfg.sent[per.key], key: per.key, n: 0, to: [] }; await saveBdayCfg(db, cfg, "job"); return { sent: 0, birthdays: 0 }; }
  if (!holders.length) { cfg.last = { at: new Date().toISOString(), key: per.key, n: list.length, to: [], noHolder: true }; await saveBdayCfg(db, cfg, "job"); return { sent: 0, noHolder: true }; }
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const who = (b) => `${b.house === "S" ? "Sen." : "Rep."} ${b.name || "(name unknown)"}`;
  const where = (b) => `${b.house === "S" ? "Senate" : "House"} District ${b.district}`;
  const span = per.from === per.to ? niceDay(per.from) : `${niceDay(per.from)} to ${niceDay(per.to)}`;
  const subj = list.length === 1 && per.from === per.to ? `Birthday ${per.label}: ${who(list[0])}` : `Legislators’ birthdays ${per.label} (${list.length})`;
  const link = `${origin}/#outreach-birthdays`;
  const rows = list.map((b) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #dbe3ea"><b>${esc(who(b))}</b><br><span style="color:#5b6672;font-size:13px">${esc(where(b))}</span></td><td style="padding:6px 10px;border-bottom:1px solid #dbe3ea;white-space:nowrap">${esc(niceDay(b.date))}</td></tr>`).join("");
  const html = `<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#333;max-width:600px"><div style="background:#002147;color:#fff;padding:12px 16px;border-bottom:4px solid #e9d8a6;border-radius:8px 8px 0 0;font-weight:600">Outreach · Legislators’ birthdays</div>
<div style="border:1px solid #dbe3ea;border-top:0;padding:16px;border-radius:0 0 8px 8px"><p style="margin:0 0 10px">${list.length === 1 ? "One legislator has a birthday" : `${list.length} legislators have birthdays`} ${esc(per.label)} (${esc(span)}).</p>
<table style="border-collapse:collapse;width:100%">${rows}</table><p style="margin:14px 0 0"><a href="${esc(link)}">See every birthday in Deseret Docket</a></p>
<p style="color:#5b6672;font-size:12.5px;margin:14px 0 0">You get this because you’re the Director of External Relations in Deseret Docket. Change or turn off these emails in Outreach → Birthdays.</p></div></div>`;
  const text = `${list.map((b) => `${who(b)} (${where(b)}): ${niceDay(b.date)}`).join("\n")}\n\n${link}`;
  await sendEmail(env, db, holders.map((h) => ({ to: [h.email], cc: [], subject: subj, html, text })), "birthdays");
  cfg.sent[per.key] = new Date().toISOString();
  cfg.last = { at: cfg.sent[per.key], key: per.key, n: list.length, to: holders.map((h) => h.name) };
  await saveBdayCfg(db, cfg, "job");
  return { sent: holders.length, birthdays: list.length };
}
