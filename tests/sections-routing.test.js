// Sections and departments, automatic routing on Bills, signed notes, what each section starts with, and Outreach.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, callApi, users, ORIGIN } from "./helpers.js";
import * as api from "../functions/api/[[route]].js";
import { findUser, presetPerms } from "../lib/auth.js";
import { loadSections, effective, autoMap } from "../lib/sections.js";

const env = makeEnv({ seed: true }), db = env.DB;
const post = (u, p, b, e = env) => callApi(api, e, u, p, b);
const S = () => loadSections(env, db, ORIGIN);
const account = async (username, section) => {
  const r = await post(users.admin, "users", { action: "save", username, name: username, role: "member", section, password: "long-enough-pw", email: `${username}@agutah.gov` });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return findUser(env, username);
};
const pick = async () => { const s = await S(); return s.list.filter((x) => x.bills); };

test("sections: with and without bills, each in a department an admin can change", async () => {
  let s = await S();
  assert.deepEqual(s.depts.map((d) => d.name), ["Executive", "Civil", "Appellate", "Public Protection", "Criminal", "Administration"]);
  assert.ok(s.list.some((x) => x.id === "ex-aide" && !x.bills), "Executive positions are on the list without bills");
  assert.ok(s.list.some((x) => x.dept === "admin" && !x.bills), "so are Administration's");
  assert.equal((await post(users.admin, "hive/section", { action: "add", name: "Communications", dept: "executive", bills: false })).status, 200);
  s = await S();
  const c = s.list.find((x) => x.name === "Communications");
  assert.deepEqual([c.dept, c.bills], ["executive", false]);
  assert.notEqual((await post(users.intern, "hive/section", { action: "add", name: "Nope", dept: "civil", bills: true })).status, 200);
  assert.ok(!(await S()).list.some((x) => x.name === "Nope"));
});

test("a bill follows the Routing Table until someone changes it, and can go back", async () => {
  const s = await S(), auto = await autoMap(env, ORIGIN, s, "2027GS");
  const [num, divs] = [...auto].find(([, d]) => d.length), key = `2027GS/${num}`, other = (await pick()).find((x) => !divs.includes(x.id)).id;
  assert.deepEqual(effective(s, auto, null, num).divisions, divs);
  assert.deepEqual(effective(s, auto, { divisions: '["cv-old"]', departments: '["civil"]', meta: '{"divisions":{"by":"x","at":"2020-01-01T00:00:00Z"}}' }, num).divisions, divs, "older hand-set divisions give way");
  assert.equal((await post(users.admin, "bill", { key, divisions: [other] })).status, 200);
  const row = () => db.prepare("SELECT * FROM bills WHERE key = ?").bind(key).first();
  assert.deepEqual(effective(s, auto, await row(), num).divisions, [other]);
  assert.equal((await post(users.admin, "bill", { key, auto: "route" })).status, 200);
  assert.deepEqual(effective(s, auto, await row(), num).divisions, divs);
});

test("routing a bill in the Inbox sets its divisions and departments on Bills", async () => {
  const d = (await pick()).slice(0, 2), bills = JSON.parse(await (await env.ASSETS.fetch(ORIGIN + "/data/2027GS/bills.json")).text()), b = bills[3];
  const st = await callApi(api, env, users.admin, "hive/state");
  assert.equal(st.status, 200);
  const id = `2027GS/${b.n}/Introduced`;
  const r = await post(users.admin, "hive/route", { id, divisions: d.map((x) => x.id) });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const row = await db.prepare("SELECT * FROM bills WHERE key = ?").bind(`2027GS/${b.n}`).first();
  assert.deepEqual(JSON.parse(row.divisions).sort(), d.map((x) => x.id).sort());
  assert.deepEqual(effective(await S(), new Map(), row, b.n).departments.sort(), [...new Set(d.map((x) => x.dept))].sort());
});

test("assigned to starts as the To people, not CC", async () => {
  const d = (await pick())[0];
  await db.prepare("INSERT INTO hive_contacts (division, emails) VALUES (?, ?) ON CONFLICT(division) DO UPDATE SET emails = excluded.emails").bind(d.id, JSON.stringify({ send: [{ n: "Tess To", e: "tess@agutah.gov" }], cc: [{ n: "Carl Copy", e: "carl@agutah.gov" }] })).run();
  const s = await S();
  assert.deepEqual(s.to[d.id], ["Tess To"]);
  assert.deepEqual(effective(s, new Map([["HB0001", [d.id]]]), null, "HB0001").assignees, ["Tess To"]);
});

