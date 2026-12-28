/* Events made in Apis (pushed to Outlook), agendas, and the refreshment approval report.
   - New event: you make it here; Apis puts it on the AG's calendar or yours in Outlook (once Microsoft 365 is
     connected), or opens it in Outlook on the web / as a calendar file until then. It shows in Comb right away.
   - Agenda: build one for any meeting or event; it goes into council reminders and the refreshment report.
   - Refreshment report: after the event, the roll and the agenda go to the executive assistant for approval to use
     the purchase card for refreshments. */
'use strict';

/* ---------- making events ---------- */
const evBody = (f) => [f.zoom && `Join by Zoom: ${f.zoom}`, f.staff && `Staff: ${f.staff}`, f.role && `Role: ${f.role}`, f.topic && `Topic: ${f.topic}`, f.parking && `Parking: ${f.parking}`, f.notes].filter(Boolean).join('\n'); // Comb reads these lines back
const isoLocal = (d, t) => `${d}T${t || '09:00'}:00`;
function outlookComposeUrl(ev) {
  const q = new URLSearchParams({ subject: ev.subject, startdt: isoLocal(ev.date, ev.start), enddt: isoLocal(ev.date, ev.end || addMin(ev.start || '09:00', 60)), location: ev.location || '', body: ev.body || '' });
  const to = (ev.attendees || []).map((a) => a.email).filter(Boolean); if (to.length) q.set('to', to.join(','));
  return 'https://outlook.office.com/calendar/deeplink/compose?' + q.toString().replace(/\+/g, '%20');
}
function icsFile(ev) {
  const dt = (day, t) => day.replace(/-/g, '') + 'T' + (t || '09:00').replace(':', '') + '00';
  const escI = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => '\\' + c);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Apis//Events//EN', 'BEGIN:VEVENT', `UID:${ev.id}@apis`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;TZID=America/Denver:${dt(ev.date, ev.start)}`, `DTEND;TZID=America/Denver:${dt(ev.date, ev.end || addMin(ev.start || '09:00', 60))}`, `SUMMARY:${escI(ev.subject)}`, `LOCATION:${escI(ev.location)}`, `DESCRIPTION:${escI(ev.body)}`,
    ...(ev.attendees || []).filter((a) => a.email).map((a) => `ATTENDEE;CN=${escI(a.name || a.email)}:mailto:${a.email}`), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
const calName = (c) => c === 'mine' ? 'your calendar' : `${AG_NAME}’s calendar`;
/* Send an Apis event to Outlook. Connected: straight onto the calendar. Not yet: open it in Outlook on the web
   (pick the calendar there), or download a calendar file, then mark it added. */
async function pushToOutlook(ev, after) {
  if (Graph.connected) {
    const r = await Graph.createEvent({ calendar: ev.cal || 'ag', subject: ev.subject, date: ev.date, start: ev.start, end: ev.end, location: ev.location, body: ev.body, attendees: ev.attendees });
    if (r.ok) { ev.outlook = { status: 'in', id: r.id, date: today() }; Store.save(); toast(`Added to ${calName(ev.cal)} in Outlook`); if (ev.members && !ev.invitedAt) await emailMembers(ev); }
    else toast('Outlook didn’t accept it: ' + r.error);
    after && after(); return;
  }
  const md = modal({ title: 'Add it to Outlook', body: `<p><b>${esc(ev.subject)}</b> · ${esc(fmtLong(ev.date))}, ${esc(fmtTime(ev.start))}${ev.end ? '–' + esc(fmtTime(ev.end)) : ''}</p>
    <p class="small">Until Microsoft 365 is connected, Apis can’t write to Outlook itself. Open the event in Outlook on the web (everything is filled in${ev.cal === 'ag' ? `; choose <b>${esc(AG_NAME)}</b>’s calendar at the top before saving` : ''}), or download a calendar file. Then mark it added.</p>${ev.members ? `<div class="card tight flat"><div class="spread"><span>Email all ${plural(activeMembers().length, 'council member')} by BCC</span><button class="btn" data-mem>${ev.invitedAt ? 'Open the draft again' : 'Open the email draft'}</button></div></div>` : ''}`,
    foot: `<button class="btn primary" data-ol>Open in Outlook calendar</button><button class="btn" data-ics>Calendar file (.ics)</button><span style="flex:1"></span><button class="btn" data-done>Mark as added to Outlook</button>` });
  const mem = $('[data-mem]', md.el); if (mem) mem.onclick = () => emailMembers(ev);
  $('[data-ol]', md.el).onclick = () => window.open(outlookComposeUrl(ev), '_blank', 'noopener');
  $('[data-ics]', md.el).onclick = () => download(`${ev.subject.replace(/[^\w ]+/g, '').slice(0, 50) || 'event'}.ics`, icsFile(ev), 'text/calendar');
  $('[data-done]', md.el).onclick = () => { ev.outlook = { status: 'in', date: today(), manual: true }; Store.save(); md.close(); after ? after() : render(); };
}
/* The email council members get about a meeting: one message, everyone in BCC, so no student sees another's address. */
async function emailMembers(ev) {
  const list = activeMembers().filter((m) => m.email && !(Graph.connected && m.sample));
  if (!list.length) return toast('No council members to email');
  const ok = await Mail.send({ to: [Aide.email].filter(Boolean), bcc: list.map((m) => m.email), subject: `${ev.subject}: ${fmtDate(ev.date, { weekday: 'long', month: 'long', day: 'numeric' })}`,
    body: `Hi everyone,\n\n${ev.council ? 'Please put our next council meeting on your calendar.' : `You’re invited to ${ev.subject}.`}\n\nWhen: ${fmtLong(ev.date)}, ${fmtTime(ev.start)}${ev.end ? `–${fmtTime(ev.end)}` : ''}\nWhere: ${ev.location || 'Zoom'}\n${ev.joinUrl ? `Join by Zoom: ${ev.joinUrl}\n` : ''}${ev.notes ? `\n${ev.notes}\n` : ''}\nIf you can't make it, reply and let me know.\n\nSee you there,` });
  if (ok) { ev.invitedAt = today(); Store.save(); }
}
/* Tick staff to invite, and add people with their emails. The list is saved for next time. chosen: a Set of emails, or null in
   Settings, where the list is only edited. */
