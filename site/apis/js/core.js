/* Apis core: helpers, the saved data, the router, dialogs, the uniform Demo button, and Outlook drafts. */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const plural = (n, w, p) => `${n} ${n === 1 ? w : (p || w + 's')}`;
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- dates (local, never UTC) ---------- */
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const fmtDate = (s, o = { weekday: 'short', month: 'short', day: 'numeric' }) => s ? parseYmd(s).toLocaleDateString('en-US', o) : '';
const fmtLong = (s) => fmtDate(s, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'a.m.' : 'p.m.'}`; };
const daysUntil = (s) => Math.round((parseYmd(s) - parseYmd(today())) / 864e5);
const weekStart = (s) => { const d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }; // Monday
const schoolYearStart = (s) => { const d = parseYmd(s); const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-09-01`; }; // council year runs September to May
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const firstName = (n) => String(n || '').replace(/ \(sample\)/, '').trim().split(/\s+/)[0];
const joinNames = (a) => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a.at(-1) : (a[0] || '');
const S = (x) => x && x.sample ? ' <span class="smp">sample</span>' : ''; // the one label every sample item carries
const folderDate = (s) => { const d = parseYmd(s); return `${pad(d.getMonth() + 1)}.${pad(d.getDate())}.${String(d.getFullYear()).slice(2)}`; };

/* ---------- who's who ----------
   The aide-de-camp's name and email come from Deseret Docket (whoever has Executive → Aide-de-camp there, filled in from their
   Microsoft sign-in), so nothing here is typed in and everything changes when the person does. */
const AG_NAME = 'Derek Brown';
const SAC_NAME = "Utah Attorney General's Student Advisory Council";
const COHORT = { year: 2027, label: '2027–2028' }; // the council year the application and permission form are for: change it each spring
const OFFICE = 'Office of the Utah Attorney General';
const Aide = {
  name: '', email: '',
  get label() { return this.name || 'The aide-de-camp'; },
  get signature() { return [this.name, 'Aide-de-camp', OFFICE].filter(Boolean).join('\n'); },
  set(a) { if (a && (a.name || a.email)) { this.name = a.name || ''; this.email = a.email || ''; } },
  async load() { // the public forms ask on their own; inside Apis, Graph.init() sets it
    if (this.name || this.email) return this;
    try { const r = await fetch('api/status', { headers: { accept: 'application/json' } }); if (r.ok) this.set((await r.json()).aide); } catch { /* not answering */ }
    return this;
  },
};
const mailLink = () => Aide.email ? `<a href="mailto:${esc(Aide.email)}">${esc(Aide.email)}</a>` : `the ${OFFICE}`;

/* ---------- saved data ----------
   Everything lives in one object, saved in Deseret Docket's database (Store.connect). Without a database it stays in the
   browser (localStorage); the first time there is one, what the browser had is moved into it. */
