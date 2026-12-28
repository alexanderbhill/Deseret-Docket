/* Microsoft 365 connection (Outlook mail, calendars, OneDrive/SharePoint Excel and documents).
   The site asks its backend (lib/apis.js, see docs/IT-HANDOFF.md) whether Microsoft Graph is set up.
   - Connected: every call below goes to /apis/api/graph/... and the backend talks to Microsoft with the office's app
     registration. Nothing Microsoft-related runs in the browser.
   - Not connected (today): the same calls return the events you made in Apis, plus the sample calendar and inbox
     while sample data is switched on.
   Events made in Apis go TO Outlook (createEvent); Apis never needs you to make them in Outlook first. */
'use strict';
const Graph = {
  connected: false,
  get backend() { return !!(this.info && this.info.store); }, // signed in, with the office database on
  info: null,
  async init() {
    try {
      const r = await fetch('api/status', { headers: { accept: 'application/json' } });
      if (r.ok) { this.info = await r.json(); this.connected = !!(this.info && this.info.graph); Aide.set(this.info.aide); }
    } catch { this.connected = false; }
    if (!Aide.name && !Aide.email) await Aide.load();
  },
  async api(path, opts = {}) {
    const r = await fetch('api/graph/' + path, { method: opts.body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  },
  /* Calendar events between two dates. which: 'ag' (the AG's calendar shared with you) or 'mine'. */
  async events(which, from, to) {
    if (this.connected) {
      const cal = which === 'ag' ? AG_NAME : '';
      try { const j = await this.api(`calendar?from=${from}&to=${to}&calendar=${encodeURIComponent(cal)}`); return j.events || []; }
      catch (e) { toast('Outlook: ' + e.message); return []; }
    }
    const s = DB().sampleMode ? sampleCalendar()[which] || [] : [];
    const mine = DB().comb.added.filter((e) => e.created && (e.cal || 'ag') === which); // events made in Apis
    return [...s, ...mine].filter((e) => e.date >= from && e.date <= to).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  },
  /* Messages in your inbox matching a search, with attachment text pulled out by the backend (Word, PDF, plain text). */
  async mail(query, since) {
    if (this.connected) { const j = await this.api(`mail?q=${encodeURIComponent(query)}&since=${since || ''}`); return j.messages || []; }
    return DB().sampleMode ? DB().sample.inbox || [] : [];
  },
  /* Put an event made in Apis onto a calendar in Outlook: the AG's ('ag') or yours ('mine'). */
  async createEvent(ev) {
    if (!this.connected) return { ok: false, demo: true };
    try { const j = await this.api('events', { body: { ...ev, shared: AG_NAME } }); return { ok: true, id: j.id, webLink: j.webLink }; } catch (e) { return { ok: false, error: e.message }; }
  },
  async sendMail(msg) {
    try { await this.api('send', { body: msg }); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  },
  /* Add rows to a table or sheet in a shared Excel workbook (the mileage log). */
  async excelAppend(url, sheet, rows) {
    if (!this.connected) return { ok: false, demo: true };
    try { await this.api('excel/append', { body: { url, sheet, rows } }); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  },
};
