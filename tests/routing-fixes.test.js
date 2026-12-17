// Code routing: every division a bill's Code sections route to gets a request, and each division gets its own people.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";
import { loadParser } from "./sitecode.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ctx = loadParser(root);
const cfg = JSON.parse(readFileSync(root + "/site/config.json", "utf8"));
const divs = cfg.divisions.filter((d) => d.dept !== "executive").slice(0, 7).map((d) => d.id);
const out = (x) => JSON.parse(JSON.stringify(x));
const parse = (rows, more = []) => out(ctx.parse([{ name: "Code Routing", rows: [["Code", "Description", "Division(s)", "Send To", "CC"], ...rows] }, ...more], { name: "t.xlsx" }));

test("a bill gets every division its Code sections route to, not just the first four", () => {
  ctx.setRoutes(divs.map((d, i) => ({ c: `${10 + i}-1`, d: "x", divs: [d] })));
  const r = out(ctx.codeRoute({ secs: divs.map((d, i) => `${10 + i}-1-101`) }));
  assert.equal(r.divs.length, divs.length);
  assert.deepEqual([...r.divs].sort(), [...divs].sort());
});

test("a chapter row with no division yet doesn't hide the routed title above it", () => {
  ctx.setRoutes([{ c: "63G", d: "title", divs: [divs[0]] }, { c: "63G-2", d: "GRAMA", divs: [] }]);
  assert.deepEqual(out(ctx.codeRoute({ secs: ["63G-2-201"] })).divs, [divs[0]]);
  ctx.setRoutes([{ c: "63G", d: "title", divs: [divs[0]] }, { c: "63G-2", d: "GRAMA", divs: [divs[1]] }]);
  assert.deepEqual(out(ctx.codeRoute({ secs: ["63G-2-201"] })).divs, [divs[1]], "a routed chapter still wins over its title");
});

test("addresses separated only by spaces are read one by one; 'Name address' keeps the name", () => {
  assert.deepEqual(out(ctx.people("g1@agutah.gov g2@agutah.gov")).map((x) => x.e), ["g1@agutah.gov", "g2@agutah.gov"]);
  assert.deepEqual(out(ctx.people("Sam Counsel sa1@agutah.gov")), [{ n: "Sam Counsel", e: "sa1@agutah.gov" }]);
  assert.deepEqual(out(ctx.people("Sam Counsel <sa1@agutah.gov>; b@agutah.gov")).map((x) => x.e), ["sa1@agutah.gov", "b@agutah.gov"]);
  const P = parse([["10-5", "x", "Gamma Team", "g1@agutah.gov g2@agutah.gov", ""]]);
  assert.deepEqual(P.unmatched[0].send.map((x) => x.e), ["g1@agutah.gov", "g2@agutah.gov"]);
});

test("divisions only ever named together, with different partners, each keep only their own addresses", () => {
  const P = parse([
    ["10-3", "x", "Alpha Team\nBeta Team", "a1@agutah.gov; b1@agutah.gov", ""],
    ["10-4", "x", "Alpha Team\nGamma Team", "a1@agutah.gov; g1@agutah.gov", ""],
    ["10-5", "x", "Beta Team\nGamma Team", "b1@agutah.gov; g1@agutah.gov", ""],
  ]);
  const u = (n) => P.unmatched.find((x) => x.name === n);
  assert.deepEqual(u("Alpha Team").send.map((x) => x.e), ["a1@agutah.gov"]);
  assert.deepEqual(u("Beta Team").send.map((x) => x.e), ["b1@agutah.gov"]);
  assert.deepEqual(u("Gamma Team").send.map((x) => x.e), ["g1@agutah.gov"]);
});

test("the email directory says whose an address is; when nothing can tell them apart they're flagged as shared", () => {
  const dir = { name: "Emails", rows: [["Division", "Name", "Email"], ["Alpha Team", "Al", "a1@agutah.gov"], ["Beta Team", "Bea", "b1@agutah.gov"]] };
  const rows = [["10-3", "x", "Alpha Team\nBeta Team", "a1@agutah.gov; b1@agutah.gov", ""]];
  const P = parse(rows, [dir]);
  const u = (p, n) => p.unmatched.find((x) => x.name === n);
  assert.deepEqual(u(P, "Alpha Team").send.map((x) => x.e), ["a1@agutah.gov"]);
  assert.deepEqual(u(P, "Beta Team").send.map((x) => x.e), ["b1@agutah.gov"]);
  assert.deepEqual(u(P, "Alpha Team").shared, []);
  const Q = parse(rows);
  assert.deepEqual(u(Q, "Alpha Team").shared, ["Beta Team"]);
  assert.equal(u(Q, "Alpha Team").send.length, 2, "nobody is dropped when they can't be told apart");
});

test("a division listed only with CC addresses still comes through with those addresses", () => {
  const P = parse([["10-6", "x", "Delta Team", "", "dcc@agutah.gov"]]);
  assert.deepEqual(P.unmatched[0].cc.map((x) => x.e), ["dcc@agutah.gov"]);
  const src = readFileSync(root + "/site/hive.js", "utf8");
  assert.match(src, /filter\(u=>u\.send\.length\|\|u\.cc\.length\)/, "import makes a section for CC-only divisions");
  assert.match(src, /if\(ex\)\{made\[u\.name\.toLowerCase\(\)\]=ex\.id;per\[ex\.id\]=/, "re-uploading updates sections an earlier upload made");
});