const KEY = 'apis.v1';
const Store = {
  data: null,
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { d = null; }
    this.data = Object.assign(clone(DEFAULTS), d || {});
    for (const k of Object.keys(DEFAULTS)) if (typeof DEFAULTS[k] === 'object' && !Array.isArray(DEFAULTS[k])) this.data[k] = Object.assign(clone(DEFAULTS[k]), this.data[k] || {});
    this.migrate(this.data);
    return this.data;
  },
  migrate(d) { // older saved data → current shape
    delete d.settings.sacShort; delete d.sac.excusals; delete d.sac.meetings; delete d.sac.outreach;
    if (d.swarm.vehicles) { if (!d.swarm.vehicle && d.swarm.vehicles[0]) d.swarm.vehicle = d.swarm.vehicles[0]; delete d.swarm.vehicles; delete d.swarm.fuel; }
    for (const m of d.sac.members || []) delete m.attendance;
    for (const r of Object.values(d.sac.roll || {})) for (const [k, v] of Object.entries(r.s || {})) if (v === 'E') r.s[k] = 'A'; // "excused" is no longer used
    if (d.nectar) delete d.nectar.follow;
    if (d.swarm.vehicle) { delete d.swarm.vehicle.vin; delete d.swarm.vehicle.fuelCard; }
    const s = d.settings, mine = s.myName; // the name, email, AG, council name, form link and signature are no longer settings
    const noSig = (t) => String(t || '').replace(/\{signature\}\s*$/, '').replace(s.sacSignature && String(t || '').trim().endsWith(s.sacSignature.trim()) ? s.sacSignature.trim() : /$^/, '').replace(/\n[^\n]+\n(?:Student Advisory Council Coordinator|Aide-de-camp)\nOffice of the Utah Attorney General\s*$/, '\n').trimEnd();
    for (const k of ['adText', 'updateTemplate']) if (s[k]) s[k] = noSig(s[k]);
    for (const p of [...(d.sac.projects || []), ...(d.sac.graded || [])]) { delete p.grade; if (p.comments) p.comments = noSig(p.comments); } // comments stay, grades go
    if (s.cardHolder && s.cardHolder === mine) s.cardHolder = '';
    for (const k of ['myName', 'myEmail', 'agName', 'agCalendar', 'sacName', 'permissionEmail', 'publicFormUrl', 'sacSignature']) delete s[k];
    for (const k of Object.keys(d.retinue.checks || {})) if (/^(bag|ev):\d+$/.test(k)) delete d.retinue.checks[k]; // ticks used to go by position
    if (!d.rev27) { d.rev27 = true; for (const a of d.sac.applications || []) { delete a.score; if (a.status === 'approved') a.emailedAt = a.emailedAt || a.submitted; } } // before this, approving opened the email
    if (d.sampleMode === undefined) { d.sampleMode = true; loadSamples(d); } // first visit: sample data everywhere, at once
  },
  save() {
    if (this.shared) { clearTimeout(this.timer); this.dirty = true; this.timer = setTimeout(() => this.push(), 600); return; }
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* private mode: keep in memory */ }
  },
  /* With the office database on, the shared copy is the one that counts, and nothing stays in the browser. */
  shared: false, v: 0, dirty: false, busy: null,
  async connect() {
    if (!(Graph.info && Graph.info.store)) return;
    try {
      const r = await fetch('api/data'); if (!r.ok) return;
      const j = await r.json(), own = localStorage.getItem(KEY); this.shared = true; this.v = j.v;
      if (j.data) this.take(j.data); else if (own || !this.data.sampleMode) await this.push(); // the first time: what this browser had becomes the shared copy
      if (this.v) try { localStorage.removeItem(KEY); } catch {}
    } catch { this.shared = false; }
  },
  take(d) { this.data = Object.assign(clone(DEFAULTS), d); for (const k of Object.keys(DEFAULTS)) if (typeof DEFAULTS[k] === 'object' && !Array.isArray(DEFAULTS[k])) this.data[k] = Object.assign(clone(DEFAULTS[k]), this.data[k] || {}); this.migrate(this.data); },
  async push() {
    if (this.busy) { await this.busy; if (!this.dirty) return; }
    this.dirty = false;
    this.busy = (async () => {
      try {
        const r = await fetch('api/data', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: this.v, data: this.data }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) this.v = j.v;
        else if (r.status === 409 && j.data) { this.v = j.v; this.take(j.data); render(); toast('Apis was changed in another window. This is the newest copy; make your last change again.'); }
        else { this.dirty = true; toast(j.error || 'That didn’t save. Check your connection.'); }
      } catch { this.dirty = true; toast('That didn’t save. Check your connection; Apis will try again with your next change.'); }
    })();
    await this.busy; this.busy = null;
  },
  reset() { try { localStorage.removeItem(KEY); } catch {} this.load(); if (this.shared) this.save(); },
};
const DB = () => Store.data;
/* Sample data is all or nothing: one switch (masthead, or Apiary → Your data) fills or empties every tab together. */
function setSampleMode(on) { const d = DB(); d.sampleMode = on; if (on) loadSamples(d); else clearSamples(d); Store.save(); render(); toast(on ? 'Sample data is on in every tab. Each sample item is labeled.' : 'Sample data removed from every tab. Your own entries stay.'); }

