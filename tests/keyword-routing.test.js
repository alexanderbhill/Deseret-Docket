// Keyword routing: what counts as a match, how it joins the Code routing table, and the settings API.
import test from "node:test";
import assert from "node:assert/strict";
import "../site/search.js";
import "../site/assess.js";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";

const HA = globalThis.HiveAssess, D = ["cv-tax"], E = ["cv-insurance-finance"];
const bill = (title, more = {}) => ({ session: "2027GS", num: "HB0001", title, description: "", version: "Introduced", secs: [], sug: [], docs: [], ...more });
const hit = (k, title) => HA.wordHits(bill(title), [{ k, divs: D }], "", "").length === 1;

test("whole words in any case, plurals, phrases and stars", () => {
  assert.ok(hit("drone", "Drones Amendments"));
  assert.ok(hit("DRONE, unmanned aircraft", "Unmanned  Aircraft Modifications"));
  assert.ok(!hit("art", "Party Registration"));
  assert.ok(hit("agency", "State Agencies"));
  assert.ok(!hit("prosecut", "Prosecutor Pay"));
  assert.ok(hit("prosecut*", "Prosecutor Pay"));
  assert.ok(hit("at-risk youth", "At Risk Youth Services"));
  assert.ok(hit("attorney's fees", "Attorney’s Fees"));
  assert.ok(!hit("c++ (", "Anything at all"), "symbols are safe");
});
test("full-text rows only match the text when they ask to, and rows with no division never route", () => {
  const b = bill("Transportation Changes");
  assert.equal(HA.wordHits(b, [{ k: "toll", divs: D }], "", "a toll road").length, 0);
  assert.equal(HA.wordHits(b, [{ k: "toll", divs: D, full: true }], "", "a toll road")[0].where, "text");
  assert.equal(HA.wordHits(b, [{ k: "transportation", divs: [] }], "", "").length, 0);
});
test("keywords add to the Code table's divisions; alone they still beat the subject guess", () => {
  const rows = [{ c: "59-1", d: "Tax", divs: D }], words = [{ k: "bank", divs: [...E, ...D] }];
  const both = HA.assess(bill("Bank Tax", { secs: ["59-1-101"], sug: ["x"] }), { rows, words });
  assert.deepEqual(both.divs, [...D, ...E]); assert.equal(both.route.src, "code"); assert.equal(both.route.words[0].hit, "bank");
  const only = HA.assess(bill("Bank Act", { sug: ["x"] }), { rows, words });
  assert.deepEqual(only.divs, [...E, ...D]); assert.equal(only.route.src, "words");
  assert.equal(HA.assess(bill("Road Act"), { rows, words }).route.src, "keywords", "nothing matched: the old fallback");
  assert.deepEqual(HA.assess(bill("Bank Act"), { rows, words, routeOk: (d) => d === D[0] }).divs, D, "only sections the Hive can send to");
});
test("the server trusts a browser's full-text match only for rows that exist and look at the text", () => {
  const words = [{ k: "toll", divs: D, full: true }, { k: "road", divs: E }];
  assert.deepEqual(HA.assess(bill("X"), { words, textWords: ["toll", "road", "made up"] }).divs, D);
});
test("settings API: add, change, import, delete; full Hive access only; removing a section clears it", async () => {
  const env = makeEnv(), call = (b, u = users.hive) => callApi(api, env, u, "hive/wordroutes", b);
  const rows = async () => (await callApi(api, env, users.hive, "hive/state?session=2027GS")).json.wordRoutes.rows;
  assert.equal((await call({ action: "set", row: { k: "x", divs: D } }, users.finance)).status, 403);
  assert.equal((await call({ action: "set", row: { k: " , ", divs: D } })).status, 400);
  assert.equal((await call({ action: "set", row: { k: "Drone,  drone, UAV", divs: [...D, "<bad>"], full: true } })).status, 200);
  assert.deepEqual(await rows(), [{ k: "drone, UAV", c: "", divs: D, full: true }]);
  await call({ action: "set", was: "drone, UAV", row: { k: "drone", divs: D } });
  await call({ action: "merge", rows: [{ k: "DRONE", divs: E }, { k: "bank", divs: E }, { k: "none", divs: [] }] });
  assert.deepEqual((await rows()).map((r) => [r.k, r.divs]), [["bank", E], ["drone", [...D, ...E]]]);
  await callApi(api, env, users.hive, "hive/section", { action: "remove", id: E[0] });
  assert.deepEqual((await rows()).map((r) => r.divs), [[], D]);
  await call({ action: "delete", k: "bank" });
  assert.equal((await rows()).length, 1);
});
