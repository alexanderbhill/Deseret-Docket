/* Teneral: the Student Advisory Council hub. (A teneral bee is a newly emerged adult, fresh out of its cell.)
   Only the coordinator uses this page. */
'use strict';
const SAC = () => DB().sac;
const memberBy = (q) => { q = String(q || '').toLowerCase(); return SAC().members.find((m) => m.email.toLowerCase() === q || m.parentEmail?.toLowerCase() === q); };
const activeMembers = () => SAC().members.filter((m) => m.status !== 'inactive');

/* ---------- reading emails: legacy project proposals ---------- */
const PROJECT_RX = /legacy\s*project/i;
function membersIn(msg) { // the sender plus any member named or emailed in the message or attachment
  const text = `${msg.subject}\n${msg.body}\n${msg.attachment?.text || ''}`.toLowerCase();
  const found = new Set();
  const s = memberBy(msg.from); if (s) found.add(s.id);
  for (const m of SAC().members) if (text.includes(m.email.toLowerCase()) || text.includes(m.name.toLowerCase())) found.add(m.id);
  return [...found];
}
async function scanInbox() {
  const since = addDays(today(), -60);
  const msgs = await Graph.mail('"legacy project" OR "permission form" OR "permission slip"', since);
  const seen = new Set(SAC().seenMail);
  let pr = 0, slips = 0;
  for (const m of msgs) {
    if (seen.has(m.id)) continue;
    const fromM = SAC().members.find((x) => x.email.toLowerCase() === m.from.toLowerCase() || (x.parentEmail || '').toLowerCase() === m.from.toLowerCase());
    if (fromM && m.attachment && /permission|slip|consent|waiver|release/i.test(`${m.attachment.name} ${m.subject}`)) { // a signed form emailed in
      if (!fromM.slip) { fromM.slip = { name: m.attachment.name, date: m.date, method: 'email' }; slips++; }
      seen.add(m.id); continue;
    }
    const isProject = PROJECT_RX.test(m.subject) || (m.attachment && /legacy|proposal/i.test(m.attachment.name)) || PROJECT_RX.test(m.body);
    if (!isProject) continue;
    SAC().projects.unshift({ id: 'p-' + uid(), mailId: m.id, members: membersIn(m), fromName: m.fromName, from: m.from, subject: m.subject, text: (m.attachment?.text || m.body).trim(), emailBody: m.body, attachment: m.attachment?.name || '', received: m.date, status: 'new', comments: '', sample: !!m.sample });
    pr++; seen.add(m.id);
  }
  SAC().seenMail = [...seen];
  Store.save();
  return { pr, slips };
}
async function sacMeetings(from, to) {
  const evs = await Graph.events('mine', from, to);
  return evs.filter((e) => /student advisory council/i.test(e.subject) || (e.categories || []).includes('Student Advisory Council'));
}

/* ---------- suggested feedback on legacy projects ----------
   Today: a rubric plus your comments on past proposals (the closest match is quoted so your voice carries over). No grades.
   Later: the same inputs go to a language model through the backend (prompt below, "Copy prompt for Claude"). */
