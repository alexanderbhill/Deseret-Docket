// The Code routing workbook: the first sheet is the routing table; other sheets are references (an email directory for
// names, and fiscal note rules for whole titles and chapters the first sheet doesn't list). Made-up names and addresses,
// laid out like the office's "Bill Routing by Division with Emails" workbook.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadParser } from "./sitecode.js";

const ctx = loadParser(join(dirname(fileURLToPath(import.meta.url)), ".."));
const sheets = [
  { name: "Code Routing", rows: [
    ["2027 General Session - Who Gets Each Code Change"],
    ["One row per chapter in Code Changes. Send To and CC hold the emails for every division the chapter routes to."],
    ["Code", "Description", "Change", "Division(s)", "Send To", "CC", "Notes"],
    ["10-3", "Municipal Government", "Enacted", "State Agency Counsel (SAC) (division-wide)", "sa1@agutah.gov; sa2@agutah.gov", "sacc@agutah.gov", ""],
    ["10-7", "Powers of Cities", "Enacted", "State Agency Counsel (SAC) (Lt. Governor)", "sa1@agutah.gov; sa2@agutah.gov", "sacc@agutah.gov", ""],
    ["13-11", "Consumer Sales Practices", "Amended", "Commercial Enforcement (Commerce - DOPL (Occupational and Professional Licensing))", "ce1@agutah.gov", "cecc@agutah.gov", ""],
    ["63G-2", "GRAMA", "Amended", "State Agency Counsel (SAC) (Government Operations)\nGRAMA (division-wide)", "sa1@agutah.gov; sa2@agutah.gov; gr1@agutah.gov", "sacc@agutah.gov; grcc@agutah.gov", ""],
    ["62A-11", "Child Support", "Amended", "Child and Family Support (Health & Human Services - Office of Recovery Services (ORS))", "cfs1@agutah.gov", "cfscc@agutah.gov", ""],
  ] },
  { name: "Routing by Division", rows: [["2027 General Session - Bill Routing by Division"], ["COMMERCIAL ENFORCEMENT"], ["", "Send To:", "Someone"], ["99-99", "Not a routing row", ""]] },
  { name: "Emails", rows: [["Work Email Directory"], ["Division", "Group", "Role", "Name", "Email"], ["GRAMA", "", "Send To", "Grace Records", "gr1@agutah.gov"], ["SAC", "", "Send To", "Sam Counsel", "sa1@agutah.gov"]] },
  { name: "Fiscal Note Rules", rows: [["Fiscal Note Routing Rules"], ["Rule ID", "Rule Type", "Code / Trigger", "What it covers", "Division (Bill Routing)", "Status", "Reconciliation note"],
    ["R003", "Code title", "Title 10", "Title 10 Municipalities", "State Agency Counsel (SAC)", "ok", ""],
    ["R002", "Code title", "Title 7", "Title 7 Financial Institutions", "Tax", "CONFIRM", ""],
    ["R052", "Code chapter (overrides title)", "Chapter 63G-2", "63G-2 GRAMA", "GRAMA", "ok", ""],
    ["R056", "Keyword in bill text", "nicotine", "keyword", "Tax", "ok", ""]] },
];
const P = JSON.parse(JSON.stringify(ctx.parse(sheets, { name: "routing.xlsx" }))); // out of the sandbox
const row = (c) => P.rows.find((r) => r.c === c);

test("reads the first sheet, finding the heading row under the title lines", () => {
  assert.equal(P.err, undefined);
  assert.equal(P.sheet, "Code Routing");
  assert.ok(row("10-3") && row("13-11") && row("63G-2"));
  assert.equal(row("99-99"), undefined, "the second sheet isn't routing");
});

test("'Division (agency)' is read as the division; several per cell, one per line", () => {
  assert.deepEqual(row("10-3").txt, ["State Agency Counsel (SAC)"]);
  assert.deepEqual(row("10-7").txt, ["State Agency Counsel (SAC)"]);
  assert.deepEqual(row("13-11").txt, ["Commercial Enforcement"]);
  assert.deepEqual(row("63G-2").txt, ["State Agency Counsel (SAC)", "GRAMA"]);
  assert.match(row("10-7").d, /Lt\. Governor/);
});

test("a division the site already has is matched exactly and gets only its own emails", () => {
  assert.deepEqual(row("62A-11").divs, ["cv-child-support"]);
  assert.deepEqual(P.contacts["cv-child-support"].send.map((x) => x.e), ["cfs1@agutah.gov"]);
});

test("new divisions get their own emails, even when a row names several", () => {
  const u = (n) => P.unmatched.find((x) => x.name === n);
  assert.deepEqual(u("State Agency Counsel (SAC)").send.map((x) => x.e), ["sa1@agutah.gov", "sa2@agutah.gov"]);
  assert.deepEqual(u("GRAMA").send.map((x) => x.e), ["gr1@agutah.gov"], "GRAMA keeps only the address left over");
  assert.deepEqual(u("GRAMA").cc.map((x) => x.e), ["grcc@agutah.gov"]);
  assert.equal(u("State Agency Counsel"), undefined, "no stray division from the rules sheet");
});

test("the email directory puts names on the addresses", () => {
  const u = P.unmatched.find((x) => x.name === "GRAMA");
  assert.equal(u.send[0].n, "Grace Records");
});

test("fiscal note rules add whole titles the first sheet doesn't list (ok rules only)", () => {
  const t10 = row("10");
  assert.ok(t10 && t10.rule);
  assert.deepEqual(t10.txt, ["State Agency Counsel (SAC)"]);
  assert.equal(row("7"), undefined, "CONFIRM rules are left out");
  assert.equal(P.rows.filter((r) => r.c === "63G-2").length, 1, "the first sheet wins for a chapter it lists");
  assert.ok(!P.rows.some((r) => /nicotine/.test(r.c)), "keyword rules aren't Code references");
});