function staffPicker(host, chosen) {
  const list = DB().settings.staff;
  host.innerHTML = `${list.length ? `<div class="rollmini">${list.map((p, i) => `<div class="spread" style="flex-wrap:nowrap"><label class="check" style="margin:3px 0">${chosen ? `<input type="checkbox" data-st="${i}" ${chosen.has(p.email) ? 'checked' : ''}>` : ''}<span>${esc(p.name)} <span class="tiny muted">${esc(p.email)}</span></span></label><button type="button" class="linkbtn tiny" data-srm="${i}" aria-label="Take ${esc(p.name)} off the list">Remove</button></div>`).join('')}</div>` : '<p class="small muted" style="margin:0 0 8px">Nobody on the list yet. Add someone below.</p>'}
    <div class="staffadd"><input type="text" data-sn placeholder="Name" aria-label="Staff member’s name"><input type="email" data-se placeholder="name@agutah.gov" aria-label="Staff member’s email"><button type="button" class="btn" data-sadd>Add</button></div>`;
  $$('[data-st]', host).forEach((c) => c.onchange = () => { const e = list[+c.dataset.st].email; if (c.checked) chosen.add(e); else chosen.delete(e); });
  $$('[data-srm]', host).forEach((b) => b.onclick = () => { const [p] = list.splice(+b.dataset.srm, 1); if (chosen) chosen.delete(p.email); Store.save(); staffPicker(host, chosen); });
  const add = () => {
    const email = $('[data-se]', host).value.trim().toLowerCase(), name = $('[data-sn]', host).value.trim() || email.split('@')[0];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Add their email address');
    if (!list.some((p) => p.email === email)) { list.push({ name, email }); list.sort((a, b) => a.name.localeCompare(b.name)); }
    if (chosen) chosen.add(email); Store.save(); staffPicker(host, chosen); $('[data-sn]', host).focus();
  };
  $('[data-sadd]', host).onclick = add; $('[data-se]', host).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
}
/* preset.council: a Student Advisory Council meeting. It asks only for what a council meeting needs; an AG event also asks for
   the AG's role, topic and parking, because its Comb card uses them. */
