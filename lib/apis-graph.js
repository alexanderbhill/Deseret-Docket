// Apis and Microsoft 365: the aide-de-camp's own mailbox and calendars, and the mileage workbook. The Attorney General's
// calendar is read through the aide's mailbox, where it's shared with them; Apis never opens the Attorney General's mailbox. It uses Deseret Docket's own app registration (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET; lib/graph.js) and
// is off until APIS_OUTLOOK is on, because Apis needs more permissions than the rest of the site does (docs/IT-HANDOFF.md, job 7).
import { graphCreds, graphToken } from "./graph.js";

const G = 'https://graph.microsoft.com/v1.0';
// me: the aide-de-camp's work email. Mail is read and sent as them.
export const apisGraphReady = (env, me) => graphCreds(env) && /^(on|true|1|yes)$/i.test(env.APIS_OUTLOOK || '') && /@/.test(me || '');

async function g(env, path, opts = {}) {
  const r = await fetch(path.startsWith('http') ? path : G + path, {
    method: opts.method || 'GET',
    headers: { authorization: `Bearer ${await graphToken(env)}`, 'content-type': 'application/json', Prefer: 'outlook.timezone="America/Denver"', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 202 || r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Graph ${r.status}`);
  return j;
}
const u = (s) => encodeURIComponent(s);

// The address of a calendar in the aide's mailbox: their own, or one shared with them, found by its name or its owner's.
async function calendarPath(env, me, shared) {
  const box = `/users/${u(me)}`;
  if (!shared) return box;
  const want = shared.toLowerCase(), j = await g(env, `${box}/calendars?$select=id,name,owner&$top=100`);
  const c = (j.value || []).find((x) => String(x.owner?.address || '').toLowerCase() !== me && `${x.name || ''}|${x.owner?.name || ''}`.toLowerCase().includes(want));
  if (!c) throw new Error(`${shared}’s calendar isn’t shared with you in Outlook yet.`);
  return `${box}/calendars/${u(c.id)}`;
}
// Calendar events between two dates, mapped to what the page uses. shared: whose shared calendar, or '' for the aide's own.
export async function calendarEvents(env, me, from, to, shared) {
  const range = `startDateTime=${from}T00:00:00&endDateTime=${to}T23:59:59&$top=200&$orderby=start/dateTime`;
  const sel = '$select=id,subject,start,end,location,attendees,bodyPreview,categories,isCancelled,organizer,onlineMeeting';
  const out = [];
  let next = `${await calendarPath(env, me, shared)}/calendarView?${range}&${sel}`;
  while (next && out.length < 1000) {
    const j = await g(env, next);
    out.push(...(j.value || []));
    next = j['@odata.nextLink'];
  }
  return out.filter((e) => !e.isCancelled).map((e) => ({
    id: e.id, subject: e.subject || '(no title)',
    date: e.start.dateTime.slice(0, 10), start: e.start.dateTime.slice(11, 16), end: e.end.dateTime.slice(11, 16),
    location: e.location?.displayName || '', joinUrl: zoomIn(`${e.location?.displayName || ''}\n${e.bodyPreview || ''}`) || e.onlineMeeting?.joinUrl || '', body: e.bodyPreview || '', categories: e.categories || [],
    attendees: (e.attendees || []).map((a) => ({ name: a.emailAddress?.name || a.emailAddress?.address, email: a.emailAddress?.address })),
  }));
}

const zoomIn = (t) => (t.match(/https:\/\/[\w.-]*zoom(?:gov)?\.(?:us|com)\/[^\s<>")]+/i) || [''])[0]; // a Zoom link typed in the event

// Messages matching a search, with the text of the first Word or text attachment.
export async function searchMail(env, me, q, since) {
  const j = await g(env, `/users/${u(me)}/messages?$search="${q.replace(/"/g, '')}"&$top=50&$select=id,subject,from,receivedDateTime,body,hasAttachments`, { headers: { ConsistencyLevel: 'eventual' } });
  const out = [];
  for (const m of j.value || []) {
    const date = m.receivedDateTime.slice(0, 10);
    if (since && date < since) continue;
    const msg = { id: m.id, from: m.from?.emailAddress?.address || '', fromName: m.from?.emailAddress?.name || '', subject: m.subject || '', date, body: htmlToText(m.body?.content || ''), attachment: null };
    if (m.hasAttachments) {
      const a = await g(env, `/users/${u(me)}/messages/${m.id}/attachments?$select=id,name,contentType,size`);
      const f = (a.value || []).find((x) => /\.(docx|txt|pdf)$/i.test(x.name) && x.size < 8e6);
      if (f) {
        const full = await g(env, `/users/${u(me)}/messages/${m.id}/attachments/${f.id}`);
        const bytes = Uint8Array.from(atob(full.contentBytes || ''), (c) => c.charCodeAt(0));
        let text = '';
        if (/\.txt$/i.test(f.name)) text = new TextDecoder().decode(bytes);
        else if (/\.docx$/i.test(f.name)) text = await docxText(bytes);
        else text = '(PDF attached: open it in Outlook to read. Text from PDFs comes in a later version.)';
        msg.attachment = { name: f.name, text };
      }
    }
    out.push(msg);
  }
  return out;
}

// Create an event that was made in Apis on the aide's calendar, or on one shared with them that they can edit (e.shared: whose).
export async function createEvent(env, me, e) {
  const end = e.end || (() => { const [h, m] = (e.start || '09:00').split(':').map(Number); return `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`; })();
  const body = {
    subject: e.subject, body: { contentType: 'Text', content: e.body || '' },
    start: { dateTime: `${e.date}T${e.start || '09:00'}:00`, timeZone: 'America/Denver' }, end: { dateTime: `${e.date}T${end}:00`, timeZone: 'America/Denver' },
    location: { displayName: e.location || '' },
    attendees: (e.attendees || []).filter((a) => a.email).map((a) => ({ emailAddress: { address: a.email, name: a.name || a.email }, type: 'required' })),
  };
  const j = await g(env, `${await calendarPath(env, me, e.calendar === 'mine' ? '' : String(e.shared || ''))}/events`, { method: 'POST', body });
  return { id: j.id, webLink: j.webLink };
}
export async function sendMail(env, me, m) {
  const rcp = (list) => (list || []).filter(Boolean).map((address) => ({ emailAddress: { address } }));
  await g(env, `/users/${u(me)}/sendMail`, { method: 'POST', body: { message: { subject: m.subject || '', body: { contentType: m.html ? 'HTML' : 'Text', content: m.html || m.body || '' }, toRecipients: rcp(m.to), ccRecipients: rcp(m.cc), bccRecipients: rcp(m.bcc) }, saveToSentItems: true } });
}

// Which workbook: the SharePoint Share link saved in Apiary (like Deseret Docket's shared workbooks), or else the
// MS_MILEAGE_DRIVE_ID and MS_MILEAGE_ITEM_ID settings.
const SHARE_LINK = /^https:\/\/([a-z0-9-]+\.)*(sharepoint\.com|onedrive\.live\.com|1drv\.ms|office\.com)\//i;
async function workbook(env, url) {
  if (url) {
    if (!SHARE_LINK.test(url)) throw new Error('The mileage workbook needs its Share link from SharePoint.');
    const id = 'u!' + btoa(String.fromCharCode(...new TextEncoder().encode(url))).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
    const f = await g(env, `/shares/${id}/driveItem?$select=id,parentReference`);
    return `/drives/${u(f.parentReference.driveId)}/items/${u(f.id)}`;
  }
  if (!env.MS_MILEAGE_DRIVE_ID || !env.MS_MILEAGE_ITEM_ID) throw new Error('Add the mileage workbook’s Share link in Apiary → Settings.');
  return `/drives/${u(env.MS_MILEAGE_DRIVE_ID)}/items/${u(env.MS_MILEAGE_ITEM_ID)}`;
}
// Append rows under the last used row of a worksheet in the shared mileage workbook.
export async function excelAppend(env, sheet, rows, url) {
  const wb = `${await workbook(env, url)}/workbook/worksheets('${u(sheet)}')`;
  const used = await g(env, `${wb}/usedRange(valuesOnly=true)?$select=address,rowCount`);
  const lastRow = +(used.address || 'A0').split('!').pop().split(':').pop().replace(/[A-Z]/g, '') || 0;
  const start = lastRow + 1, end = start + rows.length - 1;
  const col = String.fromCharCode(64 + Math.max(...rows.map((r) => r.length)));
  await g(env, `${wb}/range(address='A${start}:${col}${end}')`, { method: 'PATCH', body: { values: rows } });
  return { range: `A${start}:${col}${end}` };
}

const htmlToText = (h) => h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim();
// Pull the text out of a .docx (a zip with word/document.xml inside) without any libraries.
async function docxText(bytes) {
  const dv = new DataView(bytes.buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return '';
  let p = dv.getUint32(eocd + 16, true);
  const n = dv.getUint16(eocd + 10, true);
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nlen));
    if (name === 'word/document.xml') {
      const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true);
      const data = bytes.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
      const xml = method === 0 ? new TextDecoder().decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
    }
    p += 46 + nlen + elen + clen;
  }
  return '';
}
