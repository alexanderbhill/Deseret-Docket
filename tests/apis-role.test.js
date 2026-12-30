// Executive → Aide-de-camp: the one person who gets Apis. Only an admin can give it, and /apis/ checks it on the server.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";
import { canApis } from "../functions/apis/[[path]].js";
import { findUser, aideOf } from "../lib/auth.js";

const env = makeEnv();
const save = (username, role, section = "", perms = {}, e = env) => callApi(api, e, users.admin, "users", { action: "save", username, role, section, password: "long-enough-pw", name: username, email: `${username}@agutah.gov`, perms });

const has = async (u, e = env) => canApis(await findUser(e, u));
test("only the aide-de-camp has Apis, one person at a time", async () => {
  await save("chief", "admin"); await save("aide1", "member", "ex-aide"); await save("sneaky", "member", "cv-tax", { apis: true }); await save("old", "admin-apis");
  assert.deepEqual([await has("chief"), await has("aide1"), await has("sneaky"), await has("old")], [false, true, false, false]);
  assert.deepEqual(await aideOf(env), { name: "aide1", email: "aide1@agutah.gov" });
  await save("aide2", "admin", "ex-aide");
  assert.deepEqual([await has("aide1"), await has("aide2")], [false, true], "it moves");
  assert.equal((await aideOf(env)).name, "aide2");
  await callApi(api, env, users.admin, "users", { action: "disable", username: "aide2" });
  assert.deepEqual(await aideOf(env), { name: "", email: "" });
});
test("only an admin can give someone the position", async () => {
  await save("curious", "member", "cv-tax");
  const me = await findUser(env, "curious"), prof = { first: "Curious", last: "One", email: "curious@agutah.gov", section: "ex-aide" };
  assert.equal((await callApi(api, env, me, "profile", prof)).status, 400);
  assert.equal(await has("curious"), false);
  assert.equal((await callApi(api, env, users.admin, "hive/section", { action: "remove", id: "ex-aide" })).status, 400);
});
test("an admin set in Cloudflare picks it in their own profile", async () => {
  const e2 = { ...env, DOCKET_USERS: `chief:pbkdf2:1000:${"a".repeat(32)}:${"b".repeat(64)}` };
  assert.equal(await has("chief", e2), false);
  await save("before", "member", "ex-aide", {}, e2);
  const r = await callApi(api, e2, await findUser(e2, "chief"), "profile", { first: "Sam", last: "Lee", email: "slee@agutah.gov", section: "ex-aide" });
  assert.equal(r.json.apis, true); assert.equal(await has("chief", e2), true); assert.equal(await has("before", e2), false);
  assert.deepEqual(await aideOf(e2), { name: "Sam Lee", email: "slee@agutah.gov" });
});
