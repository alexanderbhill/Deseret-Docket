// The Bills page's Watching list (each person's own), and which agencies a fiscal note's tiles name.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";

const env = makeEnv();
const watching = async (u) => (await callApi(api, env, u, "state")).json.watching;

test("each person has their own Watching list, whatever their permissions", async () => {
  assert.equal((await callApi(api, env, users.intern, "watching", { keys: ["2027GS/HB0016"], on: true })).status, 200);
  await callApi(api, env, users.intern, "watching", { keys: ["2027GS/HB0016"], on: true }); // twice is fine
  await callApi(api, env, users.admin, "watching", { keys: ["2027GS/F-12345"], on: true });
  assert.deepEqual(await watching(users.intern), ["2027GS/HB0016"]);
  assert.deepEqual(await watching(users.admin), ["2027GS/F-12345"]);
  await callApi(api, env, users.intern, "watching", { keys: ["2027GS/HB0016", "2027GS/F-9"], on: false });
  assert.deepEqual(await watching(users.intern), []);
});
test("guests and bad keys are turned away; the old watch list is gone", async () => {
  assert.notEqual((await callApi(api, env, null, "watching", { keys: ["2027GS/HB0016"], on: true })).status, 200);
  assert.equal((await callApi(api, env, users.admin, "watching", { keys: ["nope"], on: true })).status, 400);
  assert.equal((await callApi(api, env, users.admin, "watching", { keys: [], on: true })).status, 400);
  assert.notEqual((await callApi(api, env, users.admin, "watch", { terms: [], codes: [] })).status, 200);
});
test("fiscal note agencies: OAG first, only agencies with money, nothing when there's no cost", () => {
  const c = {}; vm.createContext(c);
  vm.runInContext(readFileSync(new URL("../site/fnagency.js", import.meta.url), "utf8") + ";this.f=b=>fnAgencies(b).map(a=>a[0]).join()", c);
  const note = (txt, more) => ({ fn: { exp: { txt }, ag: [], ...more } });
  assert.equal(c.f(note("This could cost the Department of Commerce $5 and the Attorney General's Office $7 ongoing.")), "OAG,COM");
  assert.equal(c.f(note("This could cost the Department of Environmental Quality $5. It must consult the Attorney General.")), "DEQ");
  assert.equal(c.f(note("It could cost the Lt. Governor's Office $1,200 one-time.")), "LTG");
  assert.equal(c.f(note("It could cost the Courts $790 per case.", { none: true })), "");
  assert.equal(c.f({ fn: null }), "");
});
test("the shared workbook includes a bill whose only office information is a note or an AG office action", () => {
  const py = `import importlib.util,json,tempfile,os
s=importlib.util.spec_from_file_location("t","sync_tracker.py");m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
d=tempfile.mkdtemp();os.mkdir(d+"/2027GS")
json.dump({"sessions":[{"id":"2027GS"}]},open(d+"/index.json","w"));json.dump([{"n":"HB0001"},{"n":"HB0002"},{"n":"HB0003"}],open(d+"/2027GS/bills.json","w"))
_,h,r,_=m.build_rows(d,{},[{"key":"2027GS/HB0001","note":"N1"},{"key":"2027GS/HB0002","agAction":"A2"},{"key":"2027GS/HB0003"}],{},"https://x")
print(json.dumps([[x[0],x[h.index("AG office action")],x[h.index("Notes")]] for x in r]))`;
  const out = execFileSync("python3", ["-c", py], { cwd: new URL("..", import.meta.url).pathname });
  assert.deepEqual(JSON.parse(out), [["HB 1", "", "N1"], ["HB 2", "A2", ""]]);
});
