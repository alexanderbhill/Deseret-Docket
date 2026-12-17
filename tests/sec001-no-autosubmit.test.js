// SEC-001: opening a "No impact" link (with or without scripts) records nothing; only pressing the button does.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callPage, seedCard } from "./helpers.js";
import { ensureHive } from "../lib/hive.js";
import * as respond from "../functions/respond/[[path]].js";
import * as review from "../functions/review/[[path]].js";
import { ensureReview } from "../lib/review.js";
import { ensureOutreach } from "../lib/outreach.js";

const env = makeEnv();
await ensureHive(env.DB);
const { id, reqs } = await seedCard(env.DB, { id: "2027GS/HB0101/Introduced" });
const token = reqs["cv-tax"].token;
const reqRow = () => env.DB.prepare("SELECT status, answered_at, answer FROM hive_requests WHERE id = ?").bind(reqs["cv-tax"].id).first();

test("the ?a=none page has no script and no auto-submit", async () => {
  const r = await callPage(respond, env, `/respond/${token}?a=none`);
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.html, /<script/i, "no script on the page");
  assert.doesNotMatch(r.html, /\.submit\(|setTimeout/);
  assert.doesNotMatch(r.html, /Recording your answer/);
  assert.match(r.html, /Confirm: no impact/);
  assert.match(r.html, /name="by"/, "optional name field");
  assert.match(r.html, /<form method="post">/);
});

test("opening any /respond/ link with GET records nothing", async () => {
  for (const q of ["?a=none", "?a=impact", "?a=wrong", "", "?a=none&by=Scanner"]) await callPage(respond, env, `/respond/${token}${q}`);
  const r = await reqRow();
  assert.equal(r.status, "pending");
  assert.equal(r.answered_at, null);
  const log = await env.DB.prepare("SELECT COUNT(*) n FROM hive_log WHERE card_id = ?").bind(id).first();
  assert.equal(log.n, 0);
});

test("pressing the button (POST) records no impact", async () => {
  const r = await callPage(respond, env, `/respond/${token}`, { method: "POST", form: { a: "none", by: "Pat" } });
  assert.equal(r.status, 200);
  const row = await reqRow();
  assert.equal(row.status, "no_impact");
  assert.ok(row.answered_at);
  assert.equal(JSON.parse(row.answer).by, "Pat");
});

test("opening a Draft review link with GET records nothing", async () => {
  await ensureReview(env.DB);
  await ensureOutreach(env.DB);
  const tk = "b".repeat(40);
  const data = { title: "Draft", divisions: ["cv-tax"], reqs: { "cv-tax": { status: "waiting", token: tk, sent: new Date().toISOString() } } };
  await env.DB.prepare("INSERT INTO outreach (id, kind, data) VALUES ('rv1', 'review', ?)").bind(JSON.stringify(data)).run();
  await env.DB.prepare("INSERT INTO review_tokens (token, item_id, division, sent_at) VALUES (?, 'rv1', 'cv-tax', ?)").bind(tk, new Date().toISOString()).run();
  for (const q of ["?a=none", "?a=comments", ""]) {
    const r = await callPage(review, env, `/review/${tk}${q}`);
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.html, /<script/i);
  }
  const row = await env.DB.prepare("SELECT data FROM outreach WHERE id = 'rv1'").first();
  assert.equal(JSON.parse(row.data).reqs["cv-tax"].status, "waiting");
});
