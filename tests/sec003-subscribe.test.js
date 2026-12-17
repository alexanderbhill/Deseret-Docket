// SEC-003: email sign-ups are tied to an account only after the confirmation link is clicked; a signed-in user's typed
// address is ignored (their alerts go to their account's email).
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";

const env = makeEnv();
const db = env.DB;
const userA = { name: "alice", role: "member", perms: {}, section: "cv-tax", email: "alice@agutah.gov" };
const sub = (email) => db.prepare("SELECT * FROM email_subs WHERE email = ?").bind(email).first();

// Makes the tables, then adds account B.
await callApi(api, env, null, "unsubscribe?t=x");
await db.prepare("INSERT INTO users (username, pass, role, perms, name, email, disabled) VALUES ('bob', '', 'member', '{}', 'Bob', 'bob@agutah.gov', 0)").run();

test("signed-in user A types B's email: nothing changes on B's sign-up; A's goes to A's own email", async () => {
  // B already has a confirmed sign-up of their own.
  await db.prepare("INSERT INTO email_subs (id, email, token, confirmed, username, opts, pending, created_at, last) VALUES ('s-bob', 'bob@agutah.gov', ?, 1, 'bob', '{}', NULL, '2026-01-01', '{}')").bind("c".repeat(40)).run();
  const before = await sub("bob@agutah.gov");
  const r = await callApi(api, env, userA, "subscribe", { email: "bob@agutah.gov", opts: { daily: true } });
  assert.equal(r.status, 200);
  assert.equal(r.json.email, "alice@agutah.gov");
  assert.deepEqual(await sub("bob@agutah.gov"), before, "B's sign-up is untouched");
  const a = await sub("alice@agutah.gov");
  assert.equal(a.username, "alice");
  assert.equal(a.confirmed, 1);
});

test("signed-in user A types an unclaimed address: no sign-up is made for it", async () => {
  await callApi(api, env, userA, "subscribe", { email: "carol@agutah.gov", opts: {} });
  assert.equal(await sub("carol@agutah.gov"), null);
});

test("a guest sign-up for B's address isn't linked to any account until B clicks the confirmation link", async () => {
  await db.prepare("DELETE FROM email_subs WHERE email = 'bob@agutah.gov'").run();
  await callApi(api, env, null, "subscribe", { email: "bob@agutah.gov", opts: {} });
  const s = await sub("bob@agutah.gov");
  assert.ok(s, "the sign-up waits for confirmation");
  assert.equal(s.username, null);
  assert.equal(s.confirmed, 0);
  assert.equal(s.pending_user, "bob");
  const c = await callApi(api, env, null, "confirm?t=" + s.token);
  assert.equal(c.status, 302);
  const after = await sub("bob@agutah.gov");
  assert.equal(after.confirmed, 1);
  assert.equal(after.username, "bob");
  assert.equal(after.pending_user, null);
});

test("the subscribe route never changes the account on an existing confirmed sign-up", async () => {
  await db.prepare("INSERT INTO email_subs (id, email, token, confirmed, username, opts, created_at, last) VALUES ('s-dan', 'dan@example.com', ?, 1, 'dan', '{}', '2026-01-01', '{}')").bind("d".repeat(40)).run();
  await db.prepare("INSERT INTO users (username, pass, role, perms, name, email, disabled) VALUES ('dan2', '', 'member', '{}', 'Dan Two', 'dan@example.com', 0)").run();
  await callApi(api, env, null, "subscribe", { email: "dan@example.com", opts: {} });
  assert.equal((await sub("dan@example.com")).username, "dan");
  await callApi(api, env, null, "confirm?t=" + "d".repeat(40));
  assert.equal((await sub("dan@example.com")).username, "dan", "confirming keeps the existing account");
});
