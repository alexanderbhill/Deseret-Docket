// Browser check of the Learn games (not part of tests/run.sh; needs Playwright and Chrome):
//   node tests/e2e-games.mjs [folder for screenshots]
// Plays whole rounds and checks that nobody comes up twice before the round ends, that streaks stay with their own
// game, that a round survives a reload, and that the page never throws.
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as api from "../functions/api/[[route]].js";
import { makeEnv, users } from "./helpers.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.argv[2];
const env = makeEnv();
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = new Request("http://localhost" + req.url, { method: req.method, headers: { ...req.headers, origin: "http://localhost" }, body: req.method === "POST" ? Buffer.concat(chunks) : undefined });
    const out = await api.onRequest({ request: r, env, data: { user: users.hive }, params: {} });
    res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer())); return;
  }
  let f = join(ROOT, "site", decodeURIComponent(url.pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;
env.ASSETS = { fetch: async (rq) => { const f = join(ROOT, "site", new URL(rq.url).pathname); return existsSync(f) ? new Response(readFileSync(f)) : new Response("", { status: 404 }); } };

const { chromium } = await import("/opt/npm-tools/node_modules/playwright/index.mjs");
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1084, height: 827 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e.stack || e)));
await page.route(/^https:\/\/(le\.utah\.gov|fonts\.)/, (r) => r.request().resourceType() === "image"
  ? r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#9ab"/><circle cx="5" cy="4" r="2" fill="#fff"/><rect x="2" y="7" width="6" height="3" fill="#fff"/></svg>` }) : r.abort());
await page.addInitScript(() => { try { localStorage.setItem("docket-tour-done", "1"); } catch {} });
let ok = true;
const check = (c, what) => { console.log(`${c ? "ok  " : "FAIL"} ${what}`); if (!c) ok = false; };
const shot = (n) => SHOTS && page.screenshot({ path: join(SHOTS, n + ".png") });
const go = async (k) => { await page.evaluate((h) => { location.hash = h; }, "learn-" + k); await page.waitForSelector("#app .card.lg, #app .agk", { timeout: 60000 }); };
// Answers the question on screen; right or wrong.
const answer = (right) => page.evaluate((right) => {
  const q = LG.q, pick = (sel, key, good) => { const b = [...document.querySelectorAll(sel)]; (right ? b.find((x) => x.dataset[key] === good) : b.find((x) => x.dataset[key] !== good)).click(); };
  const id = q.rid;
  if (q.kind === "face") pick("[data-lgface]", "lgface", q.l.id);
  else if (q.kind === "party") pick("[data-lgparty]", "lgparty", q.l.party);
  else if (q.kind === "fact") pick("[data-lgfact]", "lgfact", q.l.id);
  else if (q.kind === "quote") pick("[data-lgquote]", "lgquote", q.l.id);
  else if (q.kind === "quirk") pick("[data-lgquirk]", "lgquirk", q.t[1]);
  else if (q.kind === "term") pick("[data-lgterm]", "lgterm", q.t[1]);
  else if (q.mode === "who") pick("[data-lgmapface]", "lgmapface", q.l.id);
  else { const b = [...document.querySelectorAll(".umap.clickable [data-dist]")]; b.find((x) => (x.dataset.dist === String(q.l.district)) === right).onclick(); }
  return id;
}, right);
async function playRound(k, every = 5) {
  const ids = [];
  for (let i = 0; i < 200; i++) {
    await page.waitForFunction(() => LG.q || document.querySelector(".lg-done"), null, { timeout: 60000 });
    if (await page.locator(".lg-done").count()) break;
    ids.push(await answer(i % every !== 1));
    if (i === 1) await shot(k + "-wrong");
    await page.locator("#lgNext").click();
  }
  return ids;
}

await page.goto(base + "#learn-faces");
await page.waitForSelector("#app .card.lg", { timeout: 60000 });
await shot("faces");
const totals = await page.evaluate(() => ({ faces: LEGS.filter(legHasPhoto).length, party: LEGS.filter((l) => legHasPhoto(l) && /^[RD]$/.test(l.party)).length, facts: LEGS.length }));
for (const k of ["faces", "party", "facts"]) {
  await go(k); await shot(k);
  const ids = await playRound(k);
  check(ids.length === totals[k] && new Set(ids).size === ids.length, `${k}: ${ids.length} of ${totals[k]} legislators, none twice`);
  await shot(k + "-done");
  if (k === "faces") {
    const missed = await page.evaluate(() => Object.values(lgRounds().faces).filter((v) => v === 0).length);
    await page.click("[data-lgretry]");
    const again = await playRound(k, 999);
    check(again.length === missed && again.every((i) => ids.includes(i)), `faces: retry brings back only the ${missed} missed`);
  }
  await page.click("[data-lgreset]");
  check(await page.evaluate(() => !!LG.q), `${k}: a new round starts`);
}
await go("map"); await shot("map"); await answer(true); await page.waitForTimeout(200); await shot("map-after");
check(await page.locator("#lgNext").evaluate((b) => b.getBoundingClientRect().bottom < innerHeight - 45), "map: Next is on screen after answering");
await page.click("#lgNext");
const sen = [...await playRound("map")];
check(new Set(sen).size === sen.length && sen.length > 15, `map: ${sen.length + 1} senators, none twice`);
await page.click('[data-mapch="H"]');
check(await page.evaluate(() => LG.q && LG.q.ch === "H"), "map: House is its own round");
for (const k of ["redo", "terms"]) { await go(k); await shot(k); const ids = await playRound(k); check(ids.length > 10 && new Set(ids).size === ids.length, `${k}: ${ids.length} questions, none twice`); await shot(k + "-done"); }
await go("quotes"); await page.waitForFunction(() => LG.q); await shot("quotes");
const qs = await playRound("quotes"); check(new Set(qs).size === qs.length, `quotes: ${qs.length} legislators, none twice`);

// Streaks stay with their own game.
await page.evaluate(() => { LG.streaks = { party: 40 }; LG.best = {}; });
await go("faces"); await answer(true);
check(await page.evaluate(() => LG.streaks.faces === 1 && LG.best.faces === 1), "a streak in one game doesn't count in another");
// A round survives a reload.
const before = await page.evaluate(() => Object.keys(lgRounds().faces).length);
await page.reload(); await page.waitForSelector("#app .card.lg");
check(await page.evaluate((n) => Object.keys(lgRounds().faces).length === n && !(LG.q.rid in lgRounds().faces), before), "a round picks up where it left off after a reload");
await page.click('[data-lgch="S"]');
check(await page.evaluate(() => LG.q.l.house === "S"), "Senate only shows senators");
// Showdown: every question once before any repeats.
await go("agquiz"); const bank = await page.evaluate(() => AGK_BANK.length); const asked = [];
for (let g = 0; g < Math.ceil(bank / 10); g++) { await page.click("#agkStart"); for (let i = 0; i < 10; i++) { asked.push(await page.evaluate(() => AGK.qs[AGK.i].id)); await page.click("[data-agk='0']"); await page.click("#agkNext"); } if (!g) await shot("agquiz-end"); }
check(new Set(asked.slice(0, bank)).size === bank, `Showdown: all ${bank} questions before a repeat`);
// Everyone serving is listed, one per seat; people without an official photo show initials.
check(await page.evaluate(() => LEGS.length >= 95 && new Set(LEGS.map((l) => l.house + l.district)).size === LEGS.length), "one legislator per seat");
await page.evaluate(() => { location.hash = "learn-members"; }); await page.waitForSelector("#legRank"); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector("#legRank").scrollIntoView()); await shot("members");
await page.evaluate(() => { location.hash = "legislators-BELMOP"; }); await page.waitForSelector("#lpName"); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector("#lpName").scrollIntoView({ block: "center" })); await shot("profile");
await page.evaluate(() => { location.hash = "learn-districts"; LG.mapch = "H"; }); await page.waitForSelector(".umap"); await shot("districts");
// Phone width.
await page.setViewportSize({ width: 390, height: 844 });
for (const k of ["faces", "map", "facts"]) { await go(k); if (k === "map") await page.click(`[data-mapch="H"]`); await page.evaluate(() => scrollTo(0, 0)); await shot("m-" + k); await answer(false); await page.waitForTimeout(150); await shot("m-" + k + "-after"); check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${k}: nothing runs off a phone screen`); }
check(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
