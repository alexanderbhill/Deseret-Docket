// FiNS email intake (experiment, off until an admin turns it on under Admin → FiNS email intake).
//
// The AG's Office points the Legislature's fiscal note system (FiNS) at an Exchange shared mailbox (FINS_MAILBOX).
// Every 15 minutes (the email job), or when an admin presses "Check the mailbox now", this reads new mail in that
// mailbox through Microsoft Graph. Only one kind of FiNS email is used:
//
//   From:    Fiscal Notes System <FiNS@le.utah.gov>
//   Subject: FiNS | FN: S.B. 28 Unnumbered Fiscal Note is Now Public
//   Body:    S.B. 28, Road Jurisdiction Amendments by Harper, Wayne A. has been numbered and modified from its
//            unnumbered status. Analyst assigned: … Attorney Assigned: Williams, R. To view the bill, click here:
//            https://le.utah.gov/~2027/bills/static/SB0028.html (wrapped in an Outlook Safe Link)
//
// Each one becomes a Fiscal Hive card in the Inbox right away (status "new", src "fins"), so the point of contact can
// route it before the next Legislature data update. The update later fills in the bill's details; the card id
// (session/number/Introduced) is the same, so nothing is duplicated. Everything read is logged in fins_mail.
import { ensureFiscal, logFn } from "./fiscal.js";
import { finsReady, graph } from "./graph.js";

const now = () => new Date().toISOString();
const obj = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
export const FINS_SENDER = "fins@le.utah.gov";
const SUBJECT_RE = /FN:\s*([HS])\.\s*((?:[A-Z]\.\s*){1,2})\s*(\d{1,4})\b.*?\bis\s+Now\s+Public/i;

// "S.B. 28" → "SB0028"; "H.J.R. 3" → "HJR0003"
export const billNum = (house, kind, n) => `${house.toUpperCase()}${kind.replace(/[^A-Za-z]/g, "").toUpperCase()}${String(n).padStart(4, "0")}`;