/* ---------- toast + dialogs ---------- */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }
function modal({ title, body, foot = '', wide = false, cls = '', onClose }) {
  const s = document.createElement('div');
  s.className = 'scrim';
  s.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}" style="${wide ? 'width:min(1100px,100%)' : ''}"><div class="mh"><h3>${esc(title)}</h3><button aria-label="Close" data-x>×</button></div><div class="mb">${body}</div>${foot ? `<div class="mf">${foot}</div>` : ''}</div>`;
  const close = () => { s.remove(); document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  s.addEventListener('click', (e) => { if (e.target === s || e.target.closest('[data-x]')) close(); });
  document.addEventListener('keydown', key);
  document.body.appendChild(s);
  const f = s.querySelector('input,textarea,select'); if (f) f.focus();
  return { el: s, close };
}
function confirmBox(msg, yes = 'Yes') {
  return new Promise((res) => {
    const m = modal({ title: 'Please confirm', body: `<p>${msg}</p>`, foot: `<button class="btn primary" data-ok>${esc(yes)}</button><button class="btn" data-x>Cancel</button>`, onClose: () => res(false) });
    m.el.querySelector('[data-ok]').onclick = () => { res(true); m.el.remove(); };
  });
}
async function copyText(text, html) {
  try {
    if (html && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(text);
    toast('Copied');
    return true;
  } catch { toast('Copy was blocked by the browser. Select the text and copy it instead.'); return false; }
}
function download(name, text, type = 'text/csv') {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  catch { copyText(text); }
}

/* ---------- CSV ---------- */
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.trim());
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}
const toCSV = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');

/* ---------- where the public forms are ----------
   Next to this page, unless the office gives them another address (the APIS_PUBLIC setting). */
const publicUrl = (page) => new URL(page, (Graph.info && Graph.info.publicUrl) || location.href);

/* ---------- email: Outlook drafts now, Microsoft Graph later ----------
   Until Outlook is connected, every "send" opens a draft in Outlook on the web for you to check and send yourself.
   Once connected (Graph Mail.Send), Mail.send() sends from your mailbox and the same buttons say "Send".
   Messages are written without a signature: Outlook adds yours to a draft. A message sent straight from here doesn't pass
   through Outlook's composer, so Mail.send() adds it. */
const Mail = {
  composeUrl({ to = [], cc = [], bcc = [], subject = '', body = '' }) {
    const q = new URLSearchParams();
    if (to.length) q.set('to', to.join(';'));
    if (cc.length) q.set('cc', cc.join(';'));
    if (bcc.length) q.set('bcc', bcc.join(';'));
    q.set('subject', subject); q.set('body', body);
    return `https://outlook.office.com/mail/deeplink/compose?${q.toString().replace(/\+/g, '%20')}`;
  },
  signed(msg) {
    return { ...msg, body: `${msg.body || ''}\n${Aide.signature}`, ...(msg.html ? { html: `${msg.html}<p>${esc(Aide.signature).replace(/\n/g, '<br>')}</p>` } : {}) };
  },
  async send(msg) {
    if (Graph.connected) { if (!msg.plain) msg = this.signed(msg); const r = await Graph.sendMail(msg); toast(r.ok ? 'Sent from your Outlook' : 'Outlook did not send it: ' + (r.error || 'unknown error')); return r.ok; }
    const url = this.composeUrl(msg);
    if (url.length > 7500) { // very long bodies don't fit in a link; copy and open a blank draft
      await copyText(msg.body, msg.html);
      toast('The message is long, so it was copied. Paste it into the draft that opened.');
      window.open(this.composeUrl({ ...msg, body: '' }), '_blank', 'noopener');
    } else window.open(url, '_blank', 'noopener');
    return true;
  },
  /* Open one draft right away. False when the browser blocked the window, so a batch knows which ones to try again. */
  openDraft(msg) {
    const url = this.composeUrl(msg); if (url.length > 7500) { this.send(msg); return true; }
    const w = window.open(url, '_blank'); if (!w) return false; try { w.opener = null; } catch { /* already on Outlook */ } return true;
  },
  label() { return Graph.connected ? 'Send' : 'Open draft in Outlook'; },
};

/* ---------- the uniform Demo button ----------
   Every page registers a walk-through: steps that show what the page does once Outlook, the calendar and the shared
   Excel files are connected. Steps are mock-ups; nothing is sent. Every step is the same size, so paging through
   doesn't jump. Sample data is a separate, site-wide switch (setSampleMode). */
