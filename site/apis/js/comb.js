/* Comb: one card per AG event, in the same shape as the AG Weekly Brief:
   Meeting/Event, Time, Location, Attendees, Staff, Role, Topic, plus Parking and timing.
   Built from the AG's Outlook calendar (and briefs you import, and requests from the public form), edited here,
   and sent as the weekly brief (email, or a Word file). */
'use strict';
const CB = () => DB().comb;
const addMin = (t, n) => { let [h, m] = t.split(':').map(Number); m += n; h += Math.floor(m / 60); m = ((m % 60) + 60) % 60; return `${pad(((h % 24) + 24) % 24)}:${pad(m)}`; };
const INTERNAL = /(senior staff|staff meeting|senior exec|full exec|1:1|one on one|check-in|hold|block|flight|private)/i;
const KINDS = ['Meeting', 'Event', 'Tentative Meeting', 'Tentative Event', 'Travel', 'Private'];
const B_FIELDS = ['Attendees', 'Staff', 'Role', 'Topic', 'Parking'];
const placeKey = (loc) => resolvePlace(loc) || String(loc || '').trim().toLowerCase();
const inPerson = (e) => !!e.location && !VIRTUAL.test(e.location) && !/private/i.test(e.subject);

/* "Staff: …", "Role: …" lines in a calendar invite's notes fill the card. */
function labeled(text) {
  const out = {}; let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) { cur = null; continue; }
    const m = line.match(/^(Attendees|Staff|Role|Topic|Parking|Time|Location)\s*:\s*(.*)$/i);
    if (m) { cur = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); out[cur] = m[2]; } else if (cur) out[cur] += '\n' + line;
  }
  return out;
}
function guessKind(e) {
  if (/private/i.test(e.subject)) return 'Private';
  if (/^flight|flight to/i.test(e.subject)) return 'Travel';
  if (/(dinner|lunch|luncheon|breakfast|gala|summit|conference|keynote|address|ceremony|forum|lecture|panel|rally|reception|event|celebration|committee|banquet|awards)/i.test(e.subject)) return 'Event';
  return 'Meeting';
}
async function weekCards(mon) {
  const end = addDays(mon, 6);
  const cal = await Graph.events('ag', mon, end);
  const added = CB().added.filter((e) => e.date >= mon && e.date <= end && !cal.some((c) => c.id === e.id || (c.date === e.date && c.start === e.start && c.subject === e.subject)));
  const evs = [...cal, ...added].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const ppl = CB().people, out = [], byDay = {};
  for (const e of evs) (byDay[e.date] = byDay[e.date] || []).push(e);
  for (const e of evs) {
    const saved = CB().cards[e.id] || {}, L = labeled(e.body);
    const earlier = byDay[e.date].filter((x) => x.start < e.start && inPerson(x));
    const prevPlace = earlier.length ? (resolvePlace(earlier.at(-1).location) || earlier.at(-1).location) : HOME;
    const here = inPerson(e) ? (resolvePlace(e.location) || e.location) : null;
    const mi = here ? miles(prevPlace, here).mi : null;
    const drive = mi != null ? Math.max(10, Math.ceil(mi / 45 * 60 / 5) * 5) : null;
    const arrive = addMin(e.start, -10);
    const att = (e.attendees || []).map((a) => ({ name: a.name, title: ppl[a.name]?.title || '' }));
    const attText = att.some((a) => a.title) ? att.map((a) => a.title ? `${a.name}, ${a.title}` : a.name).join('\n') : att.map((a) => a.name).join(', ');
    const notes = String(e.body || '').split(/\r?\n/).filter((l) => l.trim() && !/^(Attendees|Staff|Role|Topic|Parking|Time|Location)\s*:/i.test(l.trim()) && !Object.values(L).some((v) => v.split('\n').includes(l.trim()))).join('\n');
    out.push({
      ev: e,
      include: saved.include ?? true,
      kind: saved.kind || e.kind || guessKind(e),
      attendees: saved.attendees ?? (L.Attendees || attText),
      staff: saved.staff ?? (L.Staff || ''),
      role: saved.role ?? (L.Role || ''),
      topic: saved.topic ?? (L.Topic || ''),
      parking: saved.parking || L.Parking || (here ? CB().parking[placeKey(e.location)] || '' : ''),
      logistics: Object.assign({ arrive: here ? arrive : '', leave: here && drive ? addMin(arrive, -drive) : '', drive: here ? (drive ? `${drive} min from ${prevPlace === HOME ? DB().settings.homeLabel : shortLoc(prevPlace, prevPlace)}${mi ? ` (${mi} mi)` : ''}` : '') : '', contact: '', dress: /dinner|gala/i.test(e.subject) ? 'Business attire' : '', press: /media|press|interview/i.test(e.subject) ? 'Yes' : '', notes }, saved.logistics || {}),
      edited: !!CB().cards[e.id],
    });
  }
  return out;
}
const L_FIELDS = [['arrive', 'Arrive by'], ['leave', 'Leave by'], ['drive', 'Drive'], ['contact', 'Day-of contact'], ['dress', 'Dress'], ['press', 'Press expected'], ['notes', 'Notes']];

