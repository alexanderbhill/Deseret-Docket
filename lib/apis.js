// The Apis backend: everything under /apis/api/ (functions/apis/[[path]].js decides who gets this far).
//
//   GET  status                    what's connected, is this the aide-de-camp, and the aide's name and work email
//   POST apply                     public: the council application      GET: is the window open?
//   POST permission                public: a signed parent permission form (a PDF)
//   POST requests                  public: a request for the Attorney General
//   GET  applications, permissions, permissions/:id, requests                       the aide-de-camp
//   GET/PUT data                   everything typed into Apis, shared by every computer    the aide-de-camp
//   GET  graph/calendar, graph/mail, maps/miles                                     the aide-de-camp
//   POST graph/send, graph/events, graph/excel/append                               the aide-de-camp
//
// It uses Deseret Docket's database. Its tables all start with apis_, and no other part of the site reads them: they hold
// students' records, so not even admins see them unless they have the position.
// Settings (docs/IT-HANDOFF.md, job 7): APIS_OUTLOOK, MS_MILEAGE_DRIVE_ID and MS_MILEAGE_ITEM_ID,
// GOOGLE_MAPS_KEY, APPLY_OPENS and APPLY_CLOSES, APIS_PUBLIC.
import { aideOf } from "./auth.js";
import { apisGraphReady, calendarEvents, searchMail, sendMail, excelAppend, createEvent } from "./apis-graph.js";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const ymdOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const localDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });
const CLOSED = "Too many forms were sent from here. Try again in an hour.";

// The tables are made the first time each database is used.
const ready = new WeakSet();
async function ensureTables(db) {
  if (ready.has(db)) return;
  await db.batch([
    "CREATE TABLE IF NOT EXISTS apis_applications (id TEXT PRIMARY KEY, submitted TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', data TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS apis_permissions (id TEXT PRIMARY KEY, submitted TEXT NOT NULL, data TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS apis_requests (id TEXT PRIMARY KEY, submitted TEXT NOT NULL, data TEXT NOT NULL)",
    // Everything typed into Apis (roster, roll, cards, settings), as one document with a version number.
    "CREATE TABLE IF NOT EXISTS apis_store (k TEXT PRIMARY KEY, v INTEGER NOT NULL, data TEXT NOT NULL, by TEXT, at TEXT)",
    // Signed permission forms, base64 in pieces (a D1 row holds up to 2 MB).
    "CREATE TABLE IF NOT EXISTS apis_file_parts (id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, n))",
    // The public forms' limit: hashed addresses, kept for an hour.
    "CREATE TABLE IF NOT EXISTS apis_sent (who TEXT NOT NULL, at INTEGER NOT NULL)",
  ].map((q) => db.prepare(q)));
  ready.add(db);
}
const PART = 600 * 1024;
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

// The sender's address: Cloudflare's header, or on the office's servers the one the gateway adds to the end of the list.
const addressOf = (req) => req.headers.get("CF-Connecting-IP") || (req.headers.get("X-Forwarded-For") || "").split(",").pop().trim().replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1");
// Public forms: at most 10 an hour from one address, so a script can't fill the database.
async function tooMany(db, req) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("apis|" + addressOf(req)));
  const id = [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join(""), t = Date.now();
  await db.prepare("DELETE FROM apis_sent WHERE at < ?").bind(t - 36e5).run();
  if (((await db.prepare("SELECT COUNT(*) AS n FROM apis_sent WHERE who = ?").bind(id).first()) || {}).n >= 10) return true;
  await db.prepare("INSERT INTO apis_sent (who, at) VALUES (?, ?)").bind(id, t).run();
  return false;
}
const applyWindow = (env) => { const t = localDay(), opens = env.APPLY_OPENS || "", closes = env.APPLY_CLOSES || ""; return { open: (!opens || t >= opens) && (!closes || t <= closes), opens, closes }; };

