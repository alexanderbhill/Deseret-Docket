// Sign in with the office Microsoft account (Microsoft Entra ID, OpenID Connect with PKCE).
//
// Turned on when these settings exist: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, and MS_SIGNIN = "on".
// IT registers https://<site>/auth/callback as a Web redirect URI on the app (docs/IT-HANDOFF.md, job 2).
//
//   /auth/login?next=/…   sends the person to Microsoft
//   /auth/callback        Microsoft sends them back with a one-time code; we trade it for their details
//
// The first time someone signs in, an account is made for them from Microsoft: name, work email, job title, phone,
// and a section matched from their job title or department. It starts with that section's usual permissions, and an
// admin can change anything afterward on the Admin tab. Each later sign-in refreshes their name, email and title from
// Microsoft; permissions, section and anything the admin set are left alone. A disabled account can't sign in.
import { ensureUsersTable, findUser, makeSession, hmac, safeEqual, presetPerms, parseEnvAdmins, cleanPhone, ADMIN_ONLY_SECTIONS, COOKIE, USER_COOKIE } from "./auth.js";

const STATE_COOKIE = "docket_ms";
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomStr = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const decodeJwt = (t) => { try { const p = String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(decodeURIComponent(escape(atob(p + "===".slice((p.length + 3) % 4))))); } catch { return null; } };

export const msSignIn = (env) => !!(env.MS_TENANT_ID && env.MS_CLIENT_ID && env.MS_CLIENT_SECRET && String(env.MS_SIGNIN || "").toLowerCase() === "on");
const authority = (env) => `https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID)}/oauth2/v2.0`;
const cookieOf = (req, name) => { const m = (req.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)); return m ? decodeURIComponent(m[1]) : ""; };

