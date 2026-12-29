// Loads the Code routing upload parser and the bill-to-division lookup (codeRoute, from site/hive.js and site/assess.js) into a sandbox so it can be tested in Node.
import { readFileSync } from "node:fs";
import vm from "node:vm";
export function loadParser(root) {
  const src = readFileSync(root + "/site/hive.js", "utf8");
  const a = src.indexOf("let FHCODE=null"), b = src.indexOf("function fhCodeCard(){");
  const m1 = src.indexOf("function fhMatchDivs(txt){"), m2 = src.indexOf("// ---------- Code-to-division routing: upload");
  const p1 = src.indexOf("const fhPeopleStr="), p2 = src.indexOf("let FHOUT=null");
  const cfg = JSON.parse(readFileSync(root + "/site/config.json", "utf8"));
  const ctx = { CONFIG: cfg, FH_CUSTOM: [], FH: { codeRoutes: { rows: [] } }, console };
  const r1 = src.indexOf("const codeRows="), r2 = src.indexOf("function autoAssess(");
  vm.createContext(ctx);
  ctx.globalThis = ctx;
  vm.runInContext(readFileSync(root + "/site/search.js", "utf8"), ctx);
  vm.runInContext(readFileSync(root + "/site/assess.js", "utf8"), ctx);
  vm.runInContext(`const fhAllUnits=()=>[...CONFIG.divisions.filter(d=>d.dept!=='executive'||d.id==='ex-executive'),...FH_CUSTOM];const fhDivs=fhAllUnits;\n` + src.slice(r1, r2) + src.slice(a, b) + src.slice(m1, m2) + src.slice(p1, p2) +
    "\nthis.parse=fhCodeParse;this.codeRoute=codeRoute;this.people=fhPeopleParse;this.setRoutes=(r)=>{FH.codeRoutes.rows=r};", ctx);
  return ctx;
}