/* ---------- formatting in the brief's style ---------- */
const hm = (t) => { const [h, m] = t.split(':').map(Number); return { t: `${((h + 11) % 12) + 1}:${pad(m)}`, ap: h < 12 ? 'am' : 'pm' }; };
const timeRange = (s, e) => { if (!s) return ''; const a = hm(s); if (!e) return `${a.t} ${a.ap}`; const b = hm(e); return a.ap === b.ap ? `${a.t} – ${b.t} ${b.ap}` : `${a.t} ${a.ap} – ${b.t} ${b.ap}`; };
const dayHead = (s) => { const d = parseYmd(s); return `${d.toLocaleDateString('en-US', { weekday: 'long' })}, ${d.toLocaleDateString('en-US', { month: 'long' })} ${ordinal(d.getDate())}`; };
function rangeLabel(dates) {
  if (!dates.length) return '';
  const a = parseYmd(dates[0]), b = parseYmd(dates.at(-1)), M = (d) => d.toLocaleDateString('en-US', { month: 'long' });
  if (dates[0] === dates.at(-1)) return `${M(a)} ${ordinal(a.getDate())}`;
  return M(a) === M(b) ? `${M(a)} ${ordinal(a.getDate())}-${ordinal(b.getDate())}` : `${M(a)} ${ordinal(a.getDate())}-${M(b)} ${ordinal(b.getDate())}`;
}
const lines = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const isBullet = (l) => /^[-•*·]\s*/.test(l);
function multiHTML(t) { // first line plain, "- " lines as bullets, other lines as plain lines
  const ls = lines(t); let html = '', ul = [];
  const flush = () => { if (ul.length) { html += `<ul>${ul.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`; ul = []; } };
  ls.forEach((l, i) => { if (isBullet(l)) ul.push(l.replace(/^[-•*·]\s*/, '')); else { flush(); html += (i ? '<br>' : '') + esc(l); } });
  flush(); return html;
}
const fieldVal = (c, k) => ({ Attendees: c.attendees, Staff: c.staff, Role: c.role, Topic: c.topic, Parking: c.parking }[k]);

function cardHTML(c, edit = true) {
  const e = c.ev, L = c.logistics, person = inPerson(e);
  const kind = c.kind === 'Private' ? 'Event' : c.kind;
  const row = (k, v, cls = '') => v ? `<div class="brow ${cls}"><b>${k}:</b><div>${multiHTML(v)}</div></div>` : '';
  return `<div class="bcard ${c.include ? '' : 'out'}"><div class="bh"><span class="time">${esc(fmtDate(e.date))} · ${esc(timeRange(e.start, e.end))}</span><h3><span class="kind">${esc(kind)}:</span> ${esc(c.kind === 'Private' ? 'Private' : e.subject)}${e.sample ? ' <span class="smp inv">sample</span>' : ''}</h3>
    ${edit ? `<span class="row bhact">${outlookPill(e)}<button class="btn sm gold" data-ced="${e.id}">Edit</button>${c.kind !== 'Private' ? `<button class="btn sm ghost" data-agd="${e.id}">${hasAgenda(e.id) ? ui('check') : ''}Agenda</button>${e.date <= today() ? `<button class="btn sm ghost" data-rpt="${e.id}">${AG()[e.id]?.report?.sentAt ? 'Report sent' : 'Refreshment report'}</button>` : ''}` : ''}<label class="small" style="color:#fff;display:flex;gap:6px;align-items:center"><input type="checkbox" data-inc="${e.id}" ${c.include ? 'checked' : ''}> In the brief</label></span>` : ''}</div>
    ${c.kind === 'Private' ? '<div class="bb1"><p class="small muted" style="margin:0">Private. Only the time goes in the brief.</p></div>' : `<div class="bb2"><div>
      ${row('Time', timeRange(e.start, e.end))}${row('Location', e.location || (edit ? '' : ''))}${e.location ? '' : '<div class="brow"><b>Location:</b><div class="muted">None on the calendar</div></div>'}
      ${row('Attendees', c.attendees)}${row('Staff', c.staff)}${!c.staff && edit ? '<div class="brow"><b>Staff:</b><div class="muted">Add who is staffing</div></div>' : ''}</div>
      <div>${row('Role', c.role)}${row('Topic', c.topic)}${!c.role && !c.topic && edit ? '<p class="small muted">No role or topic yet. Add the AG’s part (remarks, keynote, Q&amp;A, listen) and the subject.</p>' : ''}</div></div>
    ${person ? `<div class="park ${c.parking ? '' : 'missing'}">${ICON.parking}<b>Parking:</b> ${c.parking ? esc(c.parking) : 'Not confirmed. Call the host and add it.'}</div>` : ''}
    ${L_FIELDS.some(([k]) => L[k]) ? `<div class="blog">${L_FIELDS.filter(([k]) => L[k]).map(([k, l]) => `<span><b>${l}:</b> ${esc(k === 'arrive' || k === 'leave' ? fmtTime(L[k]) : L[k])}</span>`).join('')}</div>` : ''}`}</div>`;
}