const DEMOS = {};
function demoButton(key) { return `<button class="btn" data-demo="${key}">${ui('spark')}Walk me through it</button>`; }
function openDemo(key) {
  const d = DEMOS[key]; if (!d) return;
  const steps = d.steps(); let i = 0;
  const m = modal({ title: `${d.title}: a quick tour`, cls: 'demo', body: '<div data-step class="dstep"></div>', foot: `<span class="small muted" data-count></span><span style="flex:1"></span><button class="btn" data-prev>Back</button><button class="btn primary" data-next>Next</button>` });
  const show = () => {
    const [h, who, html] = steps[i];
    m.el.querySelector('[data-step]').innerHTML = `<div class="steps">${steps.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div><div class="who-tag">${esc(who)}</div><h3>${esc(h)}</h3>${html}`;
    m.el.querySelector('[data-prev]').disabled = i === 0;
    m.el.querySelector('[data-next]').textContent = i === steps.length - 1 ? 'Done' : 'Next';
    m.el.querySelector('[data-count]').textContent = `${i + 1} of ${steps.length}`;
  };
  m.el.querySelector('[data-prev]').onclick = () => { if (i > 0) { i--; show(); } };
  m.el.querySelector('[data-next]').onclick = () => { if (i < steps.length - 1) { i++; show(); } else m.close(); };
  m.el.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') m.el.querySelector('[data-next]').click(); if (e.key === 'ArrowLeft') m.el.querySelector('[data-prev]').click(); });
  show();
}
const dmail = (from, to, subj, body, cc) => `<div class="dmail"><div class="dmail-hd"><div><span class="muted">From</span> ${esc(from)}</div><div><span class="muted">To</span> ${esc(to)}</div>${cc ? `<div><span class="muted">CC</span> ${esc(cc)}</div>` : ''}<div><span class="muted">Subject</span> <b>${esc(subj)}</b></div></div><div class="dmail-body">${body}</div></div>`;

/* ---------- page header ---------- */
function phead(key, mark, title, what, tools = '') {
  return `<div class="phead">${mark}<div class="ptx"><h2 class="pt">${esc(title)}</h2><p class="what">${what}</p></div><div class="tools">${tools}${DEMOS[key] ? demoButton(key) : ''}</div></div>`;
}

/* ---------- one week navigator, used by Comb and Swarm ---------- */
function weekNav(mon, { nextOff = false, todayBtn = true } = {}) {
  const sun = addDays(mon, 6), same = mon.slice(0, 7) === sun.slice(0, 7);
  const label = `${fmtDate(mon, { month: 'short', day: 'numeric' })} – ${same ? parseYmd(sun).getDate() : fmtDate(sun, { month: 'short', day: 'numeric' })}${sun.slice(0, 4) !== today().slice(0, 4) ? ', ' + sun.slice(0, 4) : ''}`;
  return `<div class="weeknav" role="group" aria-label="Week"><button class="btn" data-wk="-7" aria-label="Previous week">‹</button><span class="wk"><span class="wkpre">Week of </span><b>${esc(label)}</b></span><button class="btn" data-wk="7" aria-label="Next week" ${nextOff ? 'disabled' : ''}>›</button>${todayBtn ? '<button class="btn sm" data-wk="0">This week</button>' : ''}</div>`;
}

