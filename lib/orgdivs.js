// Office divisions an admin adds or takes off the list under Admin → Office divisions (settings key org_divs):
// { add: [{ id: "od-…", dept, name }], hide: ["cv-…", …] }. Added divisions work everywhere site/config.json's do
// (account sections, the Bills page, Hive names); a hidden one is no longer offered, but anything already set to it
// keeps its name.
export const ORG_ID = /^od-[a-z0-9-]{2,44}$/;
export async function orgDivs(db) {
  if (!db) return { add: [], hide: [] };
  try {
    const s = await db.prepare("SELECT v FROM settings WHERE k = 'org_divs'").first();
    const v = JSON.parse((s && s.v) || "{}");
    return {
      add: (Array.isArray(v.add) ? v.add : []).filter((d) => d && ORG_ID.test(d.id) && /^[a-z]{2,20}$/.test(d.dept) && d.name).map((d) => ({ id: d.id, dept: d.dept, name: String(d.name).slice(0, 80) })),
      hide: (Array.isArray(v.hide) ? v.hide : []).filter((x) => typeof x === "string" && /^[a-z]{2}-[a-z0-9-]{2,44}$/.test(x)),
    };
  } catch { return { add: [], hide: [] }; }
}
export function applyOrgDivs(cfg, o) {
  if (!cfg || !o) return cfg;
  const depts = new Set((cfg.departments || []).map((d) => d.id));
  const have = new Set((cfg.divisions || []).map((d) => d.id));
  const hide = new Set(o.hide || []);
  const divisions = [...(cfg.divisions || []).map((d) => (hide.has(d.id) ? { ...d, hidden: true } : d)),
    ...(o.add || []).filter((d) => depts.has(d.dept) && !have.has(d.id)).map((d) => ({ ...d, keywords: [], codes: [], added: true, ...(hide.has(d.id) ? { hidden: true } : {}) }))];
  return { ...cfg, divisions };
}