/* The weekly brief, laid out like the Word version (Times New Roman, 14 pt, bold labels). */
function briefHTML(cards, forWord = false) {
  const inc = cards.filter((c) => c.include);
  const P = (h, st = '') => `<p style="margin:0;${st}">${h}</p>`;
  const lab = (k, v) => { const ls = lines(v); if (!ls.length) return ''; let h = ''; let ul = [];
    const flush = () => { if (ul.length) { h += `<ul style="margin:0 0 0 0;padding-left:36px">${ul.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`; ul = []; } };
    ls.forEach((l, i) => { if (i === 0) h += P(`<b>${k}:</b> ${esc(l.replace(/^[-•*·]\s*/, ''))}`); else if (isBullet(l)) ul.push(l.replace(/^[-•*·]\s*/, '')); else { flush(); h += P(esc(l), 'padding-left:' + (k === 'Attendees' ? '86px' : '0')); } });
    flush(); return h; };
  const days = [...new Set(inc.map((c) => c.ev.date))];
  let h = `<div style="font-family:'Times New Roman',Times,serif;font-size:14pt;line-height:1.25;color:#000">${P('<b>AG Weekly Brief</b>', 'text-align:center;font-size:16pt')}${P(esc(rangeLabel(days)), 'text-align:center;font-size:16pt')}${P('&nbsp;')}`;
  for (const d of days) {
    h += P(`<b>${esc(dayHead(d))}</b>`, 'margin-top:6px');
    for (const c of inc.filter((x) => x.ev.date === d)) {
      const e = c.ev;
      if (c.kind === 'Private') { h += P('<b>Event: Private</b>') + P(`<b>Time:</b> ${esc(timeRange(e.start, e.end))}`) + P('&nbsp;'); continue; }
      h += P(`<b>${esc(c.kind)}: ${esc(e.subject)}</b>`) + P(`<b>Time:</b> ${esc(timeRange(e.start, e.end))}`) + (e.location ? P(`<b>Location:</b> ${esc(e.location)}`) : '') + B_FIELDS.map((k) => k === 'Parking' && !inPerson(e) ? '' : lab(k, fieldVal(c, k))).join('') + P('&nbsp;');
    }
  }
  h += '</div>';
  return forWord ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>AG Weekly Brief</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]--><style>@page{size:8.5in 11in;margin:1in}body{font-family:'Times New Roman';font-size:14pt}p{margin:0}</style></head><body>${h}</body></html>` : h;
}
function briefText(cards) {
  const inc = cards.filter((c) => c.include), days = [...new Set(inc.map((c) => c.ev.date))];
  const out = ['AG Weekly Brief', rangeLabel(days), ''];
  for (const d of days) { out.push(dayHead(d)); for (const c of inc.filter((x) => x.ev.date === d)) { const e = c.ev;
    if (c.kind === 'Private') { out.push('Event: Private', `Time: ${timeRange(e.start, e.end)}`, ''); continue; }
    out.push(`${c.kind}: ${e.subject}`, `Time: ${timeRange(e.start, e.end)}`); if (e.location) out.push(`Location: ${e.location}`);
    for (const k of B_FIELDS) { if (k === 'Parking' && !inPerson(e)) continue; const ls = lines(fieldVal(c, k)); if (ls.length) out.push(`${k}: ${ls[0]}`, ...ls.slice(1).map((l) => isBullet(l) ? '  • ' + l.replace(/^[-•*·]\s*/, '') : l)); }
    out.push(''); } }
  return out.join('\n');
}
const briefFileName = (cards) => { const d = [...new Set(cards.filter((c) => c.include).map((c) => c.ev.date))]; if (!d.length) return 'AG_Brief.doc'; const f = (s) => parseYmd(s).toLocaleDateString('en-US', { month: 'short' }) + parseYmd(s).getDate(); return `${f(d[0])}-${f(d.at(-1))}_AG_Brief.doc`; };

/* ---------- page ---------- */
PAGES.comb = {
  title: 'Comb',
  render(el) {
    const nReq = CB().requests.filter((r) => r.status === 'new').length;
    const st = subtabs('comb', [['week', 'Weekly cards'], ['requests', 'Event requests', nReq || '', nReq > 0], ['parking', 'Parking']], 'week');
    el.innerHTML = phead('comb', markTile('comb'), 'Comb', 'A card for every meeting and event on the AG’s calendar, ready for the weekly brief.', `<button class="btn primary" id="cb-new">New event</button><button class="btn" id="cb-imp">Import a brief</button><button class="btn" id="cb-brief">Weekly brief</button>`) + st.html + '<div id="cb-body"></div>';
    $('#cb-new', el).onclick = () => newEvent({ date: combWeek() > today() ? combWeek() : addDays(today(), 1), onMade: (ev) => { UI.combWeek = weekStart(ev.date); UI.sub.comb = 'week'; } });
    $('#cb-imp', el).onclick = importBrief;
    $('#cb-brief', el).onclick = () => openBrief();
    CBP[st.cur]($('#cb-body', el));
  },
};
const CBP = {};
const combWeek = () => UI.combWeek || ([0, 5, 6].includes(new Date().getDay()) ? addDays(weekStart(today()), 7) : weekStart(today()));
CBP.week = async (el) => {
  const mon = combWeek();
  el.innerHTML = `<div class="filters">${weekNav(mon)}<span style="flex:1"></span><button class="btn sm" onclick="window.print()">Print cards</button></div><div id="cb-cards"><p class="muted">Reading the AG’s calendar…</p></div>`;
  $$('[data-wk]', el).forEach((b) => b.onclick = () => { UI.combWeek = +b.dataset.wk ? addDays(mon, +b.dataset.wk) : null; render(); });
  const cards = await weekCards(mon);
  UI.combCards = cards;
  const sent = CB().sent.find((s) => s.week === mon);
  const noPark = cards.filter((c) => c.include && inPerson(c.ev) && !c.parking && c.kind !== 'Private').length;
  $('#cb-cards', el).innerHTML = (sent ? `<div class="demo-banner">Brief sent ${esc(fmtDate(sent.date))} to ${esc(sent.to)}.</div>` : '') + (noPark ? `<div class="demo-banner">${ICON.parking} <b>${plural(noPark, 'event')} without parking.</b> Call the host and add it before the brief goes out.</div>` : '') + (cards.length ? cards.map((c) => cardHTML(c)).join('') : '<div class="empty">Nothing on the AG’s calendar this week. Import a brief to fill it in.</div>');
  $$('[data-ced]', el).forEach((b) => b.onclick = () => editCard(cards.find((c) => c.ev.id === b.dataset.ced)));
  $$('[data-inc]', el).forEach((i) => i.onchange = () => { const c = cards.find((x) => x.ev.id === i.dataset.inc); saveCard(c, { include: i.checked }); render(); });
  $$('[data-agd]', el).forEach((b) => b.onclick = () => openAgenda(cards.find((c) => c.ev.id === b.dataset.agd).ev, 'event'));
  $$('[data-rpt]', el).forEach((b) => b.onclick = () => openReport(cards.find((c) => c.ev.id === b.dataset.rpt).ev, 'event'));
};
function saveCard(c, patch = {}) {
  CB().cards[c.ev.id] = Object.assign({ include: c.include, kind: c.kind, attendees: c.attendees, staff: c.staff, role: c.role, topic: c.topic, parking: c.parking, logistics: c.logistics }, CB().cards[c.ev.id] || {}, patch);
  Store.save();
}
function editCard(c) {
  const e = c.ev, ta = (id, l, v, h = '', rows = 3) => `<div class="field"><label for="ce-${id}">${l}</label><textarea id="ce-${id}" rows="${rows}" style="min-height:${rows * 26 + 20}px">${esc(v || '')}</textarea>${h ? `<div class="hint">${h}</div>` : ''}</div>`;
  const md = modal({ title: e.subject, wide: true, body: `<p class="small muted">${esc(fmtLong(e.date))} · ${esc(timeRange(e.start, e.end))} · ${esc(e.location || 'no location')}${e.imported ? ' · from an imported brief' : e.request ? ' · from a public request' : e.created ? ` · made in Apis${e.outlook?.status === 'in' ? ', in Outlook' : ', not in Outlook yet'}` : ''}</p>
    <div class="grid2"><div>
      <div class="field"><label for="ce-kind">Type</label><select id="ce-kind">${KINDS.map((k) => `<option ${k === c.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
      ${e.imported || e.request || e.created ? `<div class="grid2"><div class="field"><label for="ce-subj">Title</label><input id="ce-subj" value="${esc(e.subject)}"></div><div class="field"><label for="ce-loc">Location</label><input id="ce-loc" value="${esc(e.location || '')}"></div></div>` : ''}
      ${ta('att', 'Attendees', c.attendees, 'Names, or one person per line as “Name, title”. Titles are remembered for next time.', 4)}
      ${ta('staff', 'Staff', c.staff, 'Who from the office is going', 1)}
      ${ta('role', 'Role', c.role, 'The AG’s part. Start a line with “- ” for a bullet.', 4)}
      ${ta('topic', 'Topic', c.topic, '', 2)}
    </div><div>
      <div class="field parkfield"><label for="ce-parking">${ICON.parking} Parking</label><textarea id="ce-parking" rows="2" placeholder="Where to drop off, where to park, which pass, who meets the car">${esc(c.parking || '')}</textarea><div class="hint">Saved for this location, so it fills in next time. Don’t write gate or door codes here.</div></div>
      ${L_FIELDS.map(([k, l]) => `<div class="field"><label for="ce-${k}">${l}</label>${k === 'notes' ? `<textarea id="ce-${k}">${esc(c.logistics[k] || '')}</textarea>` : `<input id="ce-${k}" ${k === 'arrive' || k === 'leave' ? 'type="time"' : ''} value="${esc(c.logistics[k] || '')}">`}</div>`).join('')}</div></div>`,
    foot: `<button class="btn primary" data-save>Save card</button><button class="btn" data-reset>${e.imported || e.request || e.created ? 'Remove from Comb' : 'Reset to calendar'}</button><button class="btn" data-x>Cancel</button>` });
  $('[data-reset]', md.el).onclick = async () => {
    if (e.imported || e.request || e.created) { if (!(await confirmBox('Remove this event from Comb?', 'Remove'))) return; CB().added = CB().added.filter((x) => x.id !== e.id); }
    delete CB().cards[e.id]; Store.save(); md.close(); render();
  };
  $('[data-save]', md.el).onclick = () => {
    const v = (k) => $('#ce-' + k, md.el).value.trim();
    if (e.imported || e.request || e.created) { const a = CB().added.find((x) => x.id === e.id); if (a) { a.subject = v('subj') || a.subject; a.location = v('loc'); } }
    for (const l of lines(v('att'))) { const m = l.match(/^([^,]+),\s*(.+)$/); if (m && m[1].split(' ').length <= 5) CB().people[m[1].trim()] = { title: m[2].trim() }; }
    const parking = v('parking');
    if (parking && e.location) CB().parking[placeKey(e.location)] = parking;
    saveCard(c, { kind: v('kind'), attendees: v('att'), staff: v('staff'), role: v('role'), topic: v('topic'), parking, logistics: Object.fromEntries(L_FIELDS.map(([k]) => [k, v(k)])) });
    md.close(); render();
  };
}

