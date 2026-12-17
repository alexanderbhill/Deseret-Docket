// Loads the Code routing upload parser from site/hive.js (browser code) into a sandbox so it can be tested in Node.
import { readFileSync } from "node:fs";
import vm from "node:vm";
export function loadParser(root) {
  const src = readFileSync(root + "/site/hive.js", "utf8");
  const a = src.indexOf("let FHCODE=null"), b = src.indexOf("function fhCodeCard(){");
  const m1 = src.indexOf("function fhMatchDivs(txt){"), m2 = src.indexOf("function fhStaffParse(rows){");
  const p1 = src.indexOf("const fhPeopleStr="), p2 = src.indexOf("\n", src.indexOf("const fhPeopleParse=")) + 1;
  const cfg = JSON.parse(readFileSync(root + "/site/config.json", "utf8"));
  const ctx = { CONFIG: cfg, FH_CUSTOM: [], console };
  vm.createContext(ctx);
  vm.runInContext(`const fhDivs=()=>[...CONFIG.divisions.filter(d=>d.dept!=='executive'||d.id==='ex-executive'),...FH_CUSTOM];\n` + src.slice(a, b) + src.slice(m1, m2) + src.slice(p1, p2) + "\nthis.parse=fhCodeParse;", ctx);
  return ctx;
}
