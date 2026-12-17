// Changing a division's email under Who gets requests reaches requests already sent: the card shows the new people
// and reminders go to them, not to whoever was listed when the request first went out.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users, seedCard } from "./helpers.js";
import { ensureHive, sendReminders } from "../lib/hive.js";
import * as api from "../functions/api/[[route]].js";

const env = makeEnv();
const db = env.DB;
await callApi(api, env, null, "unsubscribe?t=x");
await ensureHive(db);
globalThis.fetch = async () => new Response('{"id":"x"}');
const stored = async (id) => JSON.parse((await db.prepare("SELECT emails FROM hive_requests WHERE id = ?").bind(id).first()).emails);
const lastMail = async () => db.prepare("SELECT * FROM outbox ORDER BY id DESC LIMIT 1").first();

test("saving a new address updates open requests and their reminders", async () => {
  const { id, reqs } = await seedCard(db, { divisions: ["cv-tax"] });
  // seedCard sent it to div@agutah.gov; now the division's contact changes.
  let r = await callApi(api, env, users.admin, "hive/contacts", { contacts: { "cv-tax": { send: [{ n: "New", e: "new@agutah.gov" }], cc: [] } } });
  assert.equal(r.status, 200);
  assert.deepEqual((await stored(reqs["cv-tax"].id)).to, ["new@agutah.gov"]);
  await sendReminders(env, db, "https://docket.test", { cardId: id, by: "boss" });
  const m = await lastMail();
  assert.match(m.to_addr, /new@agutah\.gov/);
  assert.doesNotMatch(m.to_addr, /div@agutah\.gov/);
  // Changing it a second time works too (it never snaps back to the first one).
  r = await callApi(api, env, users.admin, "hive/contacts", { contacts: { "cv-tax": { send: [{ n: "", e: "third@agutah.gov" }], cc: [] } } });
  assert.deepEqual((await stored(reqs["cv-tax"].id)).to, ["third@agutah.gov"]);
});

test("a division with nobody listed still reminds the people the request first went to", async () => {
  const { id, reqs } = await seedCard(db, { id: "2027GS/HB0002/Introduced", divisions: ["cv-ogm"] });
  await sendReminders(env, db, "https://docket.test", { cardId: id, by: "boss" });
  assert.match((await lastMail()).to_addr, /div@agutah\.gov/);
  assert.deepEqual((await stored(reqs["cv-ogm"].id)).to, ["div@agutah.gov"]);
});
