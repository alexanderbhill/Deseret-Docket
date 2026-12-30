// Emails written on the Outreach tab, for the person to send from their own Outlook.
//   draftEml       an .eml file marked unsent, with the bill's PDF and any files attached. Classic Outlook for Windows opens it
//                  as a draft ready to send; new Outlook and Outlook for Mac may show it as a received message, so the site
//                  offers those people an ordinary compose window plus the PDF as a download instead (site/outmail.js).
//   outlookDraft   the real thing: saves it, attachments and all, in the person's own Drafts folder with Microsoft Graph. Works
//                  once IT adds Mail.ReadWrite to the app registration and sets OUTLOOK_DRAFTS to "on" (docs/IT-HANDOFF.md).
import { graph, graphCreds } from "./graph.js";

export const draftsReady = (env) => graphCreds(env) && String(env.OUTLOOK_DRAFTS || "").toLowerCase() === "on";
const ADDR = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
export const addresses = (v) => [...new Set(String(v || "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => ADDR.test(x)))].slice(0, 40);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const bodyHtml = (t) => `<html><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${String(t || "").replace(/\r\n?/g, "\n").split(/\n{2,}/).map((p) => `<p style="margin:0 0 11pt">${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}</body></html>`;
const utf8b64 = (s) => { const u = new TextEncoder().encode(s); let b = ""; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(b); };
const wrap76 = (s) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();
// A header with anything but plain ASCII, in encoded words short enough for every mail program.
const header = (s) => {
  const t = String(s || "").replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7e]*$/.test(t)) return t;
  const out = []; let cur = "";
  for (const ch of t) { if (new TextEncoder().encode(cur + ch).length > 42) { out.push(cur); cur = ""; } cur += ch; }
  if (cur) out.push(cur);
  return out.map((x) => `=?UTF-8?B?${utf8b64(x)}?=`).join("\r\n ");
};
const fileName = (n) => String(n || "file").replace(/[^\x20-\x7e]/g, "_").replace(/["\\/\r\n]/g, "_").slice(0, 140);

// m: { to, cc, subject, body, attachments: [{ filename, content (base64), type }] }
export function draftEml(m) {
  const b = `=_dd_${[...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
  const to = addresses(m.to), cc = addresses(m.cc);
  const head = ["X-Unsent: 1", ...(to.length ? [`To: ${to.join(", ")}`] : []), ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []), `Subject: ${header(m.subject)}`, "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${b}"`];
  const parts = [`Content-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(utf8b64(bodyHtml(m.body)))}`,
    ...(m.attachments || []).map((a) => `Content-Type: ${/^[\w.+-]+\/[\w.+-]+$/.test(a.type || "") ? a.type : "application/octet-stream"}; name="${fileName(a.filename)}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${fileName(a.filename)}"\r\n\r\n${wrap76(a.content)}`)];
  return `${head.join("\r\n")}\r\n\r\n${parts.map((p) => `--${b}\r\n${p}\r\n`).join("")}--${b}--\r\n`;
}

// Graph takes attachments up to 3 MB each with the message; a bigger one is left off and named in `missed`.
export async function outlookDraft(env, mailbox, m) {
  const small = (m.attachments || []).filter((a) => a.content.length <= 4 * 1024 * 1024), big = (m.attachments || []).filter((a) => !small.includes(a));
  const who = (l) => l.map((address) => ({ emailAddress: { address } }));
  const r = await graph(env, "POST", `/users/${encodeURIComponent(mailbox)}/messages`, {
    subject: String(m.subject || ""), body: { contentType: "HTML", content: bodyHtml(m.body) }, toRecipients: who(addresses(m.to)), ccRecipients: who(addresses(m.cc)),
    attachments: small.map((a) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name: a.filename, contentType: a.type || "application/octet-stream", contentBytes: a.content })) });
  return { link: (r && /^https:\/\//.test(r.webLink || "") && r.webLink) || "", attached: small.map((a) => a.filename), missed: big.map((a) => `${a.filename} (over 3 MB)`) };
}
