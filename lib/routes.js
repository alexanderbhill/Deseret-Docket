// The Hive's Routing Table: which divisions each part of the Utah Code goes to. The table is the Code's titles (13, 63G).
// A chapter (63G-2) gets a row of its own only when someone pulls it out to send it somewhere else; every other chapter
// goes wherever its title goes.
import { UTAH_CODE, UTAH_CHAPTERS } from "./utah-code.js";

const TITLES = new Map(UTAH_CODE.map(([c, d]) => [c.toLowerCase(), [c, d]]));
const CHAPTERS = new Map(Object.values(UTAH_CHAPTERS).flat().map(([c, d]) => [c.toLowerCase(), [c, d]]));
// A title, a chapter (67-5) or a section (13-2-6) of a title that's in the Code, written the way the Code writes it;
// "" for anything else (a legislative rule like HR1-10, or a title that's been repealed or renumbered).
export function codeRef(x) {
  const c = String(x || "").replace(/\s+/g, "").toLowerCase();
  const p = c.split("-"), t = TITLES.get(p[0]);
  if (!t || p.length > 3 || !p.slice(1).every((s) => /^\d[a-z0-9.]{0,9}$/.test(s))) return "";
  return CHAPTERS.has(c) ? CHAPTERS.get(c)[0] : [t[0], ...p.slice(1)].join("-");
}
// The Legislature's own name for a title or chapter. A section, or a chapter newer than the list, keeps the description
// it came with, without notes from the old routing sheet.
export function codeName(c, d) {
  const k = String(c).toLowerCase(), n = TITLES.get(k) || CHAPTERS.get(k);
  return n ? n[1] : String(d || "").replace(/\s*\((?:Fiscal Note Rules[^)]*|added by hand)\)/gi, "").trim();
}
const under = (c, p) => c.toLowerCase().startsWith(p.toLowerCase() + "-");
export const byCode = (a, b) => String(a.c).localeCompare(String(b.c), "en", { numeric: true });
// Rows from a spreadsheet, or a table from before it listed titles only → titles, plus only the chapters that go somewhere
// different from the title above them. No bill's routing changes: a chapter that's folded in went to the same divisions.
//   keep: codes that stay as their own row even if they match (someone pulled them out)
export function foldRoutes(rows, keep = new Set()) {
  const by = new Map(), out = [], skipped = [];
  for (const r of rows || []) {
    const c = codeRef(r && r.c);
    if (!c) { if (r && r.c) skipped.push(String(r.c)); continue; }
    by.set(c.toLowerCase(), { c, d: codeName(c, r.d), divs: [...new Set(r.divs || [])] });
  }
  const depth = (r) => r.c.split("-").length;
  let folded = 0;
  for (const r of [...by.values()].sort((a, b) => depth(a) - depth(b))) {
    const kept = keep.has(r.c.toLowerCase());
    if (!r.divs.length) { if (kept) out.push(r); continue; }
    const up = out.filter((x) => x.divs.length && under(r.c, x.c)).sort((a, b) => b.c.length - a.c.length)[0];
    if (!kept && up && up.divs.length === r.divs.length && up.divs.every((d) => r.divs.includes(d))) { folded++; continue; }
    out.push(r);
  }
  return { rows: out.sort(byCode), folded, skipped };
}
