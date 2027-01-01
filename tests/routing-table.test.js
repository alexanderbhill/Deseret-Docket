// The Routing Table: titles by default, chapters only when they're pulled out, keyword rules that can be tied to a section
// of the Code, the one-time change from the old every-chapter table, and the note about who else has a bill.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import "../site/search.js";
import "../site/assess.js";
import { makeEnv, callApi, users, seedCard } from "./helpers.js";
import { foldRoutes, codeRef, codeName } from "../lib/routes.js";
import { ensureHive, titlesOnly, sendReminders, requestEmail } from "../lib/hive.js";
import * as api from "../functions/api/[[route]].js";

const HA = globalThis.HiveAssess, A = ["cv-tax"], B = ["cv-insurance-finance"], C = ["cv-water"];
const env = makeEnv();
const post = (path, body) => callApi(api, env, users.hive, path, body);
const state = async () => (await callApi(api, env, users.hive, "hive/state?session=2027GS")).json;
const row = async (c) => (await state()).codeRoutes.rows.find((r) => r.c === c);
const secs = (...s) => ({ session: "2027GS", num: "HB0001", title: "Bank Act", description: "", version: "Introduced", secs: s, sug: [], docs: [] });

test("codes are written the way the Code writes them; anything else isn't a code", () => {
  assert.equal(codeRef("63g-2"), "63G-2"); assert.equal(codeRef("13-1A"), "13-1a"); assert.equal(codeRef("13-2-6"), "13-2-6");
  for (const x of ["HR1-10", "JR4-1", "53B", "999", "", "13-"]) assert.equal(codeRef(x), "", x);
  assert.equal(codeName("13", "Title 13 Commerce (Fiscal Note Rules, marked CONFIRM)"), "Commerce and Trade");
  assert.equal(codeName("13-2-6", "Rules (Fiscal Note Rules)"), "Rules");
});
test("folding keeps titles and the chapters that go somewhere else", () => {
  const f = foldRoutes([{ c: "13", divs: A }, { c: "13-1", divs: A }, { c: "13-10", divs: B }, { c: "13-10-3", divs: B }, { c: "13-11", divs: [] }, { c: "57-8", divs: A }, { c: "HR1-10", divs: A }]);
  assert.deepEqual(f.rows.map((r) => r.c), ["13", "13-10", "57-8"]);
  assert.equal(f.folded, 2); assert.deepEqual(f.skipped, ["HR1-10"]);
});
test("folding doesn't change where any bill goes", () => {
  // A row for every chapter, some agreeing with their title and some not, against every bill of two sessions.
  const UTAH = JSON.parse(readFileSync(new URL("../site/data/2026GS/bills.json", import.meta.url))).concat(JSON.parse(readFileSync(new URL("../site/data/2027GS/bills.json", import.meta.url))));
  const codes = [...new Set(UTAH.flatMap((b) => b.secs || []).map((s) => s.split("-").slice(0, 2).join("-")).filter(codeRef))];
  const all = [...new Set(codes.map((c) => c.split("-")[0]))].filter((_, i) => i % 5).map((c) => ({ c, divs: A })).concat(codes.map((c, i) => ({ c, divs: i % 7 ? A : B })));
  const f = foldRoutes(all); assert.ok(f.folded > 100);
  const go = (b, rows) => HA.codeRoute({ secs: (b.secs || []).filter(codeRef) }, rows).divs.sort();
  for (const b of UTAH) assert.deepEqual(go(b, f.rows), go(b, all), b.n);
});
test("the old table becomes titles once, with a copy kept", async () => {
  const db = makeEnv().DB;
  db.raw.exec("CREATE TABLE hive_log (id INTEGER PRIMARY KEY AUTOINCREMENT, card_id TEXT, at TEXT, by TEXT, what TEXT)");
  const old = JSON.stringify({ rows: [{ c: "7", d: "Title 7 (Fiscal Note Rules, marked CONFIRM)", divs: A, src: "hand" }, { c: "7-5", divs: A, src: "hand" }, { c: "63G-2", divs: B, src: "sheet" }], file: "x.xlsx", by: "me", at: "then" });
  db.raw.prepare("INSERT INTO settings (k, v, by, at) VALUES ('hive_coderoutes', ?, 'me', 'then')").run(old);
  assert.equal(await titlesOnly(db), true); assert.equal(await titlesOnly(db), false);
  const get = (k) => (db.raw.prepare("SELECT v FROM settings WHERE k = ?").get(k) || {}).v;
  assert.deepEqual(JSON.parse(get("hive_coderoutes")).rows.map((r) => [r.c, r.d]), [["7", "Financial Institutions Act"], ["63G-2", "Government Records Access and Management Act"]]);
  assert.equal(get("hive_coderoutes_before"), old);
  assert.deepEqual(JSON.parse(get("hive_listed")).sort(), [...A, ...B].sort());
});
test("pull a chapter out: it goes to its own division, the rest of the title stays, and Put back undoes it", async () => {
  await post("hive/coderoutes", { action: "set", row: { c: "13", divs: A } });
  await post("hive/coderoutes", { action: "set", row: { c: "13-10", divs: [] } });
  assert.ok(await row("13-10"));
  let R = (await state()).codeRoutes.rows;
  assert.deepEqual(HA.codeRoute(secs("13-10-3"), R).divs, A, "no division yet: goes where the title goes");
  await post("hive/coderoutes", { action: "set", row: { c: "13-10", divs: B } });
  R = (await state()).codeRoutes.rows;
  assert.deepEqual(HA.codeRoute(secs("13-10-3"), R).divs, B); assert.deepEqual(HA.codeRoute(secs("13-11-3"), R).divs, A);
  await post("hive/coderoutes", { action: "delete", c: "13-10" });
  assert.equal(await row("13-10"), undefined); assert.ok(await row("13"));
  assert.equal((await post("hive/coderoutes", { action: "set", row: { c: "HR1-10", divs: A } })).status, 400);
  const ch = (await callApi(api, env, users.hive, "hive/code")).json.chapters;
  assert.ok(ch["13"].some(([c]) => c === "13-10") && Object.keys(ch).length === 96);
  assert.equal((await callApi(api, env, users.intern, "hive/code")).status, 403);
});
test("an import folds chapters, keeps the ones already pulled out, and says what it skipped", async () => {
  await post("hive/coderoutes", { action: "set", row: { c: "13-2", divs: A } });
  const r = await post("hive/coderoutes", { action: "merge", file: "t.xlsx", rows: [{ c: "13-1", divs: A }, { c: "13-61", divs: B }, { c: "JR4-1", divs: A }] });
  assert.equal(r.json.folded, 1); assert.deepEqual(r.json.skipped, ["JR4-1"]);
  assert.deepEqual((await state()).codeRoutes.rows.filter((x) => /^13-/.test(x.c)).map((x) => x.c), ["13-2", "13-61"]);
});
test("a rule with words and a section of Code needs both; the same words can have another rule", async () => {
  const both = { k: "bank", c: "13", divs: B };
  assert.equal(HA.wordHits(secs("13-1-1"), [both], "", "").length, 1);
  assert.equal(HA.wordHits(secs("76-1-1"), [both], "", "").length, 0);
  assert.equal(HA.wordHits({ ...secs("13-1-1"), title: "Road Act" }, [both], "", "").length, 0);
  assert.deepEqual(HA.assess(secs("76-1-1"), { words: [{ ...both, full: true }], textWords: ["bank"] }).divs, [], "a full-text match from the browser still needs the section");
  await post("hive/wordroutes", { action: "set", row: both }); await post("hive/wordroutes", { action: "set", row: { k: "bank", divs: C } });
  let W = (await state()).wordRoutes.rows; assert.deepEqual(W.map((r) => [r.k, r.c]), [["bank", ""], ["bank", "13"]]);
  assert.equal((await post("hive/wordroutes", { action: "set", row: { k: "bank", c: "HR1-1", divs: B } })).status, 400);
  await post("hive/wordroutes", { action: "set", was: { k: "bank", c: "13" }, row: { k: "bank", c: "13-10", divs: B } });
  await post("hive/wordroutes", { action: "delete", k: "bank", c: "" });
  W = (await state()).wordRoutes.rows; assert.deepEqual(W.map((r) => r.c), ["13-10"]);
});
test("an office division stays on the sections list when the table stops naming it, until it's removed, and can come back", async () => {
  await post("hive/coderoutes", { action: "set", row: { c: "73", divs: C } });
  await post("hive/coderoutes", { action: "set", row: { c: "73", divs: [] } });
  assert.ok((await state()).listed.includes(C[0]));
  await post("hive/section", { action: "remove", id: C[0] });
  assert.ok(!(await state()).listed.includes(C[0]));
  const name = JSON.parse(readFileSync(new URL("../site/config.json", import.meta.url))).divisions.find((d) => d.id === C[0]).name;
  const r = await post("hive/customdiv", { name, send: [{ n: "W", e: "w@agutah.gov" }], cc: [] });
  assert.equal(r.json.id, C[0]); assert.ok((await state()).listed.includes(C[0]));
});
test("the email lists every division getting the bill, its own first", async () => {
  const card = { id: "a", num: "HB0012", version: "Introduced", session: "2027GS", title: "T", ai: "{}" }, req = { token: "t".repeat(40) };
  const m = (others, c = card) => requestEmail("https://x", "Education", [{ card: c, req, others }], "poc", false);
  for (const k of ["html", "text"]) {
    assert.match(m(["Commercial Enforcement"])[k], /Education and Commercial Enforcement are getting this bill\./);
    assert.match(m(["B", "C"])[k], /Education, B, and C are getting this bill\./);
    for (const o of [[], undefined]) assert.match(m(o)[k], /Only Education is getting this bill\./);
    assert.match(m([])[k], /no state fiscal impact, regulatory burden on business, or new duties\./);
    assert.match(m([])[k], /Wrong section[\s\S]*If this bill needs any substantive changes, please email Daniel Burton and Katie Hass\./);
    // A bill that came in by FiNS email has no automatic assessment.
    assert.match(m([])[k], /assessment:/i);
    assert.doesNotMatch(m([], { ...card, src: "fins" })[k], /assessment:/i);
  }
  // Through the real sending path: a division that said "wrong section" isn't named.
  await ensureHive(env.DB);
  const { id, reqs } = await seedCard(env.DB, { divisions: [...A, ...B, ...C] });
  env.DB.raw.prepare("UPDATE hive_requests SET status = 'wrong' WHERE id = ?").run(reqs[C[0]].id);
  await sendReminders(env, env.DB, "https://x", { cardId: id });
  const mails = env.DB.raw.prepare("SELECT subject, text FROM outbox").all();
  assert.ok(mails.length >= 2);
  for (const x of mails) { assert.match(x.text, /[^\n]+ and [^\n]+ are getting this bill\./); assert.doesNotMatch(x.text, /Water[^\n]* getting this bill/); }
});
test("news: a bill's title alone doesn't make a story about it", () => {
  const py = `
import importlib.util
s=importlib.util.spec_from_file_location("i","intel_update.py");m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
b=[{"n":"HB0088","t":"Domestic Violence in the Presence of a Child","sp":"Rep. Mauga, Verona"}]
n,*rx=m.bill_matchers(b)[0]
T="domestic violence in the presence of a child"
for want,x in [(0,"Man shot by police faces additional charges, including "+T),(0,"Bill Smith charged with "+T),(0,"Police say Mauga committed "+T),(0,"Lawmakers debate a budget"),
  (1,"HB 88 would change penalties"),(1,"H.B. 88"),(1,"House Bill 88 advances"),(0,"HB 880 advances"),(1,"Lawmakers weigh tougher penalties for "+T),(1,"A new bill on "+T+" passed"),(1,"Rep. Verona Mauga wants to change the law on "+T)]:
  assert m.about_bill(x,*rx)==bool(want),x
print("ok")`;
  const r = spawnSync("python3", ["-c", py], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(r.stdout.trim(), "ok", r.stderr);
});