// user: the signed-in aide-de-camp, or null for anyone else.
export async function apisApi({ request, env, user, route }) {
  const url = new URL(request.url), db = env.DB, post = request.method === "POST";
  const me = user ? String(user.email || user.name).toLowerCase() : "";
  try {
    if (route === "status") {
      const pub = String(env.APIS_PUBLIC || "");
      return json({ backend: true, signedIn: !!user, graph: !!user && apisGraphReady(env, me), store: !!db && !!user, publicUrl: pub && pub.replace(/\/*$/, "/"), user: me || null, aide: await aideOf(env) });
    }
    if (route === "apply" && !post) return json(applyWindow(env));
    if (post && ["apply", "permission", "requests"].includes(route)) {
      if (!db) return json({ error: "The database is not set up yet." }, 503);
      return await publicForm(route, request, env, db);
    }

    // ---------- everything below is the aide-de-camp's
    if (!user) return json({ error: "Open Apis from Deseret Docket." }, 403);
    if (route.startsWith("maps/")) return route === "maps/miles" ? miles(url, env) : json({ error: "Not found" }, 404);
    if (route.startsWith("graph/")) return await office(route.slice(6), url, request, env, me);
    if (!db) return json({ error: "The database is not set up yet." }, 503);
    await ensureTables(db);

    if (["applications", "permissions", "requests"].includes(route)) { // one of these three names, so it's safe in the query
      const r = await db.prepare(`SELECT * FROM apis_${route} ORDER BY submitted DESC LIMIT 1000`).all();
      return json({ [route]: (r.results || []).map((x) => ({ id: x.id, submitted: x.submitted, status: x.status || "new", data: JSON.parse(x.data) })) });
    }
    if (route.startsWith("permissions/")) {
      const id = route.slice(12), row = await db.prepare("SELECT data FROM apis_permissions WHERE id = ?").bind(id).first();
      const parts = row ? (await db.prepare("SELECT data FROM apis_file_parts WHERE id = ? ORDER BY n").bind(id).all()).results || [] : [];
      if (!parts.length) return json({ error: "No form" }, 404);
      return new Response(unb64(parts.map((p) => p.data).join("")), { headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename="Permission form - ${JSON.parse(row.data).child.replace(/[^\w .-]/g, "")}.pdf"` } });
    }
    // Everything typed into Apis, as one document. A save names the version it started from, so two windows can't erase
    // each other's work: the second one gets the newer copy back instead.
    if (route === "data") {
      const cur = await db.prepare("SELECT v, data, by, at FROM apis_store WHERE k = 'apis'").first();
      if (request.method === "GET") return json(cur ? { v: cur.v, data: JSON.parse(cur.data), by: cur.by, at: cur.at } : { v: 0, data: null });
      if (request.method !== "PUT") return json({ error: "Not found" }, 404);
      const b = await request.json(), text = JSON.stringify(b.data || null);
      if (!b.data || typeof b.data !== "object") return json({ error: "Nothing to save" }, 400);
      if (text.length > 1.8e6) return json({ error: "Apis is holding too much to save. Export a backup and remove old records." }, 413);
      const v = Number(b.v) || 0, args = [text, me, new Date().toISOString()];
      const r = v === 0 ? await db.prepare("INSERT INTO apis_store (k, v, data, by, at) VALUES ('apis', 1, ?, ?, ?) ON CONFLICT(k) DO NOTHING").bind(...args).run()
        : await db.prepare("UPDATE apis_store SET v = v + 1, data = ?, by = ?, at = ? WHERE k = 'apis' AND v = ?").bind(...args, v).run();
      if (!r.meta.changes) return json({ error: "changed", v: cur ? cur.v : 0, data: cur ? JSON.parse(cur.data) : null }, 409);
      return json({ ok: true, v: v + 1 });
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    return json({ error: String(e.message || e) }, 500);
  }
}

// The three forms anyone can send.
async function publicForm(route, request, env, db) {
  const missing = () => json({ error: "Please fill in the required fields." }, 400);
  const id = crypto.randomUUID();
  if (route === "apply") {
    const form = await request.formData();
    let data; try { data = JSON.parse(form.get("data") || "{}"); } catch { return json({ error: "Bad form" }, 400); }
    if (!data || !data.firstName || !data.lastName || !EMAIL.test(data.email || "") || !data.agree || !data.parentEmail) return missing();
    if (!applyWindow(env).open) return json({ error: "Applications are closed." }, 403);
    if (JSON.stringify(data).length > 20000) return json({ error: "Too long" }, 413);
    await ensureTables(db);
    if (await tooMany(db, request)) return json({ error: CLOSED }, 429);
    data.slip = null; // parents sign the permission form online (or email it); nothing is uploaded here
    await db.prepare("INSERT INTO apis_applications (id, submitted, data) VALUES (?, ?, ?)").bind(id, localDay(), JSON.stringify(data)).run();
    return json({ ok: true });
  }
  if (route === "permission") {
    const form = await request.formData();
    let d; try { d = JSON.parse(form.get("data") || "{}"); } catch { return json({ error: "Bad form" }, 400); }
    const pdf = form.get("pdf"), t = (v, n) => String(v || "").trim().slice(0, n);
    if (!d || !["yes", "no"].includes(d.photo) || !pdf || typeof pdf !== "object") return missing();
    const data = { child: t(d.child, 120), parent: t(d.parent, 120), email: t(d.email, 160), photo: d.photo, signedAt: new Date().toISOString() };
    if (!data.child || !data.parent || !EMAIL.test(data.email)) return missing();
    if (pdf.size > 10 * 1024 * 1024) return json({ error: "That form is too large." }, 413);
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return json({ error: "That isn’t a PDF." }, 400);
    await ensureTables(db);
    if (await tooMany(db, request)) return json({ error: CLOSED }, 429);
    const text = b64(bytes), ops = [db.prepare("INSERT INTO apis_permissions (id, submitted, data) VALUES (?, ?, ?)").bind(id, localDay(), JSON.stringify(data))];
    for (let i = 0, n = 0; i < text.length; i += PART, n++) ops.push(db.prepare("INSERT INTO apis_file_parts (id, n, data) VALUES (?, ?, ?)").bind(id, n, text.slice(i, i + PART)));
    await db.batch(ops);
    return json({ ok: true });
  }
  const raw = await request.text(); if (raw.length > 30000) return json({ error: "Too long" }, 413);
  let d; try { d = JSON.parse(raw); } catch { return json({ error: "Bad form" }, 400); }
  if (!d || typeof d !== "object" || !d.eventName || !d.reqName || !EMAIL.test(d.reqEmail || "") || !ymdOk(d.date)) return missing();
  await ensureTables(db);
  if (await tooMany(db, request)) return json({ error: CLOSED }, 429);
  await db.prepare("INSERT INTO apis_requests (id, submitted, data) VALUES (?, ?, ?)").bind(id, localDay(), JSON.stringify(d)).run();
  return json({ ok: true });
}

// Outlook, the calendars and the mileage workbook.
async function office(what, url, request, env, me) {
  if (!apisGraphReady(env, me)) return json({ error: "Microsoft 365 is not connected yet." }, 503);
  const q = (k) => url.searchParams.get(k) || "";
  if (what === "calendar") {
    if (!ymdOk(q("from")) || !ymdOk(q("to"))) return json({ error: "from and to must be YYYY-MM-DD" }, 400);
    return json({ events: await calendarEvents(env, me, q("from"), q("to"), q("calendar").slice(0, 80)) });
  }
  if (what === "mail") return json({ messages: await searchMail(env, me, q("q") || "legacy project", q("since")) });
  if (request.method !== "POST") return json({ error: "Not found" }, 404);
  const b = await request.json();
  if (what === "events") {
    if (!b.subject || !ymdOk(b.date) || !/^\d{2}:\d{2}$/.test(b.start || "")) return json({ error: "A title, date and start time are needed." }, 400);
    if (b.calendar !== "mine" && !b.shared) return json({ error: "Which calendar?" }, 400);
    return json({ ok: true, ...(await createEvent(env, me, b)) });
  }
  if (what === "send") { await sendMail(env, me, b); return json({ ok: true }); }
  if (what === "excel/append") return json({ ok: true, ...(await excelAppend(env, b.sheet, b.rows, b.url)) });
  return json({ error: "Not found" }, 404);
}

// Driving miles from the Google Maps Routes API. The key never reaches the browser; ?ping=1 says whether there is one.
const waypoint = (s) => {
  const m = String(s).match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? { location: { latLng: { latitude: +m[1], longitude: +m[2] } } } : { address: String(s) };
};
async function miles(url, env) {
  if (url.searchParams.has("ping")) return json({ ok: !!env.GOOGLE_MAPS_KEY });
  if (!env.GOOGLE_MAPS_KEY) return json({ error: "GOOGLE_MAPS_KEY is not set" }, 503);
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  if (!from || !to || from.length > 300 || to.length > 300) return json({ error: "from and to are required" }, 400);
  const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": env.GOOGLE_MAPS_KEY, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
    body: JSON.stringify({ origin: waypoint(from), destination: waypoint(to), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", units: "IMPERIAL" }),
  });
  const j = await r.json().catch(() => ({})), route = j.routes && j.routes[0];
  if (!r.ok || !route) return json({ error: (j.error && j.error.message) || "no route found" }, 502);
  return json({ miles: route.distanceMeters / 1609.344, minutes: Math.round(parseInt(route.duration, 10) / 60) });
}