const RUBRIC = [
  { k: 'Problem', rx: /(problem|issue|need|because|struggl|lost|risk|almost|affect|danger|rising|increase)/i, good: 'You clearly explain the problem and why it matters', fix: 'Start with the problem: who is affected, and how do you know it’s a real need in your community?' },
  { k: 'Audience', rx: /(seniors|students|teens|parents|classes|community|junior high|middle school|elementary|families|drivers|residents|peers)/i, good: 'you know exactly who you’re trying to reach', fix: 'Name your audience specifically (which school, which group, roughly how many people).' },
  { k: 'Partner', rx: /(partner|counselor|division|police|sheriff|center|shelter|office|club|city|principal|teacher|library|nonprofit|church|organization|ag's|attorney general)/i, good: 'you’ve identified partners who make this credible', fix: 'Find a partner (a counselor, a city office, a nonprofit, or a division of the AG’s office) who can open doors and make the content trustworthy.' },
  { k: 'Measure', rx: /(\d{2,}|survey|goal|measure|track|feedback|reach|at least|before and after|pre\/post)/i, good: 'you have a measurable goal', fix: 'Add a number goal and a way to measure it, like a before-and-after survey or a count of people reached.' },
  { k: 'Timeline', rx: /(jan|feb|mar|apr|may\b|june|august|sept|oct|nov|dec|week|month|timeline|by (spring|summer|winter))/i, good: 'your timeline is realistic', fix: 'Sketch a month-by-month timeline that finishes before the end-of-year council meeting.' },
  { k: 'AG connection', rx: /(attorney general|\bag\b|consumer protection|scam|fraud|fentanyl|drug|cyber|online safety|trafficking|victim|law|rights|privacy|bully)/i, good: 'it connects well to the work of the Attorney General’s office', fix: 'Tie the project to the AG office’s work (consumer protection, online safety, drug prevention, victims’ rights, or civic education) so the office can help.' },
  { k: 'Lasting', rx: /(continue|after (i|we) graduate|hand off|ongoing|sustain|next year|every year|template|toolkit|guide)/i, good: 'you’ve thought about how it keeps going', fix: 'Think about what lasts after you’re done: a handout, a toolkit, or a club that takes it over.' },
];
const words = (t) => new Set(String(t).toLowerCase().match(/[a-z]{4,}/g) || []);
function similar(a, b) { const A = words(a), B = words(b); let n = 0; A.forEach((w) => B.has(w) && n++); return n / Math.max(1, Math.min(A.size, B.size)); }
function suggestFeedback(p) {
  const text = p.text || '';
  const hits = RUBRIC.filter((r) => r.rx.test(text)), miss = RUBRIC.filter((r) => !r.rx.test(text));
  const short = text.split(/\s+/).length < 60;
  const score = hits.length - (short ? 2 : 0);
  const names = p.members.map((id) => SAC().members.find((m) => m.id === id)?.name.split(' ')[0]).filter(Boolean);
  const hello = names.length ? `Hi ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]},` : 'Hi,';
  const best = SAC().graded.map((g) => [g, similar(text, g.text)]).sort((a, b) => b[1] - a[1])[0];
  const lines = [hello, '', 'Thank you for sending in your legacy project proposal.'];
  if (hits.length) lines.push(`What's working: ${hits.slice(0, 3).map((h, i) => i ? h.good : h.good.charAt(0).toUpperCase() + h.good.slice(1)).join(', ')}.`);
  if (short) lines.push('Right now the proposal is quite short, so I can’t yet tell how it will work. Please add more detail so we can help you succeed.');
  if (miss.length) { lines.push('', 'To make it stronger:'); miss.slice(0, 4).forEach((m) => lines.push(`• ${m.fix}`)); }
  lines.push('', score >= 6 ? 'This is ready to go. Send me your first milestone date and let me know how the office can help.' : 'Please send a revised version within two weeks. I’m happy to talk it through before or after our next meeting.');
  return { text: lines.join('\n'), hits: hits.map((h) => h.k), miss: miss.map((m) => m.k), similar: best && best[1] > 0.15 ? best[0] : null };
}
function claudePrompt(p) {
  const ex = SAC().graded.map((g) => `Proposal: ${g.text}\nMy comments: ${g.comments}`).join('\n\n');
  return `You help me give feedback on high school students' legacy project proposals for the Utah Attorney General's Student Advisory Council. Match the tone, length and standards of my past comments.\n\nMy comments on past proposals:\n\n${ex || '(none yet)'}\n\nNew proposal from ${projectNames(p)}:\n${p.text}\n\nWrite a short email to the student(s): what's working, 2–4 specific improvements, and a next step. Don't grade it. Leave off the signature.`;
}
const projectNames = (p) => p.members.map((id) => SAC().members.find((m) => m.id === id)?.name).filter(Boolean).join(' and ') || p.fromName || p.from;

/* ---------- emails ---------- */
const COUNCIL = 'Student Advisory Council';
function meetingEmail(ev, kind) {
  const when = `${fmtLong(ev.date)}, ${fmtTime(ev.start)}–${fmtTime(ev.end)}`;
  const subject = kind === 'day' ? `Today: ${COUNCIL} meeting at ${fmtTime(ev.start)}` : `${COUNCIL} meeting next week: ${fmtDate(ev.date, { weekday: 'long', month: 'long', day: 'numeric' })}`;
  const ag = hasAgenda(ev.id) ? AG()[ev.id] : null;
  const body = `Hi everyone,\n\n${kind === 'day' ? 'A reminder that our council meeting is today.' : 'Our next council meeting is one week from today.'}\n\nWhen: ${when}\nWhere: ${ev.location}\n${ev.joinUrl ? `Joining virtually: ${ev.joinUrl}\n` : ''}${ag ? `\nAgenda\n${agendaRows(ag).map((r) => `${fmtTime(r.at)}  ${r.t}${r.who ? ' (' + r.who + ')' : ''}`).join('\n')}\n` : ev.body ? `\n${ev.body}\n` : ''}\nPlease arrive 10 minutes early and bring your legacy project notes. If you're joining virtually or can't make it, reply and let me know before the meeting.\n\nSee you there,`;
  return { subject, body };
}
const permissionUrl = (m) => { const u = publicUrl('permission.html'); if (m) { u.searchParams.set('child', m.name.replace(/ \(sample\)/, '')); if (m.parentName) u.searchParams.set('parent', m.parentName); if (m.parentEmail) u.searchParams.set('email', m.parentEmail); } return u.href; };

/* ---------- roll (attendance by month) ---------- */
const ROLL = { P: ['Present', 'ok'], V: ['Virtual', ''], A: ['Absent', 'warn'] };
const yearMonths = (start) => { const d = parseYmd(start); return Array.from({ length: 9 }, (_, k) => ymd(new Date(d.getFullYear(), d.getMonth() + k, 1)).slice(0, 7)); };
const monthLabel = (ym, o = { month: 'short' }) => parseYmd(ym + '-01').toLocaleDateString('en-US', o);
function rollStats(m, months) {
  let held = 0, came = 0;
  for (const ym of months) { const r = SAC().roll[ym]; const v = r?.s?.[m.id]; if (!r || !v) continue; held++; if (v === 'P' || v === 'V') came++; }
  return { held, came, pct: held ? Math.round(came / held * 100) : null };
}

/* ---------- page ---------- */
PAGES.teneral = {
  title: 'Teneral',
  render(el) {
    const sac = SAC();
    const newPr = sac.projects.filter((p) => p.status !== 'sent').length;
    const pend = sac.applications.filter((a) => a.status === 'pending').length;
    const noSlip = activeMembers().filter((m) => !m.slip).length;
    const st = subtabs('teneral', [['overview', 'Overview'], ['roster', 'Roster', activeMembers().length], ['roll', 'Roll'], ['slips', 'Permission slips', noSlip || '', noSlip > 0], ['applications', 'Applications', pend, pend > 0], ['projects', 'Legacy projects', newPr, newPr > 0], ['meetings', 'Meetings & reminders'], ['outreach', 'School outreach']], 'overview');
    el.innerHTML = phead('teneral', markTile('teneral'), 'Teneral', `The Student Advisory Council: who’s on it, who’s coming, and what each member still owes you.`, `<button class="btn primary" id="t-scan">Check Outlook</button>`) + (activeMembers().length ? '' : `<div class="demo-banner">No council members yet. Approve applications or import your roster${DB().sampleMode ? '' : ', or switch <b>Sample data</b> on (top right) to try every feature with a sample council'}.</div>`) + st.html + `<div id="t-body"></div>`;
    $('#t-scan', el).onclick = async () => { const r = await scanInbox(); toast(`Found ${plural(r.pr, 'new legacy project')} and ${plural(r.slips, 'emailed permission form')}${Graph.connected ? '' : ' (sample inbox)'}`); render(); };
    TEN[st.cur]($('#t-body', el));
  },
};
const TEN = {};

TEN.overview = async (el) => {
  const sac = SAC(), mem = activeMembers();
  const noSlip = mem.filter((m) => !m.slip).length;
  const submitted = new Set(sac.projects.flatMap((p) => p.members));
  const meets = await sacMeetings(today(), addDays(today(), 90));
  const next = meets[0];
  const months = yearMonths(schoolYearStart(today()));
  const lastHeld = months.filter((ym) => ym + '-01' <= today()).reverse().find((ym) => sac.roll[ym]);
  const missingRoll = mem.length ? months.filter((ym) => { const d = thirdWednesday(+ym.slice(0, 4), +ym.slice(5) - 1); return d < today() && !sac.roll[ym]; }) : [];
  const rates = mem.map((m) => rollStats(m, months).pct).filter((x) => x != null);
  const cands = mem.filter((m) => m.leader), chair = mem.find((m) => m.role === 'Chair'), vice = mem.find((m) => m.role === 'Vice Chair');
  const avg = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
  const by = {}; for (const m of mem) { const c = countyOf(m); (by[c] = by[c] || []).push(m); }
  const none = by[''] || []; delete by[''];
  const here = Object.keys(by).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b));
  const pend = sac.applications.filter((a) => a.status === 'pending').length, toRead = sac.projects.filter((p) => p.status !== 'sent').length, late = mem.length - submitted.size;
  const todo = [
    ...(missingRoll.length ? [['check', `Roll not taken for ${joinNames(missingRoll.map((ym) => monthLabel(ym, { month: 'long' })))}`, 'roll', 'Take roll']] : []),
    ...(pend ? [['inbox', `${plural(pend, 'application')} waiting for a decision`, 'applications', 'Review']] : []),
    ...(toRead ? [['star', `${plural(toRead, 'legacy project')} to give feedback on`, 'projects', 'Read']] : []),
    ...(noSlip ? [['sign', `${plural(noSlip, 'member')} without a signed permission slip`, 'slips', 'Ask parents']] : []),
    ...(late > 0 && mem.length ? [['mail', `${plural(late, 'member')} ${late === 1 ? 'hasn’t' : 'haven’t'} sent a legacy project`, 'projects', 'Remind']] : []),
    ...(none.length ? [['pin', `${plural(none.length, 'member')} with no county yet`, 'roster', 'Set it']] : []),
  ];
  const tile = (ic, n, l, warn) => `<div class="stat ${warn ? 'warn' : ''}">${ui(ic)}<div><b>${n}</b><span>${l}</span></div></div>`;
  el.innerHTML = `<div class="statrow">${tile('users', mem.length, mem.length === 1 ? 'council member' : 'council members')}${tile('map', `${here.length}<small> of 29</small>`, 'counties represented')}${tile('sign', noSlip, 'missing a permission slip', noSlip)}${tile('star', `${submitted.size}<small> of ${mem.length}</small>`, 'legacy projects in')}${tile('chart', avg == null ? '—' : avg + '%', 'average attendance this year')}</div>
  <div class="ovgrid"><div class="card ctycard"><h2>Where our members are from</h2><p class="desc">${mem.length ? `<b>${plural(mem.length, 'student')}</b> from <b>${here.length} of Utah’s 29 counties</b>. Point to a county, or pick one, to see who’s from there.` : 'Counties fill in as members join.'}</p>${countyMap(by, here)}</div>
    <div class="ovside"><div class="card"><h2>Next meeting</h2>${next ? `<p class="nextd">${esc(fmtLong(next.date))}</p><p style="margin:0">${esc(fmtTime(next.start))}–${esc(fmtTime(next.end))} · ${esc(next.location)}${S(next)}</p>${next.body ? `<p class="small muted">${esc(next.body)}</p>` : ''}
     <ul class="todo"><li>${ui('clock')}<span>${(() => { const n = daysUntil(next.date); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days away`; })()}</span></li><li>${ui('bell')}<span>Reminder a week before</span>${reminderState(next, 'week')}</li><li>${ui('bell')}<span>Reminder that day</span>${reminderState(next, 'day')}</li></ul><div class="row"><button class="btn primary" data-sub="teneral:meetings">Reminders</button><button class="btn" data-agn="1">${hasAgenda(next.id) ? `${ui('check')}Agenda` : 'Build the agenda'}</button><button class="btn" data-sub="teneral:roll">Take roll</button></div>` : '<p class="muted">No council meeting on your calendar in the next 90 days. Meetings are found by “Student Advisory Council” in the title.</p>'}</div>
    <div class="card"><h2>Needs you</h2>${todo.length ? `<ul class="todo">${todo.map(([ic, t, k, go]) => `<li>${ui(ic)}<span>${esc(t)}</span><button class="btn sm" data-sub="teneral:${k}">${go}</button></li>`).join('')}</ul>` : '<p class="muted">Nothing right now.</p>'}${lastHeld ? `<p class="small muted" style="margin-bottom:0">Last roll: ${esc(monthLabel(lastHeld, { month: 'long' }))}.</p>` : ''}</div></div></div>
  <div class="card"><h2>Chair and Vice Chair</h2><p class="desc">${cands.length} members asked to be considered. Their answers are in each profile.</p>
    <div class="grid2"><div class="field"><label for="ld-c">Chair</label><select id="ld-c"><option value="">Not chosen</option>${cands.map((m) => `<option value="${m.id}" ${chair?.id === m.id ? 'selected' : ''}>${esc(m.name)} · ${esc(m.school)}</option>`).join('')}</select></div>
    <div class="field"><label for="ld-v">Vice Chair</label><select id="ld-v"><option value="">Not chosen</option>${cands.map((m) => `<option value="${m.id}" ${vice?.id === m.id ? 'selected' : ''}>${esc(m.name)} · ${esc(m.school)}</option>`).join('')}</select></div></div>
    ${cands.length ? `<details><summary class="small"><b>Compare candidates’ leadership answers</b></summary>${cands.map((m) => `<div class="item"><div class="body"><b>${esc(m.name)}</b> <span class="small muted">${esc(m.school)} · ${esc(m.grade)}</span><div class="small" style="white-space:pre-wrap">${esc(m.answers?.leaderWhy || 'No answer on file.')}</div></div></div>`).join('')}</details>` : ''}</div>`;
  const pick = (role, id) => { for (const m of SAC().members) if (m.role === role) m.role = ''; const m = SAC().members.find((x) => x.id === id); if (m) m.role = role; Store.save(); render(); };
  wireCountyMap(el, by);
  const agn = $('[data-agn]', el); if (agn) agn.onclick = () => openAgenda(next, 'council', { emailTo: () => ({ bcc: activeMembers().map((m) => m.email) }) });
  $('#ld-c', el).onchange = (e) => pick('Chair', e.target.value); $('#ld-v', el).onchange = (e) => pick('Vice Chair', e.target.value);
};
/* The county map: darker means more members. Each county is a button, so it works by mouse, touch and keyboard. */
function countyMap(by, here) {
  const max = Math.max(1, ...here.map((c) => by[c].length)), step = (n) => (!n ? 0 : max < 3 ? (n === max ? 3 : 2) : Math.max(1, Math.ceil((n / max) * 4)));
  return `<div class="cty"><svg viewBox="${COUNTY_BOX}" role="group" aria-label="Map of Utah’s counties">${COUNTIES.map(([c, d]) => { const n = (by[c] || []).length; return `<path d="${d}" class="c${step(n)}" data-cty="${esc(c)}" tabindex="${n ? 0 : -1}" role="button" aria-label="${esc(c)} County: ${n ? plural(n, 'member') : 'no members yet'}"/>`; }).join('')}<path class="hl"/>${COUNTIES.filter(([c]) => by[c]).map(([c, , x, y]) => `<text x="${x}" y="${y}" class="t${step(by[c].length)}">${by[c].length}</text>`).join('')}</svg>
    <div class="ctyside"><div id="ctyWho" class="ctywho" aria-live="polite"></div><ul class="ctylist">${here.map((c) => `<li><button type="button" data-cty="${esc(c)}"><i class="c${step(by[c].length)}"></i><span>${esc(c)}</span><b>${by[c].length}</b></button></li>`).join('')}</ul></div></div>`;
}
function wireCountyMap(el, by) {
  const box = $('#ctyWho', el); if (!box) return;
  let held = '';
  const show = (c) => {
    $$('[data-cty]', el).forEach((x) => x.classList.toggle('on', x.dataset.cty === c));
    $('.cty .hl', el).setAttribute('d', (COUNTIES.find((x) => x[0] === c) || [])[1] || '');
    const l = by[c] || [];
    box.innerHTML = c ? `<h3>${esc(c)} County</h3>${l.length ? l.map((m) => `<button type="button" class="linkbtn" data-prof="${m.id}">${esc(m.name)}</button><div class="tiny muted">${esc(m.school)}${m.grade ? `, ${esc(m.grade)}` : ''}${S(m)}</div>`).join('') : '<p class="small muted">No members yet.</p>'}` : '';
    $$('[data-prof]', box).forEach((b) => b.onclick = () => profile(b.dataset.prof));
  };
  $$('[data-cty]', el).forEach((x) => {
    x.onmouseenter = () => show(x.dataset.cty);
    x.onclick = () => { held = x.dataset.cty; show(held); };
    x.onfocus = () => show(x.dataset.cty);
    x.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); x.onclick(); } };
  });
  $('.cty svg', el).onmouseleave = () => { if (held) show(held); };
}
function reminderState(ev, kind) {
  const sent = SAC().sentReminders[ev.id + ':' + kind];
  if (sent) return `<span class="pill ok">sent ${esc(fmtDate(sent))}</span>`;
  const due = kind === 'week' ? addDays(ev.date, -7) : ev.date;
  return due < today() ? `<span class="pill warn">missed (${esc(fmtDate(due))})</span>` : `<span class="pill gold">due ${esc(fmtDate(due))}</span>`;
}
const photoPill = (m) => !m.slip ? '<span class="pill muted">unknown</span>' : m.slip.photo === 'no' ? '<span class="pill warn">No photos</span>' : m.slip.photo === 'yes' ? '<span class="pill ok">OK</span>' : '<span class="pill muted">not marked</span>';

/* Roster columns: heading, and what to sort by (blank values always go last). Click a heading to sort, again to reverse. */
const ROSTER_COLS = [['name', 'Name', (m) => m.name], ['school', 'School', (m) => m.school], ['county', 'County', (m) => countyOf(m)], ['grade', 'Grade', (m) => m.grade], ['attend', 'Attends', (m) => m.attend ? (m.attend === 'Virtually' ? 'Virtually' : 'In person') : ''],
  ['slip', 'Permission slip', (m) => m.slip ? `0${m.slip.date || ''}` : '1'], ['photos', 'Photos', (m) => !m.slip ? '3' : { yes: '0', no: '1' }[m.slip.photo] || '2'], ['project', 'Legacy project', (m, x) => x.done.has(m.id) ? 0 : 1], ['att', 'Attendance', (m, x) => rollStats(m, x.months).pct]];
function rosterSort(list, x) {
  const { col, dir } = UI.rs || { col: 'name', dir: 1 }, get = (ROSTER_COLS.find((c) => c[0] === col) || ROSTER_COLS[0])[2], none = (v) => v == null || v === '';
  return list.map((m) => [m, get(m, x)]).sort(([a, p], [b, q]) => none(p) - none(q) || (none(p) ? 0 : dir * (typeof p === 'number' ? p - q : String(p).localeCompare(String(q), undefined, { numeric: true, sensitivity: 'base' }))) || a.name.localeCompare(b.name)).map(([m]) => m);
}
TEN.roster = (el) => {
  const q = (UI.rq || '').toLowerCase();
  const list = SAC().members.filter((m) => !q || `${m.name} ${m.school} ${m.email} ${m.district} ${countyOf(m)} county`.toLowerCase().includes(q));
  const done = new Set(SAC().projects.flatMap((p) => p.members));
  const months = yearMonths(schoolYearStart(today())), so = UI.rs || { col: 'name', dir: 1 };
  el.innerHTML = `<div class="filters"><div class="field grow" style="flex:1"><label for="rq">Search</label><input id="rq" type="search" value="${esc(UI.rq || '')}" placeholder="Name, school, district or county"></div>
    <button class="btn" id="r-add">Add member</button><label class="btn">Import CSV<input type="file" id="r-csv" accept=".csv" hidden></label><button class="btn" id="r-exp">Export CSV</button></div>
    ${list.length ? `<div class="tablewrap"><table class="t"><thead><tr>${ROSTER_COLS.map(([k, l]) => `<th class="${k === 'att' ? 'r ' : ''}${so.col === k ? 'sorted' : ''}" aria-sort="${so.col === k ? (so.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sort" data-rsort="${k}" title="Sort">${l}${so.col === k ? (so.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('')}<th></th></tr></thead><tbody>
    ${rosterSort(list, { done, months }).map((m) => { const r = rollStats(m, months); return `<tr class="${m.status === 'inactive' ? 'off' : ''}"><td><b>${esc(m.name)}</b>${S(m)}${m.role ? ` <span class="pill solid">${esc(m.role)}</span>` : ''}<div class="tiny muted">${esc(m.email)}</div></td><td>${esc(m.school)}<div class="tiny muted">${esc(m.district || '')}</div></td><td>${esc(countyOf(m)) || '<span class="muted">Not set</span>'}</td><td>${esc(m.grade)}</td><td>${m.attend === 'Virtually' ? 'Virtually' : m.attend ? 'In person' : '—'}</td>
      <td>${m.slip ? `<span class="pill ok">${m.slip.method === 'digital' ? 'Signed online' : 'On file'}</span> <span class="tiny muted">${esc(fmtDate(m.slip.date))}</span>` : '<span class="pill warn">Missing</span>'}</td>
      <td>${photoPill(m)}</td>
      <td>${done.has(m.id) ? '<span class="pill ok">Sent in</span>' : '<span class="pill muted">Not yet</span>'}</td>
      <td class="r">${r.pct == null ? '<span class="muted">—</span>' : `<b class="${r.pct < 70 ? 'bad' : ''}">${r.pct}%</b><div class="tiny muted">${r.came} of ${r.held}</div>`}</td>
      <td><button class="btn sm" data-prof="${m.id}">Profile</button></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">No members match.</div>'}`;
  const rq = $('#rq', el); rq.oninput = () => { UI.rq = rq.value; TEN.roster(el); $('#rq', el).focus(); $('#rq', el).setSelectionRange(rq.value.length, rq.value.length); };
  $$('[data-rsort]', el).forEach((b) => b.onclick = () => { const c = b.dataset.rsort; UI.rs = so.col === c ? { col: c, dir: -so.dir } : { col: c, dir: 1 }; TEN.roster(el); $(`[data-rsort="${c}"]`, el).focus(); });
  $$('[data-prof]', el).forEach((b) => b.onclick = () => profile(b.dataset.prof));
  $('#r-add', el).onclick = () => profile(null);
  $('#r-exp', el).onclick = () => download('student-advisory-council-roster.csv', toCSV(SAC().members.map((m) => ({ ...m, county: countyOf(m), slip: m.slip ? 'yes' : 'no', photos: m.slip?.photo || '', attendance: rollStats(m, months).pct ?? '' })), ['name', 'email', 'phone', 'school', 'city', 'county', 'district', 'grade', 'parentName', 'parentEmail', 'slip', 'photos', 'attendance']));
  $('#r-csv', el).onchange = async (e) => {
    const rows = parseCSV(await e.target.files[0].text()); let n = 0;
    const pick = (r, ...keys) => { for (const k of Object.keys(r)) if (keys.some((x) => k.toLowerCase().includes(x))) return r[k]; return ''; };
    for (const r of rows) {
      const email = pick(r, 'student email', 'email'); if (!email || memberBy(email)) continue;
      SAC().members.push({ id: 'm-' + uid(), name: pick(r, 'name') || `${pick(r, 'first')} ${pick(r, 'last')}`.trim(), email, phone: pick(r, 'phone'), school: pick(r, 'school'), city: pick(r, 'city'), county: (() => { const c = pick(r, 'county').replace(/ county$/i, '').trim().toLowerCase(); return COUNTY_NAMES.find((x) => x.toLowerCase() === c) || ''; })(), district: pick(r, 'district'), grade: pick(r, 'grade'), parentName: pick(r, 'parent name', 'guardian name'), parentEmail: pick(r, 'parent email', 'guardian email'), slip: /yes|true|on file/i.test(pick(r, 'slip', 'permission')) ? { name: 'on file', date: today() } : null, joined: today() });
      n++;
    }
    Store.save(); toast(`Imported ${plural(n, 'member')}`); render();
  };
};
function profile(id) {
  const m = id ? SAC().members.find((x) => x.id === id) : { id: 'm-' + uid(), name: '', email: '', school: '', grade: '', district: '', phone: '', parentName: '', parentEmail: '', slip: null, joined: today(), notes: '' };
  const projects = SAC().projects.filter((p) => p.members.includes(m.id));
  const months = yearMonths(schoolYearStart(today()));
  const f = (k, l, t = 'text') => `<div class="field"><label for="pf-${k}">${l}</label><input id="pf-${k}" type="${t}" value="${esc(m[k] || '')}"></div>`;
  const md = modal({ title: id ? m.name : 'Add member', wide: true, body: `<div class="grid2"><div>${f('name', 'Name')}${f('email', 'Email', 'email')}${f('phone', 'Phone', 'tel')}${f('school', 'School')}<div class="grid2">${f('grade', 'Grade')}${f('district', 'District')}</div><div class="grid2">${f('city', 'Home city')}<div class="field"><label for="pf-county">County</label><select id="pf-county"><option value="">${(() => { const g = countyOf({ ...m, county: '' }); return g ? `${esc(g)} (from their city or school)` : 'Not set'; })()}</option>${COUNTY_NAMES.map((c) => `<option ${m.county === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>${f('parentName', 'Parent or guardian')}${f('parentEmail', 'Parent email', 'email')}
    <div class="field"><label for="pf-notes">Notes</label><textarea id="pf-notes">${esc(m.notes || '')}</textarea></div></div>
    <div><h4>Permission slip</h4>${m.slip ? `<p><span class="pill ok">${m.slip.method === 'digital' ? 'Signed online' : 'On file'}</span> ${esc(m.slip.name)} · ${esc(fmtDate(m.slip.date))} · photos: ${photoPill(m)}</p>` : '<p><span class="pill warn">Missing</span></p>'}
      <div class="row"><label class="btn sm">Attach a signed copy<input type="file" id="pf-slip" hidden></label>${id ? `<button class="btn sm" id="pf-link">Copy signing link</button>` : ''}</div>
      <div class="field" style="margin-top:8px"><label for="pf-photo">Photo release</label><select id="pf-photo"><option value="">Not marked</option><option value="yes" ${m.slip?.photo === 'yes' ? 'selected' : ''}>Yes, may be photographed</option><option value="no" ${m.slip?.photo === 'no' ? 'selected' : ''}>No photos</option></select></div>
    <h4>From the application</h4><p class="small">${m.attend ? `Attends ${esc(m.attend.toLowerCase())}. ` : ''}${m.birthdate ? `Born ${esc(fmtDate(m.birthdate, { month: 'short', day: 'numeric', year: 'numeric' }))}. ` : ''}${m.street ? `${esc(m.street)}, ${esc(m.city || '')} ${esc(m.zip || '')}. ` : ''}${m.leader ? 'Wants to be considered for Chair or Vice Chair.' : ''}</p>
    ${m.answers ? `<details><summary class="small"><b>Read their answers</b></summary>${ESSAYS.concat('heard').filter((k) => m.answers[k]).map((k) => `<div class="small" style="margin:8px 0"><b>${esc(FORM_FIELDS.find((f) => f.id === k).label)}</b><div style="white-space:pre-wrap">${esc(m.answers[k])}</div></div>`).join('')}</details>` : ''}
    <div class="field" style="margin-top:10px"><label for="pf-role">Council role</label><select id="pf-role">${['', 'Chair', 'Vice Chair'].map((r) => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${r || 'Member'}</option>`).join('')}</select></div>
    <h4>Legacy project</h4>${projects.length ? projects.map((p) => `<p class="small"><b>${esc(projTitle(p))}</b> · <span class="pill ${p.status === 'sent' ? 'ok' : 'gold'}">${p.status === 'sent' ? 'feedback sent' : 'to review'}</span></p>`).join('') : '<p class="small muted">Nothing sent in yet.</p>'}
    <h4>Roll this year</h4><div class="row">${months.filter((ym) => SAC().roll[ym]).map((ym) => { const v = SAC().roll[ym].s[m.id]; return `<span class="pill ${v ? ROLL[v][1] : 'muted'}">${esc(monthLabel(ym))}: ${v ? ROLL[v][0] : '—'}</span>`; }).join('') || '<span class="small muted">No meetings recorded yet.</span>'}</div>
    <p class="tiny muted">Joined ${esc(fmtDate(m.joined))}${m.sample ? ' · sample student' : ''}</p></div></div>`,
    foot: `<button class="btn primary" data-save>Save</button>${id ? `<button class="btn" data-mail>Email</button><button class="btn danger" data-off>${m.status === 'inactive' ? 'Reactivate' : 'Mark inactive'}</button>` : ''}<button class="btn" data-x>Cancel</button>` });
  const slipIn = $('#pf-slip', md.el); slipIn.onchange = () => { m.slip = { name: slipIn.files[0].name, date: today(), method: 'upload', photo: $('#pf-photo', md.el).value }; toast('Slip attached. Save to keep it.'); };
  if (id) $('#pf-link', md.el).onclick = () => copyText(permissionUrl(m));
  $('[data-save]', md.el).onclick = () => {
    for (const k of ['name', 'email', 'phone', 'school', 'grade', 'district', 'city', 'county', 'parentName', 'parentEmail']) m[k] = $('#pf-' + k, md.el).value.trim();
    m.notes = $('#pf-notes', md.el).value; m.role = $('#pf-role', md.el).value;
    const ph = $('#pf-photo', md.el).value; if (m.slip) m.slip.photo = ph;
    if (!m.name || !m.email) return toast('Name and email are needed');
    if (!id) SAC().members.push(m);
    Store.save(); md.close(); render();
  };
  if (id) {
    $('[data-mail]', md.el).onclick = () => Mail.send({ to: [m.email], subject: '', body: `Hi ${firstName(m.name)},\n\n` });
    $('[data-off]', md.el).onclick = () => { m.status = m.status === 'inactive' ? 'active' : 'inactive'; Store.save(); md.close(); render(); };
  }
}

/* ---------- Roll ---------- */
TEN.roll = async (el) => {
  const sac = SAC(), mem = activeMembers().slice().sort((a, b) => a.name.localeCompare(b.name));
  const start = UI.rollYear || schoolYearStart(today());
  const months = yearMonths(start);
  const meets = await sacMeetings(addDays(start, -1), addDays(start, 280));
  const meetIn = (ym) => sac.roll[ym]?.date || meets.find((e) => e.date.startsWith(ym))?.date || thirdWednesday(+ym.slice(0, 4), +ym.slice(5) - 1);
  const def = months.filter((ym) => meetIn(ym) <= today()).at(-1) || months[0];
  const cur = UI.rollMonth && months.includes(UI.rollMonth) ? UI.rollMonth : def;
  const r = sac.roll[cur] || { date: meetIn(cur), s: {} };
  const counts = Object.fromEntries(Object.keys(ROLL).map((k) => [k, mem.filter((m) => r.s[m.id] === k).length]));
  const y0 = +start.slice(0, 4);
  el.innerHTML = `<div class="filters"><div class="field"><label for="ry">School year</label><select id="ry">${[y0 - 1, y0, y0 + 1].map((y) => `<option value="${y}-09-01" ${y === y0 ? 'selected' : ''}>${y}–${String(y + 1).slice(2)}</option>`).join('')}</select></div>
      <div class="seg" role="tablist" aria-label="Month">${months.map((ym) => `<button data-rm="${ym}" class="${ym === cur ? 'on' : ''}">${esc(monthLabel(ym))}${sac.roll[ym] ? ui('check', 'end') : ''}</button>`).join('')}</div></div>
    <div class="card"><div class="spread"><div><h2>Roll · ${esc(monthLabel(cur, { month: 'long', year: 'numeric' }))}</h2><p class="desc" style="margin:0">One meeting a month, on a Wednesday. Tap each student: Present, Virtual (counts as attending) or Absent.</p></div>
      <div class="field" style="margin:0"><label for="r-date">Meeting date</label><input id="r-date" type="date" value="${esc(r.date)}" style="width:190px"></div></div>
      <div class="row" style="margin:12px 0">${Object.entries(ROLL).map(([k, [l, c]]) => `<span class="pill ${c}">${l}: ${counts[k]}</span>`).join('')}<span class="pill muted">Not marked: ${mem.length - Object.values(counts).reduce((a, b) => a + b, 0)}</span><span style="flex:1"></span><button class="btn sm" id="r-allp">Mark the rest present</button><button class="btn sm" id="r-mail" ${counts.A ? '' : 'disabled'}>Email the ${counts.A} who missed it</button><button class="btn sm" id="r-rpt">Refreshment report</button></div>
      ${mem.length ? `<div class="rollist">${mem.map((m) => `<div class="rollrow"><div><b>${esc(m.name)}</b>${S(m)}<div class="tiny muted">${esc(m.school)}</div></div><div class="seg">${Object.entries(ROLL).map(([k, [l]]) => `<button data-mark="${m.id}:${k}" class="${r.s[m.id] === k ? 'on r' + k : ''}" aria-pressed="${r.s[m.id] === k}">${l}</button>`).join('')}</div></div>`).join('')}</div>` : '<div class="empty">No members yet.</div>'}
      <div class="field" style="margin-top:12px"><label for="r-notes">Meeting notes (optional)</label><textarea id="r-notes" placeholder="Speaker, what was covered, who presented a project update…">${esc(r.notes || '')}</textarea></div></div>
    <div class="card"><div class="spread"><h2>The year at a glance</h2><button class="btn sm" id="r-csv">Download CSV</button></div>
      ${mem.length ? `<div class="tablewrap"><table class="t roll"><thead><tr><th>Member</th>${months.map((ym) => `<th class="c">${esc(monthLabel(ym))}</th>`).join('')}<th class="r">Attended</th></tr></thead><tbody>
      ${mem.map((m) => { const st = rollStats(m, months); return `<tr><td><b>${esc(m.name)}</b>${S(m)}</td>${months.map((ym) => { const v = sac.roll[ym]?.s?.[m.id]; return `<td class="c"><span class="dot ${v ? 'r' + v : ''}" title="${v ? ROLL[v][0] : 'not recorded'}">${v || '·'}</span></td>`; }).join('')}<td class="r">${st.pct == null ? '—' : `<b class="${st.pct < 70 ? 'bad' : ''}">${st.pct}%</b> <span class="tiny muted">${st.came}/${st.held}</span>`}</td></tr>`; }).join('')}
      <tr class="tot"><td><b>Attending</b></td>${months.map((ym) => { const rr = sac.roll[ym]; if (!rr) return '<td class="c muted">—</td>'; const n = mem.filter((m) => ['P', 'V'].includes(rr.s[m.id])).length; return `<td class="c"><b>${n}</b></td>`; }).join('')}<td></td></tr></tbody></table></div>
      <p class="tiny muted">P present · V virtual · A absent. Attendance counts present and virtual out of the meetings recorded for that student.</p>` : ''}</div>`;
  const save = () => { sac.roll[cur] = r; Store.save(); };
  $('#ry', el).onchange = (e) => { UI.rollYear = e.target.value; UI.rollMonth = null; TEN.roll(el); };
  $$('[data-rm]', el).forEach((b) => b.onclick = () => { UI.rollMonth = b.dataset.rm; TEN.roll(el); });
  $('#r-date', el).onchange = (e) => { r.date = e.target.value; save(); };
  $('#r-rpt', el).onclick = () => { const ev = meets.find((x) => x.date === r.date) || { id: 'roll-' + cur, subject: `${COUNCIL} monthly meeting`, date: r.date, start: '16:30', end: '17:30', location: 'Utah State Capitol' }; if (!sac.roll[cur]) save(); openReport(ev, 'council'); };
  $('#r-notes', el).onchange = (e) => { r.notes = e.target.value; save(); };
  $$('[data-mark]', el).forEach((b) => b.onclick = () => { const [id, k] = b.dataset.mark.split(':'); if (r.s[id] === k) delete r.s[id]; else r.s[id] = k; save(); TEN.roll(el); });
  $('#r-allp', el).onclick = () => { mem.forEach((m) => { if (!r.s[m.id]) r.s[m.id] = 'P'; }); save(); TEN.roll(el); };
  $('#r-mail', el).onclick = () => { const miss = mem.filter((m) => r.s[m.id] === 'A'); Mail.send({ bcc: miss.map((m) => m.email), subject: `What you missed at the ${COUNCIL} meeting`, body: `Hi,\n\nWe missed you at the ${fmtDate(r.date, { month: 'long', day: 'numeric' })} council meeting. Here's what we covered:\n\n${r.notes || '(add a short summary)'}\n\nLet me know if you have questions, and keep going on your legacy project.` }); };
  $('#r-csv', el).onclick = () => download(`student-advisory-council-roll-${start.slice(0, 4)}.csv`, toCSV(mem.map((m) => Object.assign({ Member: m.name, School: m.school }, Object.fromEntries(months.map((ym) => [monthLabel(ym, { month: 'short', year: 'numeric' }), sac.roll[ym]?.s?.[m.id] ? ROLL[sac.roll[ym].s[m.id]][0] : ''])), { Attendance: (rollStats(m, months).pct ?? '') + '' })), ['Member', 'School', ...months.map((ym) => monthLabel(ym, { month: 'short', year: 'numeric' })), 'Attendance']));
};

/* ---------- Permission slips ---------- */
TEN.slips = async (el) => {
  if (Graph.backend) { try { const r = await fetch('api/permissions'); if (r.ok) { let n = 0; for (const p of (await r.json()).permissions || []) { if (SAC().slips.some((x) => x.id === p.id)) continue; const d = p.data, mem = SAC().members.find((m) => (m.parentEmail && m.parentEmail.toLowerCase() === d.email.toLowerCase()) || m.name.toLowerCase() === d.child.toLowerCase()); SAC().slips.push({ ...d, id: p.id, date: p.submitted, remote: true, matched: !!mem }); if (mem) mem.slip = { name: 'Signed online', date: p.submitted, method: 'digital', photo: d.photo, sigId: p.id }; n++; } if (n) Store.save(); } } catch {} }
  const mem = activeMembers().slice().sort((a, b) => a.name.localeCompare(b.name));
  const miss = mem.filter((m) => !m.slip), noPhoto = mem.filter((m) => m.slip?.photo === 'no');
  const signed = SAC().slips.slice().reverse();
  el.innerHTML = `<div class="grid2"><div class="card"><h2>The permission form, signed online</h2><p class="desc">Parents open the link, type their names, sign with a finger, mouse or by typing, choose the photo release option, and get the official ${COHORT.label} form back as a signed PDF. The signed copy comes to you (and once the backend is on, straight into this list).</p>
      <div class="row"><a class="btn primary" href="${esc(publicUrl('permission.html').href)}" target="_blank" rel="noopener">Open the form</a><button class="btn" id="sl-link">Copy link</button><button class="btn" id="sl-blank">Blank form (PDF)</button></div>
      <p class="tiny muted" style="margin-top:10px">Each student's personal link fills in their name and their parent's, so the signed form matches the roster automatically.</p></div>
    <div class="card"><h2>Photo release</h2><p class="desc">Who can’t be in photos. Pollen reminds you before council events.</p>${noPhoto.length ? noPhoto.map((m) => `<div class="small"><b>${esc(m.name)}</b> · ${esc(m.school)}</div>`).join('') : '<p class="small muted">Everyone with a slip on file allows photos.</p>'}</div></div>
    <div class="card"><div class="spread"><div><h2>Missing a slip (${miss.length})</h2><p class="desc" style="margin:0">Each email goes to the student’s parent with their own signing link.</p></div>${miss.length ? `<button class="btn primary" id="sl-all">Open ${plural(miss.length, 'draft')}</button>` : ''}</div>
      ${miss.length ? miss.map((m) => `<div class="item"><div class="body"><b>${esc(m.name)}</b>${S(m)}<div class="meta">${esc(m.parentName || 'No parent name')} · ${esc(m.parentEmail || 'no parent email')}</div></div><div class="acts"><button class="btn sm" data-slink="${m.id}">Copy link</button><button class="btn sm primary" data-smail="${m.id}" ${m.parentEmail ? '' : 'disabled'}>Email parent</button></div></div>`).join('') : '<p class="small muted">Every member has a slip on file.</p>'}</div>
    <div class="card"><h2>Signed online</h2>${signed.length ? signed.map((x) => `<div class="item"><div class="body"><b>${esc(x.child)}</b> · signed by ${esc(x.parent)}<div class="meta">${esc(fmtDate(x.date))} · photos: ${x.photo === 'yes' ? 'yes' : 'no'}${x.matched ? '' : ' · <span style="color:var(--red)">not matched to a member</span>'}</div></div><div class="acts"><button class="btn sm" data-pdf="${x.id}">Signed PDF</button></div></div>`).join('') : '<p class="small muted">None yet. Forms signed in this browser show here now; once the backend is on, every parent’s signature lands here.</p>'}</div>`;
  const ask = (m) => Mail.send({ to: [m.parentEmail], subject: `Permission form for ${m.name.replace(/ \(sample\)/, '')}: ${COUNCIL}`, body: `Dear ${m.parentName || 'parent or guardian'},\n\n${firstName(m.name)} is a member of the ${SAC_NAME}, and we still need your signed parent permission form, including the photo release.\n\nYou can sign it online in about a minute here:\n${permissionUrl(m)}\n\nIf you prefer, print the form, sign it and email it to ${Aide.email || 'me'}.\n\nThank you,` });
  $('#sl-blank', el).onclick = () => PermissionPDF.openBlank();
  $('#sl-link', el).onclick = () => copyText(permissionUrl());
  $$('[data-slink]', el).forEach((b) => b.onclick = () => copyText(permissionUrl(SAC().members.find((m) => m.id === b.dataset.slink))));
  $$('[data-smail]', el).forEach((b) => b.onclick = () => ask(SAC().members.find((m) => m.id === b.dataset.smail)));
  const all = $('#sl-all', el); if (all) all.onclick = async () => { const list = miss.filter((m) => m.parentEmail); if (list.length > 6 && !(await confirmBox(`This opens ${list.length} drafts, one per parent. Continue?`, 'Open drafts'))) return; for (const m of list) await ask(m); };
  $$('[data-pdf]', el).forEach((b) => b.onclick = async () => { const x = SAC().slips.find((y) => y.id === b.dataset.pdf); if (x.remote) { location.href = `api/permissions/${encodeURIComponent(x.id)}`; return; } try { const bytes = await PermissionPDF.build(x); download(`Permission form - ${x.child}.pdf`, new Blob([bytes], { type: 'application/pdf' }), 'application/pdf'); } catch (e) { toast('Couldn’t build the PDF here: ' + e.message); } });
};

TEN.applications = async (el) => {
  if (Graph.backend) { try { const r = await fetch('api/applications'); if (r.ok) { const j = await r.json(); for (const a of j.applications || []) if (!SAC().applications.some((x) => x.id === a.id)) SAC().applications.push(a); Store.save(); } } catch {} }
  const F = UI.appF || (UI.appF = { status: 'pending', grade: '', leader: '', q: '' });
  const all = SAC().applications;
  const list = all.filter((a) => (!F.status || a.status === F.status) && (!F.grade || a.data.grade === F.grade) && (!F.leader || a.data.leader === F.leader) && (!F.q || `${appName(a.data)} ${a.data.school} ${a.data.city}`.toLowerCase().includes(F.q.toLowerCase())))
    .sort((x, y) => y.submitted.localeCompare(x.submitted));
  const formUrl = publicUrl('apply.html').href;
  const cnt = (st) => all.filter((a) => a.status === st).length;
  el.innerHTML = `<div class="card"><div class="spread"><div><h2>The ${COHORT.label} application form</h2><p class="desc">Anyone with the link can open it; no sign-in needed. The same questions as the Microsoft Form, plus an in-person or virtual choice. It gives students the permission form link to send to their parent. Phone numbers, ZIP codes and birthdates are checked, and the Chair question only appears for students who want it.</p></div>
    <div class="row"><a class="btn primary" href="${esc(publicUrl('apply.html').href)}" target="_blank" rel="noopener">Open the form</a><button class="btn" id="a-link">Copy link</button><button class="btn" id="a-embed">Copy embed code</button></div></div>
    <div class="row"><label class="btn">Import Microsoft Forms responses (.xlsx or .csv)<input type="file" id="a-imp" accept=".xlsx,.csv" hidden></label><span class="small muted">In Forms: Responses → Open results in Excel, then import that file here. Each response becomes an application (or, if you choose, goes straight onto the roster).</span></div></div>
    <div class="grid4" style="margin-bottom:16px"><div class="stat"><b>${cnt('pending')}</b><span>waiting for a decision</span></div><div class="stat"><b>${cnt('approved')}</b><span>approved</span></div><div class="stat"><b>${cnt('declined')}</b><span>declined</span></div><div class="stat"><b>${all.filter((a) => a.data.leader === 'Yes' && a.status !== 'declined').length}</b><span>want to be Chair or Vice Chair</span></div></div>
    ${decisionCards()}
    <div class="filters"><div class="field"><label for="af-s">Status</label><select id="af-s">${[['', 'All'], ['pending', 'Waiting'], ['approved', 'Approved'], ['declined', 'Declined']].map(([k, l]) => `<option value="${k}" ${F.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="af-g">Grade</label><select id="af-g"><option value="">All</option>${['Junior', 'Senior', 'Other'].map((g) => `<option ${F.grade === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div class="field"><label for="af-l">Chair interest</label><select id="af-l"><option value="">All</option><option ${F.leader === 'Yes' ? 'selected' : ''}>Yes</option><option ${F.leader === 'No' ? 'selected' : ''}>No</option></select></div>
      <div class="field grow" style="flex:1"><label for="af-q">Search</label><input id="af-q" type="search" value="${esc(F.q)}" placeholder="Name, school, city"></div>
      ${list.some((a) => a.status === 'pending') ? `<button class="btn primary" id="a-review">Review one by one</button>` : ''}</div>
    ${list.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Applicant</th><th>School</th><th>Grade</th><th>Attends</th><th>Permission form</th><th>Chair</th><th>Decision</th><th></th></tr></thead><tbody>${list.map((a) => { const d = a.data; return `<tr class="${a.status === 'declined' ? 'off' : ''}"><td><b>${esc(appName(d))}</b>${S(a)}<div class="tiny muted">${esc(d.email)} · applied ${esc(fmtDate(a.submitted))}${a.imported ? ' · from Microsoft Forms' : ''}</div></td>
      <td>${esc(d.school)}<div class="tiny muted">${esc(d.schoolCity || d.city || '')}</div></td><td>${esc(d.grade)}${d.gradeOther ? `<div class="tiny muted">${esc(d.gradeOther)}</div>` : ''}</td><td>${esc(d.attend === 'Virtually' ? 'Virtually' : d.attend ? 'In person' : '—')}</td>
      <td>${slipFor(d) ? '<span class="pill ok">Signed online</span>' : d.slip ? '<span class="pill ok">Uploaded</span>' : '<span class="pill gold">Waiting on parent</span>'}</td><td>${d.leader === 'Yes' ? '<span class="pill solid">Yes</span>' : '<span class="muted">No</span>'}</td>
      <td>${a.status === 'pending' ? '<span class="muted">Waiting</span>' : `${decisionPill(a)}<div class="tiny muted">${a.emailedAt ? `emailed ${esc(fmtDate(a.emailedAt))}` : a.noEmail ? '' : 'not emailed yet'}</div>`}</td><td><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-view="${a.id}">Read</button>${a.status === 'pending' ? `<button class="btn sm primary" data-ok="${a.id}">Approve</button><button class="btn sm" data-no="${a.id}">Decline</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">No applications match. They appear here as students submit the form, or import last year’s Microsoft Forms responses.</div>'}`;
  const set = (k, v) => { F[k] = v; TEN.applications(el); };
  $('#af-s', el).onchange = (e) => set('status', e.target.value); $('#af-g', el).onchange = (e) => set('grade', e.target.value); $('#af-l', el).onchange = (e) => set('leader', e.target.value);
  $('#af-q', el).onchange = (e) => set('q', e.target.value);
  $('#a-link', el).onclick = () => copyText(formUrl);
  $('#a-embed', el).onclick = () => copyText(`<iframe src="${formUrl}?embed=1" title="Student Advisory Council application" style="width:100%;min-height:2200px;border:0"></iframe>`);
  $('#a-imp', el).onchange = (e) => importForms(e.target.files[0]);
  $$('[data-view]', el).forEach((b) => b.onclick = () => readApp(list.map((a) => a.id), b.dataset.view));
  $$('[data-ok]', el).forEach((b) => b.onclick = () => { approveApp(b.dataset.ok); render(); });
  $$('[data-no]', el).forEach((b) => b.onclick = () => { declineApp(b.dataset.no); render(); });
  $$('[data-dedit]', el).forEach((b) => b.onclick = () => editDecisionEmail(b.dataset.dedit));
  $$('[data-dsend]', el).forEach((b) => b.onclick = () => sendDecisions(b.dataset.dsend));
  const rv = $('#a-review', el); if (rv) rv.onclick = () => { const ids = list.filter((a) => a.status === 'pending').map((a) => a.id); readApp(ids, ids[0]); };
};
/* Read an application with every answer, approve or decline, then move to the next.
   Keys: A approve, D decline, → next, ← previous. */
function readApp(ids, id) {
  const a = SAC().applications.find((x) => x.id === id); if (!a) return;
  const d = a.data, i = ids.indexOf(id);
  const ans = (k) => { const f = FORM_FIELDS.find((x) => x.id === k); return d[k] ? `<div class="field"><div class="flabel">${esc(f.label)}</div><div style="white-space:pre-wrap">${esc(d[k])}</div></div>` : ''; };
  const age = d.birthdate ? ageOn(d.birthdate) : null;
  const md = modal({ title: `${appName(d)}${ids.length > 1 ? ` · ${i + 1} of ${ids.length}` : ''}`, wide: true, body: `<div class="grid2" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)"><div>${ESSAYS.map(ans).join('')}${ans('heard')}</div>
    <div><div class="card tight flat"><b>${esc(d.school)}</b><div class="small">${esc(d.grade)}${d.gradeOther ? ` (${esc(d.gradeOther)})` : ''} · ${esc(d.schoolCity || '')}</div><div class="small">${age != null ? `Age ${age}` : ''}${d.birthdate ? ` · born ${esc(fmtDate(d.birthdate, { month: 'short', day: 'numeric', year: 'numeric' }))}` : ''}</div>
      <div class="small">${esc(d.street || '')}${d.city ? `, ${esc(d.city)}` : ''} ${esc(d.zip || '')}</div><div class="small">${esc(d.email)} · ${esc(d.phone || '')}</div>
      <hr style="margin:10px 0"><div class="small"><b>Parent:</b> ${esc(d.parentName || '')}<br>${esc(d.parentEmail || '')} · ${esc(d.parentPhone || '')}</div>
      <div class="small" style="margin-top:6px"><b>Permission form:</b> ${slipFor(d) ? `signed online ${esc(fmtDate(slipFor(d).date))}` : d.slip ? `uploaded (${esc(d.slip.name)})` : 'waiting on parent'}</div><div class="small"><b>Attends:</b> ${esc(d.attend || '—')} · <b>Chair interest:</b> ${esc(d.leader || '—')}</div></div>
      <div class="field"><label for="ra-note">Private note</label><textarea id="ra-note" style="min-height:80px">${esc(a.note || '')}</textarea></div>
      <p class="tiny muted">Keys: A approve · D decline · → next · ← back</p></div></div>`,
    foot: `${a.status === 'pending' ? '<button class="btn primary" data-ap>Approve</button><button class="btn" data-de>Decline</button>' : `${decisionPill(a)}<button class="btn" data-un>Change decision</button>`}<span style="flex:1"></span><button class="btn" data-pv ${i > 0 ? '' : 'disabled'}>‹ Back</button><button class="btn" data-nx ${i < ids.length - 1 ? '' : 'disabled'}>Next ›</button>`,
    onClose: () => { a.note = $('#ra-note', md.el)?.value ?? a.note; Store.save(); render(); } });
  const keep = () => { a.note = $('#ra-note', md.el).value; Store.save(); };
  const goTo = (j) => { keep(); md.el.remove(); readApp(ids, ids[j]); };
  const nx = () => i < ids.length - 1 ? goTo(i + 1) : md.close();
  $('[data-pv]', md.el).onclick = () => i > 0 && goTo(i - 1); $('[data-nx]', md.el).onclick = nx;
  if (a.status === 'pending') { $('[data-ap]', md.el).onclick = () => { keep(); approveApp(a.id); nx(); }; $('[data-de]', md.el).onclick = () => { keep(); declineApp(a.id); nx(); }; }
  const un = $('[data-un]', md.el); if (un) un.onclick = async () => { keep(); if (await undecide(a.id)) { md.el.remove(); readApp(ids, id); } };
  md.el.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight') nx(); else if (e.key === 'ArrowLeft' && i > 0) goTo(i - 1);
    else if (a.status === 'pending' && (e.key === 'a' || e.key === 'A')) md.el.querySelector('[data-ap]').click();
    else if (a.status === 'pending' && (e.key === 'd' || e.key === 'D')) md.el.querySelector('[data-de]').click();
  });
  md.el.querySelector('.modal').tabIndex = -1; md.el.querySelector('.modal').focus();
}
/* Import the Microsoft Forms export ("Open results in Excel"). Columns are matched by question text. */
async function importForms(file) {
  if (!file) return;
  let rows;
  if (/\.csv$/i.test(file.name)) rows = parseCSV(await file.text());
  else {
    if (!window.XLSX) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('Could not load the Excel reader')); document.head.appendChild(sc); }).catch((e) => toast(e.message));
    if (!window.XLSX) return;
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
  }
  if (!rows.length) return toast('No responses found in that file');
  const heads = Object.keys(rows[0]);
  const col = (needle) => heads.find((h) => h.toLowerCase().includes(needle));
  const C = {}; for (const f of FORM_FIELDS.filter((x) => x.ms)) C[f.id] = col(f.ms);
  const idCol = heads.find((h) => /^id$/i.test(h.trim())), timeCol = col('completion time') || col('start time');
  const toYmd = (v) => { if (!v) return ''; const s = String(v).trim(); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[1])}-${pad(m[2])}`; } const d = new Date(s); return isNaN(d) ? '' : ymd(d); };
  const splitAddr = (s) => { const m = String(s).match(/^(.*?),\s*([^,]+?),?\s*(?:UT|Utah)?\s*(\d{5})?\s*$/i); return m ? { street: m[1].trim(), city: m[2].replace(/\s*(UT|Utah)$/i, '').trim(), zip: m[3] || '' } : { street: String(s).trim(), city: '', zip: '' }; };
  const schoolCity = (s) => { const m = String(s).match(/,\s*([A-Za-z .]+?),?\s*(?:UT|Utah)\b/i); return m ? m[1].trim() : ''; };
  const md = modal({ title: `Import ${plural(rows.length, 'response')}`, body: `<p>Matched these questions: ${Object.entries(C).filter(([, v]) => v).length} of ${Object.keys(C).length}.</p><label class="check"><input type="radio" name="imp" value="app" checked> Add as applications to review</label><label class="check"><input type="radio" name="imp" value="mem"> These students are already accepted: put them straight on the roster</label><p class="small muted">Answers stay in this browser (and later in the office database). Students already imported are skipped.</p>`, foot: '<button class="btn primary" data-go>Import</button><button class="btn" data-x>Cancel</button>' });
  $('[data-go]', md.el).onclick = () => {
    const asMember = md.el.querySelector('[name=imp]:checked').value === 'mem'; let n = 0, skip = 0;
    for (const r of rows) {
      const g = (k) => C[k] ? String(r[C[k]] ?? '').trim() : '';
      const full = g('firstName').split(/\s+/); const email = g('email').toLowerCase();
      if (!email) continue;
      const msId = idCol ? `ms-${r[idCol]}` : `ms-${email}`;
      if (SAC().applications.some((a) => a.id === msId || a.data.email?.toLowerCase() === email) || memberBy(email)) { skip++; continue; }
      const addr = splitAddr(g('street'));
      const data = { firstName: full[0] || '', lastName: full.slice(1).join(' '), email, phone: cleanPhone(g('phone')) || g('phone'), birthdate: toYmd(g('birthdate')), ...addr, school: cleanSchool(g('school')), schoolCity: schoolCity(g('schoolCity')) || g('schoolCity'), grade: g('grade') || 'Other',
        parentName: g('parentName'), parentEmail: g('parentEmail').toLowerCase(), parentPhone: cleanPhone(g('parentPhone')) || g('parentPhone'), slip: null, agree: true, attend: '',
        why: g('why'), passion: g('passion'), helped: g('helped'), accomplishment: g('accomplishment'), heard: g('heard'), leader: g('leader'), leaderWhy: g('leaderWhy') };
      const app = { id: msId, submitted: toYmd(timeCol ? r[timeCol] : '') || today(), status: 'pending', imported: true, data };
      SAC().applications.push(app); n++;
      if (asMember) { app.noEmail = true; approveApp(app.id); } // already on the council: no welcome email
    }
    Store.save(); md.close(); toast(`Imported ${plural(n, 'response')}${skip ? `, skipped ${skip} already here` : ''}`); render();
  };
}
const slipFor = (d) => SAC().slips.find((x) => (x.email && d.parentEmail && x.email.toLowerCase() === d.parentEmail.toLowerCase()) || x.child.toLowerCase() === appName(d).toLowerCase() || x.child.toLowerCase() === `${d.firstName} ${d.lastName}`.toLowerCase());
/* A decision is recorded here; its email waits until you send that batch (sendDecisions). */
function approveApp(id) {
  const a = SAC().applications.find((x) => x.id === id), d = a.data;
  if (memberBy(d.email)) { a.status = 'approved'; a.decidedAt = today(); Store.save(); return; }
  const m = { id: 'm-' + uid(), name: appName(d), email: d.email, phone: d.phone, birthdate: d.birthdate, street: d.street, city: d.city, zip: d.zip, school: d.school, schoolCity: d.schoolCity, district: d.district || '', grade: d.grade,
    parentName: d.parentName, parentEmail: d.parentEmail, parentPhone: d.parentPhone, attend: d.attend || '', leader: d.leader === 'Yes', role: '', answers: Object.fromEntries(ESSAYS.concat('heard').map((k) => [k, d[k] || ''])),
    slip: d.slip ? { name: d.slip.name, date: a.submitted, method: 'upload' } : null, joined: today(), sample: a.sample, appId: a.id };
  const signed = slipFor(d); if (signed && !m.slip) m.slip = { name: 'Signed online', date: signed.date, method: 'digital', photo: signed.photo, sigId: signed.id };
  SAC().members.push(m); a.status = 'approved'; a.decidedAt = today(); Store.save();
}
function declineApp(id) { const a = SAC().applications.find((x) => x.id === id); a.status = 'declined'; a.decidedAt = today(); Store.save(); }
const decisionPill = (a) => a.status === 'approved' ? '<span class="pill ok">Approved</span>' : '<span class="pill muted">Declined</span>';
async function undecide(id) {
  const a = SAC().applications.find((x) => x.id === id), m = SAC().members.find((x) => x.appId === id), who = esc(appName(a.data));
  const notes = [m && `This takes ${who} off the roster.`, a.emailedAt && `They were already emailed on ${esc(fmtDate(a.emailedAt))}, so you’ll want to write to them yourself.`].filter(Boolean).join(' ');
  if (notes && !(await confirmBox(`${notes} Put the application back to waiting?`, 'Put it back'))) return false;
  if (m) SAC().members = SAC().members.filter((x) => x !== m);
  a.status = 'pending'; delete a.decidedAt; delete a.emailedAt; Store.save(); return true;
}

/* ---------- decision emails ----------
   One email for approvals and one for declines, both editable with links. Words in braces fill in for each student.
   Sending a batch sends a separate, personal email to each student who hasn't had theirs. */
const DECISION = {
  approved: { set: 'approveEmail', name: 'approval', head: 'Approved', subject: 'Welcome to the Student Advisory Council, {first name}',
    html: `<p>Hi {first name},</p><p>Congratulations! You’ve been accepted to the ${SAC_NAME} for ${COHORT.label}. We’re excited to have you.</p><p>We meet for an hour once a month on a Wednesday at the Utah State Capitol. Students who live far from Salt Lake City can join virtually. You’ll get the details a week before each meeting and again that morning.</p><p>If your parent or guardian hasn’t signed the permission form yet, please send them this link: {permission link}. It takes about a minute, and we need it before your first meeting.</p><p>Welcome aboard,</p>` },
  declined: { set: 'declineEmail', name: 'decline', head: 'Declined', subject: 'Your Student Advisory Council application',
    html: `<p>Hi {first name},</p><p>Thank you for applying to the ${SAC_NAME} for ${COHORT.label}, and for the time you put into your application. After reading every application, we aren’t able to offer you a place on the council this year.</p><p>We were glad to learn about you, and we hope you’ll keep serving at {school} and in your community. If you’ll still be in high school next year, please apply again.</p><p>Best wishes,</p>` },
};
const DECISION_TOKENS = ['{first name}', '{full name}', '{school}', '{parent name}', '{permission link}'];
const decisionTpl = (kind) => { const D = DECISION[kind], s = DB().settings[D.set]; return { subject: s?.subject || D.subject, html: cleanHTML(s?.html || D.html) }; };
const needsEmail = (kind) => SAC().applications.filter((a) => a.status === kind && !a.emailedAt && !a.noEmail).sort((x, y) => appName(x.data).localeCompare(appName(y.data)));
function decisionEmail(a, kind, tpl = decisionTpl(kind)) {
  const d = a.data, url = permissionUrl({ name: appName(d), parentName: d.parentName, parentEmail: d.parentEmail });
  const V = { 'first name': d.firstName || appName(d), 'full name': appName(d), school: d.school || 'your school', 'parent name': d.parentName || 'your parent or guardian' };
  const fill = (t, f) => t.replace(/\{(first name|full name|school|parent name)\}/gi, (_, k) => f(V[k.toLowerCase()]));
  const html = fill(tpl.html.replace(/href="\{permission link\}"/gi, () => `href="${esc(url)}"`).replace(/\{permission link\}/gi, () => `<a href="${esc(url)}">parent permission form</a>`), esc);
  return { to: [d.email], cc: kind === 'approved' && d.parentEmail ? [d.parentEmail] : [], subject: fill(tpl.subject, (x) => x), html, body: plainText(html) };
}
function decisionCards() {
  return `<div class="grid2">${Object.entries(DECISION).map(([k, D]) => { const n = needsEmail(k).length; return `<div class="card tight"><div class="spread"><div><h2>${D.head}</h2><p class="small muted" style="margin:0">${n ? `${plural(n, 'student')} ${n === 1 ? 'hasn’t' : 'haven’t'} been emailed yet.` : 'Nobody is waiting for an email.'}</p></div><div class="row"><button class="btn" data-dedit="${k}">${ui('pencil')}Edit the email</button><button class="btn primary" data-dsend="${k}" ${n ? '' : 'disabled'}>${ui('send')}${n === 1 ? `Send 1 ${D.name} email` : `Send all ${n || ''} ${D.name} emails`}</button></div></div></div>`; }).join('')}</div>`;
}
function editDecisionEmail(kind) {
  const D = DECISION[kind], s = DB().settings, t = decisionTpl(kind);
  const md = modal({ title: `Edit the ${D.name} email`, wide: true, body: `<div class="field"><label for="de-s">Subject</label><input id="de-s"></div><span class="flabel">Message</span><div id="de-b"></div><p class="tiny muted">To add a link, select the words and press Link. Leave off your signature: Outlook adds it.</p>`,
    foot: `<button class="btn primary" data-save>Save</button><button class="btn" data-pv>Preview</button>${s[D.set] ? '<button class="btn" data-orig>Back to the original</button>' : ''}<button class="btn" data-x>Cancel</button>` });
  $('#de-s', md.el).value = t.subject;
  const ed = richEditor($('#de-b', md.el), t.html, { tokens: DECISION_TOKENS, label: 'Message' });
  const now = () => ({ subject: $('#de-s', md.el).value.trim() || D.subject, html: ed.html() });
  $('[data-pv]', md.el).onclick = () => previewDecision(SAC().applications.find((a) => a.status === kind) || SAC().applications[0] || { data: { firstName: 'Grace', lastName: 'Okafor', email: 'student@example.org', school: 'Hillcrest High School', parentName: 'Chidi Okafor', parentEmail: 'parent@example.com' } }, kind, now());
  $('[data-save]', md.el).onclick = () => { s[D.set] = now(); Store.save(); md.close(); render(); toast('Email saved'); };
  const o = $('[data-orig]', md.el); if (o) o.onclick = async () => { if (await confirmBox('Put the original email back? Your changes to it will be lost.', 'Put it back')) { s[D.set] = null; Store.save(); md.close(); render(); } };
}
function previewDecision(a, kind, tpl) { let e = decisionEmail(a, kind, tpl); if (Graph.connected) e = Mail.signed(e); modal({ title: 'Preview', wide: true, body: dmail(Aide.label, e.to.join(', '), e.subject, e.html, e.cc.join(', ')) }); }
function sendDecisions(kind) {
  const D = DECISION[kind], list = needsEmail(kind).filter((a) => !(Graph.connected && a.sample)), state = {};
  if (!list.length) return toast('Only sample students are waiting, and Apis doesn’t email those');
  const left = () => list.filter((a) => !a.emailedAt);
  const row = (a) => `<div class="item"><div class="body"><b>${esc(appName(a.data))}</b>${S(a)}<div class="meta">${esc(a.data.email)}${kind === 'approved' && a.data.parentEmail ? ` · CC ${esc(a.data.parentEmail)}` : ''}</div>${state[a.id] ? `<div class="small bad">${esc(state[a.id])}</div>` : ''}</div><div class="acts">${a.emailedAt ? `<span class="pill ok">${Graph.connected ? 'Sent' : 'Draft opened'}</span>` : `<button class="btn sm" data-p="${a.id}">Preview</button><button class="btn sm" data-one="${a.id}">${Graph.connected ? 'Send' : 'Open draft'}</button>`}</div></div>`;
  let going = false, closed = false;
  const md = modal({ title: `${D.head}: ${plural(list.length, 'email')}`, wide: true, body: `<p class="desc">Each student gets their own email with their name in it${kind === 'approved' ? ', copied to their parent' : ''}.${Graph.connected ? '' : ' Until Microsoft 365 is connected, this opens one Outlook draft per student for you to send. Your browser may ask to allow pop-ups. Drafts show links as web addresses.'}</p><div id="sd-l"></div>`,
    foot: `<button class="btn primary" data-all></button><span class="small muted" id="sd-n" role="status"></span><span style="flex:1"></span><button class="btn" data-x>Close</button>`, onClose: () => { closed = true; render(); } });
  const draw = () => {
    const n = left().length, b = $('[data-all]', md.el);
    $('#sd-l', md.el).innerHTML = list.map(row).join(''); b.disabled = going || !n;
    b.textContent = going ? 'Sending…' : !n ? 'All done' : n === 1 ? (Graph.connected ? 'Send 1 email' : 'Open 1 draft') : Graph.connected ? `Send all ${n}` : `Open all ${n} drafts`;
    $('#sd-n', md.el).textContent = n < list.length ? `${list.length - n} of ${list.length} ${Graph.connected ? 'sent' : 'opened'}` : '';
    $$('[data-p]', md.el).forEach((x) => x.onclick = () => previewDecision(list.find((a) => a.id === x.dataset.p), kind));
    $$('[data-one]', md.el).forEach((x) => { x.disabled = going; x.onclick = () => run([list.find((a) => a.id === x.dataset.one)]); });
  };
  const run = async (batch) => {
    if (going) return; going = true; draw();
    for (const [i, a] of batch.entries()) {
      if (closed) break;
      const e = decisionEmail(a, kind); delete state[a.id];
      if (Graph.connected) {
        if (i && batch.length > 25) await new Promise((r) => setTimeout(r, 2100)); // Exchange allows about 30 messages a minute
        const r = await Graph.sendMail(Mail.signed(e)); if (r.ok) a.emailedAt = today(); else state[a.id] = `Not sent: ${r.error || 'Outlook refused it'}`;
      } else if (Mail.openDraft(e)) a.emailedAt = today(); else state[a.id] = 'Your browser blocked this draft. Allow pop-ups for this page, then open it again.';
      Store.save(); if (!closed) draw();
    }
    going = false; if (!closed) draw();
  };
  $('[data-all]', md.el).onclick = () => run(left());
  draw();
}

TEN.projects = (el) => {
  const sac = SAC(), done = new Set(sac.projects.flatMap((p) => p.members));
  const missing = activeMembers().filter((m) => !done.has(m.id));
  el.innerHTML = `<div class="spread" style="margin-bottom:14px"><p class="lede" style="margin:0">Proposals emailed to you, as text or an attachment, become tiles. Apis drafts comments from your past comments and a rubric; you edit and send.</p>
    <div class="row"><button class="btn" id="p-graded">Comments on past proposals (${sac.graded.length})</button><button class="btn" id="p-upd" ${sac.projects.length ? '' : 'disabled'}>Ask every project for an update</button><button class="btn ${missing.length ? 'primary' : ''}" id="p-remind" ${missing.length ? '' : 'disabled'}>Remind ${missing.length} who haven’t sent one</button></div></div>
    ${sac.projects.length ? `<div class="tiles">${sac.projects.map((p) => `<div class="ptile ${p.status}"><div class="spread"><span class="pill ${p.status === 'sent' ? 'ok' : p.status === 'drafted' ? '' : 'gold'}">${p.status === 'sent' ? 'Feedback sent' : p.status === 'drafted' ? 'Draft saved' : 'New'}</span>${S(p)}<span class="tiny muted">${esc(fmtDate(p.received))}</span></div>
      <h3>${esc(projTitle(p))}</h3><div class="who">${p.members.map((id) => { const m = sac.members.find((x) => x.id === id); return m ? `<b>${esc(m.name)}</b> <span class="tiny muted">${esc(m.email)}</span>` : ''; }).join('<br>') || esc(p.from)}</div>
      ${p.attachment ? `<div class="tiny">Attachment: ${esc(p.attachment)}</div>` : ''}<div class="snippet">${esc(p.text)}</div>
      <div class="row" style="margin-top:auto"><button class="btn sm primary" data-rev="${p.id}">${p.status === 'sent' ? 'View' : 'Review and comment'}</button><button class="btn sm" data-upd="${p.id}">Ask for an update</button></div>${p.askedAt ? `<div class="tiny muted">Update asked ${esc(fmtDate(p.askedAt))}</div>` : ''}</div>`).join('')}</div>` : '<div class="empty">No proposals yet. Press <b>Check Outlook</b>.</div>'}
    ${missing.length ? `<div class="card" style="margin-top:22px"><h2>Haven’t sent a legacy project (${missing.length})</h2><p class="small">${missing.map((m) => esc(m.name)).join(', ')}</p></div>` : ''}`;
  $$('[data-rev]', el).forEach((b) => b.onclick = () => review(b.dataset.rev));
  $$('[data-upd]', el).forEach((b) => b.onclick = () => updateEmails([b.dataset.upd]));
  $('#p-upd', el).onclick = () => updateEmails(sac.projects.map((p) => p.id));
  $('#p-remind', el).onclick = () => Mail.send({ bcc: missing.map((m) => m.email), subject: `${COUNCIL}: legacy project proposal reminder`, body: `Hi everyone,\n\nA friendly reminder to send me your legacy project proposal. A few paragraphs is plenty: the problem you want to work on, who it helps, any partners, how you'll measure success, and a rough timeline. You can reply with text or attach a document. Working with a partner? Include their name and email.\n\nThanks,` });
  $('#p-graded', el).onclick = gradedManager;
};
const projTitle = (p) => {
  if (p.title) return p.title;
  const t = p.text.match(/(?:title|project)\s*:\s*(.+)/i)?.[1]?.replace(/[.\s]+$/, '');
  const s = p.subject.replace(/^(re:|fw:|fwd:)\s*/i, '').replace(/\b(my|our)?\s*legacy\s*project( proposal)?[:\s-]*/i, '').trim();
  return (t || (s.length > 3 ? s : `Legacy project from ${projectNames(p).split(' ')[0]}`)).slice(0, 80);
};
/* A personal check-in for each project: names the students and their project, asks how it's going and how to help. */
const UPDATE_TEMPLATE = `Hi {names},

I wanted to check in on your legacy project, {project}. How is it going?

A few quick questions:
• What have you gotten done so far?
• What's next, and when?
• Is anything getting in the way?

Most of all, what can I do to help? I can connect you with someone in the Attorney General's office, help find a room or materials, look over a handout or slides, or talk it through before our next meeting.

Thanks for the work you're putting into this.`;
function updateEmail(p) {
  const s = DB().settings;
  const mem = p.members.map((id) => SAC().members.find((m) => m.id === id)).filter(Boolean);
  const full = mem.map((m) => m.name.replace(/ \(sample\)/, ''));
  const first = full.map(firstName);
  const body = (s.updateTemplate || UPDATE_TEMPLATE).replace(/\{names\}/g, joinNames(first) || 'there').replace(/\{fullnames\}/g, joinNames(full)).replace(/\{project\}/g, `“${projTitle(p)}”`).replace(/\s*\{signature\}/g, '');
  return { to: mem.map((m) => m.email), subject: `Checking in: ${projTitle(p)} (${joinNames(full) || p.fromName || 'your legacy project'})`, body };
}
function updateEmails(ids) {
  const s = DB().settings;
  const list = ids.map((id) => SAC().projects.find((p) => p.id === id)).filter(Boolean);
  const draw = () => list.map((p) => { const e = updateEmail(p); return `<div class="item"><div class="body"><b>${esc(projTitle(p))}</b><div class="meta">To ${esc(e.to.join(', ') || p.from)}${p.askedAt ? ` · last asked ${esc(fmtDate(p.askedAt))}` : ''}</div><div class="quote" style="max-height:120px;overflow:auto">${esc(e.body.split('\n').slice(0, 3).join('\n'))}…</div></div><div class="acts"><button class="btn sm" data-pv="${p.id}">Preview</button><button class="btn sm primary" data-go="${p.id}">${Mail.label()}</button></div></div>`; }).join('');
  const md = modal({ title: list.length > 1 ? `Ask ${list.length} projects for an update` : 'Ask for an update', wide: true, body: `<p class="desc">Each project gets its own email, to everyone on it, with their names and project title.</p><details class="card tight flat"><summary><b>Edit the message</b> <span class="small muted">({names}, {fullnames} and {project} fill in)</span></summary><textarea id="up-t" style="min-height:260px;margin-top:8px">${esc(s.updateTemplate || UPDATE_TEMPLATE)}</textarea><div class="row"><button class="btn sm" id="up-save">Save message</button><button class="btn sm" id="up-reset">Back to the original</button></div></details><div id="up-list">${draw()}</div>`, foot: `${list.length > 1 ? `<button class="btn primary" data-all>${Graph.connected ? 'Send all' : `Open all ${list.length} drafts`}</button>` : ''}<button class="btn" data-x>Close</button>` });
  const wire = () => {
    $$('[data-pv]', md.el).forEach((b) => b.onclick = () => { const e = updateEmail(list.find((p) => p.id === b.dataset.pv)); modal({ title: 'Preview', body: dmail(Aide.label, e.to.join(', '), e.subject, `<div style="white-space:pre-wrap">${esc(e.body)}</div>`) }); });
    $$('[data-go]', md.el).forEach((b) => b.onclick = async () => { const p = list.find((x) => x.id === b.dataset.go); const e = updateEmail(p); await Mail.send({ to: e.to.length ? e.to : [p.from], subject: e.subject, body: e.body }); p.askedAt = today(); Store.save(); $('#up-list', md.el).innerHTML = draw(); wire(); });
  };
  wire();
  $('#up-save', md.el).onclick = () => { s.updateTemplate = $('#up-t', md.el).value; Store.save(); $('#up-list', md.el).innerHTML = draw(); wire(); toast('Message saved'); };
  $('#up-reset', md.el).onclick = () => { s.updateTemplate = ''; $('#up-t', md.el).value = UPDATE_TEMPLATE; Store.save(); $('#up-list', md.el).innerHTML = draw(); wire(); };
  const all = $('[data-all]', md.el); if (all) all.onclick = async () => { for (const p of list) { const e = updateEmail(p); await Mail.send({ to: e.to.length ? e.to : [p.from], subject: e.subject, body: e.body }); p.askedAt = today(); } Store.save(); md.close(); render(); };
}
function review(id) {
  const p = SAC().projects.find((x) => x.id === id);
  const s = suggestFeedback(p);
  if (!p.comments) p.comments = s.text;
  const to = p.members.map((mid) => SAC().members.find((m) => m.id === mid)?.email).filter(Boolean);
  const md = modal({ title: projTitle(p), wide: true, body: `<div class="grid2"><div><h4>Proposal from ${esc(projectNames(p))}</h4>${p.attachment ? `<p class="tiny">From the attachment ${esc(p.attachment)}</p>` : ''}<div class="quote" style="max-height:340px;overflow:auto">${esc(p.text)}</div>
      <div class="ai"><b>Rubric check.</b> Has: ${esc(s.hits.join(', ') || 'none yet')}. Missing: ${esc(s.miss.join(', ') || 'nothing')}.${s.similar ? `<br><b>Closest past proposal:</b> “${esc(s.similar.title)}”. You wrote: <i>${esc(s.similar.comments)}</i>` : ''}</div></div>
    <div><div class="field"><label for="rv-t">Project title</label><input id="rv-t" value="${esc(projTitle(p))}"></div><div class="field"><label for="rv-c">Comments to send (edit freely)</label><textarea id="rv-c" style="min-height:330px">${esc(p.comments)}</textarea></div>
      <div class="row"><button class="btn sm" id="rv-re">Re-draft</button><button class="btn sm" id="rv-ai">Copy prompt for Claude</button></div>
      <p class="tiny muted">Sends to ${esc(to.join(', ') || p.from)}.</p></div></div>`,
    foot: `<button class="btn primary" data-send>${Mail.label()}</button><button class="btn" data-draft>Save draft</button><label class="check" style="margin-left:8px"><input type="checkbox" id="rv-ex" checked> Keep these comments with my past comments</label><button class="btn" data-x style="margin-left:auto">Close</button>` });
  const keep = () => { p.comments = $('#rv-c', md.el).value; const t = $('#rv-t', md.el).value.trim(); if (t) p.title = t; };
  $('#rv-re', md.el).onclick = () => { $('#rv-c', md.el).value = suggestFeedback(p).text; };
  $('#rv-ai', md.el).onclick = () => copyText(claudePrompt(p));
  $('[data-draft]', md.el).onclick = () => { keep(); p.status = p.status === 'sent' ? 'sent' : 'drafted'; Store.save(); md.close(); render(); };
  $('[data-send]', md.el).onclick = async () => {
    keep();
    await Mail.send({ to: to.length ? to : [p.from], subject: `RE: ${p.subject}`, body: p.comments });
    p.status = 'sent'; p.sentAt = today();
    if ($('#rv-ex', md.el).checked) SAC().graded.push({ id: 'g-' + uid(), title: projTitle(p) + ` (${new Date().getFullYear()})`, text: p.text, comments: p.comments.replace(/^Hi.*\n+/, '').trim() });
    Store.save(); md.close(); render();
  };
}
function gradedManager() {
  const g = SAC().graded;
  const md = modal({ title: 'Comments on past proposals', wide: true, body: `<p class="desc">Your comments on earlier proposals. Apis uses them to draft new comments in your voice. Add last year's here; every proposal you send feedback on can be added automatically.</p>
    ${g.map((x) => `<div class="item"><div class="body"><b>${esc(x.title)}</b>${S(x)}<div class="small">${esc(x.text)}</div><div class="quote">${esc(x.comments)}</div></div><button class="btn sm danger" data-del="${x.id}">Remove</button></div>`).join('') || '<div class="empty">None yet.</div>'}
    <hr><h4>Add one</h4><div class="field"><label for="gm-t">Title</label><input id="gm-t"></div>
    <div class="field"><label for="gm-x">Proposal text</label><textarea id="gm-x"></textarea></div><div class="field"><label for="gm-c">Your comments</label><textarea id="gm-c"></textarea></div>`,
    foot: `<button class="btn primary" data-add>Add</button><button class="btn" data-x>Close</button>` });
  $$('[data-del]', md.el).forEach((b) => b.onclick = () => { SAC().graded = g.filter((x) => x.id !== b.dataset.del); Store.save(); md.close(); gradedManager(); });
  $('[data-add]', md.el).onclick = () => { const v = (k) => $('#gm-' + k, md.el).value.trim(); if (!v('x')) return toast('Add the proposal text'); g.push({ id: 'g-' + uid(), title: v('t') || 'Past proposal', text: v('x'), comments: v('c') }); Store.save(); md.close(); gradedManager(); };
}

TEN.meetings = async (el) => {
  const meets = await sacMeetings(addDays(today(), -45), addDays(today(), 120));
  const up = meets.filter((m) => m.date >= today()), past = meets.filter((m) => m.date < today());
  const mem = activeMembers();
  el.innerHTML = `<div class="spread" style="margin-bottom:14px"><p class="lede" style="margin:0">Council meetings are the events on your calendar with “Student Advisory Council” in the title. Each one gets a reminder a week before and the morning of, BCC’d to every active member, with its agenda${Graph.connected ? '' : '. Until Outlook is connected, each reminder opens as a draft for you to send'}.</p><button class="btn primary" id="m-new">Schedule a meeting</button></div>
  ${up.length ? up.map((ev) => `<div class="card"><div class="spread"><div><h3 style="margin:0">${esc(fmtLong(ev.date))}</h3><div class="small">${esc(fmtTime(ev.start))}–${esc(fmtTime(ev.end))} · ${esc(ev.location)}${S(ev)}</div></div><div class="row">${outlookPill(ev)}<button class="btn sm" data-agm="${ev.id}">${hasAgenda(ev.id) ? ui('check') : ''}Agenda</button><button class="btn sm" data-roll="${ev.date.slice(0, 7)}">Roll</button></div></div>
    <div class="tablewrap" style="margin-top:12px"><table class="t"><thead><tr><th>Reminder</th><th>Goes out</th><th>Status</th><th></th></tr></thead><tbody>
    ${['week', 'day'].map((k) => `<tr><td>${k === 'week' ? 'One week before' : 'Morning of'}</td><td>${esc(fmtDate(k === 'week' ? addDays(ev.date, -7) : ev.date))}</td><td>${reminderState(ev, k)}</td><td><button class="btn sm" data-prev="${ev.id}:${k}">Preview</button> <button class="btn sm primary" data-send="${ev.id}:${k}" ${mem.length ? '' : 'disabled'}>${Graph.connected ? 'Send now' : 'Open draft'}</button></td></tr>`).join('')}
    </tbody></table></div></div>`).join('') : '<div class="empty">No upcoming council meetings on your calendar.</div>'}
  ${past.length ? `<div class="card"><h2>Past meetings</h2>${past.map((ev) => `<div class="item"><div class="body">${esc(fmtLong(ev.date))}${S(ev)}<div class="meta">${esc(ev.location)}</div></div><div class="acts"><button class="btn sm" data-agm="${ev.id}">${hasAgenda(ev.id) ? ui('check') : ''}Agenda</button><button class="btn sm" data-roll="${ev.date.slice(0, 7)}">Roll</button><button class="btn sm primary" data-rpm="${ev.id}">${AG()[ev.id]?.report?.sentAt ? 'Report sent' : 'Refreshment report'}</button></div></div>`).join('')}</div>` : ''}`;
  const find = (id) => meets.find((m) => m.id === id);
  $$('[data-prev]', el).forEach((b) => b.onclick = () => { const [id, k] = b.dataset.prev.split(':'); const e = meetingEmail(find(id), k); modal({ title: 'Reminder preview', body: dmail(Aide.label, `BCC: ${mem.length} members`, e.subject, `<div style="white-space:pre-wrap">${esc(e.body)}</div>`) }); });
  $$('[data-send]', el).forEach((b) => b.onclick = async () => { const [id, k] = b.dataset.send.split(':'); const ev = find(id); const e = meetingEmail(ev, k); await Mail.send({ bcc: mem.map((m) => m.email), ...e }); SAC().sentReminders[ev.id + ':' + k] = today(); Store.save(); render(); });
  $$('[data-roll]', el).forEach((b) => b.onclick = () => { UI.rollMonth = b.dataset.roll; UI.rollYear = schoolYearStart(b.dataset.roll + '-01'); go('teneral-roll'); });
  $$('[data-agm]', el).forEach((b) => b.onclick = () => openAgenda(find(b.dataset.agm), 'council', { emailTo: () => ({ bcc: mem.map((m) => m.email) }) }));
  $$('[data-rpm]', el).forEach((b) => b.onclick = () => openReport(find(b.dataset.rpm), 'council'));
  $('#m-new', el).onclick = () => { const d = nextSacMeeting(today()); newEvent({ council: true, cal: 'mine', kind: 'Meeting', subject: `${COUNCIL} monthly meeting`, date: d, start: '16:30', end: '17:30', location: 'Utah State Capitol, Capitol Boardroom', zoom: true, notes: 'Students who live far from Salt Lake City can join virtually.' }); };
};
TEN.outreach = (el) => {
  const sch = SAC().schools, s = DB().settings;
  const q = (UI.oq || '').toLowerCase();
  const list = sch.filter((x) => !q || `${x.name} ${x.district} ${x.city}`.toLowerCase().includes(q));
  const withMail = list.filter((x) => x.email && !x.sentAt);
  const formUrl = publicUrl('apply.html').href, adDefault = `Hello,\n\nThe Office of the Utah Attorney General is recruiting high school students for the ${SAC_NAME} for ${COHORT.label}. Members meet monthly with the Attorney General and office leaders, learn how the office protects Utahns, and complete a legacy project that serves their community.\n\nHigh school juniors and seniors from anywhere in Utah may apply. The application is here:\n${formUrl}\n\nWould you please share this with students who would be a good fit, or post it in your school newsletter? A flyer is attached.\n\nThank you,`;
  const adText = s.adText ? s.adText.replace(/https?:\/\/\S+\/apply(?:\.html)?(?=\s|$)/g, () => formUrl) : adDefault; // the link is always the public one
  el.innerHTML = `<div class="grid2"><div class="card"><h2>The advertisement</h2><p class="desc">Goes to school counseling offices by BCC, in batches of 50 so Outlook doesn't block it.</p>
    <div class="field"><label for="o-subj">Subject</label><input id="o-subj" value="${esc(s.adSubject || `Recruiting students for the ${SAC_NAME}`)}"></div><div class="field"><label for="o-text">Message</label><textarea id="o-text" style="min-height:260px">${esc(adText)}</textarea></div>
    <button class="btn primary" id="o-send" ${withMail.length ? '' : 'disabled'}>${Graph.connected ? 'Send' : 'Open draft'} to the next ${Math.min(50, withMail.length)} schools</button> <span class="small muted">${withMail.length} not yet contacted</span></div>
    <div class="card"><h2>Utah high schools</h2><p class="desc">Load the state’s list: on the Utah State Board of Education’s <a href="https://schools.utah.gov/schoolsdirectory" target="_blank" rel="noopener">Utah Schools Directory</a>, show the email column, export to CSV and import it here. Apis keeps schools that teach grade 12. Add counselor emails where the directory only has a principal.</p>
    <div class="row"><label class="btn">Import directory CSV<input type="file" id="o-csv" accept=".csv" hidden></label><button class="btn" id="o-add">Add a school</button><button class="btn" id="o-exp">Export</button></div>
    <div class="grid3" style="margin-top:14px"><div class="stat"><b>${sch.length}</b><span>schools</span></div><div class="stat"><b>${sch.filter((x) => x.email).length}</b><span>with an email</span></div><div class="stat"><b>${sch.filter((x) => x.sentAt).length}</b><span>contacted</span></div></div></div></div>
    <div class="filters"><div class="field grow" style="flex:1"><label for="oq">Search schools</label><input id="oq" type="search" value="${esc(UI.oq || '')}"></div></div>
    ${list.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>School</th><th>District</th><th>City</th><th>Email</th><th>Contacted</th></tr></thead><tbody>${list.map((x) => `<tr><td><b>${esc(x.name)}</b>${S(x)}</td><td>${esc(x.district)}</td><td>${esc(x.city)}</td><td><input data-sem="${x.id}" type="email" value="${esc(x.email)}" placeholder="add an email"></td><td>${x.sentAt ? `<span class="pill ok">${esc(fmtDate(x.sentAt))}</span>` : '<span class="pill muted">no</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No schools yet.</div>'}`;
  $('#o-subj', el).oninput = (e) => { s.adSubject = e.target.value; Store.save(); };
  $('#o-text', el).oninput = (e) => { s.adText = e.target.value; Store.save(); };
  const oq = $('#oq', el); oq.oninput = () => { UI.oq = oq.value; TEN.outreach(el); const n = $('#oq', el); n.focus(); n.setSelectionRange(oq.value.length, oq.value.length); };
  $$('[data-sem]', el).forEach((i) => i.onchange = () => { sch.find((x) => x.id === i.dataset.sem).email = i.value.trim(); Store.save(); });
  $('#o-send', el).onclick = async () => { const batch = withMail.slice(0, 50); await Mail.send({ to: [Aide.email].filter(Boolean), bcc: batch.map((x) => x.email), subject: $('#o-subj', el).value, body: $('#o-text', el).value }); batch.forEach((x) => x.sentAt = today()); Store.save(); render(); };
  $('#o-add', el).onclick = () => { sch.push({ id: 's-' + uid(), name: 'New school', district: '', city: '', email: '' }); Store.save(); render(); };
  $('#o-exp', el).onclick = () => download('student-advisory-council-schools.csv', toCSV(sch, ['name', 'district', 'city', 'email', 'sentAt']));
  $('#o-csv', el).onchange = async (e) => {
    const rows = parseCSV(await e.target.files[0].text()); let n = 0;
    const col = (r, ...ks) => { for (const k of Object.keys(r)) if (ks.some((x) => k.toLowerCase().includes(x))) return r[k]; return ''; };
    for (const r of rows) {
      const name = col(r, 'school name', 'institution', 'name'); if (!name) continue;
      const hi = col(r, 'high grade', 'grade high', 'highest', 'grades'); const type = col(r, 'type', 'level');
      if (hi && !/12/.test(hi) && !/high/i.test(type + name)) continue;
      if (sch.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
      sch.push({ id: 's-' + uid(), name, district: col(r, 'district', 'lea'), city: col(r, 'city'), email: col(r, 'email'), sentAt: null }); n++;
    }
    Store.save(); toast(`Added ${plural(n, 'school')}`); render();
  };
};

DEMOS.teneral = {
  title: 'Teneral',
  steps: () => {
    const s = sampleSac(), meet = nextSacMeeting(today());
    return [
      ['Students apply on the website', 'Student', `<p>In August, students fill out the council application on Apis's own public page (no Microsoft Form needed). The form gives them a link to send to their parent for the permission form.</p><div class="card tight"><b>Grace Okafor</b> · Hillcrest High School · Senior <span class="pill gold">Waiting on parent</span></div>`],
      ['Parents sign online', 'Parent', `<p>The permission form is the official ${COHORT.label} form. Parents type their names, sign with a finger or mouse (or type their name), pick the photo release option, and get the signed PDF. Apis matches it to the student and marks the photo choice on the roster.</p><div class="card tight"><b>Emma Larsen</b> <span class="pill ok">Signed online</span> <span class="pill ok">Photos OK</span></div>`],
      ['Approve or decline, then send them all at once', 'You', `<p>Approving creates the member's profile with their school, parent contact and slip status. When you've decided, <b>Send all</b> sends every approval or every decline: a separate email to each student with their name in it. You can edit both emails and add links.</p>`],
      ['Roll, once a month', 'You', `<p>On the <b>Roll</b> tab, tap Present, Virtual or Absent for each student at the monthly meeting. The year-at-a-glance grid shows every month and each student's attendance rate.</p>`],
      ['Legacy projects become tiles', 'Apis + Outlook', `<p>Proposals sent as email text or as an attachment become tiles with each student's name and email (a partner named in the email is added to the tile).</p><div class="ptile new" style="max-width:420px"><h3>Know Your Rights Before You Drive</h3><div class="who"><b>Mia Patel</b><br><b>Lucas Fernandez</b></div><div class="tiny">Attachment: Patel-Fernandez Legacy Proposal.docx</div></div>`],
      ['A personal check-in for every project', 'You', `<p><b>Ask every project for an update</b> writes one email per project, to everyone on it, by name and project title, asking how it's going and what you can do to help.</p>${dmail(Aide.label, 'mia.patel@…; lucas.fernandez@…', 'Checking in: Know Your Rights Before You Drive (Mia Patel and Lucas Fernandez)', 'Hi Mia and Lucas,<br><br>I wanted to check in on your legacy project, “Know Your Rights Before You Drive.” How is it going?…<br><br>Most of all, what can I do to help?')}`],
      ['Suggested comments in your voice', 'Apis', `<p>Apis checks each proposal against a rubric and quotes your comments on the most similar past proposal. You edit and send.</p>`],
      ['Agenda, then the refreshment report', 'You', `<p><b>Schedule a meeting</b> puts it on your Outlook calendar and emails every member by BCC with the Zoom link. Build the <b>agenda</b> from the council template; it goes into the reminders. After the meeting, the <b>refreshment report</b> sends the executive assistant the roll and the agenda for purchase-card approval.</p>`],
      ['Meeting reminders, on time', 'Apis + Outlook calendar', `<p>Your next council meeting comes from your calendar. Apis sends the reminder a week before and the morning of to every active member.</p>${dmail(Aide.label, 'BCC: all members', meetingEmail({ date: meet, start: '16:30', end: '17:30', location: 'Utah State Capitol, Capitol Boardroom' }, 'week').subject, 'Hi everyone, our next council meeting is one week from today...')}`],
      ['Recruit statewide', 'You', `<p>Import the state's school directory and send the recruiting advertisement to every high school's counseling office, 50 at a time, tracking who has been contacted.</p>`],
    ];
  },
};
