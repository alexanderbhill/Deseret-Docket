// SEC-004 a–c: the Finance permission level, Finance review only on answered requests, and each person is sent only
// the Hive data their permissions allow (hive/state, hive/responses, hive/log, and the Bills page column).
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, callPage, seedCard, users } from "./helpers.js";
import { ensureHive } from "../lib/hive.js";
import * as api from "../functions/api/[[route]].js";
import * as respond from "../functions/respond/[[path]].js";

const env = makeEnv();
const db = env.DB;
await callApi(api, env, null, "unsubscribe?t=x"); // makes the site's tables
await ensureHive(db);
await db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES ('cv-tax', ?, 'boss', '')").bind(JSON.stringify({ send: [{ n: "Tax Lead", e: "taxlead@agutah.gov" }], cc: [] })).run();
const CARD = "2027GS/HB0301/Introduced";
const { reqs } = await seedCard(db, { id: CARD, divisions: ["cv-tax", "cv-hhs", "cv-environment"] });
const impact = { a: "impact", step: "send", data: JSON.stringify({ any: { reg: "yes", burden: "low-inc", why: "Adds a registration" }, state: { yes: "yes", people: [{ pos: "aag", title: "", mode: "pct", amt: "50", loc: "shared" }], other: [{ desc: "Software", amt: "12000", kind: "ongoing" }], why: "Needs an attorney", secs: "13-2-1" }, notes: "Call us", by: "Ann Tax" }) };
await callPage(respond, env, `/respond/${reqs["cv-tax"].token}`, { method: "POST", form: impact });
await callPage(respond, env, `/respond/${reqs["cv-hhs"].token}`, { method: "POST", form: { a: "wrong", suggest: "cv-tax", note: "Secret note", by: "Hal" } });
// cv-environment stays pending.

const S = "2027GS";
const state = (u) => callApi(api, env, u, `hive/state?session=${S}`);
const flat = (x) => JSON.stringify(x);
const EMAILS = /@agutah\.gov|[0-9a-f]{40}/;

test("4b: a pending request can't be marked reviewed; an answered one can", async () => {
  const p = await callApi(api, env, users.finance, "hive/finreview", { id: reqs["cv-environment"].id, done: true });
  assert.equal(p.status, 409);
  assert.equal(p.json.error, "This division hasn't answered yet.");
  const ok = await callApi(api, env, users.finance, "hive/finreview", { id: reqs["cv-tax"].id, done: true });
  assert.equal(ok.status, 200);
  const r = await db.prepare("SELECT fin_review FROM hive_requests WHERE id = ?").bind(reqs["cv-tax"].id).first();
  assert.match(r.fin_review, /\|fin$/);
});

test("4b: only Finance or full Hive access can mark reviewed", async () => {
  assert.equal((await callApi(api, env, users.intern, "hive/finreview", { id: reqs["cv-tax"].id, done: false })).status, 403);
  assert.equal((await callApi(api, env, users.member, "hive/finreview", { id: reqs["cv-tax"].id, done: false })).status, 403);
  assert.equal((await callApi(api, env, users.hive, "hive/finreview", { id: reqs["cv-tax"].id, done: true })).status, 200);
});

test("4a: Finance can check Entered in FiNS; who and when are recorded and logged", async () => {
  const r = await callApi(api, env, users.finance, "hive/finsdone", { id: CARD, done: true });
  assert.equal(r.status, 200);
  const c = await db.prepare("SELECT fins_done FROM hive_cards WHERE id = ?").bind(CARD).first();
  assert.match(c.fins_done, /^\d{4}-.*\|fin$/);
  const log = await db.prepare("SELECT by, what FROM hive_log WHERE card_id = ? AND what LIKE '%entered in FiNS%'").bind(CARD).first();
  assert.equal(log.by, "fin");
  assert.equal((await callApi(api, env, users.finance, "hive/finsdone", { id: CARD, done: false })).status, 200);
});

test("4a: Finance can't route, remind, reset, change settings or see contacts and the outbox", async () => {
  for (const [path, body, method] of [["hive/route", { id: "2027GS/HB0399/Introduced", divisions: ["cv-tax"] }], ["hive/remind", { id: CARD }],
    ["hive/contacts", { contacts: {} }], ["hive/coderoutes", { action: "delete", c: "1-1" }], ["hive/outbox", undefined, "GET"], ["hive/flush", {}], ["email", undefined, "GET"]]) {
    const r = await callApi(api, env, users.finance, path, body, method);
    assert.equal(r.status, 403, `${path} is refused`);
  }
});

