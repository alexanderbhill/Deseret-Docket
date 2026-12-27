// "Admin with Apis": off for everyone by default, only admins can hold it, and /apis/ checks it on the server.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";
import { onRequest, canApis } from "../functions/apis/[[path]].js";
import { findUser } from "../lib/auth.js";

const env = makeEnv();
const save = (username, role, perms = {}) => callApi(api, env, users.admin, "users", { action: "save", username, role, password: "long-enough-pw", name: username, email: `${username}@agutah.gov`, perms });
const get = (user, path = "/apis/", init = {}, e = {}) => onRequest({ request: new Request("https://d.example" + path, init), env: e, data: { user }, params: { path: path.replace(/^\/apis\/?/, "").split("?")[0].split("/") } });

test("only the Admin with Apis role turns it on", async () => {
  await save("plain", "admin"); await save("withapis", "admin-apis"); await save("sneaky", "member", { apis: true });
  assert.equal(canApis(await findUser(env, "plain")), false);
  assert.equal(canApis(await findUser(env, "withapis")), true);
  const m = await findUser(env, "sneaky");
  assert.equal(m.perms.apis, false); assert.equal(canApis(m), false);
  await save("withapis", "admin");
  assert.equal(canApis(await findUser(env, "withapis")), false, "changing the role back turns it off");
});
test("admins set in Cloudflare can be given it too", async () => {
  const e2 = { ...env, DOCKET_USERS: `chief:pbkdf2:1000:${"a".repeat(32)}:${"b".repeat(64)}` };
  assert.equal(canApis(await findUser(e2, "chief")), false);
  assert.equal((await callApi(api, e2, users.admin, "users", { action: "apis", username: "chief", on: true })).status, 200);
  assert.equal(canApis(await findUser(e2, "chief")), true);
  assert.equal((await callApi(api, e2, users.member, "users", { action: "apis", username: "chief", on: false })).status, 403);
});
test("/apis/ turns away guests and other accounts, and passes the rest through without this site's cookies", async () => {
  assert.equal((await get(null)).status, 302);
  assert.equal((await get({ ...users.member, perms: { apis: true } })).status, 403);
  assert.equal((await get({ ...users.admin, perms: {} })).status, 403);
  const real = globalThis.fetch; let seen;
  globalThis.fetch = async (u, o) => { seen = { u: String(u), h: o.headers, m: o.method }; return new Response("ok", { headers: { "Set-Cookie": "a=b" } }); };
  try {
    const u = { ...users.admin, perms: { apis: true } };
    const r = await get(u, "/apis/js/core.js?v=1", { headers: { Cookie: "docket=secret", "X-Docket-User": "someone" } }, { APIS_KEY: "k" });
    assert.equal(r.status, 200); assert.equal(r.headers.get("Set-Cookie"), null);
    assert.equal(seen.u, "https://apis-ag.pages.dev/js/core.js?v=1");
    assert.equal(seen.h.get("cookie"), null); assert.equal(seen.h.get("X-Docket-User"), encodeURIComponent("boss@agutah.gov")); assert.equal(seen.h.get("X-Docket-Key"), "k");
    assert.equal((await get(u, "/apis/api/data", { method: "PUT", body: "{}", headers: { Origin: "https://evil.example" } })).status, 403);
  } finally { globalThis.fetch = real; }
});