/* ---------- the weekly brief ---------- */
async function openBrief() {
  const mon = combWeek(), cards = UI.combCards && UI.combCards[0]?.ev.date >= mon && UI.combCards[0]?.ev.date <= addDays(mon, 6) ? UI.combCards : await weekCards(mon);
  const s = DB().settings, inc = cards.filter((c) => c.include);
  if (!inc.length) return toast('No cards are in the brief this week');
  const subject = `AG Weekly Brief: ${rangeLabel([...new Set(inc.map((c) => c.ev.date))])}`;
  const md = modal({ title: 'Weekly brief', wide: true, body: `<div class="grid2"><div class="field"><label for="br-to">To</label><input id="br-to" value="${esc(s.combTo)}" placeholder="name@agutah.gov; another@agutah.gov"></div><div class="field"><label for="br-cc">CC</label><input id="br-cc" value="${esc(s.combCc)}"></div></div>
    <p class="small muted">${plural(inc.length, 'entry', 'entries')}. Same layout as the Word brief: Times New Roman, bold labels, one section per day.${Graph.connected ? '' : ' Outlook isn’t connected yet, so sending copies the formatted brief; paste it into the draft that opens.'}</p><div class="card flat briefprev">${briefHTML(cards)}</div>`,
    foot: `<button class="btn primary" data-go>${Graph.connected ? 'Send' : 'Copy and open draft'}</button><button class="btn" data-doc>Download Word file</button><button class="btn" data-copy>Copy</button><button class="btn" data-x>Close</button>` });
  $('[data-doc]', md.el).onclick = () => download(briefFileName(cards), briefHTML(cards, true), 'application/msword');
  $('[data-copy]', md.el).onclick = () => copyText(briefText(cards), briefHTML(cards));
  $('[data-go]', md.el).onclick = async () => {
    s.combTo = $('#br-to', md.el).value; s.combCc = $('#br-cc', md.el).value;
    const to = s.combTo.split(/[;,]/).map((x) => x.trim()).filter(Boolean), cc = s.combCc.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
    if (!to.length) return toast('Add at least one recipient');
    if (Graph.connected) await Mail.send({ to, cc, subject, html: briefHTML(cards), body: briefText(cards), plain: true });
    else { await copyText(briefText(cards), briefHTML(cards)); window.open(Mail.composeUrl({ to, cc, subject, body: '' }), '_blank', 'noopener'); }
    CB().sent.push({ week: mon, date: today(), to: to.join(', ') }); Store.save(); md.close(); render();
  };
}

