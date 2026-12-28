/* Swarm: the AG vehicle (its details, what's due, and how to fuel, maintain and handle emergencies) and the weekly mileage log
   built from the AG's calendar, written to the shared workbook on SharePoint. */
'use strict';
const SW = () => DB().swarm;
const HOME = 'House (Cottonwood Heights)', CAPITOL = 'Utah State Capitol', AIRPORT = 'Salt Lake City International Airport';
const allPlaces = () => Object.assign({}, PLACES, Object.fromEntries(Object.entries(SW().places).map(([k, v]) => [k, [v.lat, v.lng, v.aliases || []]])));
function resolvePlace(loc) {
  if (!loc) return null;
  const t = loc.toLowerCase(); let best = null, len = 0;
  for (const [name, [, , al]] of Object.entries(allPlaces())) for (const a of [name.toLowerCase(), ...al]) if (a && t.includes(a) && a.length > len) { best = name; len = a.length; }
  return best;
}
const legKey = (a, b) => [a, b].sort().join(' | ');
function hav(a, b) { const R = 3958.8, r = (x) => x * Math.PI / 180; const [la1, lo1] = a, [la2, lo2] = b; const h = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
function miles(a, b) { // a, b: place names or raw locations
  const o = SW().overrides[legKey(a, b)]; if (o != null) return { mi: +o, how: 'yours' };
  const g = SW().gmiles?.[legKey(a, b)]; if (g != null) return { mi: +g, how: 'google' };
  const P = allPlaces(); if (P[a] && P[b]) return { mi: Math.round(hav(P[a], P[b]) * 1.2 * 10) / 10, how: 'estimate' };
  return { mi: null, how: 'unknown' };
}
function excluded(a, b) {
  const k = legKey(a, b);
  if (k === legKey(HOME, CAPITOL)) return "House ↔ Capitol is the AG's commute";
  if (k === legKey(HOME, AIRPORT)) return 'House ↔ airport is not counted';
  if (a === b) return 'Same place';
  return '';
}
const drives = (e) => { const o = SW().drive?.[e.id]; if (o != null) return o; return !!e.location && !VIRTUAL.test(e.location); };
/* The rules: each driving day starts at the House unless an earlier event that day says otherwise, goes event to event,
   and returns to the House. Every leg counts (there and back) except House↔Capitol and House↔airport. */
function buildLegs(events) {
  const byDay = {};
  for (const e of events.filter(drives)) (byDay[e.date] = byDay[e.date] || []).push(e);
  const legs = [];
  for (const [date, evs] of Object.entries(byDay).sort()) {
    evs.sort((a, b) => a.start.localeCompare(b.start));
    let prev = HOME, prevLabel = DB().settings.homeLabel;
    for (const e of evs) {
      const place = resolvePlace(e.location) || e.location;
      const label = place === HOME ? DB().settings.homeLabel : shortLoc(e.location, place);
      legs.push(mkLeg(date, prev, prevLabel, place, label, e.subject, e));
      prev = place; prevLabel = label;
    }
    if (prev !== HOME) legs.push(mkLeg(date, prev, prevLabel, HOME, DB().settings.homeLabel, 'Return to ' + DB().settings.homeLabel, null));
  }
  return legs;
}
const shortLoc = (loc, place) => PLACES[place] || SW().places[place] ? place : loc.split(',').slice(0, 2).join(',');
function mkLeg(date, a, aLabel, b, bLabel, purpose, ev) {
  const m = miles(a, b), why = excluded(a, b);
  const key = `${date}|${a}|${b}|${purpose}`;
  return { key, date, from: a, fromLabel: aLabel, to: b, toLabel: bLabel, purpose, ev, mi: m.mi, how: m.how, why, logged: SW().logged.includes(key) };
}

/* Google Maps: driving miles come from the office backend (lib/apis.js) once a Google Maps key is
   in the site's settings (GOOGLE_MAPS_KEY). Until then, Swarm estimates (straight line × 1.2) and "Open in Google Maps" links still work. */
const Maps = {
  on: false,
  async init() { try { const r = await fetch('api/maps/miles?ping=1'); this.on = r.ok && !!(await r.json()).ok; } catch { this.on = false; } },
  q(place) { const P = allPlaces(); return P[place] ? `${P[place][0]},${P[place][1]}` : place; },
  dirUrl(stops) { // Google Maps directions link (free, no key): origin → waypoints → destination
    const s = stops.map((p) => this.q(p)); const u = new URLSearchParams({ api: '1', origin: s[0], destination: s.at(-1), travelmode: 'driving' });
    if (s.length > 2) u.set('waypoints', s.slice(1, -1).join('|'));
    return 'https://www.google.com/maps/dir/?' + u.toString();
  },
  embedUrl(stops) { const k = DB().settings.mapsEmbedKey; if (!k) return ''; const s = stops.map((p) => this.q(p)); const u = new URLSearchParams({ key: k, origin: s[0], destination: s.at(-1), mode: 'driving' }); if (s.length > 2) u.set('waypoints', s.slice(1, -1).join('|')); return 'https://www.google.com/maps/embed/v1/directions?' + u.toString(); },
  async fill(legs) { // ask Google for any leg without a saved or Google distance
    if (!this.on) return 0; let n = 0;
    for (const l of legs) { const k = legKey(l.from, l.to); if (l.why || SW().overrides[k] != null || SW().gmiles[k] != null) continue;
      try { const r = await fetch(`api/maps/miles?from=${encodeURIComponent(this.q(l.from))}&to=${encodeURIComponent(this.q(l.to))}`); const j = await r.json(); if (r.ok && j.miles != null) { SW().gmiles[k] = Math.round(j.miles * 10) / 10; n++; } } catch {} }
    if (n) Store.save(); return n;
  },
};
Maps.init();

PAGES.swarm = {
  title: 'Swarm',
  render(el) {
    const due = dueItems().length;
    const st = subtabs('swarm', [['mileage', 'Weekly mileage'], ['vehicle', 'The vehicle', due || '', due > 0], ['howto', 'How to'], ['places', 'Places & maps']], 'mileage');
    el.innerHTML = phead('swarm', markTile('swarm'), 'Swarm', `The AG vehicle, and the week’s driving worked out from the calendar for <b>${esc(DB().settings.mileageWorkbook)}</b>.`) + st.html + '<div id="sw-body"></div>';
    SWP[st.cur]($('#sw-body', el));
  },
};
const SWP = {};
const swWeek = () => UI.swWeek || (((new Date().getDay() + 6) % 7) < 2 ? addDays(weekStart(today()), -7) : weekStart(today())); // Mon/Tue: last week; otherwise this week
SWP.mileage = async (el) => {
  const mon = swWeek(), sun = addDays(mon, 6);
  el.innerHTML = '<p class="muted">Reading the AG’s calendar…</p>';
  const evs = (await Graph.events('ag', mon, sun)).filter((e) => e.date <= today());
  let legs = buildLegs(evs);
  if (await Maps.fill(legs)) legs = buildLegs(evs);
  const counted = legs.filter((l) => !l.why), total = counted.reduce((s, l) => s + (l.mi || 0), 0), unknown = counted.filter((l) => l.mi == null).length;
  const toLog = counted.filter((l) => !l.logged && l.mi != null);
  const logged = counted.filter((l) => l.logged).length;
  const cols = DB().settings.mileageColumns.split(',').map((c) => c.trim());
  const sheets = [...new Set(toLog.map((l) => sheetFor(l.date)))];
  el.innerHTML = `<div class="filters">${weekNav(mon, { nextOff: sun >= today(), todayBtn: false })}
     <span style="flex:1"></span><button class="btn primary" id="sw-add" ${toLog.length && !unknown ? '' : 'disabled'}>Add ${plural(toLog.length, 'trip')} to ${esc(sheets.join(' and ') || 'the log')}</button><button class="btn" id="sw-copy" ${toLog.length ? '' : 'disabled'}>Copy rows for Excel</button><button class="btn" id="sw-csv">CSV</button>${SHARE_LINK.test(DB().settings.mileageUrl) ? `<a class="btn" href="${esc(DB().settings.mileageUrl)}" target="_blank" rel="noopener">${ui('external')}Open in Excel</a>` : `<a class="btn" href="#apiary-settings">${ui('external')}Add the SharePoint link</a>`}</div>
    <div class="grid4" style="margin-bottom:18px"><div class="stat"><b>${total.toFixed(1)}</b><span>miles this week</span></div><div class="stat"><b>${counted.length}</b><span>legs counted${logged ? ` · ${logged} already in the log` : ''}</span></div><div class="stat"><b>${legs.length - counted.length}</b><span>legs left out by rule</span></div><div class="stat ${unknown ? 'warn' : ''}"><b>${unknown}</b><span>need miles from you</span></div></div>
    <details class="card tight"><summary><b>The rules Swarm follows</b></summary><ul class="small"><li>Update the log <b>once a week</b>. On Monday and Tuesday this page opens on last week.</li><li>Uses the <b>${esc(AG_NAME)}</b> calendar in your Outlook, not your personal calendar.</li><li>If nothing comes before an event that day, the trip starts at the AG’s house in Cottonwood Heights, written as “${esc(DB().settings.homeLabel)}”.</li><li>Goes event to event in time order, then back to the house: there and back both count.</li><li>Never counts House ↔ Capitol or House ↔ airport.</li><li>Leaves out Teams, Zoom and phone meetings. Untick any event the AG didn’t drive to.</li><li>${Maps.on ? 'Miles come from Google Maps driving distance.' : 'Miles are estimates until Google Maps is connected (see Places &amp; maps).'} Type over any number and Swarm remembers it for that pair of places.</li><li>Rows go on the sheet for the month of each trip (${esc(DB().settings.mileageSheetPattern)}), so a week that spans two months lands on both.</li></ul></details>
    ${legs.length ? Object.entries(legs.reduce((a, l) => ((a[l.date] = a[l.date] || []).push(l), a), {})).map(([d, ls]) => { const stops = [ls[0].from, ...ls.map((l) => l.to)]; return `<div class="card tight"><div class="spread"><h3>${esc(fmtLong(d))}</h3><a class="btn sm" href="${esc(Maps.dirUrl(stops))}" target="_blank" rel="noopener">${ICON.map} Day’s route in Google Maps</a></div>${Maps.embedUrl(stops) ? `<iframe class="mapframe" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${esc(Maps.embedUrl(stops))}" title="Route for ${esc(fmtDate(d))}"></iframe>` : ''}<div class="tablewrap"><table class="t"><thead><tr><th>Start</th><th>Destination</th><th>Purpose</th><th class="r">Miles</th><th>Status</th></tr></thead><tbody>
      ${ls.map((l) => `<tr class="${l.why ? 'off' : ''}"><td>${esc(l.fromLabel)}</td><td>${esc(l.toLabel)}</td><td>${esc(l.purpose)}${S(l.ev)}</td>
      <td class="r"><input data-mi="${esc(legKey(l.from, l.to))}" type="number" step="0.1" min="0" value="${l.mi ?? ''}" placeholder="miles" style="width:96px;text-align:right"><div class="tiny muted">${{ estimate: 'estimate', yours: 'saved', google: 'Google Maps' }[l.how] || 'unknown place'}</div></td>
      <td>${l.why ? `<span class="small muted">${esc(l.why)}</span>` : l.logged ? '<span class="pill ok">In the log</span>' : '<span class="pill gold">To add</span>'}</td></tr>`).join('')}</tbody></table></div></div>`; }).join('') : '<div class="empty">No driving on the AG’s calendar this week.</div>'}
    <div class="card"><h2>Events this week</h2><p class="desc">Untick anything the AG didn’t drive to (flights, events someone else drove to, cancellations).</p>${evs.map((e) => `<label class="check"><input type="checkbox" data-dr="${e.id}" ${drives(e) ? 'checked' : ''}><span><b>${esc(fmtDate(e.date))} ${esc(fmtTime(e.start))}</b> ${esc(e.subject)}${S(e)} <span class="small muted">${esc(e.location || 'no location')}</span></span></label>`).join('') || '<p class="muted">None.</p>'}</div>`;
  $$('[data-wk]', el).forEach((b) => b.onclick = () => { UI.swWeek = addDays(mon, +b.dataset.wk); SWP.mileage(el); });
  $$('[data-mi]', el).forEach((i) => i.onchange = () => { if (i.value === '') delete SW().overrides[i.dataset.mi]; else SW().overrides[i.dataset.mi] = +i.value; Store.save(); SWP.mileage(el); });
  $$('[data-dr]', el).forEach((c) => c.onchange = () => { SW().drive = SW().drive || {}; SW().drive[c.dataset.dr] = c.checked; Store.save(); SWP.mileage(el); });
  const row = (l) => ({ Date: `${+l.date.slice(5, 7)}/${+l.date.slice(8)}/${l.date.slice(0, 4)}`, Start: l.fromLabel, Destination: l.toLabel, Purpose: l.purpose, Miles: l.mi });
  const rows = toLog.map(row);
  const tsv = (rs) => rs.map((r) => cols.map((c) => r[c] ?? '').join('\t')).join('\n');
  $('#sw-copy', el).onclick = () => copyText(tsv(rows));
  $('#sw-csv', el).onclick = () => download(`mileage-week-of-${mon}.csv`, toCSV(counted.map(row), cols));
  $('#sw-add', el).onclick = async () => {
    const bySheet = {}; for (const l of toLog) (bySheet[sheetFor(l.date)] = bySheet[sheetFor(l.date)] || []).push(l);
    if (!Graph.connected) {
      modal({ title: 'Outlook and Excel aren’t connected yet', body: `<p>Once connected, these ${rows.length} rows go straight onto ${Object.keys(bySheet).map((k) => `the <b>${esc(k)}</b> sheet`).join(' and ')} of <b>${esc(DB().settings.mileageWorkbook)}</b>. For now, copy them and paste into the first empty row${Object.keys(bySheet).length > 1 ? ' of each sheet' : ''}.</p>${Object.entries(bySheet).map(([sh, ls]) => `<h4>${esc(sh)}</h4><div class="tablewrap"><table class="t"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${ls.map(row).map((x) => `<tr>${cols.map((c) => `<td>${esc(x[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div><button class="btn sm" data-cps="${esc(sh)}" style="margin-top:6px">Copy ${esc(sh)} rows</button>`).join('')}`, foot: `<button class="btn primary" data-done>Mark these as added</button><button class="btn" data-x>Cancel</button>` }).el.querySelectorAll('[data-cps],[data-done]').forEach((b) => b.onclick = async (e) => {
        if (b.dataset.cps) return copyText(tsv(bySheet[b.dataset.cps].map(row)));
        SW().logged.push(...toLog.map((l) => l.key)); Store.save(); e.target.closest('.scrim').remove(); SWP.mileage(el);
      });
      return;
    }
    let ok = true;
    for (const [sh, ls] of Object.entries(bySheet)) { const r = await Graph.excelAppend(DB().settings.mileageUrl, sh, ls.map(row).map((x) => cols.map((c) => x[c] ?? ''))); if (r.ok) SW().logged.push(...ls.map((l) => l.key)); else { ok = false; toast('Excel refused: ' + r.error); } }
    Store.save(); if (ok) toast(`Added ${plural(rows.length, 'row')}`); SWP.mileage(el);
  };
};
function sheetFor(date) { const d = parseYmd(date); return DB().settings.mileageSheetPattern.replace('{Month}', d.toLocaleDateString('en-US', { month: 'long' })).replace('{MM}', pad(d.getMonth() + 1)).replace('{YYYY}', d.getFullYear()); }

/* ---------- the vehicle ----------
   Kept deliberately free of anything sensitive: no VIN, no fuel-card number, no PIN, no codes. Those stay with the
   vehicle and with State Fleet. */
const VEH = () => { if (!SW().vehicle) SW().vehicle = { name: 'AG vehicle' }; return SW().vehicle; };
const FLEET_PM = 'https://fleet.utah.gov/motor-pool/maintenance-repair/';
function dueItems() {
  const v = SW().vehicle, out = []; if (!v) return out;
  if (v.regExpires && daysUntil(v.regExpires) <= 45) out.push([`Registration ${daysUntil(v.regExpires) < 0 ? 'expired' : 'expires'} ${fmtDate(v.regExpires)}`, daysUntil(v.regExpires) < 0, 'Renew it, then put the new card in the glovebox.']);
  const byMiles = v.nextMiles && v.odometer && v.nextMiles - v.odometer <= 500, byDate = v.nextDate && daysUntil(v.nextDate) <= 14;
  if (byMiles || byDate) out.push([`Scheduled service due ${[v.nextMiles && `at ${(+v.nextMiles).toLocaleString()} miles`, v.nextDate && `by ${fmtDate(v.nextDate)}`].filter(Boolean).join(' or ')}`, (v.nextMiles && v.odometer >= v.nextMiles) || (v.nextDate && daysUntil(v.nextDate) < 0), 'Call the Vehicle Service Center to set it up, on a day with no driving.']);
  if (!v.nextMiles && !v.nextDate) out.push(['Next scheduled service isn’t recorded', false, 'Look it up on fleet.utah.gov with the vehicle’s FO number, then add it under Edit.']);
  if (v.washLast && daysUntil(v.washLast) <= -14) out.push([`Due for a wash (last ${fmtDate(v.washLast)})`, false, '']);
  return out;
}
SWP.vehicle = (el) => {
  const v = VEH(), due = dueItems();
  const kv = [['Vehicle', [v.year, v.color, v.make, v.model].filter(Boolean).join(' ')], ['Plate', v.plate], ['Fleet number (FO#)', v.fo], ['Odometer', v.odometer ? (+v.odometer).toLocaleString() + ' mi' : ''], ['Registration expires', fmtDate(v.regExpires)], ['Insurance', v.insurance], ['Next scheduled service', [v.nextMiles && `${(+v.nextMiles).toLocaleString()} mi`, v.nextDate && fmtDate(v.nextDate)].filter(Boolean).join(' or ')], ['Usually parked', v.parkedAt], ['Keys', v.keys], ['Last wash', fmtDate(v.washLast)]];
  el.innerHTML = `${due.length ? `<div class="card"><h2>Needs attention</h2>${due.map(([t, late, how]) => `<div class="item"><div class="body"><b>${esc(t)}</b>${how ? `<div class="meta">${esc(how)}</div>` : ''}</div><span class="pill ${late ? 'warn' : 'gold'}">${late ? 'overdue' : 'soon'}</span></div>`).join('')}</div>` : ''}
    <div class="card"><div class="spread"><h2>${esc(v.name || 'AG vehicle')}${S(v)}</h2><span class="row"><button class="btn sm" id="v-odo">Update odometer</button><button class="btn sm" id="v-ed">Edit</button></span></div>
      <div class="kv">${kv.map(([k, x]) => `<div><span>${k}</span><b>${esc(x || '—')}</b></div>`).join('')}</div>
      ${v.notes ? `<p class="small" style="margin-top:12px">${esc(v.notes)}</p>` : ''}
      <p class="tiny muted" style="margin-top:10px">Apis never stores the VIN, the fuel-card number, PINs or codes. <a href="${FLEET_PM}" target="_blank" rel="noopener">Check the next service on fleet.utah.gov</a> with the FO number.</p></div>
    ${HOWTO_CONTACTS()}`;
  $('#v-ed', el).onclick = editVehicle;
  $('#v-odo', el).onclick = () => { const md = modal({ title: 'Update odometer', body: `<div class="field"><label for="od">Odometer now</label><input id="od" type="number" value="${esc(v.odometer || '')}" inputmode="numeric"></div>`, foot: '<button class="btn primary" data-save>Save</button>' }); $('[data-save]', md.el).onclick = () => { const o = +$('#od', md.el).value; if (o) { v.odometer = o; Store.save(); } md.close(); render(); }; };
};
function editVehicle() {
  const v = VEH();
  const F = [['name', 'Name'], ['year', 'Year'], ['make', 'Make'], ['model', 'Model'], ['color', 'Color'], ['plate', 'Plate'], ['fo', 'Fleet number (FO#)'], ['regExpires', 'Registration expires', 'date'], ['insurance', 'Insurance'], ['odometer', 'Odometer', 'number'], ['nextMiles', 'Next scheduled service (miles)', 'number'], ['nextDate', 'Next scheduled service (date)', 'date'], ['parkedAt', 'Usually parked'], ['keys', 'Keys: who has a set'], ['washLast', 'Last wash', 'date']];
  const md = modal({ title: 'Edit the vehicle', wide: true, body: `<div class="grid3">${F.map(([k, l, t]) => `<div class="field"><label for="ve-${k}">${l}</label><input id="ve-${k}" type="${t || 'text'}" value="${esc(v[k] ?? '')}"></div>`).join('')}</div><div class="field"><label for="ve-notes">Notes (where the go-bag lives, quirks)</label><textarea id="ve-notes">${esc(v.notes || '')}</textarea><div class="hint">No VIN, card numbers, PINs or codes: this is saved in the browser without encryption.</div></div>`, foot: `<button class="btn primary" data-save>Save</button>` });
  $('[data-save]', md.el).onclick = () => { for (const [k, , t] of F) { const x = $('#ve-' + k, md.el).value.trim(); v[k] = t === 'number' ? (x === '' ? '' : +x) : x; } v.notes = $('#ve-notes', md.el).value; Store.save(); md.close(); render(); };
}

/* ---------- how to: fuel, emergencies, maintenance ----------
   Defaults are from fleet.utah.gov (Division of Fleet Operations), risk.utah.gov (Division of Risk Management) and
   Utah Admin. Code R27-7. Each section can be edited here; your version is saved (export a backup in Apiary). */
const FLEET = { vsc: '(855) 358-8824', main: '(801) 957-7263', risk: '(801) 957-7170' };
const HOWTO_CONTACTS = () => `<div class="card"><h2>Numbers to keep in your phone</h2><div class="grid4">
  <div class="callbox warn"><span>Emergency, injury or danger</span><b><a href="tel:911">911</a></b></div>
  <div class="callbox"><span>State Fleet Vehicle Service Center (VSC), 24 hours: breakdowns, towing, repairs, setting up service</span><b><a href="tel:+18553588824">${FLEET.vsc}</a></b></div>
  <div class="callbox"><span>Division of Risk Management: crash claims</span><b><a href="tel:+18019577170">${FLEET.risk}</a></b></div>
  <div class="callbox"><span>Division of Fleet Operations main line, 8–5 weekdays</span><b><a href="tel:+18019577263">${FLEET.main}</a></b></div></div>
  <p class="tiny muted">From fleet.utah.gov and risk.utah.gov. Confirm them once a year.</p></div>`;
const HOWTO = [
  ['fuel', 'Filling up', `<ol>
    <li><b>Use the vehicle’s State fuel card.</b> It’s a WEX card assigned to this vehicle, with preset limits. Keep it in the glovebox.</li>
    <li><b>Go to a State fuel site when you can.</b> They cost less than retail. Find one on fleet.utah.gov under Fuel Network → Fueling Locations. Most retail stations take the card too.</li>
    <li><b>At the pump,</b> enter your driver PIN and the odometer reading when asked. Type the odometer carefully; it goes into the State’s records.</li>
    <li><b>Fuel only.</b> The card is for this vehicle’s fuel, never anything personal.</li>
    <li><b>Keep it above half a tank,</b> and fill up the day before any long drive.</li>
    <li><b>Paid with your own card?</b> Keep the receipt and use Fuel Reimbursement on fleet.utah.gov.</li>
    <li><b>Lost or damaged card:</b> tell Fleet Operations right away.</li>
    <li>Afterward, press Update odometer on The vehicle.</li></ol>`],
  ['emergency', 'In an emergency', `<ol>
    <li><b>Safety first.</b> If anyone is hurt, the car is in a dangerous spot, or someone threatens the AG, call <b>911</b>. Get the AG somewhere safe.</li>
    <li><b>Breakdown, flat tire, won’t start, warning light:</b> call State Fleet’s <b>Vehicle Service Center</b> at <b>${FLEET.vsc}</b>. It answers 24 hours and arranges towing and repairs.</li>
    <li><b>Crash:</b> call 911 if needed. Photograph both cars, the plates and the scene; exchange driver, insurance and contact details; get the officer’s name and report number; don’t discuss fault. The insurance card is in the glovebox.</li>
    <li><b>Report it within 24 hours.</b> State rule (Utah Admin. Code R27-7-2) requires the driver or the office to notify State Fleet, the Division of Risk Management (<b>${FLEET.risk}</b>) and office management within 24 hours. The office files the report through Risk Management’s intake portal. Tell the chief of staff the same day.</li>
    <li><b>A ticket in a State vehicle</b> must be reported to your supervisor right away (same rule).</li>
    <li><b>Keep the AG moving.</b> Call the next host to say you’re delayed, and arrange another ride so the AG isn’t stuck waiting with you.</li>
    <li>Write down what happened, when and where while it’s fresh.</li></ol>`],
  ['oil', 'Oil changes and maintenance', `<ol>
    <li><b>Maintenance goes through the VSC.</b> State Fleet uses contracted vendors; call <b>${FLEET.vsc}</b> to set up an oil change, tire work or a repair, and they’ll name the shop (or an approved alternative if none is nearby).</li>
    <li><b>Know when service is due:</b> enter the vehicle’s FO number on fleet.utah.gov (Motor Pool → Maintenance &amp; Repair), then record the next service miles and date here. Swarm warns you 500 miles or two weeks ahead.</li>
    <li><b>Book it for a day with no driving</b> on the AG’s calendar.</li>
    <li><b>After service,</b> update the odometer here, and record the next due date under Edit.</li>
    <li><b>Registration:</b> Swarm warns you 45 days before it expires. Keep the current registration and insurance cards in the glovebox.</li></ol>`],
  ['care', 'Keeping it ready', `<ul>
    <li><b>Wash</b> every two weeks, more often in winter (road salt). Put the date under Edit so Swarm can remind you.</li>
    <li><b>Inside:</b> clean, water and a phone charger ready, nothing personal left in it.</li>
    <li><b>Check</b> tire pressure, washer fluid and the lights once a week.</li>
    <li><b>Winter:</b> ice scraper, a blanket and a phone battery in the back.</li>
    <li><b>Never leave</b> documents, laptops or the go-bag visible in the parked car.</li></ul>`],
  ['parking', 'Keys and parking', `<ul>
    <li>Who has keys, and where the spare is: <i>(add this; don’t write codes here)</i></li>
    <li>Where the vehicle is parked overnight and which pass it uses: <i>(add this)</i></li>
    <li>Parking for each event is on its Comb card.</li></ul>`],
];
SWP.howto = (el) => {
  const H = SW().howto;
  el.innerHTML = HOWTO_CONTACTS() + HOWTO.map(([k, t, def]) => `<section class="card gsec" id="h-${k}"><div class="spread"><h2>${esc(t)}</h2><div class="row">${H[k] ? '<span class="pill muted">edited</span>' : ''}<button class="btn sm" data-hed="${k}">Edit</button></div></div><div class="howto">${H[k] ? textToHTML(H[k]) : def}</div></section>`).join('') +
    `<p class="tiny muted">Edits are saved in this browser. Export a backup in Apiary to pass them on.</p>`;
  $$('[data-hed]', el).forEach((b) => b.onclick = () => {
    const [k, t, def] = HOWTO.find((h) => h[0] === b.dataset.hed);
    const md = modal({ title: 'Edit: ' + t, wide: true, body: `<p class="desc">Plain text. Start a line with “- ” for a bullet. **double stars** make bold.</p><textarea id="h-t" style="min-height:340px">${esc(H[k] || htmlToText(def))}</textarea>`, foot: `<button class="btn primary" data-save>Save</button>${H[k] ? '<button class="btn" data-def>Back to the original</button>' : ''}<button class="btn" data-x>Cancel</button>` });
    $('[data-save]', md.el).onclick = () => { H[k] = $('#h-t', md.el).value; Store.save(); md.close(); render(); };
    const d = $('[data-def]', md.el); if (d) d.onclick = () => { delete H[k]; Store.save(); md.close(); render(); };
  });
};
function htmlToText(h) { const d = document.createElement('div'); d.innerHTML = h.replace(/<li>/g, '\n- ').replace(/<\/?b>/g, '**'); return d.textContent.replace(/\n\s*\n/g, '\n').trim(); }
function textToHTML(t) {
  const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  let h = '', ul = false;
  for (const l of String(t).split('\n')) { const m = l.match(/^\s*[-•]\s+(.*)/); if (m) { if (!ul) { h += '<ul>'; ul = true; } h += `<li>${fmt(m[1])}</li>`; } else { if (ul) { h += '</ul>'; ul = false; } if (l.trim()) h += `<p>${fmt(l)}</p>`; } }
  return h + (ul ? '</ul>' : '');
}

/* ---------- places and Google Maps ---------- */
SWP.places = (el) => {
  const P = allPlaces();
  el.innerHTML = `<div class="card"><div class="spread"><h2>Google Maps</h2><span class="pill ${Maps.on ? 'ok' : 'gold'}">${Maps.on ? 'Connected: driving miles from Google' : 'Not connected: estimates'}</span></div>
    <p class="desc">Every day in the mileage log already has a <b>Day’s route in Google Maps</b> button (free, no setup). Two more steps put Google inside Apis:</p>
    <div class="grid2"><div><h4>1. Real driving miles (the important one)</h4><ol class="small">
      <li>In the <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">Google Cloud console</a>, create a project (for example “Apis”) and attach a billing account. Ask the office whether there’s a State Google Cloud account to use.</li>
      <li>Under APIs &amp; Services, enable the <b>Routes API</b>.</li>
      <li>Create an API key. Restrict it to the Routes API only.</li>
      <li>Add it to Deseret Docket’s settings as <code>GOOGLE_MAPS_KEY</code> (IT does this on the office’s copy). It never reaches the browser.</li></ol>
      <p class="tiny muted">Cost: Swarm asks once per new pair of places and remembers the answer, so a month is a few dozen requests, well inside Google’s free monthly allowance for the Routes API. Set a budget alert in Google Cloud anyway.</p></div>
    <div><h4>2. A map on each day (optional)</h4><ol class="small">
      <li>In the same project, enable the <b>Maps Embed API</b> (it’s free).</li>
      <li>Create a second key restricted to the Maps Embed API and to your site’s address (HTTP referrer <code>${esc(location.host)}/*</code>).</li>
      <li>Paste it in Apiary → Settings → “Google Maps Embed key”. Each day in the mileage log then shows its route on a map.</li></ol>
      <p class="tiny muted">This key is visible in the page, which is why it must be restricted to your site and to the Embed API.</p></div></div></div>
    <p class="lede">Places Swarm recognizes in calendar locations. Add places the AG visits often; you can also type miles on a trip and Swarm remembers that pair.</p>
    <div class="card"><h2>Add a place</h2><div class="grid4"><div class="field"><label for="pl-n">Name</label><input id="pl-n" placeholder="Utah County Security Center"></div><div class="field"><label for="pl-a">Words that appear in the calendar location</label><input id="pl-a" placeholder="security center, spanish fork"></div><div class="field"><label for="pl-ll">Latitude, longitude</label><input id="pl-ll" placeholder="40.1149, -111.6549"></div><div class="field"><label>&nbsp;</label><button class="btn primary" id="pl-add">Add</button></div></div><p class="tiny muted">Get the coordinates by right-clicking the spot in Google Maps.</p></div>
    <div class="tablewrap"><table class="t"><thead><tr><th>Place</th><th>Matches</th><th class="r">Miles from the House</th><th></th></tr></thead><tbody>${Object.entries(P).map(([n, [la, lo, al]]) => `<tr><td><b>${esc(n)}</b></td><td class="small">${esc((al || []).join(', '))}</td><td class="r">${n === HOME ? '—' : (miles(HOME, n).mi ?? '').toString()}</td><td>${SW().places[n] ? `<button class="btn sm danger" data-pdel="${esc(n)}">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  $('#pl-add', el).onclick = () => { const n = $('#pl-n', el).value.trim(), [la, lo] = $('#pl-ll', el).value.split(',').map(Number); if (!n || isNaN(la) || isNaN(lo)) return toast('Add a name and coordinates'); SW().places[n] = { lat: la, lng: lo, aliases: $('#pl-a', el).value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) }; Store.save(); render(); };
  $$('[data-pdel]', el).forEach((b) => b.onclick = () => { delete SW().places[b.dataset.pdel]; Store.save(); render(); });
};
DEMOS.swarm = {
  title: 'Swarm',
  steps: () => [
    ['Once a week, Swarm reads the AG’s calendar', 'Apis + Outlook calendar', `<p>Open Swarm each Monday: it shows last week's driving from the <b>${esc(AG_NAME)}</b> calendar, keeping events with a real-world location (Teams and phone calls are skipped).</p><div class="card tight"><b>Weber State University: law day panel</b> · Ogden<br><b>Layton police department visit</b> · Layton</div>`],
    ['It applies your rules', 'Apis', `<p>Each day starts at the House, goes event to event, and comes back. House ↔ Capitol and House ↔ airport are never counted.</p><div class="tablewrap"><table class="t"><thead><tr><th>Start</th><th>Destination</th><th class="r">Miles</th></tr></thead><tbody><tr><td>House</td><td>Weber State University, Ogden</td><td class="r">45.1</td></tr><tr><td>Weber State University, Ogden</td><td>Layton</td><td class="r">10.2</td></tr><tr><td>Layton</td><td>House</td><td class="r">37.0</td></tr><tr class="off"><td>House</td><td>Utah State Capitol</td><td class="r">—</td></tr></tbody></table></div>`],
    ['Real miles from Google Maps', 'Apis + Google Maps', `<p>Each day has a button that opens the route in Google Maps. Once the office adds a Google Maps key, Swarm fills in real driving miles itself.</p>`],
    ['One click into the shared workbook', 'Apis + Excel', `<p>Swarm adds the week's rows to the right month's sheet of the shared workbook on SharePoint, <b>${esc(DB().settings.mileageWorkbook)}</b>, and marks them so nothing is entered twice. <b>Open in Excel</b> opens it. Until Excel is connected, <b>Copy rows for Excel</b> gives you rows ready to paste.</p>`],
    ['One vehicle, fully documented', 'You', `<p><b>The vehicle</b> tracks registration, the next scheduled service, the odometer and washes. <b>How to</b> covers fueling with the State card, who to call after a breakdown or crash (and the 24-hour reporting rule), and how maintenance is set up.</p>`],
  ],
};
