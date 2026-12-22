// Routing a bill sends only its id and the divisions; the server works out the assessment, title and PDF itself.
// Covers long assessments, special characters, several divisions (including the permanent sections), repeated
// submissions, Leave out, the automatic-summaries switch and who may route.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as api from "../functions/api/[[route]].js";
import { makeEnv, callApi, users } from "./helpers.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cfg = JSON.parse(readFileSync(root + "/site/config.json", "utf8"));
const card = async (env, id) => env.DB.raw.prepare("SELECT * FROM hive_cards WHERE id = ?").get(id);
const reqs = (env, id) => env.DB.raw.prepare("SELECT * FROM hive_requests WHERE card_id = ?").all(id);
const route = (env, body, u = users.hive) => callApi(api, env, u, "hive/route", body);
// One database for the whole file (the Hive's tables are set up once per process, like on Cloudflare).
const ENV = makeEnv();
const fresh = () => ENV;
const fiscalMails = () => ENV.DB.raw.prepare("SELECT html, text FROM outbox WHERE kind = 'fiscal' ORDER BY id").all();

test("a long assessment is worked out on the server from the bill's own data (nothing long comes from the browser)", async () => {
  const env = fresh();
  const id = "2026GS/SB0040/Enrolled";
  const r = await route(env, { id, divisions: ["cv-tax"] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const c = await card(env, id);
  const ai = JSON.parse(c.ai);
  assert.equal(ai.kinds.length, 3, "one assessment per kind of impact");
  assert.ok(ai.why.length > 20 && ai.fins.expWhy.length > 100, "the long explanations are there");
  assert.ok(c.title.length > 3, "title from the site's data");
  const meta = JSON.parse(c.meta);
  assert.match(meta.pdf, /^https:\/\/le\.utah\.gov\/Session\/2026\/bills\/[a-z]+\/SB0040[A-Z0-9]*\.pdf$/);
  assert.equal(reqs(env, id).length, 1);
});

test("old browsers' extra fields (ai, title, pdf) are ignored, not stored", async () => {
  const env = fresh();
  const id = "2026GS/HB0259/" + JSON.parse(readFileSync(root + "/site/data/2026GS/hive/HB0259.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  const r = await route(env, { id, divisions: ["cv-tax"], title: "<script>x</script>", pdf: "https://evil.example/x.pdf", ai: { why: "SELECT * FROM users; -- ' OR 1=1", fins: { expWhy: "<img src=x onerror=alert(1)>" } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const c = await card(env, id);
  assert.equal(c.title, "Parental Access to Children's Medical Records Amendments", "special characters in the real title are kept as they are");
  assert.doesNotMatch(c.ai, /SELECT \* FROM users|onerror/);
  assert.doesNotMatch(c.meta, /evil/);
});

test("several divisions, including a permanent section and an Executive title; unknown ones are refused", async () => {
  const env = fresh();
  const id = "2026GS/HB0001/" + JSON.parse(readFileSync(root + "/site/data/2026GS/hive/HB0001.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  const perm = cfg.hiveSections.divisions[0].id;
  const ok = await route(env, { id, divisions: ["cv-tax", perm, "ex-cdag", "cv-tax"] });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.deepEqual(reqs(env, id).map((r) => r.division).sort(), ["cv-tax", "ex-executive", perm].sort(), "duplicates dropped; Executive titles go to the one Executive entry");
  for (const bad of [["no-such-division"], ["ex-intern"], ["cv-tax'; DROP TABLE hive_cards;--"], [], [{ id: "cv-tax" }], Array(31).fill("cv-tax")]) {
    const r = await route(env, { id, divisions: bad });
    assert.equal(r.status, 400, `refused: ${JSON.stringify(bad).slice(0, 60)}`);
  }
  assert.equal(reqs(env, id).length, 3, "a refused request changes nothing");
  assert.ok(env.DB.raw.prepare("SELECT COUNT(*) n FROM hive_cards").get().n >= 1, "the table is still there");
});

test("pressing Queue or Enter again (or several at once) queues the bill once", async () => {
  const env = fresh();
  const id = "2026GS/HB0002/Enrolled";
  const all = await Promise.all([1, 2, 3, 4, 5].map(() => route(env, { id, divisions: ["cv-tax", "cr-prosecution"] })));
  assert.ok(all.every((r) => r.status === 200));
  assert.equal(reqs(env, id).length, 2, "one request per division");
  const again = await route(env, { id, divisions: ["cv-tax", "cr-prosecution"] });
  assert.equal(again.json.already, true);
  const logs = env.DB.raw.prepare("SELECT COUNT(*) n FROM hive_log WHERE card_id = ?").get(id).n;
  await route(env, { id, divisions: ["cr-prosecution", "cv-tax"] });
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM hive_log WHERE card_id = ?").get(id).n, logs, "a repeat adds nothing to the history");
  // Changing the divisions before it's sent still works.
  await route(env, { id, divisions: ["cv-tax"] });
  assert.deepEqual(reqs(env, id).map((r) => r.division), ["cv-tax"]);
});

test("sending the queue twice at once emails each bill and division once", async () => {
  const env = fresh();
  const before = fiscalMails().length;
  await callApi(api, env, users.admin, "hive/contacts", { contacts: { "cv-tax": { send: [{ e: "tax@agutah.gov" }] }, "cr-prosecution": { send: [{ e: "pro@agutah.gov" }] } } });
  for (const n of ["HB0003", "HB0005"]) {
    const v = JSON.parse(readFileSync(root + `/site/data/2026GS/hive/${n}.json`, "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
    assert.equal((await route(env, { id: `2026GS/${n}/${v}`, divisions: ["cv-tax", "cr-prosecution"] })).status, 200);
  }
  await Promise.all([callApi(api, env, users.hive, "hive/flush", {}), callApi(api, env, users.hive, "hive/flush", {}), callApi(api, env, users.hive, "hive/flush", {})]);
  const mine = ENV.DB.raw.prepare("SELECT subject FROM outbox WHERE kind = 'fiscal' AND (subject LIKE '%HB 3 %' OR subject LIKE '%HB 5 %')").all();
  assert.equal(mine.length, 4, "one email per bill and division, each sent once");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM hive_requests r JOIN hive_cards c ON c.id = r.card_id WHERE r.status = 'pending' AND c.num IN ('HB0003', 'HB0005')").get().n, 4);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM hive_requests WHERE status IN ('queued', 'sending')").get().n, 0);
});

test("Leave out works with just the id, repeats are harmless, and Put back returns it", async () => {
  const env = fresh();
  const id = "2026GS/HB0006/" + JSON.parse(readFileSync(root + "/site/data/2026GS/hive/HB0006.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  const r = await callApi(api, env, users.hive, "hive/clear", { id, out: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await card(env, id)).status, "excluded");
  assert.ok((await card(env, id)).title.length > 3);
  assert.equal((await callApi(api, env, users.hive, "hive/clear", { id, out: true })).json.already, true);
  assert.equal((await callApi(api, env, users.hive, "hive/clear", { id, undo: true })).status, 200);
  assert.equal(await card(env, id), undefined, "back in the Inbox");
  // A queued bill can still be left out; its queued requests go away.
  await route(env, { id, divisions: ["cv-tax"] });
  await callApi(api, env, users.hive, "hive/clear", { id, out: true });
  assert.equal(reqs(env, id).length, 0);
});

test("resolutions (three-digit numbers) can be routed and left out", async () => {
  const env = fresh();
  const v = JSON.parse(readFileSync(root + "/site/data/2026GS/hive/HJR010.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  const r = await route(env, { id: `2026GS/HJR010/${v}`, divisions: ["cv-tax"] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await card(env, `2026GS/HJR010/${v}`)).title, "Joint Rules Resolution - Sponsor's Supporting Information");
});

test("automatic summaries off: no assessment on the card, in the email or in the form's explanations; routing still works", async () => {
  const env = fresh();
  assert.equal((await callApi(api, env, users.hive, "hive/opts", { summaries: false })).json.opts.summaries, false);
  assert.equal((await callApi(api, env, users.hive, "hive/state?session=2026GS")).json.opts.summaries, false);
  await callApi(api, env, users.admin, "hive/contacts", { contacts: { "cv-tax": { send: [{ e: "tax@agutah.gov" }] } } });
  const id = "2026GS/SB0323/" + JSON.parse(readFileSync(root + "/site/data/2026GS/hive/SB0323.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  await callApi(api, env, users.hive, "hive/flush", {}); // earlier tests' queue goes out first
  const before = fiscalMails().length;
  assert.equal((await route(env, { id, divisions: ["cv-tax"] })).status, 200);
  const ai = JSON.parse((await card(env, id)).ai);
  assert.equal(ai.off, true);
  assert.equal(ai.kinds.length, 0);
  assert.equal(ai.fins.expWhy, "");
  await callApi(api, env, users.hive, "hive/flush", {});
  assert.equal(fiscalMails().length - before, 1);
  const m = fiscalMails().pop();
  assert.doesNotMatch(m.html, /Automatic assessment|AI assessment/);
  assert.doesNotMatch(m.text, /Assessment:/);
  assert.equal((await callApi(api, env, users.intern, "hive/opts", { summaries: true })).status, 403, "only full Hive access changes it");
  await callApi(api, env, users.hive, "hive/opts", { summaries: true });
  const id2 = "2026GS/HB0058/" + JSON.parse(readFileSync(root + "/site/data/2026GS/hive/HB0058.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  await route(env, { id: id2, divisions: ["cv-tax"] });
  assert.equal(JSON.parse((await card(env, id2)).ai).kinds.length, 3, "back on");
});

test("only the point of contact's level can route or leave out", async () => {
  const env = fresh();
  for (const u of [users.intern, users.internLog, users.finance, users.member]) {
    assert.equal((await route(env, { id: "2026GS/HB0002/Enrolled", divisions: ["cv-tax"] }, u)).status, 403);
    assert.equal((await callApi(api, env, u, "hive/clear", { id: "2026GS/HB0002/Enrolled", out: true })).status, 403);
  }
  assert.equal((await route(env, { id: "../../etc/passwd", divisions: ["cv-tax"] })).status, 400);
});

test("the permanent sections aren't listed again as custom divisions; new custom divisions still work", async () => {
  const env = fresh();
  const perm = cfg.hiveSections.divisions[0];
  env.DB.raw.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_customdivs', ?, 'x', 'x') ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(JSON.stringify([perm, { id: "cu-task-force-aa", name: "Task Force" }]));
  const s = (await callApi(api, env, users.hive, "hive/state?session=2026GS")).json;
  assert.deepEqual(s.customDivs.map((d) => d.id), ["cu-task-force-aa"]);
  assert.equal((await callApi(api, env, users.hive, "hive/customdiv", { name: perm.name, send: [{ e: "a@agutah.gov" }] })).status, 400, "no second one with a permanent section's name");
  const add = await callApi(api, env, users.hive, "hive/customdiv", { name: "Opioid Team", send: [{ e: "o@agutah.gov" }] });
  assert.equal(add.status, 200);
  const id = "2026GS/HB0281/" + JSON.parse(readFileSync(root + "/site/data/2026GS/hive/HB0281.json", "utf8")).ver.replace(/[^A-Za-z0-9 .\-]/g, "");
  assert.equal((await route(env, { id, divisions: [add.json.id, perm.id] })).status, 200);
});
