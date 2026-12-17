// DB-002: any new or changed answer clears Finance's "Reviewed" mark, and clears "Entered in FiNS" with a note on the card.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callPage, seedCard } from "./helpers.js";
import { ensureHive, ANSWER_CHANGED_FINS } from "../lib/hive.js";
import * as respond from "../functions/respond/[[path]].js";

const env = makeEnv();
const db = env.DB;
await ensureHive(db);

const impactForm = { a: "impact", step: "send", data: JSON.stringify({ any: { reg: "no" }, state: { yes: "yes", people: [], other: [{ desc: "Expert witness", amt: "5000", kind: "one-time" }], why: "Costs", secs: "" }, notes: "", by: "Ann" }) };
const markReviewed = (rid) => db.prepare("UPDATE hive_requests SET fin_review = 'x|fin' WHERE id = ?").bind(rid).run();
const markFins = (cid) => db.prepare("UPDATE hive_cards SET fins_done = 'x|fin' WHERE id = ?").bind(cid).run();
const req = (rid) => db.prepare("SELECT status, fin_review FROM hive_requests WHERE id = ?").bind(rid).first();
const card = (cid) => db.prepare("SELECT fins_done FROM hive_cards WHERE id = ?").bind(cid).first();
const logs = async (cid) => ((await db.prepare("SELECT what FROM hive_log WHERE card_id = ?").bind(cid).all()).results || []).map((r) => r.what);

for (const [label, form] of [["No impact", { a: "none" }], ["Wrong section", { a: "wrong", suggest: "cv-hhs", note: "HHS" }]]) {
  test(`reviewed answer changed to ${label}: the Reviewed mark is cleared`, async () => {
    const { id, reqs } = await seedCard(db, { id: `2027GS/HB0${label === "No impact" ? "201" : "202"}/Introduced` });
    const { id: rid, token } = reqs["cv-tax"];
    await callPage(respond, env, `/respond/${token}`, { method: "POST", form: impactForm });
    assert.equal((await req(rid)).status, "impact");
    await markReviewed(rid);
    assert.equal((await req(rid)).fin_review, "x|fin");
    const r = await callPage(respond, env, `/respond/${token}`, { method: "POST", form });
    assert.equal(r.status, 200);
    const row = await req(rid);
    assert.equal(row.status, label === "No impact" ? "no_impact" : "wrong");
    assert.equal(row.fin_review, null);
    assert.ok(!(await logs(id)).includes(ANSWER_CHANGED_FINS), "no FiNS note when the card wasn't marked");
  });
}

test("a new Probable impact answer also clears the Reviewed mark", async () => {
  const { reqs } = await seedCard(db, { id: "2027GS/HB0203/Introduced" });
  const { id: rid, token } = reqs["cv-tax"];
  await callPage(respond, env, `/respond/${token}`, { method: "POST", form: impactForm });
  await markReviewed(rid);
  await callPage(respond, env, `/respond/${token}`, { method: "POST", form: impactForm });
  assert.equal((await req(rid)).fin_review, null);
});

test("an answer that changes after Entered in FiNS clears that mark and logs it on the card", async () => {
  const { id, reqs } = await seedCard(db, { id: "2027GS/HB0204/Introduced", divisions: ["cv-tax", "cv-hhs"] });
  await callPage(respond, env, `/respond/${reqs["cv-tax"].token}`, { method: "POST", form: impactForm });
  await callPage(respond, env, `/respond/${reqs["cv-hhs"].token}`, { method: "POST", form: { a: "none" } });
  await markFins(id);
  await callPage(respond, env, `/respond/${reqs["cv-hhs"].token}`, { method: "POST", form: { a: "wrong", suggest: "cv-tax" } });
  assert.equal((await card(id)).fins_done, null);
  assert.ok((await logs(id)).includes(ANSWER_CHANGED_FINS));
});
