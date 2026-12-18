// Browser check of the Hive Inbox (not part of tests/run.sh; needs Playwright and Chrome):
//   node tests/e2e-hive.mjs
// Serves site/ and the API (with an in-memory database, signed in as a point of contact), then drives the Inbox:
// queue, add a division on the next card, press Enter and Queue repeatedly, Leave out with L, and check that every
// routing request carries only { id, divisions } and that the page never throws.
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as api from "../functions/api/[[route]].js";
import { makeEnv, users } from "./helpers.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = makeEnv();
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const routeBodies = [];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    if (url.pathname === "/api/hive/route" || url.pathname === "/api/hive/clear") routeBodies.push({ path: url.pathname, body: body.toString() });
    const r = new Request("http://localhost" + req.url, { method: req.method, headers: { ...req.headers, origin: "http://localhost" }, body: req.method === "POST" ? body : undefined });
    const out = await api.onRequest({ request: r, env, data: { user: users.hive }, params: {} });
    res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer())); return;
  }
  let f = join(ROOT, "site", decodeURIComponent(url.pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
env.ASSETS = { fetch: async (rq) => { const p = new URL(rq.url).pathname; const f = join(ROOT, "site", p); return existsSync(f) ? new Response(readFileSync(f), { headers: { "Content-Type": "application/json" } }) : new Response("nf", { status: 404 }); } };

const { chromium } = await import("/opt/npm-tools/node_modules/playwright/index.mjs");
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
let ok = true;
const check = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) ok = false; };

// The 2026 session has bills to route.
await fetch(`http://localhost:${port}/api/prefs`, { method: "POST", headers: { "Content-Type": "application/json", "X-Docket": "1", Origin: `http://localhost:${port}` }, body: JSON.stringify({ session: "2026GS" }) });
await page.addInitScript(() => { try { localStorage.setItem("docket-tour-done", "1"); } catch {} });
await page.goto(`http://localhost:${port}/#hive`);
try { await page.waitForSelector("#fhQueue", { timeout: 30000 }); } catch (e) { await page.screenshot({ path: "/tmp/hive-fail.png" }); console.log(errors, (await page.locator("#app").innerText()).slice(0, 600)); throw e; }
const title = () => page.locator("#fhT").textContent();
const count = () => page.locator(".fh-bar .small.muted").first().textContent();

// 1. Queue the first card, then on the next card add a division (used to throw: FHSEL was null after an action).
const t1 = await title();
await page.click("#fhQueue");
await page.waitForFunction((t) => document.querySelector("#fhT") && document.querySelector("#fhT").textContent !== t, t1);
const t2 = await title();
check(t2 !== t1, "after Queue the next card shows");
await page.selectOption("#fhAdd", { index: 3 });
await page.waitForTimeout(100);
const chips = await page.locator(".fh-chip").count();
check(chips >= 1, `adding a division on the next card works (${chips} chips)`);
check(!(await page.locator("#fhQueue").isDisabled()), "Queue is enabled on the next card");

// 2. Hold Enter / press it repeatedly: the card on screen is queued once, not the ones after it.
await page.waitForTimeout(800); // past the short pause after the last action
const before = routeBodies.length;
await page.keyboard.down("Enter"); await page.keyboard.down("Enter"); await page.keyboard.up("Enter");
await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
await page.waitForTimeout(1200);
const sent = routeBodies.slice(before).filter((x) => x.path === "/api/hive/route").map((x) => JSON.parse(x.body).id);
check(sent.length === 1, `repeated Enter queued one card (${sent.length}: ${sent.join(", ")})`);

// 3. Double-click Queue: one request.
const b3 = routeBodies.length;
await page.locator("#fhQueue").dblclick();
await page.waitForTimeout(1200);
check(routeBodies.slice(b3).length === 1, `double-click Queue sent ${routeBodies.slice(b3).length} request(s)`);

// 4. Skip, Back, then Queue still works on the card you came back to.
await page.click("[data-fhgo='1']"); await page.click("[data-fhgo='-1']");
const t4 = await title(); const b4 = routeBodies.length;
await page.click("#fhQueue"); await page.waitForTimeout(800);
check(routeBodies.length === b4 + 1 && (await title()) !== t4, "Queue after Skip and Back works first time");

// 5. Leave out with L (and the button); there's no "No request needed" button any more.
check((await page.locator("#fhClear").count()) === 0, "no 'No request needed' button");
const t5 = await title();
await page.keyboard.press("l"); await page.waitForTimeout(800);
check((await title()) !== t5, "L leaves the card out and shows the next");
await page.click("#fhOut"); await page.waitForTimeout(800);
await page.click("[data-fhview='out']"); await page.waitForSelector("[data-fhback]");
check((await page.locator("[data-fhback]").count()) === 2, "both show under ⚑ Left out");
await page.locator("[data-fhback]").first().click(); await page.waitForTimeout(800);
check((await page.locator("[data-fhback]").count()) === 1, "Put back works");

// 6. Every routing request carries only the id and the divisions (or the id and out/undo).
const keys = new Set(routeBodies.flatMap((x) => Object.keys(JSON.parse(x.body))));
check([...keys].every((k) => ["id", "divisions", "out", "undo"].includes(k)), `request fields: ${[...keys].join(", ")}`);
check(Math.max(...routeBodies.map((x) => x.body.length)) < 300, `largest routing request: ${Math.max(...routeBodies.map((x) => x.body.length))} bytes`);

// 7. Settings: turn automatic summaries off and the Inbox card hides the assessment.
await page.click("[data-fhview='settings']"); await page.waitForSelector("#fhOptSum");
await page.uncheck("#fhOptSum"); await page.waitForTimeout(800);
await page.click("[data-fhview='inbox']"); await page.waitForSelector("#fhQueue");
check((await page.locator(".fh-ai").count()) === 0, "summaries off: no assessment on the card");
check((await page.locator(".fh-chip").count()) >= 0 && (await page.locator("#fhAdd").count()) === 1, "summaries off: routing still there");
await page.click("[data-fhview='settings']"); await page.waitForSelector("#fhOptSum"); await page.check("#fhOptSum"); await page.waitForTimeout(600);
await page.click("[data-fhview='inbox']"); await page.waitForSelector("#fhQueue");
check((await page.locator(".fh-ai").count()) === 1, "summaries back on");

// 8. The permanent sections show under their own heading in + Add a division.
const groups = await page.locator("#fhAdd optgroup").evaluateAll((l) => l.map((g) => g.label));
check(groups.includes("Other sections"), `division menu headings: ${groups.join(", ")}`);

await page.screenshot({ path: "/tmp/hive-inbox.png", fullPage: false });
check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
await browser.close(); server.close();
process.exit(ok ? 0 : 1);
