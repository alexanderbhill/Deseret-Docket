// Test helpers: an in-memory stand-in for the Cloudflare D1 database (node:sqlite), the site's static files
// (env.ASSETS), and small wrappers for calling the API and the no-sign-in pages the way Cloudflare does.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const clean = (v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);
const plain = (r) => (r ? { ...r } : r);

export function fakeD1() {
  const s = new DatabaseSync(":memory:");
  const prepare = (sql) => {
    let args = [];
    const st = {
      sql,
      bind(...a) { args = a.map(clean); return st; },
      async first(col) { const r = s.prepare(sql).get(...args); return r ? (col ? r[col] : plain(r)) : null; },
      async all() { return { results: s.prepare(sql).all(...args).map(plain) }; },
      async run() { return st.runSync(); },
      runSync() { const r = s.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    };
    return st;
  };
  return {
    prepare,
    async batch(stmts) {
      s.exec("BEGIN");
      // All at once, like D1: nothing else runs in the middle of a batch.
      try { const out = []; for (const st of stmts) out.push(st.runSync()); s.exec("COMMIT"); return out; }
      catch (e) { s.exec("ROLLBACK"); throw e; }
    },
    raw: s,
  };
}

// env.ASSETS: serves files from site/ (config.json, data/<session>/bills.json …).
export const assets = {
  async fetch(req) {
    const p = new URL(typeof req === "string" ? req : req.url).pathname;
    const f = join(ROOT, "site", p);
    if (!existsSync(f)) return new Response("not found", { status: 404 });
    return new Response(readFileSync(f), { headers: { "Content-Type": "application/json" } });
  },
};

// Tests start from an empty Hive (no starting routing data) unless they pass { seed: true }; tests/hive-seed.test.js
// covers the starting data itself.
let LAST = null;
export function makeEnv(extra = {}) {
  const { seed, ...rest } = extra;
  const DB = fakeD1();
  // The API makes its tables once per process (once per isolate on Cloudflare), so a test's second database starts with
  // the tables the first one has by now.
  if (LAST && !seed) for (const t of LAST.raw.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC").all()) DB.raw.exec(t.sql);
  LAST = DB;
  if (!seed) {
    DB.raw.exec("CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT, by TEXT, at TEXT)");
    DB.raw.exec("INSERT INTO settings (k, v, by, at) VALUES ('hive_seeded', 'skipped in tests', 'test', '')");
  }
  return { DB, ASSETS: assets, ...rest };
}

export const ORIGIN = "https://docket.test";

// Calls functions/api/[[route]].js the way Pages does.
export async function callApi(mod, env, user, path, body, method) {
  const m = method || (body === undefined ? "GET" : "POST");
  const req = new Request(ORIGIN + "/api/" + path, {
    method: m,
    headers: m === "POST" ? { "Content-Type": "application/json", "X-Docket": "1", Origin: ORIGIN } : {},
    body: m === "POST" ? JSON.stringify(body || {}) : undefined,
  });
  const res = await mod.onRequest({ request: req, env, data: { user }, params: {} });
  let j = null; try { j = await res.clone().json(); } catch { /* not JSON */ }
  return { status: res.status, json: j, res };
}

// Calls a no-sign-in page (functions/respond or functions/review).
export async function callPage(mod, env, path, { method = "GET", form } = {}) {
  const url = ORIGIN + path;
  const init = { method };
  if (form) { const f = new FormData(); for (const [k, v] of Object.entries(form)) f.append(k, v); init.body = f; }
  const token = new URL(url).pathname.split("/")[2];
  const res = await mod.onRequest({ request: new Request(url, init), env, params: { path: [token] } });
  return { status: res.status, html: await res.text() };
}

export const users = {
  admin: { name: "boss", role: "admin", perms: {}, section: "", email: "boss@agutah.gov" },
  hive: { name: "poc", role: "member", perms: { hive: true }, section: "cv-tax", email: "poc@agutah.gov" },
  finance: { name: "fin", role: "member", perms: { hive: false, hivePanels: [] }, section: "fi-finance", email: "fin@agutah.gov" },
  intern: { name: "intern1", role: "member", perms: { hive: false, hivePanels: ["status"] }, section: "ex-intern", email: "intern1@agutah.gov" },
  internLog: { name: "intern2", role: "member", perms: { hive: false, hivePanels: ["inbox", "status", "log", "board", "billcol"] }, section: "ex-intern", email: "intern2@agutah.gov" },
  member: { name: "member1", role: "member", perms: { hive: false, hivePanels: [] }, section: "cv-tax", email: "member1@agutah.gov" },
};

// A Hive card with one request per division; returns { card, reqs: { division: { id, token } } }.
export async function seedCard(db, { id = "2027GS/HB0001/Introduced", divisions = ["cv-tax"], status = "sent", sentAt } = {}) {
  const [session, num, version] = id.split("/");
  const t = sentAt || new Date().toISOString();
  await db.prepare("INSERT INTO hive_cards (id, session, num, version, title, status, ai, divisions, poc, routed_at, sent_at, created_at, updated_at, meta) VALUES (?, ?, ?, ?, ?, ?, '{}', ?, 'poc', ?, ?, ?, ?, '{}')")
    .bind(id, session, num, version, "Test bill", status, JSON.stringify(divisions), t, t, t, t).run();
  const reqs = {};
  let n = 0;
  for (const d of divisions) {
    const rid = `req${++n}${num}`, token = (n.toString(16) + num.replace(/\D/g, "")).padEnd(40, "a").slice(0, 40);
    await db.prepare("INSERT INTO hive_requests (id, card_id, division, emails, token, status, queued_at, sent_at, poc) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 'poc')")
      .bind(rid, id, d, JSON.stringify({ to: ["div@agutah.gov"], cc: ["dir@agutah.gov"] }), token, t, t).run();
    reqs[d] = { id: rid, token };
  }
  return { id, reqs };
}
