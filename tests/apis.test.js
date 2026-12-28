// Apis at /apis/: who gets in, the public forms, saved data, permission forms and Microsoft 365.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";
import { onRequest } from "../functions/apis/[[path]].js";

const env = makeEnv(), O = "https://d.example";
await callApi(api, env, users.admin, "users", { action: "save", username: "aide", role: "member", section: "ex-aide", password: "long-enough-pw", name: "Jamie Rivera", email: "aide@agutah.gov", perms: {} });
const AIDE = { name: "aide", email: "Aide@agutah.gov", perms: { apis: true } }, ADMIN = { ...users.admin, perms: {} };
async function call(path, { user = null, method = "GET", body, headers = {}, e = env } = {}) {
  const request = new Request(O + path, { method, body, headers: method === "GET" ? headers : { Origin: O, ...headers } });
  const res = await onRequest({ request, env: e, data: { user }, params: { path: path.replace(/^\/apis\/?/, "").split("?")[0].split("/") } });
  let j = null; try { j = await res.clone().json(); } catch { /* not JSON */ }
  return { status: res.status, j, res };
}
const json = (o, h = {}) => ({ method: "POST", body: JSON.stringify(o), headers: { "Content-Type": "application/json", ...h } });

test("only the aide-de-camp gets in; the public forms and what they load are open", async () => {
  const guest = await call("/apis/"); assert.equal(guest.status, 302); assert.equal(guest.res.headers.get("Location"), `${O}/login?next=%2Fapis%2F`);
  assert.equal((await call("/apis/", { user: ADMIN })).status, 403, "admins too");
  assert.equal((await call("/apis/js/teneral.js", { user: ADMIN })).status, 403);
  for (const p of ["data", "applications", "permissions", "permissions/x", "graph/calendar", "maps/miles?ping=1"]) for (const user of [null, ADMIN]) assert.equal((await call("/apis/api/" + p, { user })).status, 403, p);
  assert.equal((await call("/apis/api/requests")).status, 403, "sending a request is public, reading them isn't");
  const home = await call("/apis/", { user: AIDE }); assert.equal(home.status, 200); assert.match(await home.res.text(), /<title>Apis<\/title>/);
  assert.equal((await call("/apis/js/teneral.js", { user: AIDE })).status, 200);
  for (const p of ["apply", "permission.html", "request.html?embed=1", "js/core.js", "css/apis.css", "forms/parent-permission-2027.pdf", "api/apply", "api/status"]) assert.equal((await call("/apis/" + p)).status, 200, p);
  assert.equal((await call("/apis/nope", { user: AIDE })).status, 404); assert.equal((await call("/apis/js/nope.js", { user: AIDE })).status, 404);
});
test("a redirect from the file host is followed, and its main page isn't passed off as a missing file", async () => {
  const ASSETS = { async fetch(r) { const p = new URL(r.url).pathname; return p === "/apis/apply.html" ? new Response(null, { status: 308, headers: { Location: "/apis/apply" } }) : new Response(p === "/apis/apply" ? "form" : "docket", { headers: { "Content-Type": "text/html" } }); } };
  assert.equal(await (await call("/apis/apply.html", { e: { ...env, ASSETS } })).res.text(), "form");
  assert.equal((await call("/apis/js/old.js", { user: AIDE, e: { ...env, ASSETS } })).status, 404);
});
test("status says who is signed in, and who the aide is on the public forms", async () => {
  const g = (await call("/apis/api/status")).j; assert.deepEqual([g.signedIn, g.store, g.user], [false, false, null]); assert.equal(g.aide.email, "aide@agutah.gov");
  const s = (await call("/apis/api/status", { user: AIDE })).j; assert.deepEqual([s.signedIn, s.store, s.user, s.graph], [true, true, "aide@agutah.gov", false]);
  assert.equal((await call("/apis/api/status", { e: { ...env, APIS_PUBLIC: "https://forms.example/apis" } })).j.publicUrl, "https://forms.example/apis/");
});
test("saved data: shared, a stale copy can't overwrite a newer one, and changes come only from this site", async () => {
  const put = (v, data, headers = {}) => call("/apis/api/data", { user: AIDE, method: "PUT", body: JSON.stringify({ v, data }), headers });
  assert.deepEqual((await call("/apis/api/data", { user: AIDE })).j, { v: 0, data: null });
  assert.equal((await put(0, { a: 1 })).j.v, 1); assert.equal((await put(1, { a: 2 })).j.v, 2);
  const stale = await put(1, { a: "old" }); assert.equal(stale.status, 409); assert.deepEqual(stale.j.data, { a: 2 });
  assert.equal((await put(0, { a: "first" })).status, 409);
  assert.equal((await put(2, { a: 3 }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await put(2, { a: 3 }, { Origin: "https://fiscalnotes.example", "X-Original-Host": "fiscalnotes.example" })).status, 200, "behind a gateway");
});
test("permission forms: checked, kept whole in the database, and read only by the aide", async () => {
  const send = (d, pdf) => { const f = new FormData(); f.append("data", JSON.stringify(d)); f.append("pdf", new Blob([pdf]), "x.pdf"); return call("/apis/api/permission", { method: "POST", body: f, headers: { "CF-Connecting-IP": "1" } }); };
  const good = { child: "Sam <b>", parent: "Pat", email: "p@example.com", photo: "no" }, big = "%PDF-1.7 " + "x".repeat(1.4e6) + "end";
  assert.equal((await send({ ...good, photo: "" }, big)).status, 400); assert.equal((await send(good, "<html>")).status, 400); assert.equal((await send(good, big)).status, 200);
  const l = (await call("/apis/api/permissions", { user: AIDE })).j.permissions; assert.equal(l.length, 1); assert.equal(l[0].data.photo, "no");
  const f = await call("/apis/api/permissions/" + l[0].id, { user: AIDE }); assert.equal(f.res.headers.get("Content-Type"), "application/pdf"); assert.ok(!f.res.headers.get("Content-Disposition").includes("<"));
  assert.equal(await f.res.text(), big);
});
test("applications and event requests, and the hourly limit", async () => {
  const f = () => { const x = new FormData(); x.append("data", JSON.stringify({ firstName: "A", lastName: "B", email: "a@x.org", parentEmail: "p@x.org", agree: true, gradeOther: "Homeschool", slip: { name: "x" } })); return x; };
  assert.equal((await call("/apis/api/apply", { method: "POST", body: f(), headers: { "CF-Connecting-IP": "9" } })).status, 200);
  assert.equal((await call("/apis/api/apply", { method: "POST", body: f(), e: { ...env, APPLY_CLOSES: "2020-01-01" } })).status, 403);
  const a = (await call("/apis/api/applications", { user: AIDE })).j.applications[0]; assert.deepEqual([a.status, a.data.gradeOther, a.data.slip], ["pending", "Homeschool", null]);
  const ok = { eventName: "Rotary", reqName: "Lee", reqEmail: "l@example.com", date: "2027-02-01" };
  assert.equal((await call("/apis/api/requests", json({ ...ok, date: "soon" }))).status, 400);
  let last; for (let i = 0; i < 11; i++) last = await call("/apis/api/requests", json(ok, { "X-Forwarded-For": `9.9.9.${i}, 5.5.5.5:${4000 + i}` })); assert.equal(last.status, 429, "the gateway's own entry counts, not what the sender claims");
  assert.equal((await call("/apis/api/requests", json(ok, { "CF-Connecting-IP": "3" }))).status, 200, "other people are not affected");
  assert.equal((await call("/apis/api/requests", { user: AIDE })).j.requests.length, 11);
});
test("Microsoft 365: off until it's turned on; only the aide's mailbox is ever opened", async () => {
  const ms = { ...env, MS_TENANT_ID: "t", MS_CLIENT_ID: "c", MS_CLIENT_SECRET: "s" }, e = { ...ms, APIS_OUTLOOK: "on" };
  assert.equal((await call("/apis/api/status", { user: AIDE, e: ms })).j.graph, false, "Docket's own connection isn't enough");
  assert.equal((await call("/apis/api/status", { user: AIDE, e })).j.graph, true); assert.equal((await call("/apis/api/status", { e })).j.graph, false);
  const real = globalThis.fetch; let calls = [], cals = [{ id: "own", name: "Calendar", owner: { name: "Jamie", address: "aide@agutah.gov" } }];
  globalThis.fetch = async (u, o = {}) => {
    u = String(u); calls.push(u);
    const J = (x) => new Response(JSON.stringify(x));
    if (u.includes("/oauth2/")) return J({ access_token: "t", expires_in: 3600 });
    if (u.includes("/calendars?")) return J({ value: cals });
    if (u.includes("/calendarView")) return J({ value: [{ id: "1", subject: "Rotary", start: { dateTime: "2027-01-05T09:00:00" }, end: { dateTime: "2027-01-05T10:00:00" } }] });
    if (u.includes("/shares/")) return J({ id: "item1", parentReference: { driveId: "drive1" } });
    if (u.includes("/usedRange")) return J({ address: "January!A1:E12" });
    if (u.includes("graph.microsoft.com")) return u.endsWith("/events") ? J({ id: "new" }) : new Response(null, { status: 202 });
    throw new Error("unexpected fetch " + u);
  };
  try {
    const p = (path, b) => call("/apis/api/graph/" + path, { ...json(b), user: AIDE, e }), cal = (n) => call(`/apis/api/graph/calendar?from=2027-01-01&to=2027-01-31&calendar=${encodeURIComponent(n)}`, { user: AIDE, e });
    assert.equal((await p("send", { to: ["x@x.org"], subject: "s", html: "<p>h</p>" })).status, 200);
    assert.match((await cal("Derek Brown")).j.error, /isn’t shared with you/);
    cals.push({ id: "ag", name: "Calendar", owner: { name: "Derek Brown", address: "ag@agutah.gov" } });
    assert.equal((await cal("Derek Brown")).j.events[0].subject, "Rotary"); assert.equal((await cal("")).j.events.length, 1);
    const ev = { subject: "Tour", date: "2027-01-06", start: "09:00", shared: "Derek Brown" };
    assert.equal((await p("events", ev)).j.id, "new"); assert.ok(calls.some((u) => u.endsWith("/calendars/ag/events")));
    assert.equal((await p("events", { ...ev, calendar: "mine" })).j.id, "new");
    assert.equal((await p("excel/append", { sheet: "January", rows: [["1/2/2027", "House", "Lehi", "Lunch", 20]], url: "https://agutah.sharepoint.com/:x:/s/ag/abc" })).j.range, "A13:E13");
    assert.equal((await p("excel/append", { sheet: "January", rows: [[1]], url: "https://evil.example/x" })).status, 500);
    assert.ok(calls.filter((u) => u.includes("/users/")).every((u) => u.includes("/users/aide%40agutah.gov/")), "no other mailbox");
  } finally { globalThis.fetch = real; }
});
