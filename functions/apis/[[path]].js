// Apis, the aide-de-camp's workspace, at /apis/. Its pages are in site/apis/ and its server code in lib/apis.js.
// Only whoever has Executive → Aide-de-camp as their section (Admin → Edit) gets in. Everyone else, admins included, is
// turned away here, on the server, not just by hiding the tab. Three public forms are open to anyone, like the Hive's
// answer links, along with the files they load and the addresses they send to:
//   /apis/apply        the Student Advisory Council application
//   /apis/permission   the parent permission form
//   /apis/request      requests for the Attorney General
import { apisApi } from "../../lib/apis.js";

const PAGES = { "": "index", index: "index", apply: "apply", permission: "permission", request: "request" };
const PUBLIC = /^(?:(?:apply|permission|request)(?:\.html)?|css\/.+|brand\/.+|forms\/.+|js\/(?:brand|core|data|counties|form|graph|request-form|permission)\.js|api\/(?:apply|permission|requests|status))$/;
export const canApis = (user) => !!user && !!(user.perms && user.perms.apis);

// Changes have to come from the site's own pages. Behind a gateway, the site's name is in the Host headers.
function sameSite(request, url) {
  let from; try { from = new URL(request.headers.get("Origin")).host; } catch { return false; }
  return [url.host, request.headers.get("Host"), request.headers.get("X-Original-Host"), request.headers.get("X-Forwarded-Host")].includes(from);
}
export async function onRequest({ request, env, data, params }) {
  const url = new URL(request.url), user = data && data.user;
  if (url.pathname === "/apis") return Response.redirect(`${url.origin}/apis/${url.search}`, 302);
  const path = (Array.isArray(params.path) ? params.path : [params.path || ""]).join("/").replace(/\/+$/, "");
  const isApi = path.startsWith("api/");
  if (!PUBLIC.test(path) && !canApis(user)) {
    if (isApi) return new Response(JSON.stringify({ error: "Open Apis from Deseret Docket." }), { status: 403, headers: { "Content-Type": "application/json" } });
    if (!user) return Response.redirect(`${url.origin}/login?next=${encodeURIComponent("/apis/")}`, 302);
    return html(page("Apis isn’t turned on for your account", "Apis opens for the aide-de-camp. An admin sets that on the Admin tab: Edit → Section → <b>Aide-de-camp</b>."), 403);
  }
  if (!["GET", "HEAD"].includes(request.method) && !sameSite(request, url)) return new Response("Bad origin", { status: 403 });
  if (isApi) return apisApi({ request, env, user: canApis(user) ? user : null, route: path.slice(4) });
  return file(request, env, url, path);
}
// A page or file from site/apis/. Some hosts redirect "apply.html" to "apply"; that's followed here.
async function file(request, env, url, path) {
  const name = path.replace(/\.html$/, ""), isPage = Object.hasOwn(PAGES, name);
  const headers = new Headers(); for (const h of ["If-None-Match", "If-Modified-Since", "Range"]) { const v = request.headers.get(h); if (v) headers.set(h, v); }
  const get = (p) => env.ASSETS.fetch(new Request(new URL(p, url.origin), { headers }));
  let res = isPage || /\.[a-z0-9]+$/i.test(path) ? await get(`/apis/${isPage ? `${PAGES[name]}.html` : path}`) : null;
  if (res && res.status >= 300 && res.status < 400 && res.headers.get("Location")) res = await get(res.headers.get("Location"));
  // A host that answers every unknown address with the main page would send HTML for a missing file.
  if (!res || res.status === 404 || (!isPage && /text\/html/i.test(res.headers.get("Content-Type") || ""))) return html(page("Page not found", '<a href="/apis/">Go to Apis</a>'), 404);
  return new Response(request.method === "HEAD" ? null : res.body, res);
}
const html = (body, status) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const page = (h, p) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h}</title><body style="margin:0;background:#fffdf2;color:#333;font:17px/1.55 system-ui,sans-serif"><main style="max-width:34em;margin:18vh auto;padding:0 24px"><h1 style="font:600 28px Georgia,serif;color:#002147">${h}</h1><p>${p}</p><p><a href="/" style="color:#2e4d6d">Back to Deseret Docket</a></p></main></body></html>`;
