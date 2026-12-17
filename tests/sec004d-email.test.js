// SEC-004d: the "Send emails" master switch, recipient checks, and logs that say what really happened.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users } from "./helpers.js";
import { ensureHive, sendEmail, flushQueue, checkRecipients, EMAIL_DEFAULT } from "../lib/hive.js";
import * as api from "../functions/api/[[route]].js";

// Outlook isn't set up here; Resend is "set up" with a fake key so a send can be forced to fail.
const env = makeEnv({ RESEND_API_KEY: "re_test", MAIL_FROM: "Docket <docket@agutah.gov>" });
const db = env.DB;
await callApi(api, env, null, "unsubscribe?t=x");
await ensureHive(db);
let fetched = [];
let resendStatus = 200;
globalThis.fetch = async (url, init) => { fetched.push({ url: String(url), body: init && init.body }); return new Response(resendStatus === 200 ? '{"id":"x"}' : "boom", { status: resendStatus }); };
const outbox = async () => (await db.prepare("SELECT * FROM outbox ORDER BY id DESC LIMIT 1").first());
const msg = (over) => ({ to: ["a@agutah.gov"], cc: [], subject: "Hi", html: "<p>Hi</p>", text: "Hi", ...over });

test("email is off by default: nothing is sent, everything is in the Outbox marked so", async () => {
  fetched = [];
  const [r] = await sendEmail(env, db, [msg()], "test");
  assert.equal(r.status, "off");
  assert.equal(r.sent, 0);
  assert.equal(fetched.length, 0, "no call to Resend");
  const o = await outbox();
  assert.equal(o.sent, 0);
  assert.match(o.note, /Not sent: email is turned off/);
});