function newEvent(preset = {}) {
  const p = Object.assign({ cal: 'ag', kind: 'Meeting', date: addDays(today(), 1), start: '10:00', end: '11:00', zoom: false }, preset);
  const f = (id, l, v = '', t = 'text', extra = '') => `<div class="field"><label for="ne-${id}">${l}</label><input id="ne-${id}" type="${t}" value="${esc(v)}" ${extra}></div>`;
  const ta = (id, l, v = '', h = '') => `<div class="field"><label for="ne-${id}">${l}</label><textarea id="ne-${id}" style="min-height:70px">${esc(v)}</textarea>${h ? `<div class="hint">${h}</div>` : ''}</div>`;
  const nMem = activeMembers().length, chosen = new Set();
  const md = modal({ title: p.council ? 'Schedule a council meeting' : 'New event', wide: true, body: `<p class="desc">Make the event here and Apis puts it on the calendar in Outlook${Graph.connected ? '' : ' (until Microsoft 365 is connected, it opens in Outlook for you to save)'}. ${p.council ? '' : ' It appears in Comb right away with its card filled in.'}</p>
    <div class="grid2"><div>
      <div class="field"><span class="flabel">Calendar</span><div class="seg" id="ne-cal"><button data-c="ag" class="${p.cal === 'ag' ? 'on' : ''}">${esc(AG_NAME)}’s calendar</button><button data-c="mine" class="${p.cal === 'mine' ? 'on' : ''}">My calendar</button></div></div>
      ${f('subj', 'Title', p.subject || '')}
      <div class="grid2"><div class="field"><label for="ne-kind">Type</label><select id="ne-kind">${KINDS.map((k) => `<option ${k === p.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></div>${f('date', 'Date', p.date, 'date')}</div>
      <div class="grid2">${f('start', 'Starts', p.start, 'time')}${f('end', 'Ends', p.end, 'time')}</div>
      ${f('loc', 'Location', p.location || '', 'text', 'placeholder="Address, or Zoom"')}
      <label class="check"><input type="checkbox" id="ne-zoom" ${p.zoom ? 'checked' : ''}> <span>Add a Zoom meeting link</span></label>
      <div class="field" id="ne-zoomw" ${p.zoom ? '' : 'hidden'}><label for="ne-zurl">Zoom link</label><input id="ne-zurl" type="url" placeholder="https://utah-gov.zoom.us/j/…" value="${esc(p.zoomUrl || '')}"></div>
      <label class="check"><input type="checkbox" id="ne-mem" ${p.council && nMem ? 'checked' : ''} ${nMem ? '' : 'disabled'}> <span>Invite all ${nMem} current council members<span class="hint" style="display:block">They get one email by BCC, so nobody sees anyone else’s address.</span></span></label>
      ${p.council ? '' : ta('inv', 'Invite others (emails, separated by commas)', p.invite || '', 'Each person gets an Outlook invitation.')}
    </div><div>
      <div class="field"><span class="flabel">Staff to invite</span><div id="ne-staff"></div></div>${p.council ? '' : `${ta('role', 'The AG’s role', p.role || '')}${f('topic', 'Topic', p.topic || '')}
      ${ta('park', 'Parking', p.parking || '', 'Where to drop off and park, who meets the car.')}`}${ta('notes', 'Notes', p.notes || '')}
    </div></div>`,
    foot: `<button class="btn primary" data-save>${Graph.connected ? 'Create in Outlook' : 'Create and add to Outlook'}</button><button class="btn" data-x>Cancel</button>` });
  let cal = p.cal;
  staffPicker($('#ne-staff', md.el), chosen);
  $('#ne-zoom', md.el).onchange = (e) => { $('#ne-zoomw', md.el).hidden = !e.target.checked; if (e.target.checked) $('#ne-zurl', md.el).focus(); };
  $$('#ne-cal [data-c]', md.el).forEach((b) => b.onclick = () => { cal = b.dataset.c; $$('#ne-cal [data-c]', md.el).forEach((x) => x.classList.toggle('on', x === b)); });
  $('[data-save]', md.el).onclick = async () => {
    const v = (k) => ($('#ne-' + k, md.el)?.value || '').trim();
    if (!v('subj') || !v('date') || !v('start')) return toast('A title, date and start time are needed');
    if (v('end') && v('end') <= v('start')) return toast('The end time is before the start');
    const invite = v('inv').split(/[,;\s]+/).filter((x) => /@/.test(x));
    const zoom = $('#ne-zoom', md.el).checked ? v('zurl') : '';
    if ($('#ne-zoom', md.el).checked && !/^https:\/\/\S+$/i.test(zoom)) { $('#ne-zurl', md.el).focus(); return toast('Paste the Zoom link, or untick “Add a Zoom meeting link”'); }
    const staff = DB().settings.staff.filter((x) => chosen.has(x.email));
    const fields = { zoom, staff: staff.map((x) => x.name).join(', '), role: v('role'), topic: v('topic'), parking: v('park'), notes: v('notes') };
    const ev = { id: 'apis-' + uid(), created: true, cal, kind: v('kind'), subject: v('subj'), date: v('date'), start: v('start'), end: v('end'), location: v('loc') || (zoom ? 'Zoom' : ''), joinUrl: zoom, council: !!p.council, members: $('#ne-mem', md.el).checked, notes: fields.notes, attendees: [...staff.map(({ name, email }) => ({ name, email })), ...invite.map((e) => ({ name: e, email: e }))], body: evBody(fields), outlook: { status: 'pending' } };
    CB().added.push(ev);
    CB().cards[ev.id] = { include: true, kind: ev.kind, attendees: '', staff: fields.staff, role: fields.role, topic: fields.topic, parking: fields.parking || (ev.location ? CB().parking[placeKey(ev.location)] || '' : ''), logistics: { notes: fields.notes } };
    if (fields.parking && ev.location) CB().parking[placeKey(ev.location)] = fields.parking;
    Store.save(); md.close();
    if (preset.onMade) preset.onMade(ev);
    await pushToOutlook(ev, () => render());
    render();
  };
}
const outlookPill = (ev) => !ev.created ? '' : ev.outlook?.status === 'in' ? '<span class="pill ok">In Outlook</span>' : `<button class="btn sm gold" data-push="${ev.id}">Add to Outlook</button>`;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-push]'); if (!b) return; const ev = CB().added.find((x) => x.id === b.dataset.push); if (ev) pushToOutlook(ev); });

/* ---------- agendas ---------- */
const AGENDA_TEMPLATES = {
  council: () => [['Welcome and roll', 5, Aide.label], ['Remarks from the Attorney General', 10, `Attorney General ${AG_NAME}`], ['Guest speaker', 15, ''], ['Legacy project updates', 20, 'Council members'], ['Announcements and next steps', 5, Aide.label], ['Adjourn', 0, '']],
  event: () => [['Arrival and welcome', 10, ''], ['Remarks', 15, `Attorney General ${AG_NAME}`], ['Questions and answers', 15, ''], ['Photos', 5, '']],
  blank: () => [['', 10, '']],
};
const AG = () => DB().agendas;
function agendaFor(ev, kind = 'event') {
  if (!AG()[ev.id]) AG()[ev.id] = { title: ev.subject, date: ev.date, start: ev.start, end: ev.end, location: ev.location || '', purpose: '', items: AGENDA_TEMPLATES[kind]().map(([t, mins, who]) => ({ t, mins, who, note: '' })), sample: !!ev.sample, fresh: true };
  return AG()[ev.id];
}
const hasAgenda = (id) => !!AG()[id] && !AG()[id].fresh;
function agendaRows(a) { let t = a.start || '09:00'; return a.items.filter((i) => i.t).map((i) => { const r = { ...i, at: t }; t = addMin(t, +i.mins || 0); return r; }); }
function agendaText(a) {
  return [`${a.title}`, `${fmtLong(a.date)}${a.start ? ', ' + fmtTime(a.start) + (a.end ? '–' + fmtTime(a.end) : '') : ''}`, a.location, a.purpose && `\n${a.purpose}`, '', 'Agenda', ...agendaRows(a).map((r) => `${fmtTime(r.at)}  ${r.t}${r.who ? ' (' + r.who + ')' : ''}${r.note ? '\n         ' + r.note : ''}`)].filter((x) => x !== undefined && x !== null && x !== false).join('\n');
}
function agendaHTML(a) {
  return `<div style="font:15px/1.45 -apple-system,'Segoe UI',Arial,sans-serif;color:#222"><div style="font:600 20px Georgia,serif;color:#002147">${esc(a.title)}</div><div style="color:#555">${esc(fmtLong(a.date))}${a.start ? ', ' + esc(fmtTime(a.start)) + (a.end ? '–' + esc(fmtTime(a.end)) : '') : ''}${a.location ? ' · ' + esc(a.location) : ''}</div>${a.purpose ? `<p style="margin:8px 0">${esc(a.purpose)}</p>` : ''}
    <table style="border-collapse:collapse;width:100%;margin-top:10px">${agendaRows(a).map((r) => `<tr><td style="padding:6px 10px 6px 0;vertical-align:top;white-space:nowrap;color:#002147;font-weight:600;border-top:1px solid #e3e8ee">${esc(fmtTime(r.at))}</td><td style="padding:6px 0;border-top:1px solid #e3e8ee"><b>${esc(r.t)}</b>${r.who ? ` <span style="color:#555">· ${esc(r.who)}</span>` : ''}${r.note ? `<div style="color:#555;font-size:14px">${esc(r.note)}</div>` : ''}</td><td style="padding:6px 0 6px 10px;text-align:right;color:#777;border-top:1px solid #e3e8ee;white-space:nowrap">${+r.mins ? esc(r.mins) + ' min' : ''}</td></tr>`).join('')}</table></div>`;
}
const wordDoc = (title, html) => `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:8.5in 11in;margin:1in}</style></head><body>${html}</body></html>`;
const safeName = (s) => String(s).replace(/[^\w .-]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Apis';
function openAgenda(ev, kind = 'event', opts = {}) {
  const a = agendaFor(ev, kind);
  const md = modal({ title: 'Agenda', wide: true, body: `<div class="agenda"><div>
      <div class="grid2"><div class="field"><label for="ag-title">Title</label><input id="ag-title" value="${esc(a.title)}"></div><div class="field"><label for="ag-start">Starts</label><input id="ag-start" type="time" value="${esc(a.start || '')}"></div></div>
      <div class="field"><label for="ag-purpose">Purpose (one line, optional)</label><input id="ag-purpose" value="${esc(a.purpose)}"></div>
      <div class="spread"><span class="flabel">Items</span><span class="row"><span class="small muted">Start from:</span><button class="btn sm" data-tpl="council">Council meeting</button><button class="btn sm" data-tpl="event">AG event</button><button class="btn sm" data-tpl="blank">Blank</button></span></div>
      <div id="ag-items"></div><button class="btn sm" id="ag-add">Add an item</button>
    </div><div><span class="flabel">Preview</span><div class="card flat agprev" id="ag-prev"></div></div></div>`,
    foot: `<button class="btn primary" data-save>Save agenda</button><button class="btn" data-copy>Copy</button><button class="btn" data-doc>Word file</button>${opts.emailTo ? `<button class="btn" data-mail>${Graph.connected ? 'Email it' : 'Email draft'}</button>` : ''}<span style="flex:1"></span><button class="btn" data-x>Close</button>` });
  const draw = () => {
    let t = a.start || '09:00';
    $('#ag-items', md.el).innerHTML = a.items.map((it, i) => { const at = t; t = addMin(t, +it.mins || 0); return `<div class="agrow" data-i="${i}"><span class="agtime">${esc(fmtTime(at))}</span><input data-k="t" value="${esc(it.t)}" placeholder="Item" aria-label="Item"><input data-k="who" value="${esc(it.who)}" placeholder="Who" aria-label="Who"><input data-k="mins" type="number" min="0" step="5" value="${esc(it.mins)}" aria-label="Minutes" title="Minutes"><span class="agbtns"><button class="btn sm" data-mv="-1" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-mv="1" aria-label="Move down" ${i < a.items.length - 1 ? '' : 'disabled'}>↓</button><button class="btn sm danger" data-rm aria-label="Remove">×</button></span><input data-k="note" class="agnote" value="${esc(it.note)}" placeholder="Note (optional)" aria-label="Note"></div>`; }).join('');
    $('#ag-prev', md.el).innerHTML = agendaHTML(a);
    const total = a.items.reduce((s, i) => s + (+i.mins || 0), 0);
    const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3), slot = a.end && a.start ? mins(a.end) - mins(a.start) : 0;
    $('#ag-prev', md.el).insertAdjacentHTML('beforeend', `<p class="tiny ${slot && total > slot ? '' : 'muted'}" style="margin-top:10px${slot && total > slot ? ';color:var(--red)' : ''}">${total} minutes planned${slot ? ` of the ${slot}-minute ${slot && total > slot ? 'slot: trim something' : 'slot'}` : ''}</p>`);
  };
  draw();
  md.el.addEventListener('input', (e) => { const row = e.target.closest('.agrow'); if (row) { a.items[+row.dataset.i][e.target.dataset.k] = e.target.dataset.k === 'mins' ? +e.target.value || 0 : e.target.value; $('#ag-prev', md.el).innerHTML = agendaHTML(a); }
    if (e.target.id === 'ag-title') a.title = e.target.value; if (e.target.id === 'ag-purpose') a.purpose = e.target.value; if (e.target.id === 'ag-title' || e.target.id === 'ag-purpose') $('#ag-prev', md.el).innerHTML = agendaHTML(a); });
  md.el.addEventListener('change', (e) => { if (e.target.id === 'ag-start') { a.start = e.target.value; draw(); } if (e.target.dataset.k === 'mins') draw(); });
  md.el.addEventListener('click', (e) => {
    const row = e.target.closest('.agrow'); const i = row ? +row.dataset.i : -1;
    if (e.target.closest('[data-mv]')) { const j = i + +e.target.closest('[data-mv]').dataset.mv; [a.items[i], a.items[j]] = [a.items[j], a.items[i]]; draw(); }
    else if (e.target.closest('[data-rm]')) { a.items.splice(i, 1); draw(); }
    else if (e.target.closest('[data-tpl]')) { a.items = AGENDA_TEMPLATES[e.target.closest('[data-tpl]').dataset.tpl]().map(([t, mins, who]) => ({ t, mins, who, note: '' })); draw(); }
  });
  $('#ag-add', md.el).onclick = () => { a.items.push({ t: '', mins: 10, who: '', note: '' }); draw(); $$('.agrow input[data-k="t"]', md.el).at(-1).focus(); };
  const keep = () => { delete a.fresh; Store.save(); };
  $('[data-save]', md.el).onclick = () => { keep(); md.close(); toast('Agenda saved'); render(); };
  $('[data-copy]', md.el).onclick = () => { keep(); copyText(agendaText(a), agendaHTML(a)); };
  $('[data-doc]', md.el).onclick = () => { keep(); download(`Agenda - ${safeName(a.title)}.doc`, wordDoc('Agenda', agendaHTML(a)), 'application/msword'); };
  const mb = $('[data-mail]', md.el); if (mb) mb.onclick = async () => { keep(); const s = { subject: `Agenda: ${a.title}, ${fmtDate(a.date, { month: 'long', day: 'numeric' })}`, body: agendaText(a), html: agendaHTML(a) }; await Mail.send({ ...opts.emailTo(), ...s }); };
}

/* ---------- refreshment approval report ----------
   who: the roll. For council meetings it comes from Teneral's Roll; for other events, tick who came on the card's
   attendee list. Sent to the executive assistant with the agenda. */
function rollFor(ev, kind) {
  if (kind === 'council') {
    const r = SAC().roll[ev.date.slice(0, 7)]; if (!r) return null;
    return SAC().members.filter((m) => r.s[m.id] === 'P' || r.s[m.id] === 'V').map((m) => ({ name: m.name, org: m.school, how: r.s[m.id] === 'V' ? 'Virtual' : 'In person', sample: m.sample })).sort((a, b) => (a.how > b.how ? 1 : -1) || a.name.localeCompare(b.name));
  }
  const rep = AG()[ev.id]?.report;
  if (rep?.people) return rep.people;
  const c = CB().cards[ev.id];
  let ls = lines(c?.attendees || (ev.attendees || []).map((x) => x.name).join('\n'));
  if (ls.length === 1 && (ls[0].match(/,/g) || []).length > 1) ls = ls[0].split(','); // "A, B, C" on one line is a list of names
  return ls.map((l) => { const [name, ...rest] = l.replace(/^[-•*·]\s*/, '').split(','); return { name: name.trim(), org: rest.join(',').trim(), how: 'In person', came: true }; }).filter((p) => p.name && !/^about \d+/i.test(p.name));
}
function reportHTML(ev, a, rep, people, sign = false) { // sign: the Word file carries the name; an email gets it from Outlook
  const inP = people.filter((p) => p.how !== 'Virtual'), virt = people.filter((p) => p.how === 'Virtual');
  const row = (k, v) => v ? `<tr><td style="padding:4px 14px 4px 0;color:#555;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:4px 0">${v}</td></tr>` : '';
  return `<div style="font:15px/1.45 -apple-system,'Segoe UI',Arial,sans-serif;color:#222;max-width:760px">
  <div style="background:#002147;color:#fff;padding:12px 16px;border-bottom:4px solid #e9d8a6;font-weight:600;font-size:17px">Refreshment approval request</div>
  <p>Hi ${esc(firstName(rep.eaName) || 'there')},</p><p>${esc(rep.ask)}</p>
  <table style="border-collapse:collapse;margin:6px 0 14px">${row('Event', `<b>${esc(a?.title || ev.subject)}</b>`)}${row('When', esc(fmtLong(ev.date)) + (ev.start ? ', ' + esc(fmtTime(ev.start)) + (ev.end ? '–' + esc(fmtTime(ev.end)) : '') : ''))}${row('Where', esc(ev.location || ''))}${row('Business purpose', esc(rep.purpose))}${row('Attendance', `${inP.length} in person${virt.length ? `, ${virt.length} virtual` : ''}${rep.staff ? `, plus staff: ${esc(rep.staff)}` : ''}`)}
  ${row('Refreshments', esc(rep.what))}${row('Vendor', esc(rep.vendor))}${row('Amount', rep.amount ? '$' + esc((+rep.amount).toFixed(2)) : '')}${row('Purchase date', rep.bought ? esc(fmtLong(rep.bought)) : '')}${row('Cardholder', esc(rep.holder))}</table>
  <div style="font-weight:600;color:#002147;margin-top:10px">Agenda</div>${a && !a.fresh ? agendaHTML(a).replace(/<div style="font:600 20px[^>]*>.*?<\/div><div style="color:#555">.*?<\/div>/s, '') : '<p style="color:#777">No agenda was saved for this event.</p>'}
  <div style="font-weight:600;color:#002147;margin-top:14px">Roll (${people.length})</div>
  <table style="border-collapse:collapse;width:100%;margin-top:4px"><tr><th style="text-align:left;padding:5px 8px;background:#002147;color:#fff;font-size:13px">Name</th><th style="text-align:left;padding:5px 8px;background:#002147;color:#fff;font-size:13px">School or organization</th><th style="text-align:left;padding:5px 8px;background:#002147;color:#fff;font-size:13px">Attended</th></tr>
  ${people.map((p, i) => `<tr style="background:${i % 2 ? '#ebf4f8' : '#fff'}"><td style="padding:5px 8px">${esc(p.name)}</td><td style="padding:5px 8px">${esc(p.org || '')}</td><td style="padding:5px 8px">${esc(p.how)}</td></tr>`).join('')}</table>
  <p style="margin-top:14px">Thank you,${sign ? `<br>${esc(Aide.signature).replace(/\n/g, '<br>')}` : ''}</p></div>`;
}
function reportText(ev, a, rep, people) {
  const inP = people.filter((p) => p.how !== 'Virtual').length, virt = people.length - inP;
  return [`Hi ${firstName(rep.eaName) || 'there'},`, '', rep.ask, '', `Event: ${a?.title || ev.subject}`, `When: ${fmtLong(ev.date)}${ev.start ? ', ' + fmtTime(ev.start) : ''}`, ev.location ? `Where: ${ev.location}` : null, `Business purpose: ${rep.purpose}`, `Attendance: ${inP} in person${virt ? `, ${virt} virtual` : ''}`, `Refreshments: ${rep.what}`, rep.vendor ? `Vendor: ${rep.vendor}` : null, rep.amount ? `Amount: $${(+rep.amount).toFixed(2)}` : null, `Cardholder: ${rep.holder}`, '', a && !a.fresh ? agendaText(a) : 'No agenda was saved.', '', `Roll (${people.length})`, ...people.map((p) => `- ${p.name}${p.org ? ', ' + p.org : ''} (${p.how})`), '', 'Thank you,'].filter((x) => x !== false && x != null && !(typeof x === 'string' && /: (\$NaN)?$/.test(x))).join('\n');
}
function openReport(ev, kind = 'event') {
  const s = DB().settings, a = AG()[ev.id], store = (AG()[ev.id] = AG()[ev.id] || { title: ev.subject, date: ev.date, start: ev.start, end: ev.end, location: ev.location || '', purpose: '', items: [], fresh: true, sample: !!ev.sample });
  let people = rollFor(ev, kind);
  if (kind === 'council' && !people) return modal({ title: 'Take roll first', body: `<p>The refreshment report lists who attended, and there’s no roll for ${esc(fmtDate(ev.date, { month: 'long', day: 'numeric' }))} yet.</p>`, foot: `<button class="btn primary" data-go>Take roll</button>` }).el.querySelector('[data-go]').onclick = () => { $('.scrim')?.remove(); UI.rollMonth = ev.date.slice(0, 7); UI.rollYear = schoolYearStart(ev.date); go('teneral-roll'); };
  const r = store.report = Object.assign({ eaName: s.eaName, eaEmail: s.eaEmail, holder: s.cardHolder || Aide.name, what: kind === 'council' ? 'Snacks and drinks for the meeting' : 'Refreshments', vendor: '', amount: '', bought: ev.date, staff: '', ask: 'Could you please approve using the purchase card for refreshments at the event below? The roll and agenda are included.', purpose: kind === 'council' ? `Refreshments for the ${COUNCIL} monthly meeting with the Attorney General’s office.` : `Refreshments for ${ev.subject}.` }, store.report || {});
  const f = (id, l, v, t = 'text', h = '') => `<div class="field"><label for="rp-${id}">${l}</label><input id="rp-${id}" type="${t}" value="${esc(v ?? '')}">${h ? `<div class="hint">${h}</div>` : ''}</div>`;
  const md = modal({ title: 'Refreshment approval report', wide: true, body: `<div class="grid2"><div>
      <div class="grid2">${f('eaName', 'Executive assistant', r.eaName)}${f('eaEmail', 'Their email', r.eaEmail, 'email', 'Saved for next time.')}</div>
      <div class="field"><label for="rp-ask">Your request</label><textarea id="rp-ask" style="min-height:60px">${esc(r.ask)}</textarea></div>
      ${f('purpose', 'Business purpose', r.purpose)}
      <div class="grid2">${f('what', 'What was bought', r.what)}${f('vendor', 'Vendor', r.vendor)}</div>
      <div class="grid3">${f('amount', 'Amount ($)', r.amount, 'number')}${f('bought', 'Purchase date', r.bought, 'date')}${f('holder', 'Cardholder', r.holder)}</div>
      ${f('staff', 'Staff who attended (optional)', r.staff)}
      <div class="row"><span class="flabel" style="margin:0">Agenda</span>${a && !a.fresh ? '<span class="pill ok">Included</span>' : '<span class="pill muted">None saved</span>'}<button class="btn sm" id="rp-ag">${a && !a.fresh ? 'Edit agenda' : 'Build the agenda'}</button></div>
    </div><div>
      <span class="flabel">Roll (${people.length})${kind === 'council' ? ' · from Teneral’s Roll' : ''}</span>
      ${kind === 'council' ? `<div class="rollmini">${people.map((p) => `<div>${esc(p.name)}${S(p)} <span class="tiny muted">${esc(p.org)} · ${esc(p.how)}</span></div>`).join('') || '<p class="small muted">No one marked present.</p>'}</div>`
        : `<div class="rollmini" id="rp-people">${people.map((p, i) => `<label class="check"><input type="checkbox" data-came="${i}" ${p.came !== false ? 'checked' : ''}> <span>${esc(p.name)}${p.org ? ` <span class="tiny muted">${esc(p.org)}</span>` : ''}</span></label>`).join('') || '<p class="small muted">No attendees on the card.</p>'}</div><div class="field"><label for="rp-more">Add people who came (one per line, “Name, organization”)</label><textarea id="rp-more" style="min-height:70px"></textarea></div>`}
    </div></div>`,
    foot: `<button class="btn primary" data-send>${Graph.connected ? 'Send to the executive assistant' : 'Copy and open draft'}</button><button class="btn" data-preview>Preview</button><button class="btn" data-doc>Word file</button>${r.sentAt ? `<span class="pill ok">Sent ${esc(fmtDate(r.sentAt))}</span>` : ''}<span style="flex:1"></span><button class="btn" data-x>Close</button>` });
  const collect = () => {
    for (const k of ['eaName', 'eaEmail', 'ask', 'purpose', 'what', 'vendor', 'amount', 'bought', 'holder', 'staff']) r[k] = $('#rp-' + k, md.el).value.trim();
    s.eaName = r.eaName; s.eaEmail = r.eaEmail;
    if (kind !== 'council') { $$('[data-came]', md.el).forEach((c) => { people[+c.dataset.came].came = c.checked; }); const more = lines($('#rp-more', md.el).value).map((l) => { const [n, ...o] = l.split(','); return { name: n.trim(), org: o.join(',').trim(), how: 'In person', came: true }; }); if (more.length) { people = people.concat(more); $('#rp-more', md.el).value = ''; } r.people = people; }
    delete store.fresh; if (!store.items.length) store.fresh = true; Store.save();
    return kind === 'council' ? people : people.filter((p) => p.came !== false);
  };
  $('#rp-ag', md.el).onclick = () => { collect(); md.close(); openAgenda(ev, kind === 'council' ? 'council' : 'event'); };
  $('[data-preview]', md.el).onclick = () => { const ppl = collect(); modal({ title: 'Preview', wide: true, body: dmail(Aide.label, r.eaEmail || '(add their email)', `Refreshment approval: ${a?.title || ev.subject}, ${fmtDate(ev.date, { month: 'long', day: 'numeric' })}`, reportHTML(ev, AG()[ev.id], r, ppl)) }); };
  $('[data-doc]', md.el).onclick = () => { const ppl = collect(); download(`Refreshment approval - ${safeName(ev.subject)}.doc`, wordDoc('Refreshment approval', reportHTML(ev, AG()[ev.id], r, ppl, true)), 'application/msword'); };
  $('[data-send]', md.el).onclick = async () => {
    const ppl = collect();
    if (!/@/.test(r.eaEmail)) return toast('Add the executive assistant’s email');
    const subject = `Refreshment approval: ${a?.title || ev.subject}, ${fmtDate(ev.date, { month: 'long', day: 'numeric' })}`;
    const html = reportHTML(ev, AG()[ev.id], r, ppl), text = reportText(ev, AG()[ev.id], r, ppl);
    if (Graph.connected) await Mail.send({ to: [r.eaEmail], subject, html, body: text });
    else { await copyText(text, html); window.open(Mail.composeUrl({ to: [r.eaEmail], subject, body: '' }), '_blank', 'noopener'); toast('The report is copied. Paste it into the draft that opened.'); }
    r.sentAt = today(); Store.save(); md.close(); render();
  };
}
