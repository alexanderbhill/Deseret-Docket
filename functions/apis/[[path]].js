// Apis inside Deseret Docket: /apis/ shows the whole Apis site (github.com/alexanderbhill/apis) to the aide-de-camp:
// whoever has Executive → Aide-de-camp as their section (Admin → Edit). Everyone else, admins included, is turned away here,
// on the server, not just by hiding the tab. Two things are open to anyone, like the Hive's answer links:
//   /apis/aide                              the aide-de-camp's name and work email, which Apis prints on its public forms
//   /apis/apply, /permission, /request      the public forms: sent on to the form's own public address
//
// Settings (all optional; see "Apis" in docs/IT-HANDOFF.md):
//   APIS_PUBLIC   the public address of the forms, if it differs from APIS_ORIGIN
//   APIS_ORIGIN   where Apis is hosted (default https://apis-ag.pages.dev)
//   APIS_KEY      a long random string, the same one as DOCKET_KEY in the Apis project. With it, Apis knows who is asking,
//                 trusts this site's permission, and stops opening for anyone who goes to its own address.
import { aideOf } from "../../lib/auth.js";
const ORIGIN = "https://apis-ag.pages.dev";
const FORMS = /^\/apis\/(apply|permission|request)(?:\.html)?\/?$/;
export const canApis = (user) => !!user && !!(user.perms && user.perms.apis);
const PASS = ["accept", "content-type", "content-length", "if-none-match", "if-modified-since", "range"];

export async function onRequest({ request, env, data, params }) {
  const url = new URL(request.url), user = data && data.user;
  if (url.pathname === "/apis") return Response.redirect(`${url.origin}/apis/${url.search}`, 302);
  if (url.pathname === "/apis/aide") return new Response(JSON.stringify(await aideOf(env)), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  const form = url.pathname.match(FORMS);
  if (form && !canApis(user)) return Response.redirect(`${String(env.APIS_PUBLIC || env.APIS_ORIGIN || ORIGIN).replace(/\/+$/, "")}/${form[1]}${url.search}`, 302);
  if (!user) return Response.redirect(`${url.origin}/login?next=${encodeURIComponent("/apis/")}`, 302);
  if (!canApis(user)) return new Response(page("Apis isn’t turned on for your account", "Apis opens for the aide-de-camp. An admin sets that on the Admin tab: Edit → Section → <b>Aide-de-camp</b>."), { status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } });
  // Changes have to come from the page itself.
  if (!["GET", "HEAD"].includes(request.method) && request.headers.get("Origin") !== url.origin) return new Response("Bad origin", { status: 403 });
  const path = (Array.isArray(params.path) ? params.path : [params.path || ""]).map((x) => encodeURIComponent(x)).join("/");
  const headers = new Headers();
  for (const h of PASS) { const v = request.headers.get(h); if (v) headers.set(h, v); } // never this site's cookies
  if (env.APIS_KEY) {
    headers.set("X-Docket-Key", env.APIS_KEY);
    headers.set("X-Docket-User", encodeURIComponent(user.email || user.name));
    headers.set("X-Docket-Name", encodeURIComponent(user.display || user.name));
  }
  let res;
  try {
    res = await fetch(`${String(env.APIS_ORIGIN || ORIGIN).replace(/\/+$/, "")}/${path}${url.search}`, { method: request.method, headers, body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(), redirect: "manual" });
  } catch { res = null; }
  if (!res || res.status >= 520) return new Response(page("Apis isn’t answering", "Try again in a few minutes."), { status: 502, headers: { "Content-Type": "text/html; charset=utf-8" } });
  // Cloudflare Pages drops ".html" with a redirect; keep it under /apis/.
  const out = new Response(res.body, res), to = res.headers.get("Location");
  if (to) { const t = new URL(to, `${url.origin}/`); out.headers.set("Location", `/apis${t.pathname}${t.search}`); }
  out.headers.delete("Set-Cookie");
  out.headers.set("Cache-Control", "private, no-cache");
  return out;
}
const page = (h, p) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h}</title><body style="margin:0;background:#fffdf2;color:#333;font:17px/1.55 system-ui,sans-serif"><main style="max-width:34em;margin:18vh auto;padding:0 24px"><h1 style="font:600 28px Georgia,serif;color:#002147">${h}</h1><p>${p}</p><p><a href="/" style="color:#2e4d6d">Back to Deseret Docket</a></p></main></body></html>`;