test("section accounts add signed notes, build testimony, see Outreach on bills, and change nothing else", async () => {
  const staff = await account("sam", (await pick())[0].id), key = "2027GS/HB0011";
  assert.deepEqual(staff.perms.fields, ["note"]);
  assert.deepEqual([staff.perms.hive, staff.perms.outreach, staff.perms.outreachView, staff.perms.testimony, staff.perms.waggle], [false, false, true, true, false]);
  let r = await post(staff, "bill", { key, addNote: "Checked with the agency", by: "boss" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([r.json.row.notes.at(-1).t, r.json.row.notes.at(-1).by], ["Checked with the agency", "sam"]);
  assert.ok(Date.parse(r.json.row.notes.at(-1).at));
  assert.equal((await post(staff, "bill", { key, priority: "high" })).status, 403);
  assert.equal((await post(staff, "bill", { key, divisions: [] })).status, 403);
  assert.equal((await post(staff, "outreach", { action: "save", kind: "meet", item: { date: "2026-12-30", others: "LRGC", topic: "x", bills: [key] } })).status, 403);
  assert.equal((await post(staff, "outreach", { action: "email", to: "a@b.gov", subject: "x", body: "x", how: "eml" })).status, 403);
  // someone else's note can only be removed by its writer or an admin
  const mine = (await post(users.admin, "bill", { key, addNote: "From the boss" })).json.row.notes.at(-1);
  await post(staff, "bill", { key, delNote: mine.id });
  assert.ok(JSON.parse((await db.prepare("SELECT notes FROM bills WHERE key = ?").bind(key).first()).notes).some((n) => n.id === mine.id));
});

test("interns start with Outreach, notes and association positions, but not Waggle's controls", async () => {
  const p = (await account("izzy", "ex-intern")).perms;
  assert.deepEqual([...p.fields].sort(), ["designations", "note"]);
  assert.deepEqual([p.outreach, p.seePriority, p.seeNotes, p.hive, p.waggle], [true, true, true, false, false]);
  assert.equal(presetPerms("ex-lead-intern", "executive").waggle, true);
});

test("Outreach: a to-do goes in the activity log unless it's taken out, and a typed title can become a bill", async () => {
  const izzy = await findUser(env, "izzy");
  const log = async (id) => (await db.prepare("SELECT what, by FROM activity WHERE item = ? AND what LIKE 'Finished%'").bind(id).all()).results;
  let r = await post(izzy, "outreach", { action: "save", kind: "todo", item: { text: "Call the drafter", title: "Call the drafter" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const td = r.json.items.find((x) => x.kind === "todo");
  r = await post(izzy, "outreach", { action: "save", kind: "todo", id: td.id, item: { ...td, done: true } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await log(td.id)).length, 1); assert.match((await log(td.id))[0].by, /izzy/i);
  await post(izzy, "outreach", { action: "todo-log", id: td.id, on: false });
  assert.equal((await log(td.id)).length, 0);
  await post(izzy, "outreach", { action: "todo-log", id: td.id, on: true });
  assert.equal((await log(td.id)).length, 1);
  r = await post(izzy, "outreach", { action: "save", kind: "meet", item: { date: "2026-12-30", others: "LRGC", topic: "Heard it is coming", subj: "Compact idea", bills: [] } });
  const m = r.json.items.find((x) => x.subj === "Compact idea");
  assert.ok(m, JSON.stringify(r.json).slice(0, 300));
  r = await post(izzy, "outreach", { action: "link", ids: [m.id], bill: "2027GS/HB0012", title: "Compact idea" });
  assert.deepEqual(r.json.items.find((x) => x.id === m.id).bills, ["2027GS/HB0012"]);
});

test("an email is an unsent draft; saving to Outlook only ever uses the person's own Microsoft account", async () => {
  const izzy = await findUser(env, "izzy"), mail = { action: "email", to: "a@le.utah.gov\r\nBcc: x@evil.com", subject: "HB 12\r\nBcc: y@evil.com", body: "Hi" };
  const r = await post(izzy, "outreach", { ...mail, how: "eml" });
  assert.match(r.json.eml, /^X-Unsent: 1\r\n/); assert.doesNotMatch(r.json.eml, /^Bcc:/mi);
  const on = { ...env, OUTLOOK_DRAFTS: "on", MS_TENANT_ID: "t", MS_CLIENT_ID: "c", MS_CLIENT_SECRET: "s" };
  assert.equal((await post(izzy, "outreach", { ...mail, how: "draft" }, on)).status, 403, "a typed-in profile email is never used as a mailbox");
  assert.equal((await callApi(api, on, izzy, "me")).json.drafts, false);
});

test("left out: back to the Inbox, or Answered with a note", async () => {
  const bills = JSON.parse(await (await env.ASSETS.fetch(ORIGIN + "/data/2027GS/bills.json")).text()), id = `2027GS/${bills[7].n}/Introduced`;
  assert.equal((await post(users.admin, "hive/clear", { id, answered: true, impact: "no", note: "x" })).status, 409, "only from Left out");
  assert.equal((await post(users.admin, "hive/clear", { id })).status, 200);
  assert.equal((await post(users.admin, "hive/clear", { id, answered: true, impact: "no", note: " " })).status, 400);
  assert.equal((await post(users.admin, "hive/clear", { id, answered: true, impact: "no", note: "Same as last year" })).status, 200);
  assert.equal((await db.prepare("SELECT status FROM hive_cards WHERE id = ?").bind(id).first()).status, "answered");
});

test("bug reports go to the email under Aide-de-camp", async () => {
  await account("ada", "ex-aide");
  assert.equal((await callApi(api, env, users.member, "me")).json.aide.email, "ada@agutah.gov");
  await db.prepare("INSERT INTO hive_contacts (division, emails) VALUES ('ex-aide', ?) ON CONFLICT(division) DO UPDATE SET emails = excluded.emails").bind(JSON.stringify({ send: [{ n: "Aide", e: "aide@agutah.gov" }], cc: [] })).run();
  assert.equal((await callApi(api, env, users.member, "me")).json.aide.email, "aide@agutah.gov");
});
