// The shared search (site/search.js) and its Python twin (docket_search.py), plus how the Hive's keyword rules use it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import "../site/search.js";
import "../site/assess.js";
import { makeEnv, callApi, users } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), DS = globalThis.DocketSearch, HA = globalThis.HiveAssess, D = ["cv-tax"];
const { cases } = JSON.parse(readFileSync(join(root, "tests/search-cases.json"), "utf8"));
const mark = (t) => t.replaceAll("§", DS.SEC).replaceAll("¶", DS.PARA);
test("connectors in the browser and server search", () => {
  for (const [q, t, want] of cases) { const c = DS.compile(q); assert.equal(c.err ? "error" : !!DS.find(c, mark(t)), want, `${q}  in  ${t}${c.err ? ` (${c.err})` : ""}`); }
});
test("the Python copy used for emails gives the same answers", () => {
  const py = `import sys,json;sys.path.append(${JSON.stringify(root)})
import docket_search as d
o=[]
for q,t,w in json.load(open(${JSON.stringify(join(root, "tests/search-cases.json"))},encoding="utf-8"))["cases"]:
    try: o.append(bool(d.find(d.parse(q),t.replace("§",d.SEC).replace("¶",d.PARA))))
    except d.SearchError: o.append("error")
print(json.dumps(o))`;
  const got = JSON.parse(execFileSync("python3", ["-c", py], { encoding: "utf8" }));
  cases.forEach(([q, t, want], i) => assert.equal(got[i], want, `${q}  in  ${t}`));
});
test("commas split searches, except inside quotation marks and parentheses", () => {
  assert.deepEqual(DS.split("drone, unmanned aircraft"), ["drone", "unmanned aircraft"]);
  assert.deepEqual(DS.split("“drone”, a /5 (b, c); d"), ["drone", "a /5 (b, c)", "d"]);
  assert.deepEqual(DS.split('"fish & game", x'), ['"fish & game"', "x"]);
  assert.deepEqual(DS.split("a (b, c"), ["a (b", "c"]);
});
test("a list under one numbered subsection is one paragraph and sentence; other subsections and sections aren't", () => {
  const S = "Section 1-1-1", d = DS.doc([[S, "(1)The attorney general shall:"], [S, "(a)report; and"], [S, "(b)enforce this part."], [S, "(2)A person may appeal."], ["Section 1-1-2", "(1)Penalties."]]).text;
  const hit = (q) => !!DS.find(DS.compile(q), d);
  assert.ok(hit("attorney general /s enforce!")); assert.ok(hit("attorney general /p enforce!"));
  assert.ok(!hit("attorney general /p appeal")); assert.ok(hit("enforce /10 appeal")); assert.ok(!hit("appeal /10 penalty"));
});
const bill = (title, more = {}) => ({ session: "2027GS", num: "HB0001", title, description: "", version: "Introduced", secs: [], sug: [], docs: [], ...more });
test("keyword rules: % looks at the whole bill, and the server leaves full-text % rules to the browser", () => {
  const row = { k: "drone % toy", divs: D, full: true }, b = bill("Drone Act");
  assert.equal(HA.wordHits(b, [row], "", "a toy").length, 0);
  assert.equal(HA.wordHits(b, [row], "", "a road")[0].where, "text");
  assert.equal(HA.wordHits(b, [row], "").length, 0);
  assert.deepEqual(HA.assess(b, { words: [row], textWords: ["drone % toy"] }).divs, D);
});
test("settings API saves connectors as typed and says what's wrong with a bad search", async () => {
  const env = makeEnv(), call = (b) => callApi(api, env, users.hive, "hive/wordroutes", b);
  assert.equal((await call({ action: "set", row: { k: "“attorney general” /10 (enforc!, prosecut!), drone", divs: D, full: true } })).status, 200);
  const rows = (await callApi(api, env, users.hive, "hive/state?session=2027GS")).json.wordRoutes.rows;
  assert.equal(rows[0].k, '"attorney general" /10 (enforc!, prosecut!), drone');
  const bad = await call({ action: "set", row: { k: "attorney general /10", divs: D } });
  assert.equal(bad.status, 400); assert.match(JSON.stringify(bad.json), /Add a word after/);
});