// Step 1: off to Microsoft, remembering where to come back to (signed, in a short-lived cookie).
export async function msLogin(env, url, next) {
  const state = randomStr(), nonce = randomStr(), verifier = randomStr(48);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const payload = [state, nonce, verifier, next].map(encodeURIComponent).join("|");
  const sig = await hmac(env.SESSION_SECRET, payload);
  const q = new URLSearchParams({ client_id: env.MS_CLIENT_ID, response_type: "code", redirect_uri: `${url.origin}/auth/callback`, response_mode: "query",
    scope: "openid profile email User.Read", state, nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account" });
  const h = new Headers({ Location: `${authority(env)}/authorize?${q}` });
  h.append("Set-Cookie", `${STATE_COOKIE}=${encodeURIComponent(payload + "|" + sig)}; Path=/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
  return new Response(null, { status: 302, headers: h });
}

// The section for a new account: an Executive title that matches their job title, otherwise a division named in their
// department or job title. Leadership sections (which get everything) and Aide-de-camp (which opens Apis) are never given automatically: an admin does that.
function guessSection(cfg, title, dept) {
  const t = String(title || "").toLowerCase().trim(), d = String(dept || "").toLowerCase().trim();
  const divs = (cfg.divisions || []).filter((x) => !x.hidden && !ADMIN_ONLY_SECTIONS.includes(x.id));
  const exact = divs.find((x) => x.name.toLowerCase() === t);
  if (exact) return exact.id;
  if (/\blead intern\b/.test(t)) return "ex-lead-intern";
  if (/\bintern\b/.test(t)) return "ex-intern";
  const hit = divs.filter((x) => !/^ex-/.test(x.id)).find((x) => (d && (d.includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(d))) || (t && t.includes(x.name.toLowerCase())));
  if (hit) return hit.id;
  if (/\bfinance\b/.test(d) || /\bfinance\b/.test(t)) return "fi-finance";
  return "";
}

// Step 2: back from Microsoft. Returns a Response (redirect with the session cookie, or an error page via fail()).
export async function msCallback(env, url, request, { siteConfig, fail }) {
  const raw = cookieOf(request, STATE_COOKIE);
  const i = raw.lastIndexOf("|");
  const payload = i > 0 ? raw.slice(0, i) : "", sig = i > 0 ? raw.slice(i + 1) : "";
  if (!payload || !safeEqual(await hmac(env.SESSION_SECRET, payload), sig)) return fail("That sign-in took too long or was started in another browser. Try again.");
  const [state, nonce, verifier, next] = payload.split("|").map(decodeURIComponent);
  if (url.searchParams.get("error")) return fail(`Microsoft didn't sign you in: ${String(url.searchParams.get("error_description") || url.searchParams.get("error")).slice(0, 200)}`);
  if (url.searchParams.get("state") !== state) return fail("That sign-in link didn't match. Try again.");
  // Trade the code for tokens. They come straight from Microsoft over HTTPS, so the ID token can be read as is.
  const tr = await fetch(`${authority(env)}/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET, grant_type: "authorization_code", code: url.searchParams.get("code") || "",
      redirect_uri: `${url.origin}/auth/callback`, code_verifier: verifier, scope: "openid profile email User.Read" }) });
  const tok = await tr.json().catch(() => ({}));
  if (!tr.ok || !tok.id_token) return fail(`Microsoft sign-in failed (${tr.status}). ${String(tok.error_description || "").slice(0, 160)}`);
  const id = decodeJwt(tok.id_token) || {};
  if (id.aud !== env.MS_CLIENT_ID || id.tid !== env.MS_TENANT_ID || id.nonce !== nonce || (id.exp && id.exp * 1000 < Date.now() - 300e3)) return fail("That sign-in couldn't be confirmed. Try again.");
  // Their profile from Microsoft 365.
  let me = {};
  try { const r = await fetch("https://graph.microsoft.com/v1.0/me?$select=id,displayName,givenName,surname,jobTitle,department,mail,userPrincipalName,mobilePhone,businessPhones", { headers: { Authorization: `Bearer ${tok.access_token}` } }); if (r.ok) me = await r.json(); } catch { /* the ID token is enough */ }
  const oid = String(id.oid || me.id || "");
  const email = String(me.mail || id.email || id.preferred_username || me.userPrincipalName || "").toLowerCase();
  if (!oid || !/@/.test(email)) return fail("Microsoft didn't share a work email for this account, so Deseret Docket can't match it to a person.");
  const first = String(me.givenName || "").slice(0, 40), last = String(me.surname || "").slice(0, 40);
  const name = String(me.displayName || [first, last].filter(Boolean).join(" ") || id.name || email).slice(0, 80);
  const title = String(me.jobTitle || "").slice(0, 120), phone = cleanPhone(me.mobilePhone || (me.businessPhones || [])[0] || "");
  const db = env.DB;
  await ensureUsersTable(db);
  const t = new Date().toISOString();
  let username = null;
  // An admin listed in DOCKET_USERS whose profile has this email signs in as that admin.
  const envAdmins = parseEnvAdmins(env);
  const pa = await db.prepare("SELECT username FROM profiles WHERE lower(email) = ?").bind(email).all();
  for (const r of pa.results || []) if (envAdmins.has(r.username)) username = r.username;
  if (!username) {
    const row = await db.prepare("SELECT username, disabled, section FROM users WHERE ms_oid = ? OR lower(email) = ? ORDER BY (ms_oid = ?) DESC LIMIT 1").bind(oid, email, oid).first();
    if (row) {
      if (row.disabled) return fail("Your Deseret Docket account is turned off. Ask an admin to turn it back on.");
      username = row.username;
      await db.prepare("UPDATE users SET ms_oid = ?, email = ?, name = ?, first = COALESCE(NULLIF(?, ''), first), last = COALESCE(NULLIF(?, ''), last) WHERE username = ?").bind(oid, email, name, first, last, username).run();
      // No section yet: fill it in from their Microsoft job title or department (never a leadership section), so an
      // admin doesn't have to. A section someone already chose is left alone.
      if (!row.section) {
        const cfg = await siteConfig().catch(() => ({ divisions: [] }));
        const section = guessSection(cfg, title, me.department);
        if (section) await db.prepare("UPDATE users SET section = ? WHERE username = ? AND COALESCE(section, '') = ''").bind(section, username).run();
      }
    } else {
      // A new account, from what Microsoft knows about them.
      const cfg = await siteConfig().catch(() => ({ divisions: [] }));
      const section = guessSection(cfg, title, me.department);
      const base = (email.split("@")[0] || "user").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 30) || "user";
      username = base;
      for (let n = 2; envAdmins.has(username) || (await db.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first()); n++) username = `${base}${n}`;
      await db.prepare("INSERT INTO users (username, pass, role, perms, name, email, ver, disabled, created_at, created_by, first, last, section, ms_oid) VALUES (?, 'microsoft', 'member', ?, ?, ?, 1, 0, ?, 'microsoft', ?, ?, ?, ?)")
        .bind(username, JSON.stringify(presetPerms(section, ((cfg.divisions || []).find((x) => x.id === section) || {}).dept)), name, email, t, first, last, section, oid).run();
    }
  }
  // Title and phone live with the profile; Microsoft's title wins, a phone the person typed is kept.
  await db.prepare(`INSERT INTO profiles (username, first, last, email, title, phone, at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(username) DO UPDATE SET first=COALESCE(NULLIF(excluded.first, ''), profiles.first), last=COALESCE(NULLIF(excluded.last, ''), profiles.last),
      email=excluded.email, title=COALESCE(NULLIF(excluded.title, ''), profiles.title), phone=COALESCE(NULLIF(profiles.phone, ''), excluded.phone), at=excluded.at`)
    .bind(username, first, last, email, title, phone, t).run();
  const u = await findUser(env, username);
  if (!u) return fail("Your account couldn't be opened. Ask an admin.");
  const s = await makeSession(env, u, +(env.SESSION_DAYS || 14));
  const dest = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const h = new Headers({ Location: dest });
  h.append("Set-Cookie", `${COOKIE}=${s.value}; Path=/; Max-Age=${s.maxAge}; HttpOnly; Secure; SameSite=Lax`);
  h.append("Set-Cookie", `${USER_COOKIE}=${encodeURIComponent(u.name)}; Path=/; Max-Age=${s.maxAge}; Secure; SameSite=Lax`);
  h.append("Set-Cookie", `${STATE_COOKIE}=; Path=/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  return new Response(null, { status: 302, headers: h });
}