test("4c: Finance gets every Probable impact answer in full, without contacts, recipient emails or tokens", async () => {
  const r = await state(users.finance);
  assert.equal(r.status, 200);
  assert.equal(r.json.level, "finance");
  assert.deepEqual(r.json.contacts, {});
  assert.deepEqual(r.json.sectionEmails, {});
  assert.doesNotMatch(flat(r.json.requests), EMAILS);
  const tax = r.json.requests.find((x) => x.division === "cv-tax");
  assert.equal(tax.answer.state.other[0].amt, 12000);
  assert.equal(tax.answer.any.why, "Adds a registration");
  assert.equal(tax.answer.fte.list[0].loc, "shared");
  assert.equal(tax.answer.notes, "Call us");
  assert.equal(tax.answer.by, "Ann Tax");
  assert.ok(tax.answered_at);
  const hhs = r.json.requests.find((x) => x.division === "cv-hhs");
  assert.equal(hhs.answer.note, undefined, "a Wrong section note isn't a fiscal answer");
  assert.equal(hhs.token, undefined);
});

test("4c: Finance can download the answered fiscal notes (.csv) and see card history", async () => {
  const csv = await callApi(api, env, users.finance, "hive/responses", { session: S, range: "session" });
  assert.equal(csv.status, 200);
  const tax = csv.json.rows.find((x) => x.division === "cv-tax");
  assert.equal(tax.answer.on, 12000);
  assert.doesNotMatch(flat(csv.json.rows), EMAILS);
  const log = await callApi(api, env, users.finance, `hive/log?id=${encodeURIComponent(CARD)}`);
  assert.equal(log.status, 200);
});

test("4c: an intern with the status panel gets status only: no amounts, answer text, names or emails", async () => {
  const r = await state(users.intern);
  assert.equal(r.status, 200);
  assert.equal(r.json.level, "limited");
  const s = flat(r.json);
  for (const bad of ["12000", "Adds a registration", "Needs an attorney", "Call us", "Ann Tax", "Secret note", "Hal", "taxlead"]) assert.ok(!s.includes(bad), `intern data has no "${bad}"`);
  assert.doesNotMatch(s, EMAILS);
  assert.deepEqual(r.json.stats, [], "no leaderboard without the board panel");
  assert.deepEqual(r.json.codeRoutes.rows, []);
  const tax = r.json.requests.find((x) => x.division === "cv-tax");
  assert.equal(tax.status, "impact");
  assert.deepEqual(tax.answer, {});
  assert.equal(tax.fin_review, undefined);
  assert.equal(r.json.requests.find((x) => x.division === "cv-hhs").answer.suggest, "cv-tax", "Wrong section keeps the suggested division");

  const csv = await callApi(api, env, users.intern, "hive/responses", { session: S, range: "session" });
  assert.equal(csv.status, 200);
  assert.ok(!flat(csv.json).includes("12000") && !flat(csv.json).includes("Ann Tax"));
  assert.equal((await callApi(api, env, users.intern, `hive/log?id=${encodeURIComponent(CARD)}`)).status, 403, "no history without the log panel");
});

test("4c: an intern with the log panel gets history without dollar amounts or answer details", async () => {
  const r = await callApi(api, env, users.internLog, `hive/log?id=${encodeURIComponent(CARD)}`);
  assert.equal(r.status, 200);
  const s = flat(r.json.log);
  assert.match(s, /answered impact/);
  assert.doesNotMatch(s, /\$\d|12000|burden Low/);
  assert.equal((await callApi(api, env, users.internLog, "hive/log?id=_settings")).status, 400);
});

test("4c: the Bills page column sends status only to everyone without full or Finance access", async () => {
  for (const u of [users.internLog, users.member]) {
    const r = await callApi(api, env, u, `hive/summary?session=${S}`);
    assert.equal(r.status, 200);
    const s = flat(r.json);
    for (const bad of ["12000", "Adds a registration", "Needs an attorney", "Call us", "Ann Tax", "Tax Lead", "taxlead"]) assert.ok(!s.includes(bad), `${u.name}: no "${bad}"`);
    assert.doesNotMatch(s, EMAILS);
  }
  const f = await callApi(api, env, users.finance, `hive/summary?session=${S}`);
  const fs = flat(f.json);
  assert.ok(fs.includes("Needs an attorney") && !fs.includes("Tax Lead") && !EMAILS.test(fs));
  const full = await callApi(api, env, users.hive, `hive/summary?session=${S}`);
  assert.ok(flat(full.json).includes("div@agutah.gov"), "full access still sees who each request went to");
});

test("4c: full Hive access still gets everything (without tokens)", async () => {
  const r = await state(users.hive);
  assert.equal(r.json.level, "full");
  assert.ok(r.json.contacts["cv-tax"]);
  const tax = r.json.requests.find((x) => x.division === "cv-tax");
  assert.deepEqual(tax.emails, ["div@agutah.gov", "dir@agutah.gov"]);
  assert.equal(tax.token, undefined);
  assert.equal(tax.answer.notes, "Call us");
});

test("the Hive's Reset is gone: nobody can delete a bill's requests, answers and history", async () => {
  for (const u of [users.admin, users.hive]) assert.equal((await callApi(api, env, u, "hive/reset", { session: S, num: "HB0301" })).status, 404);
  const n = await db.prepare("SELECT COUNT(*) n FROM hive_requests WHERE card_id = ?").bind(CARD).first();
  assert.equal(n.n, 3);
});