// Outlook Safe Links hide the real address in ?url=
export function unwrap(href) {
  try {
    const u = new URL(href);
    if (/safelinks\.protection\.outlook\.com$/i.test(u.hostname) && u.searchParams.get("url")) return u.searchParams.get("url");
    return href;
  } catch { return href; }
}
const decode = (s) => String(s || "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
export const htmlText = (h) => decode(String(h || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").trim();

// Pull what the card needs out of one FiNS email. Returns null when it isn't a "Now Public" notice.
export function parseFinsEmail({ subject, html, received }) {
  const m = String(subject || "").match(SUBJECT_RE);
  if (!m) return null;
  const num = billNum(m[1], m[2], m[3]);
  const text = htmlText(html);
  const links = [...String(html || "").matchAll(/href\s*=\s*"([^"]+)"/gi)].map((x) => unwrap(decode(x[1])));
  const billLink = links.find((l) => /le\.utah\.gov\/~\d{4}\/bills\/static\//i.test(l)) || (text.match(/https:\/\/le\.utah\.gov\/~\d{4}\/bills\/static\/[A-Z0-9]+\.html/i) || [])[0] || "";
  const yr = (billLink.match(/~(\d{4})\//) || [])[1] || guessYear(received);
  // "S.B. 28, Road Jurisdiction Amendments by Harper, Wayne A. has been numbered …"
  const lead = text.match(/[HS]\.\s*(?:[A-Z]\.\s*){1,2}\s*\d+\s*,\s*([\s\S]+?)\s+by\s+([\s\S]+?)\s+has been numbered/i);
  const analyst = (text.match(/Analyst assigned:\s*([^\n]*?)\s*(?:Attorney Assigned:|$)/i) || [])[1] || "";
  const attorney = (text.match(/Attorney Assigned:\s*([^\n]*?)\s*(?:To view the bill|$|\n)/i) || [])[1] || "";
  const analystEmail = ((links.find((l) => /^mailto:/i.test(l)) || "").replace(/^mailto:/i, "").split("?")[0]) || "";
  return {
    num, session: `${yr}GS`, title: lead ? lead[1].trim() : "", sponsor: lead ? lead[2].trim() : "",
    analyst: analyst.trim() || analystEmail, attorney: attorney.trim(),
    url: billLink || `https://le.utah.gov/~${yr}/bills/static/${num}.html`, pdf: `https://le.utah.gov/Session/${yr}/bills/introduced/${num}.pdf`,
  };
}
// Bills numbered in the fall belong to next year's general session.
function guessYear(received) {
  const d = received ? new Date(received) : new Date();
  return d.getUTCMonth() >= 6 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
}

export async function finsCfg(db) {
  const s = await db.prepare("SELECT v FROM settings WHERE k = 'fins_cfg'").first();
  return { on: false, last: "", lastRun: "", lastError: "", ...obj(s && s.v) };
}
async function saveCfg(db, c) {
  await db.prepare("INSERT INTO settings (k, v, by, at) VALUES ('fins_cfg', ?, 'job', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, at=excluded.at").bind(JSON.stringify(c), now()).run();
}

// Turn one parsed email into a card. Returns { status, card_id, note }.
export async function cardFromFins(db, p, mail) {
  const id = `${p.session}/${p.num}/Introduced`;
  const cur = await db.prepare("SELECT id, status FROM fn_cards WHERE session = ? AND num = ?").bind(p.session, p.num).first();
  if (cur) return { status: "duplicate", card_id: cur.id, note: `already in the Fiscal Hive (${cur.status})` };
  const t = now();
  const meta = { from: "fins", sponsor: p.sponsor, analyst: p.analyst, attorney: p.attorney, url: p.url, pdf: p.pdf, received: mail.received, subject: mail.subject };
  await db.batch([
    db.prepare(`INSERT INTO fn_cards (id, session, num, version, title, status, ai, divisions, src, meta, created_at, updated_at) VALUES (?, ?, ?, 'Introduced', ?, 'new', '{}', '[]', 'fins', ?, ?, ?)`)
      .bind(id, p.session, p.num, p.title.slice(0, 300) || p.num, JSON.stringify(meta), t, t),
    logFn(db, id, "FiNS", `arrived by FiNS email (${String(mail.subject || "").slice(0, 120)})`),
  ]);
  return { status: "card", card_id: id, note: "" };
}

// Read new mail from the FiNS mailbox. force = run even when the experiment is switched off (admin's "Check now").
export async function finsTick(env, db, { force = false } = {}) {
  await ensureFiscal(db);
  const cfg = await finsCfg(db);
  if (!cfg.on && !force) return { skipped: "off" };
  if (!finsReady(env)) { cfg.lastRun = now(); cfg.lastError = "Not connected: FINS_MAILBOX and the MS_TENANT_ID, MS_CLIENT_ID and MS_CLIENT_SECRET settings are needed in Cloudflare."; await saveCfg(db, cfg); return { error: cfg.lastError }; }
  const since = cfg.last || new Date(Date.now() - 14 * 864e5).toISOString();
  let added = 0, seen = 0, newest = cfg.last;
  try {
    let url = `/users/${encodeURIComponent(env.FINS_MAILBOX)}/messages?$filter=${encodeURIComponent(`receivedDateTime ge ${since}`)}&$orderby=receivedDateTime asc&$top=50&$select=id,subject,body,receivedDateTime,from`;
    for (let page = 0; url && page < 6; page++) {
      const j = await graph(env, "GET", url);
      for (const msg of j.value || []) {
        seen++;
        if (!newest || msg.receivedDateTime > newest) newest = msg.receivedDateTime;
        const ext = String(msg.id).slice(0, 300);
        if (await db.prepare("SELECT 1 FROM fins_mail WHERE id = ?").bind(ext).first()) continue;
        const from = String(((msg.from || {}).emailAddress || {}).address || "").toLowerCase();
        const mail = { subject: msg.subject || "", html: (msg.body || {}).content || "", received: msg.receivedDateTime };
        let rec = { status: "skipped", card_id: null, note: "", p: null };
        if (from !== FINS_SENDER) rec.note = `not from FiNS (${from || "unknown sender"})`;
        else {
          const p = parseFinsEmail(mail);
          if (!p) rec.note = "not a “Fiscal Note is Now Public” email";
          else { rec = { ...(await cardFromFins(db, p, mail)), p }; if (rec.status === "card") added++; }
        }
        await db.prepare("INSERT OR IGNORE INTO fins_mail (id, at, received, subject, session, num, card_id, status, note, parsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(ext, now(), mail.received || "", mail.subject.slice(0, 300), rec.p ? rec.p.session : null, rec.p ? rec.p.num : null, rec.card_id, rec.status, rec.note.slice(0, 300), rec.p ? JSON.stringify(rec.p) : null).run();
      }
      url = j["@odata.nextLink"] || "";
    }
    Object.assign(cfg, { last: newest || since, lastRun: now(), lastError: "" });
  } catch (e) {
    Object.assign(cfg, { lastRun: now(), lastError: String(e.message || e).slice(0, 300) });
  }
  await saveCfg(db, cfg);
  return { added, seen, error: cfg.lastError || undefined };
}
