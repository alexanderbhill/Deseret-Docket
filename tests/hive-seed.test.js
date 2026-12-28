// The Hive's starting routing data (lib/hive-seed.js): a new database starts with the routing sheet's divisions,
// contacts and Code routing; a database that already has entries keeps its own; and everything can still be changed
// one row or one division at a time.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeEnv, callApi, users } from "./helpers.js";
import { UTAH_CODE } from "../lib/utah-code.js";
import { ensureHive, seedHive, contactsFor } from "../lib/hive.js";
import { SEED_CUSTOM_DIVS, SEED_CONTACTS, SEED_CODE_ROUTES } from "../lib/hive-seed.js";
import { foldRoutes } from "../lib/routes.js";
import * as api from "../functions/api/[[route]].js";

const setting = async (db, k) => { const r = await db.prepare("SELECT v FROM settings WHERE k = ?").bind(k).first(); return r ? JSON.parse(r.v) : null; };
const CONFIG = JSON.parse(readFileSync(new URL("../site/config.json", import.meta.url)));
const builtIn = new Set(CONFIG.divisions.map((d) => d.id));
const custom = new Set(SEED_CUSTOM_DIVS.map((d) => d.id));

test("the starting data is consistent: every routed division exists and has someone to send to", () => {
  assert.ok(SEED_CODE_ROUTES.length >= 70);
  // Titles, plus only chapters that go somewhere different; official names, with no notes from the routing sheet.
  assert.deepEqual(foldRoutes(SEED_CODE_ROUTES).rows, SEED_CODE_ROUTES);
  assert.ok(!SEED_CODE_ROUTES.some((r) => /Fiscal Note Rules|CONFIRM|by hand/i.test(r.d) || r.src));
  const routed = new Set(SEED_CODE_ROUTES.flatMap((r) => r.divs));
  for (const d of routed) {
    assert.ok(builtIn.has(d) || custom.has(d), `${d} is not a division`);
    assert.ok((SEED_CONTACTS[d] || {}).send?.length, `${d} has no Send people`);
  }
  for (const d of custom) assert.ok(SEED_CONTACTS[d].send.length, `custom ${d} has no Send people`);
  for (const [d, c] of Object.entries(SEED_CONTACTS)) {
    assert.ok(builtIn.has(d) || custom.has(d), `contacts for unknown division ${d}`);
    for (const p of [...c.send, ...c.cc]) assert.match(p.e, /^[a-z0-9._-]+@agutah\.gov$/);
  }
});

// The API and the Hive create their tables once per process, so the API tests share this one new database.
const env = makeEnv({ seed: true });

test("a new database starts with the routing sheet", async () => {
  await callApi(api, env, null, "unsubscribe?t=x"); // creates the site's tables
  await ensureHive(env.DB);
  assert.equal((await setting(env.DB, "hive_customdivs")).length, SEED_CUSTOM_DIVS.length);
  assert.equal((await setting(env.DB, "hive_coderoutes")).rows.length, SEED_CODE_ROUTES.length);
  const c = await contactsFor(env.DB, ["cv-tax", "ap-civil"]);
  assert.deepEqual(c["cv-tax"].to, ["mlombardi@agutah.gov", "joshuanelson@agutah.gov"]);
  assert.deepEqual(c["ap-civil"].to, ["emiddleton@agutah.gov"]);
  // It only runs once: a division removed afterwards doesn't come back.
  await env.DB.prepare("DELETE FROM hive_contacts WHERE division = 'ap-civil'").run();
  assert.equal(await seedHive(env.DB), false);
  assert.equal(await env.DB.prepare("SELECT division FROM hive_contacts WHERE division = 'ap-civil'").first(), null);
});

test("a database that already has entries keeps them", async () => {
  const db = makeEnv({ seed: true }).DB; // a second database: make the tables the Hive needs here by hand
  db.raw.exec("CREATE TABLE hive_log (id INTEGER PRIMARY KEY AUTOINCREMENT, card_id TEXT, at TEXT, by TEXT, what TEXT)");
  db.raw.exec("CREATE TABLE users (email TEXT, section TEXT, disabled INTEGER DEFAULT 0)");
  db.raw.exec("CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT, by TEXT, at TEXT)");
  db.raw.exec("CREATE TABLE IF NOT EXISTS hive_contacts (division TEXT PRIMARY KEY, emails TEXT, by TEXT, at TEXT)");
  db.raw.exec(`INSERT INTO hive_contacts VALUES ('cv-tax', '{"send":[{"n":"Mine","e":"mine@agutah.gov"}],"cc":[]}', 'me', '')`);
  db.raw.exec(`INSERT INTO settings VALUES ('hive_coderoutes', '{"rows":[{"c":"59-1","d":"","divs":["cv-tax"],"src":"hand"}]}', 'me', '')`);
  assert.equal(await seedHive(db), true);
  assert.deepEqual((await contactsFor(db, ["cv-tax"]))["cv-tax"].to, ["mine@agutah.gov"]);
  assert.equal((await setting(db, "hive_coderoutes")).rows.length, 1);
  assert.equal(await db.prepare("SELECT division FROM hive_contacts WHERE division = 'ap-civil'").first(), null);
  assert.equal((await setting(db, "hive_customdivs")).length, SEED_CUSTOM_DIVS.length); // that part was empty
});

test("seeded rows can be changed one at a time", async () => {
  let r = await callApi(api, env, users.admin, "hive/coderoutes", { action: "set", row: { c: "7", d: "Title 7", divs: ["cv-insurance-finance"], src: "hand" } });
  assert.equal(r.status, 200);
  const rows = (await callApi(api, env, users.admin, "hive/state?session=2027GS")).json.codeRoutes.rows;
  assert.deepEqual(rows.find((x) => x.c === "7").divs, ["cv-insurance-finance"]);
  // Every seeded row is still there; the rest are the Utah Code's other titles, with no division yet.
  for (const s of SEED_CODE_ROUTES) assert.ok(rows.some((x) => x.c === s.c), s.c);
  assert.ok(["53", "53E", "53F"].every((t) => rows.some((x) => x.c === t)), "every Code title is listed, lettered titles separately");
  assert.equal(rows.filter((x) => !x.c.includes("-")).length, UTAH_CODE.length, "titles only, apart from the chapters with their own row");
  assert.equal(rows.find((x) => x.c === "7").d, "Financial Institutions Act", "the Legislature's name, whatever was sent");
  r = await callApi(api, env, users.admin, "hive/contacts", { contacts: { "ap-civil": { send: [{ n: "New", e: "new@agutah.gov" }], cc: [] } } });
  assert.equal(r.status, 200);
  assert.deepEqual((await contactsFor(env.DB, ["ap-civil"]))["ap-civil"].to, ["new@agutah.gov"]);
});