/* ---------- router ---------- */
const PAGES = {}; // key -> {title, icon, render(el)}
const ORDER = ['retinue', 'teneral', 'swarm', 'comb', 'pollen', 'nectar', 'apiary'];
const UI = { page: 'retinue', sub: {} };
function go(p) { location.hash = p; }
function render() {
  const h = location.hash.replace('#', '').split('-');
  UI.page = PAGES[h[0]] ? h[0] : 'retinue';
  if (h[1]) UI.sub[UI.page] = h.slice(1).join('-');
  $('#nav').innerHTML = ORDER.filter((k) => PAGES[k]).map((k) => `<a href="#${k}" class="${k === UI.page ? 'on' : ''}" ${k === UI.page ? 'aria-current="page"' : ''}>${ICON[k] || ''}${esc(PAGES[k].title)}</a>`).join('');
  $('#conn').innerHTML = `<a class="back" href="/">${ui('home')}Deseret Docket</a><span class="st ${Graph.connected ? 'on' : ''}">${Graph.connected ? 'Microsoft 365 connected' : 'Outlook not connected yet'}</span><button class="sw ${DB().sampleMode ? 'on' : ''}" id="smp-sw" role="switch" aria-checked="${!!DB().sampleMode}">Sample data <b>${DB().sampleMode ? 'on' : 'off'}</b></button>`;
  $('#smp-sw').onclick = () => setSampleMode(!DB().sampleMode);
  const on = $('#nav a.on'), nv = $('#nav'); if (on && nv.scrollWidth > nv.clientWidth) nv.scrollLeft = on.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2;
  const el = $('#page');
  el.innerHTML = '';
  PAGES[UI.page].render(el);
  document.title = `${PAGES[UI.page].title} · Apis`;
  const sec = PAGES[UI.page].anchors && h[1] && document.getElementById(PAGES[UI.page].anchors + h.slice(1).join('-')); // shareable links to a section, e.g. #retinue-driving
  if (location.hash !== UI.lastHash) { if (sec) requestAnimationFrame(() => sec.scrollIntoView()); else if (UI.page !== UI.lastPage) scrollTo(0, 0); }
  UI.lastHash = location.hash; UI.lastPage = UI.page;
}
const SUB_ICON = {
  'teneral:overview': 'home', 'teneral:roster': 'users', 'teneral:roll': 'check', 'teneral:slips': 'sign', 'teneral:applications': 'inbox', 'teneral:projects': 'star', 'teneral:meetings': 'calendar', 'teneral:outreach': 'school',
  'swarm:mileage': 'chart', 'swarm:vehicle': 'car', 'swarm:howto': 'book', 'swarm:places': 'map',
  'comb:week': 'calendar', 'comb:requests': 'inbox', 'comb:parking': 'pin',
  'apiary:guide': 'clipboard', 'apiary:settings': 'gear', 'apiary:connect': 'link', 'apiary:data': 'database', 'apiary:maintain': 'book',
};
/* Card headings get an icon by what they say, so every page matches without repeating the markup. */
const HEAD_ICON = [[/^next up|^next meeting|^events this week|^past (30|meet)|^meetings/i, 'calendar'], [/^needs (you|attention)|^missing|^haven/i, 'alert'], [/^where our members/i, 'map'], [/^chair and/i, 'star'], [/^roll|before (you|each)|checklist/i, 'clipboard'], [/^the year at/i, 'table'],
  [/permission form|^signed online|application form|request form/i, 'sign'], [/^photo release|^coming up: bring/i, 'camera'], [/^advert|^the advert/i, 'mic'], [/high schools/i, 'school'], [/^add a place|google maps/i, 'map'], [/^thank/i, 'mail'], [/^birthdays/i, 'gift'], [/^numbers to/i, 'phone'], [/^fuel|vehicle/i, 'car'],
  [/^your data/i, 'database'], [/^sample data/i, 'flask'], [/^the aide-de-camp guide/i, 'book'], [/^microsoft/i, 'link'], [/^public forms/i, 'file'], [/^you$|^the attorney general$/i, 'user'], [/^swarm$/i, 'car'], [/^teneral$/i, 'users'], [/^comb and/i, 'calendar'], [/^refresh/i, 'dollar']];
function headIcons(root) {
  root.querySelectorAll('.card h2:not([data-ic])').forEach((h) => {
    h.dataset.ic = ''; const t = h.textContent.trim(), k = HEAD_ICON.find(([rx]) => rx.test(t));
    if (k) h.insertAdjacentHTML('afterbegin', ui(k[1], 'h'));
  });
}
new MutationObserver(() => { const p = document.getElementById('page'); if (p) headIcons(p); }).observe(document.body, { childList: true, subtree: true });
function subtabs(page, list, def) {
  const cur = UI.sub[page] && list.some((t) => t[0] === UI.sub[page]) ? UI.sub[page] : def;
  UI.sub[page] = cur;
  return { cur, html: `<div class="subtabs" role="tablist">${list.map(([k, l, n, hot]) => `<button role="tab" data-sub="${page}:${k}" class="${k === cur ? 'on' : ''}" aria-selected="${k === cur}">${ui(SUB_ICON[page + ':' + k])}${esc(l)}${n ? ` <span class="n ${hot ? 'hot' : ''}">${n}</span>` : ''}</button>`).join('')}</div>` };
}
document.addEventListener('click', (e) => {
  const d = e.target.closest('[data-demo]'); if (d) { openDemo(d.dataset.demo); return; }
  const s = e.target.closest('[data-sub]'); if (s) { const [p, k] = s.dataset.sub.split(':'); UI.sub[p] = k; history.replaceState(null, '', `#${p}-${k}`); UI.lastHash = location.hash; render(); }
});
window.addEventListener('hashchange', render);
window.addEventListener('beforeunload', (e) => { if (Store.shared && (Store.dirty || Store.busy)) { Store.push(); e.preventDefault(); } });