/* ---------- import a brief (Word file or pasted text) ---------- */
function parseTimes(t) {
  const m = String(t).match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*[–—-]\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/i);
  const one = String(t).match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/i);
  const to24 = (h, mm, ap) => { h = +h % 12; if (/^p/i.test(ap)) h += 12; return `${pad(h)}:${pad(+mm || 0)}`; };
  if (m) { const end = to24(m[4], m[5], m[6]); let start = to24(m[1], m[2], m[3] || m[6]); if (!m[3] && start > end) start = to24(m[1], m[2], 'am'); return { start, end, rest: String(t).replace(m[0], '').replace(/^[\s(),;]+|[\s(),;]+$/g, '') }; }
  if (one) return { start: to24(one[1], one[2], one[3]), end: '', rest: String(t).replace(one[0], '').trim() };
  return { start: '', end: '', rest: t };
}
function parseBrief(text) {
  const ls = String(text).split(/\r?\n/).map((l) => l.replace(/\u00a0/g, ' ').trim());
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const out = []; let date = null, cur = null, field = null;
  const yearFor = (mi, d) => { const y = new Date().getFullYear(); const c = (yy) => Math.abs(new Date(yy, mi, d) - new Date()); return [y - 1, y, y + 1].sort((a, b) => c(a) - c(b))[0]; };
  for (const l of ls) {
    if (!l) { field = null; continue; }
    const dm = l.match(/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday),?\s+([a-z]+)\s+(\d{1,2})/i);
    if (dm && MONTHS.includes(dm[2].toLowerCase())) { const mi = MONTHS.indexOf(dm[2].toLowerCase()); date = ymd(new Date(yearFor(mi, +dm[3]), mi, +dm[3])); cur = null; continue; }
    const em = l.match(/^((?:tentative\s+)?(?:meeting|event|travel|call))\s*:\s*(.*)$/i);
    if (em && date) { const kind = em[1].replace(/\b\w/g, (x) => x.toUpperCase()); cur = { date, kind: /private/i.test(em[2]) ? 'Private' : kind, subject: em[2] || kind, f: {} }; out.push(cur); field = null; continue; }
    const fm = l.match(/^(Time|Location|Attendees|Staff|Role|Topic|Parking)\s*:\s*(.*)$/i);
    if (fm && cur) { field = fm[1][0].toUpperCase() + fm[1].slice(1).toLowerCase(); cur.f[field] = fm[2]; continue; }
    if (cur && field) cur.f[field] += '\n' + l;
  }
  return out.map((x) => { const t = parseTimes(x.f.Time || ''); const notes = [t.rest].filter(Boolean).join('\n');
    return { date: x.date, kind: x.kind, subject: x.kind === 'Private' ? 'Private' : x.subject, start: t.start || '09:00', end: t.end, location: x.f.Location || '', attendees: x.f.Attendees || '', staff: x.f.Staff || '', role: x.f.Role || '', topic: x.f.Topic || '', parking: x.f.Parking || '', notes }; });
}
async function docxText(file) {
  if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
  const zip = await window.JSZip.loadAsync(file);
  const xml = await zip.file('word/document.xml').async('string');
  return xml.split(/<\/w:p>/).map((p) => { const t = (p.match(/<w:t[^>]*>[^<]*<\/w:t>|<w:tab\/>|<w:br\/>/g) || []).map((x) => x.startsWith('<w:t') ? x.replace(/<[^>]+>/g, '') : ' ').join(''); const txt = t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"); return /<w:numPr>/.test(p) && txt.trim() ? '- ' + txt : txt; }).join('\n');
}
function importBrief() {
  const md = modal({ title: 'Import a brief', wide: true, body: `<p class="desc">Load a weekly brief (the Word file, or its text pasted below) and Comb turns every entry into a card: type, title, time, location, attendees, staff, role and topic. Everything stays in this browser; nothing goes on the website itself.</p>
    <div class="row"><label class="btn primary">Choose a Word file (.docx)<input type="file" id="ib-f" accept=".docx" hidden></label><span class="small muted" id="ib-n"></span></div>
    <div class="field" style="margin-top:12px"><label for="ib-t">Or paste the brief</label><textarea id="ib-t" style="min-height:200px" placeholder="AG Weekly Brief&#10;Monday, September 14th&#10;Meeting: Budget Discussions with GOPB&#10;Time: 1:00 – 1:30 pm&#10;Location: Capitol Office&#10;…"></textarea></div><div id="ib-prev"></div>`,
    foot: `<button class="btn primary" data-go disabled>Add to Comb</button><button class="btn" data-x>Cancel</button>` });
  let parsed = [];
  const show = (text) => { parsed = parseBrief(text); $('#ib-prev', md.el).innerHTML = parsed.length ? `<div class="ai"><b>${plural(parsed.length, 'entry', 'entries')} found</b> from ${esc(fmtDate(parsed[0].date))} to ${esc(fmtDate(parsed.at(-1).date))}: ${parsed.slice(0, 6).map((p) => esc(p.subject)).join(' · ')}${parsed.length > 6 ? '…' : ''}</div>` : (text.trim() ? '<p class="small" style="color:var(--red)">No entries found. Each day needs a line like “Monday, September 14th”, and each entry “Meeting:” or “Event:”.</p>' : ''); $('[data-go]', md.el).disabled = !parsed.length; };
  $('#ib-t', md.el).oninput = (e) => show(e.target.value);
  $('#ib-f', md.el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; $('#ib-n', md.el).textContent = 'Reading ' + f.name + '…'; try { const t = await docxText(f); $('#ib-t', md.el).value = t; $('#ib-n', md.el).textContent = f.name; show(t); } catch (x) { $('#ib-n', md.el).textContent = 'Couldn’t read that file (' + x.message + '). Paste the text instead.'; } };
  $('[data-go]', md.el).onclick = () => {
    for (const p of parsed) {
      const id = `imp-${p.date}-${p.start.replace(':', '')}-${p.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}`;
      CB().added = CB().added.filter((x) => x.id !== id);
      CB().added.push({ id, date: p.date, start: p.start, end: p.end, subject: p.subject, location: p.location, attendees: [], body: '', kind: p.kind, imported: true });
      CB().cards[id] = { include: true, kind: p.kind, attendees: p.attendees, staff: p.staff, role: p.role, topic: p.topic, parking: p.parking || (p.location ? CB().parking[placeKey(p.location)] || '' : ''), logistics: { notes: p.notes } };
    }
    Store.save(); UI.combWeek = weekStart(parsed[0].date); UI.sub.comb = 'week'; md.close(); render(); toast(`Added ${plural(parsed.length, 'card')}`);
  };
}

/* ---------- event requests from the public form ---------- */
CBP.requests = async (el) => {
  if (Graph.backend) { try { const r = await fetch('api/requests'); if (r.ok) { const j = await r.json(); for (const a of j.requests || []) if (!CB().requests.some((x) => x.id === a.id)) CB().requests.push(a); Store.save(); } } catch {} }
  const rs = CB().requests.slice().sort((a, b) => (a.status === 'new' ? -1 : 1) - (b.status === 'new' ? -1 : 1) || b.submitted.localeCompare(a.submitted));
  const url = DB().settings.requestFormUrl || publicUrl('request.html').href;
  el.innerHTML = `<div class="card"><div class="spread"><div><h2>The request form</h2><p class="desc">Groups ask for the Attorney General here. Its questions match the card (role, topic, attendees, parking), so an accepted request becomes a finished card with one click. Put it on the public website with the embed code.</p></div>
    <div class="row"><a class="btn primary" href="${esc(publicUrl('request.html').href)}" target="_blank" rel="noopener">Open the form</a><button class="btn" id="rq-link">Copy link</button><button class="btn" id="rq-embed">Copy embed code</button></div></div></div>
    ${rs.length ? rs.map((r) => { const d = r.data; return `<div class="card tight"><div class="spread"><div><h3 style="margin:0">${esc(d.eventName)}</h3><div class="small muted">${esc(d.reqOrg || d.reqName)} · ${esc(fmtLong(d.date))} · ${esc(timeRange(d.start, d.end))} · ${esc(d.location)}${S(r)}</div></div>
      <div class="row">${r.status === 'new' ? `<button class="btn sm" data-rv="${r.id}">Details</button><button class="btn sm primary" data-acc="${r.id}">Add to Comb</button><button class="btn sm" data-rep="${r.id}">Reply</button><button class="btn sm" data-dec="${r.id}">Decline</button>` : `<span class="pill ${r.status === 'added' ? 'ok' : 'muted'}">${r.status === 'added' ? 'In Comb' : esc(r.status)}</span>${r.status === 'added' ? (() => { const ev = CB().added.find((x) => x.id === 'req-' + r.id); return ev ? outlookPill(ev) : ''; })() : ''}`}</div></div>
      <div class="small"><b>Role requested:</b> ${esc(d.role)}${d.roleDetail ? ` · ${esc(d.roleDetail)}` : ''}${d.topic ? ` · <b>Topic:</b> ${esc(d.topic)}` : ''}</div>
      <div class="small"><b>Parking:</b> ${d.parking ? esc(d.parking) : '<span style="color:var(--red)">not given</span>'}</div></div>`; }).join('') : '<div class="empty">No requests yet. They appear here as people submit the form.</div>'}`;
  $('#rq-link', el).onclick = () => copyText(url);
  $('#rq-embed', el).onclick = () => copyText(`<iframe src="${url}?embed=1" title="Request the Attorney General" style="width:100%;min-height:1500px;border:0"></iframe>`);
  const find = (id) => CB().requests.find((x) => x.id === id);
  $$('[data-rv]', el).forEach((b) => b.onclick = () => { const r = find(b.dataset.rv); modal({ title: r.data.eventName, wide: true, body: REQ_FIELDS.filter((f) => f.id).map((f) => `<div class="field"><div class="flabel">${esc(f.label)}</div><div style="white-space:pre-wrap">${esc(f.type === 'date' ? fmtLong(r.data[f.id]) : f.type === 'time' ? fmtTime(r.data[f.id]) : r.data[f.id] || '—')}</div></div>`).join('') }); });
  $$('[data-acc]', el).forEach((b) => b.onclick = () => { acceptRequest(find(b.dataset.acc)); });
  $$('[data-rep]', el).forEach((b) => b.onclick = () => { const r = find(b.dataset.rep), d = r.data; Mail.send({ to: [d.reqEmail], subject: `RE: Request for Attorney General ${AG_NAME.split(' ').at(-1)}: ${d.eventName}`, body: `Dear ${firstName(d.reqName)},\n\nThank you for inviting Attorney General ${AG_NAME} to ${d.eventName} on ${fmtDate(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}. \n` }); });
  $$('[data-dec]', el).forEach((b) => b.onclick = async () => { const r = find(b.dataset.dec), d = r.data; if (!(await confirmBox('Mark this request declined and open a polite reply?', 'Decline'))) return; r.status = 'declined'; Store.save(); Mail.send({ to: [d.reqEmail], subject: `RE: Request for Attorney General ${AG_NAME.split(' ').at(-1)}: ${d.eventName}`, body: `Dear ${firstName(d.reqName)},\n\nThank you for inviting Attorney General ${AG_NAME} to ${d.eventName}. Unfortunately, his schedule won't allow him to attend this time. We appreciate your thinking of him and hope you'll keep us in mind for future events.\n\nBest regards,` }); render(); });
};
function acceptRequest(r) {
  const d = r.data, id = 'req-' + r.id;
  CB().added = CB().added.filter((x) => x.id !== id);
  const contactLine = [d.reqName, d.reqOrg, d.reqPhone, d.reqEmail].filter(Boolean).join(', ');
  const ev = { id, date: d.date, start: d.start, end: d.end, subject: d.eventName, location: d.location, attendees: [], kind: d.kind || 'Event', request: true, created: true, cal: 'ag', outlook: { status: 'pending' }, body: evBody({ role: [d.role, d.roleDetail].filter(Boolean).join(' - '), topic: d.topic, parking: d.parking, notes: [`Requested by ${contactLine}`, d.attendees && `Attendees: ${d.attendees}`, d.notes].filter(Boolean).join('\n') }) };
  CB().added.push(ev);
  const contact = [d.reqName, d.reqOrg, d.reqPhone, d.reqEmail].filter(Boolean).join(', ');
  CB().cards[id] = { include: true, kind: d.kind || 'Event', attendees: d.attendees || '', staff: '', role: [d.role, d.roleDetail].filter(Boolean).join('\n'), topic: d.topic || '', parking: d.parking || CB().parking[placeKey(d.location)] || '', logistics: { contact, dress: d.dress || '', press: d.press || '', notes: d.notes || '' } };
  if (d.parking && d.location) CB().parking[placeKey(d.location)] = d.parking;
  r.status = 'added'; Store.save();
  UI.combWeek = weekStart(d.date);
  toast(`${d.eventName} is now a card for the week of ${fmtDate(weekStart(d.date), { month: 'long', day: 'numeric' })}`);
  pushToOutlook(ev, () => render());
}
/* ---------- parking by place ---------- */
CBP.parking = (el) => {
  const P = CB().parking;
  el.innerHTML = `<p class="lede">Parking you’ve written on a card is saved for that place and fills in automatically next time. Fix or add places here.</p>
    <div class="card"><h2>Add a place</h2><div class="grid3"><div class="field"><label for="pk-p">Place (as it appears in the calendar location)</label><input id="pk-p" placeholder="Capitol Office"></div><div class="field" style="grid-column:span 2"><label for="pk-t">Parking</label><input id="pk-t" placeholder="Where to drop off and park, pass or code, who meets the car"></div></div><button class="btn primary" id="pk-add">Save</button></div>
    ${Object.keys(P).length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Place</th><th>Parking</th><th></th></tr></thead><tbody>${Object.entries(P).sort().map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td><input data-pk="${esc(k)}" value="${esc(v)}"></td><td><button class="btn sm danger" data-pkd="${esc(k)}">Remove</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No parking saved yet. Add it on any card and it shows up here.</div>'}`;
  $('#pk-add', el).onclick = () => { const p = $('#pk-p', el).value.trim(), t = $('#pk-t', el).value.trim(); if (!p || !t) return toast('Add a place and the parking'); P[placeKey(p)] = t; Store.save(); render(); };
  $$('[data-pk]', el).forEach((i) => i.onchange = () => { P[i.dataset.pk] = i.value.trim(); Store.save(); toast('Saved'); });
  $$('[data-pkd]', el).forEach((b) => b.onclick = () => { delete P[b.dataset.pkd]; Store.save(); render(); });
};

DEMOS.comb = {
  title: 'Comb',
  steps: () => {
    const demo = { ev: { id: 'demo', date: addDays(weekStart(today()), 7), start: '11:30', end: '13:00', subject: 'Ogden Rotary Club luncheon', location: 'Eccles Conference Center, Ogden' }, include: true, kind: 'Event', edited: true, attendees: 'Dana Whitlock (sample), President, Ogden Rotary Club\nAbout 80 club members', staff: Aide.label, role: '15-minute remarks, then Q&A:\n- Scams targeting seniors\n- One tip they can use today', topic: 'Protecting seniors from scams', parking: 'Reserved spot by the north doors; give the AG’s name at the gate', logistics: { arrive: '11:20', leave: '10:30', drive: '50 min from House (38.8 mi)', contact: 'Marcus Feld (sample), (801) 555-0100' } };
    return [
      ['Cards in the brief’s format', 'Apis + Outlook calendar', `<p>Every event on the AG's calendar becomes a card with the same parts as the weekly brief: type, time, location, attendees, staff, role and topic. Lines like “Staff:” or “Role:” in the invite fill in automatically.</p>${cardHTML(demo, false)}`],
      ['Parking is never a guess', 'You', `<p>Every in-person card shows parking in its own bar, and flags it in red until you add it. Once you write parking for a place, it fills in the next time the AG goes there.</p>`],
      ['Import last week’s brief', 'You', `<p><b>Import a brief</b> reads the Word brief (or pasted text) and turns each entry into a card, so you can start from what the scheduler already sent.</p>`],
      ['Make events here; they go to Outlook', 'You → Outlook', `<p><b>New event</b> takes the title, time, place, staff and invitees, role, topic and parking, then puts it on the AG’s calendar (or yours) in Outlook, with a Zoom link if you add one. Until Microsoft 365 is connected, it opens in Outlook ready to save. The card is in Comb right away.</p>`],
      ['Requests from the public site', 'Requester → Apis', `<p>Groups fill out the request form on the public website. Its questions match the card, so <b>Add to Comb</b> makes a finished card (role, topic, attendees, parking, day-of contact) and sends the event to the AG’s calendar.</p>`],
      ['Agenda before, report after', 'You', `<p><b>Agenda</b> on any card builds a timed agenda from a template. After the event, <b>Refreshment report</b> sends the executive assistant the roll and the agenda to approve using the purchase card for refreshments.</p>`],
      ['Send the brief', 'Apis + Outlook', `<p><b>Weekly brief</b> lays out every included card exactly like the Word brief, by day. Send it from Outlook, copy it, or download it as a Word file.</p>`],
    ];
  },
};