test("only admins can change the switch, and each change is logged with who and when", async () => {
  assert.equal((await callApi(api, env, users.hive, "email", { on: true })).status, 403);
  assert.equal((await callApi(api, env, users.finance, "email", { on: true })).status, 403);
  const r = await callApi(api, env, users.admin, "email", { on: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.on, true);
  assert.equal(r.json.by, "boss");
  const g = await callApi(api, env, users.admin, "email");
  assert.match(g.json.log[0].what, /turned email sending ON/);
  assert.equal(g.json.log[0].by, "boss");
  assert.equal((await callApi(api, env, users.admin, "email", { domains: "" })).status, 400, "can't save with no allowed domains");
});

test("with email on, a good message is sent", async () => {
  fetched = []; resendStatus = 200;
  const [r] = await sendEmail(env, db, [msg()], "test");
  assert.equal(r.status, "sent");
  assert.equal(fetched.length, 1);
});

test("bad addresses are skipped and recorded; duplicates dropped; no valid recipients means not sent", async () => {
  fetched = [];
  const [r] = await sendEmail(env, db, [msg({ to: ["ok@agutah.gov", "OK@agutah.gov", "x@gmail.com", "bad address", "evil@agutah.gov\r\nBcc: z@x.com"], cc: ["ok@agutah.gov", "c@le.utah.gov"], replyTo: "me@gmail.com" })], "test");
  assert.equal(r.status, "sent");
  assert.deepEqual(r.toList, ["ok@agutah.gov"]);
  assert.deepEqual(r.ccList, []);
  const sentTo = JSON.parse(fetched[0].body);
  assert.deepEqual(sentTo.to, ["ok@agutah.gov"]);
  assert.equal(sentTo.reply_to, undefined);
  const o = await outbox();
  for (const s of ["x@gmail.com", "bad address", "line break", "c@le.utah.gov", "Reply-To"]) assert.match(o.note, new RegExp(s.replace(/[.]/g, "\\.")));

  fetched = [];
  const [n] = await sendEmail(env, db, [msg({ to: ["x@gmail.com"] })], "test");
  assert.equal(n.status, "norecipients");
  assert.equal(fetched.length, 0);
  assert.match((await outbox()).note, /Not sent: no valid recipients/);
});

test("the recipient limit applies per email", () => {
  const to = Array.from({ length: 30 }, (_, i) => `p${i}@agutah.gov`);
  const r = checkRecipients({ to }, { ...EMAIL_DEFAULT, max: 25 });
  assert.equal(r.to.length, 25);
  assert.equal(r.skipped.length, 5);
});

test("allowed domains include subdomains", () => {
  const r = checkRecipients({ to: ["a@le.utah.gov", "b@notutah.gov"] }, { ...EMAIL_DEFAULT, domains: ["utah.gov"] });
  assert.deepEqual(r.to, ["a@le.utah.gov"]);
});

async function queueOne(id, div) {
  const t = new Date().toISOString();
  await db.prepare("INSERT INTO hive_cards (id, session, num, version, title, status, ai, divisions, poc, created_at, updated_at) VALUES (?, '2027GS', ?, 'Introduced', 'T', 'queued', '{}', '[]', 'poc', ?, ?)").bind(id, id.split("/")[1], t, t).run();
  await db.prepare("INSERT INTO hive_requests (id, card_id, division, token, status, queued_at, poc) VALUES (?, ?, ?, ?, 'queued', ?, 'poc')").bind("q-" + id, id, div, "f".repeat(36) + id.split("/")[1].slice(-4), t).run();
}
const lastLog = async (id) => (await db.prepare("SELECT what FROM hive_log WHERE card_id = ? ORDER BY id DESC LIMIT 1").bind(id).first()).what;

test("the Hive log says what really happened: emailed / failed / saved to Outbox", async () => {
  await db.prepare("INSERT INTO hive_contacts (division, emails, by, at) VALUES ('cv-tax', ?, 'x', ''), ('cv-hhs', ?, 'x', '')").bind(JSON.stringify({ send: [{ e: "tax@agutah.gov" }] }), JSON.stringify({ send: [{ e: "hhs@gmail.com" }] })).run();
  resendStatus = 200;
  await queueOne("2027GS/HB0401/Introduced", "cv-tax");
  await flushQueue(env, db, "https://docket.test", "poc");
  assert.match(await lastLog("2027GS/HB0401/Introduced"), /: emailed$/);

  resendStatus = 500; // a forced send failure
  await queueOne("2027GS/HB0402/Introduced", "cv-tax");
  await flushQueue(env, db, "https://docket.test", "poc");
  assert.match(await lastLog("2027GS/HB0402/Introduced"), /: failed: Resend 500/);

  // every address outside the allowed domains: not sent, and the request needs attention
  await queueOne("2027GS/HB0403/Introduced", "cv-hhs");
  await flushQueue(env, db, "https://docket.test", "poc");
  assert.match(await lastLog("2027GS/HB0403/Introduced"), /not sent: no valid recipients/);
  assert.equal((await db.prepare("SELECT status FROM hive_requests WHERE card_id = '2027GS/HB0403/Introduced'").first()).status, "nocontact");

  await callApi(api, env, users.admin, "email", { on: false });
  fetched = [];
  await queueOne("2027GS/HB0404/Introduced", "cv-tax");
  await flushQueue(env, db, "https://docket.test", "poc");
  assert.match(await lastLog("2027GS/HB0404/Introduced"), /saved to Outbox \(email is off\)$/);
  assert.equal(fetched.filter((f) => f.url.includes("resend")).length, 0);
});

test("with the switch off, alert and confirmation emails aren't sent either", async () => {
  fetched = [];
  const r = await callApi(api, env, null, "subscribe", { email: "guest@example.com", opts: {} });
  assert.equal(r.status, 200);
  assert.equal(fetched.length, 0);
  const o = await outbox();
  assert.equal(o.to_addr, "guest@example.com");
  assert.match(o.note, /email is turned off/);
  assert.doesNotMatch(o.html, /[0-9a-f]{40}/, "the confirmation link isn't kept in the Outbox");
});
