// Microsoft Graph (Outlook / Exchange Online) for the Pages Functions: an app-only token from the office's
// Entra app registration, then sending mail from a shared mailbox and reading the FiNS intake mailbox.
//
// Cloudflare Pages → Settings → Variables and secrets:
//   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET   the app registration (same one the workbook sync uses)
//   MAIL_MAILBOX                                   the shared mailbox Deseret Docket sends from (needs Mail.Send)
//   FINS_MAILBOX                                   the shared mailbox FiNS notifications go to (needs Mail.Read)
// IT should limit the app to those two mailboxes with an Exchange application access policy (see docs/IT-HANDOFF.md).
let cached = null; // { token, exp, key }

export const graphCreds = (env) => !!(env.MS_TENANT_ID && env.MS_CLIENT_ID && env.MS_CLIENT_SECRET);
export const graphMailReady = (env) => graphCreds(env) && !!env.MAIL_MAILBOX;
export const finsReady = (env) => graphCreds(env) && !!env.FINS_MAILBOX;

export async function graphToken(env) {
  const key = `${env.MS_TENANT_ID}|${env.MS_CLIENT_ID}`;
  if (cached && cached.key === key && cached.exp > Date.now() + 60e3) return cached.token;
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID)}/oauth2/v2.0/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Microsoft sign-in failed (${r.status}): ${String(j.error_description || j.error || "").slice(0, 160)}`);
  cached = { token: j.access_token, exp: Date.now() + (+j.expires_in || 3000) * 1000, key };
  return cached.token;
}

export async function graph(env, method, path, body) {
  const token = await graphToken(env);
  const r = await fetch(path.startsWith("https://") ? path : `https://graph.microsoft.com/v1.0${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: 'outlook.body-content-type="html"' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (r.status === 202 || r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Microsoft Graph ${r.status}: ${String((j.error && (j.error.message || j.error.code)) || "").slice(0, 200)}`);
  return j;
}

const addr = (s) => { const m = String(s || "").match(/<([^>]+)>/); return (m ? m[1] : String(s || "")).trim(); };
const recip = (l) => [].concat(l || []).map(addr).filter(Boolean).map((a) => ({ emailAddress: { address: a } }));

// One message from MAIL_MAILBOX. attachments: [{ filename, content (base64), type? }]
export async function graphSend(env, m) {
  const message = {
    subject: m.subject, body: { contentType: "HTML", content: m.html },
    toRecipients: recip(m.to), ...(m.cc && m.cc.length ? { ccRecipients: recip(m.cc) } : {}),
    ...(m.replyTo ? { replyTo: recip(m.replyTo) } : {}),
    ...(m.attachments && m.attachments.length ? { attachments: m.attachments.map((a) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name: a.filename, contentType: a.type || "application/pdf", contentBytes: a.content })) } : {}),
  };
  await graph(env, "POST", `/users/${encodeURIComponent(env.MAIL_MAILBOX)}/sendMail`, { message, saveToSentItems: true });
}
