// Needs attention → Remove → Inbox or Answered.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, callPage, seedCard, users } from "./helpers.js";
import { ensureHive } from "../lib/hive.js";
import * as api from "../functions/api/[[route]].js";
import * as respond from "../functions/respond/[[path]].js";

const setup = async (divisions) => { const env = makeEnv(); await ensureHive(env.DB); const c = await seedCard(env.DB, { divisions });
  // Real request ids are hex; give the seeded ones the same shape.
  let n = 0; for (const q of Object.values(c.reqs)) { const id = `ab12cd34${++n}0`; await env.DB.prepare("UPDATE hive_requests SET id = ? WHERE id = ?").bind(id, q.id).run(); q.id = id; }
  return { env, ...c }; };
const say = (env, token, suggest) => callPage(respond, env, `/respond/${token}`, { method: "POST", form: { a: "wrong", suggest, note: "Not ours" } });
const card = (env, id) => env.DB.prepare("SELECT * FROM hive_cards WHERE id = ?").bind(id).first();

test("Remove → Answered: the office answers, the section comes off the bill, and it can go back to the Inbox", async () => {
  const { env, id, reqs } = await setup(["cv-tax"]);
  const { token, id: req } = reqs["cv-tax"];
  await say(env, token, "unknown");
  const drop = (x) => callApi(api, env, users.hive, "hive/drop", { id, req, to: "answered", ...x });
  assert.equal((await drop({ note: "x" })).status, 400, "needs yes or no");
  assert.equal((await drop({ impact: "no" })).status, 400, "needs a note");
  const r = await drop({ impact: "no", note: "Nobody needs it" });
  assert.equal(r.json.status, "answered"); assert.equal((await card(env, id)).status, "answered");
  const office = await env.DB.prepare("SELECT * FROM hive_requests WHERE card_id = ? AND division = 'of-office'").bind(id).first();
  assert.equal(office.status, "no_impact"); assert.equal(JSON.parse(office.answer).notes, "Nobody needs it");
  assert.equal((await env.DB.prepare("SELECT divisions FROM bills WHERE key = '2027GS/HB0001'").first()).divisions, "[]");
  assert.match((await callPage(respond, env, `/respond/${token}?a=none`)).html, /taken care of this one/, "the old link is closed");
  assert.equal((await callApi(api, env, users.hive, "hive/pullback", { id })).status, 200);
  assert.equal(await card(env, id), null, "back in the Inbox");
});

test("Remove → Answered with another section still waiting stays under Waiting until it answers", async () => {
  const { env, id, reqs } = await setup(["cv-tax", "cv-hhs"]);
  await say(env, reqs["cv-tax"].token, "unknown");
  const r = await callApi(api, env, users.hive, "hive/drop", { id, req: reqs["cv-tax"].id, to: "answered", impact: "yes", note: "Some cost" });
  assert.equal(r.json.status, "sent");
  await callPage(respond, env, `/respond/${reqs["cv-hhs"].token}`, { method: "POST", form: { a: "none" } });
  assert.equal((await card(env, id)).status, "answered");
});

test("Remove → Inbox still works, and only full Hive access can remove", async () => {
  const { env, id, reqs } = await setup(["cv-tax"]);
  await say(env, reqs["cv-tax"].token, "unknown");
  const body = { id, req: reqs["cv-tax"].id };
  for (const u of [users.finance, users.intern, users.member]) assert.equal((await callApi(api, env, u, "hive/drop", { ...body, to: "answered", impact: "no", note: "x" })).status, 403);
  assert.equal((await callApi(api, env, users.hive, "hive/drop", body)).json.inbox, true);
  assert.equal(await card(env, id), null);
});
