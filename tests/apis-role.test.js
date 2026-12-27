// Executive → Aide-de-camp: the one person who gets Apis. Only an admin can give it, and /apis/ checks it on the server.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";
import { onRequest, canApis } from "../functions/apis/[[path]].js";
import { findUser, aideOf } from "../lib/auth.js";

const env = makeEnv();
const save = (username, role, section = "", perms = {}, e = env) => callApi(api, e, users.admin, "users", { action: "save", username, role, section, password: "long-enough-pw", name: username, email: `${username}@agutah.gov`, perms });
const get = (user, path = "/apis/", init = {}, e = {}) => onRequest({ request: new Request("https://d.example" + path, init), env: e, data: { user }, params: { path: path.replace(/^\/apis\/?/, "").split("?")[0].split("/") } });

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
  assert.equal((await callApi(api, env, users.admin, "orgdivs", { action: "hide", id: "ex-aide" })).status, 400);
});
test("an admin set in Cloudflare picks it in their own profile", async () => {
  const e2 = { ...env, DOCKET_USERS: `chief:pbkdf2:1000:${"a".repeat(32)}:${"b".repeat(64)}` };
  assert.equal(await has("chief", e2), false);
  await save("before", "member", "ex-aide", {}, e2);
  const r = await callApi(api, e2, await findUser(e2, "chief"), "profile", { first: "Sam", last: "Lee", email: "slee@agutah.gov", section: "ex-aide" });
  assert.equal(r.json.apis, true); assert.equal(await has("chief", e2), true); assert.equal(await has("before", e2), false);
  assert.deepEqual(await aideOf(e2), { name: "Sam Lee", email: "slee@agutah.gov" });
  const pub = await get(null, "/apis/aide", {}, e2); assert.deepEqual(await pub.json(), { name: "Sam Lee", email: "slee@agutah.gov" });
});
test("the public forms never ask for a sign-in", async () => {
  for (const f of ["apply", "permission", "request"]) { const r = await get(null, `/apis/${f}.html?child=A`); assert.equal(r.status, 302); assert.equal(r.headers.get("Location"), `https://apis-ag.pages.dev/${f}?child=A`); }
  assert.equal((await get(null, "/apis/api/data")).headers.get("Location"), "https://d.example/login?next=%2Fapis%2F");
});
test("/apis/ turns away guests and other accounts, and passes the rest through without this site's cookies", async () => {
  assert.equal((await get(null)).status, 302);
    assert.equal((await get({ ...users.admin, perms: {} })).status, 403);
  const real = globalThis.fetch; let seen;
  globalThis.fetch = async (u, o) => { seen = { u: String(u), h: o.headers, m: o.method }; return new Response("ok", { headers: { "Set-Cookie": "a=b" } }); };
  try {
    const u = { ...users.admin, perms: { apis: true } };
    const r = await get(u, "/apis/js/core.js?v=1", { headers: { Cookie: "docket=secret", "X-Docket-User": "someone" } }, { APIS_KEY: "k" });
    assert.equal(r.status, 200); assert.equal(r.headers.get("Set-Cookie"), null);
    assert.equal(seen.u, "https://apis-ag.pages.dev/js/core.js?v=1");
    assert.equal(seen.h.get("cookie"), null); assert.equal(seen.h.get("X-Docket-User"), encodeURIComponent("boss@agutah.gov")); assert.equal(seen.h.get("X-Docket-Name"), "boss"); assert.equal(seen.h.get("X-Docket-Key"), "k");
    assert.equal((await get(u, "/apis/api/data", { method: "PUT", body: "{}", headers: { Origin: "https://evil.example" } })).status, 403);
  } finally { globalThis.fetch = real; }
});
