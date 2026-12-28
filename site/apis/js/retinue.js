/* Retinue: the how-to guide for the AG's aide-de-camp. (A queen bee's retinue is the ring of workers who attend her.) */
'use strict';
const RET_SECTIONS = [
  ['role', 'The job in one page', `
    <p>The aide-de-camp keeps the Attorney General's day running so the AG can spend all of their attention on the people in front of them. You are the driver, the bodyman, the photographer, the note-taker and the person who quietly solves problems before anyone notices them. The best aides are <b>early, invisible, prepared and discreet</b>.</p>
    <div class="rule"><b>Early</b><span>Be ready 15 minutes before you need to be. The AG should never wait for you, the car or information.</span>
    <b>Invisible</b><span>The event is about the AG and the hosts, not you. Stand back, stay off your phone in the room, and step in only when it helps.</span>
    <b>Prepared</b><span>Know who will be there, what the AG’s role is, where to park, where the door is and when you have to leave. That is what the Comb card is for.</span>
    <b>Discreet</b><span>What you hear in the car, in meetings and on calls stays there. Assume everything is confidential unless you are told otherwise.</span></div>
    <div class="tip">A good test at the end of every day: did the AG ever have to ask “where are we going,” “who is this,” “what time is it” or “where’s my…?” Each one is something to fix tomorrow.</div>`],
  ['history', 'Where the title comes from', `
    <p><b>Aide-de-camp</b> is French for “camp helper.” In armies it named the trusted officer who stayed at a commander’s side: carrying messages, writing letters, keeping the schedule and speaking for the general when the general couldn’t be in the room. The title spread to governors and heads of state, and the job is still the same: make it possible for one busy leader to be in the right place, prepared, every time.</p>
    <p>America’s most famous aide-de-camp was <b>Alexander Hamilton</b>. George Washington’s headquarters staff was his “military family,” and on <b>March 1, 1777</b> Hamilton joined it as an aide with the rank of lieutenant colonel. He drafted much of Washington’s correspondence, met with other generals on Washington’s behalf, and learned how a large operation is actually run, which he later put to work as the first Secretary of the Treasury.</p>
    <p>Hamilton also showed the job’s hardest lesson. He wanted a field command, and after a sharp exchange with Washington in <b>February 1781</b> he left the staff. Washington still trusted him: on <b>October 14, 1781</b>, at Yorktown, Hamilton led the night assault that took British Redoubt No. 10.</p>
    <div class="tip">The lesson for the role: the work is quiet, close to power, and built on trust. Do it well and the person you serve is free to do theirs.</div>`],
  ['before', 'The night before', `
    <ol>
      <li><b>Read tomorrow's Comb cards</b> end to end: times, locations, who's attending, which staff are going, the AG's role and topic, parking, and the host's contact and phone number.</li>
      <li><b>Check the route and drive time</b> for each leg at the hour you'll be driving, then add 15 minutes. Every in-person card needs parking and the entrance the AG should use; Comb flags any that are missing.</li>
      <li><b>Confirm with hosts</b> anything that is unclear (arrival time, where to pull up, whether there is a podium, mic or press).</li>
      <li><b>Check the vehicle</b> in Swarm: fuel above half (fill up with the State card if not), nothing due, registration and insurance cards in the glovebox.</li>
      <li><b>Pack the go-bag</b> (checklist below) and charge your phone, camera and battery packs.</li>
      <li><b>Send the AG a short evening note</b> if there's anything they need to know first thing: an early start, a change, a document to read.</li>
    </ol>`],
  ['driving', 'Driving the AG', `
    <p>Driving is the part of the job with the least room for error. Drive like you are being graded, because you are carrying the state's chief legal officer.</p>
    <ul>
      <li><b>Arrive early</b> at pickup with the car running, comfortable and clean. Water in the cup holder, phone charger plugged in, the day's printed cards in the seat pocket.</li>
      <li><b>Drive smoothly and legally.</b> No speeding to make up time; if you're late, call ahead instead. Hands-free only, and no texting at red lights.</li>
      <li><b>Know the next stop before you leave this one.</b> Load the route before the AG gets in. Don't fiddle with the map while driving.</li>
      <li><b>Drop off at the door</b>, then park. Know where you parked and the fastest way back to the entrance.</li>
      <li><b>Car time is the AG's time.</b> They may take calls, read or rest. Follow their lead on conversation and music. Brief them on the next stop only when they're ready.</li>
      <li><b>Log every trip.</b> Swarm builds the mileage log from the calendar each week, but note any unplanned stops or detours the same day.</li>
      <li><b>If something goes wrong with the car,</b> follow Swarm → How to → In an emergency. State Fleet's Vehicle Service Center answers 24 hours.</li>
    </ul>
    <div class="never">Never discuss what you hear in the car with anyone, never post the AG's location or route in real time, and never leave documents, laptops or the go-bag visible in a parked car.</div>`],
  ['bodyman', 'Being the bodyman', `
    <p>At an event your job is to anticipate. Stay close enough to hand the AG anything within seconds and far enough away that you're not in the photo.</p>
    <ul>
      <li><b>Carry what they need:</b> business cards, a pen, water, remarks or notes, reading glasses if used, phone battery, mints, a lint roller.</li>
      <li><b>Feed names.</b> As people approach, quietly give the AG the name and one line of context (“Mayor Smith, met at the League of Cities”). The bios on the Comb card are your cheat sheet.</li>
      <li><b>Keep time.</b> Give a 10-minute and a 2-minute signal before you need to leave. Agree on the signal in advance.</li>
      <li><b>Handle the exit.</b> When it's time to go, step in politely: “General, I’m sorry to interrupt, we need to head to the next stop.” You take the blame for the schedule, not the AG.</li>
      <li><b>Capture every commitment.</b> Any time the AG says “send me that,” “let’s set up a meeting,” or “my office will follow up,” write down who, what and contact info, and pass them to the right person in the office that day. Hosts get thank-you notes from Nectar.</li>
      <li><b>Collect business cards</b> the AG receives and photograph them that day.</li>
      <li><b>Know the room:</b> restrooms, a quiet space for a call, the exit, and who the host is.</li>
    </ul>
    <div class="tip">Introduce yourself to the host on arrival. Hosts relax when they know who to ask, and they'll come to you instead of the AG with logistics.</div>`],
  ['media', 'Taking media of the AG', `
    <p>Photos and video are how the office shows its work. Every event should produce usable images within 24 hours.</p>
    <h4>Shot list for every event</h4>
    <ul>
      <li><b>Wide:</b> the room or venue with the AG in it, showing the size of the crowd.</li>
      <li><b>Medium:</b> the AG speaking, with the banner, flag or host's logo in the frame.</li>
      <li><b>Tight:</b> the AG's face mid-sentence or listening. Wait for an expression, not a blink.</li>
      <li><b>People:</b> the AG with the hosts, students, officers or constituents. Get names for every group photo.</li>
      <li><b>Both orientations:</b> horizontal for the website and press, vertical for Instagram stories and reels.</li>
      <li><b>Short video:</b> 10–30 seconds of the best moment, held steady, in vertical.</li>
    </ul>
    <h4>Good habits</h4>
    <ul>
      <li>Avoid photos while the AG is eating, mid-blink, or with odd things behind their head. Check the background before you shoot.</li>
      <li>Shoot more than you need, then choose up to <b>10 photos per event</b> showing a variety of angles and people.</li>
      <li>Upload to the AG Photo Repository in a folder named <b>MM.DD.YY; Event Name</b> (Pollen makes the name for you).</li>
      <li>Write down names, titles and one sentence of what happened, for the caption.</li>
      <li>Ask before photographing minors' faces for public posts, and follow the office's media release practice.</li>
    </ul>`],
  ['projects', 'Special projects', `
    <p>Between events, the AG and senior staff will hand you projects: research, briefing memos, letters, event planning, the Student Advisory Council, website updates.</p>
    <ol>
      <li><b>Repeat it back.</b> Confirm the deliverable, the audience, the format and the deadline before you start.</li>
      <li><b>Give a first look early.</b> Share a rough outline within a day so you don't spend a week going the wrong way.</li>
      <li><b>Keep a running list</b> of every open project with its owner and deadline, and review it at the start of each week.</li>
      <li><b>Close the loop.</b> When it's done, say so, and say where it lives.</li>
    </ol>`],
  ['conduct', 'Conduct and judgment', `
    <ul>
      <li><b>Confidentiality.</b> Legal matters, investigations, personnel and the AG's personal life are never discussed outside the office.</li>
      <li><b>Official versus political.</b> Keep office work and any campaign or political activity separate: different time, accounts, devices and resources. When unsure, ask the office's counsel before acting.</li>
      <li><b>Dress one notch above the room.</b> Keep a spare tie or blazer in the car.</li>
      <li><b>Speak for yourself, not the AG.</b> If asked for the AG's position, refer the question to communications.</li>
      <li><b>Social media.</b> Don't post from events on personal accounts unless the office has asked you to.</li>
      <li><b>Safety.</b> If something feels wrong (an aggressive person, an unsafe venue), get the AG to the car and call ahead. Know where the nearest exit is.</li>
    </ul>`],
  ['after', 'After every event', `
    <ol>
      <li>Upload photos and send the communications team names and a one-line summary (Pollen).</li>
      <li>Pass on any commitments the AG made, and draft thank-you notes to the hosts (Nectar).</li>
      <li>If you bought refreshments, send the refreshment approval report (the event’s card in Comb, or the meeting in Teneral).</li>
      <li>Note any unplanned stops; on Monday, add last week's trips to the mileage log in Swarm.</li>
      <li>Update the Comb card with anything that went differently, so the next visit is easier.</li>
    </ol>`],
];
const GOBAG = ['Business cards', 'Pens and a small notebook', 'Phone charger, cable and battery pack', 'Water bottles', 'Printed Comb cards for the day', 'Camera', 'Mints and tissues', 'Lint roller and stain pen', 'Umbrella', 'Spare tie', 'Snack bars'];
const EVENTCHECK = ['Read the Comb card (role, topic, staff)', 'Route and parking confirmed', 'Host contact saved in phone', 'Remarks printed', 'Camera charged', '10- and 2-minute signals agreed', 'Leave time set'];

/* The two checklists: the starting items above, or your own list once you change it (Apiary → Guide and checklists). */
const CHECKLISTS = { bag: ['Go-bag checklist', GOBAG], ev: ['Before each event', EVENTCHECK] };
const checklist = (id) => DB().retinue.lists[id] || CHECKLISTS[id][1];

PAGES.retinue = {
  title: 'Retinue',
  anchors: 'g-', // #retinue-driving opens the guide at that section
  render(el) {
    const ck = DB().retinue.checks;
    const list = (id) => checklist(id).map((t) => `<label class="check"><input type="checkbox" data-ck="${esc(`${id}:${t}`)}" ${ck[`${id}:${t}`] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('') || '<p class="small muted">Nothing on this list yet.</p>';
    const S_ = RET_SECTIONS.map(([k, t, h]) => [k, ...guideText('ret:' + k, t, h)]);
    const sections = [...S_.map(([k, t]) => [k, t]), ['gobag', 'Checklists and notes']];
    el.innerHTML = phead('retinue', markTile('retinue'), 'Retinue', 'The aide-de-camp’s guide: how to drive, staff and photograph the Attorney General, run special projects, and leave every day better prepared than the last.', `<button class="btn" onclick="window.print()">Print guide</button>`) + `
    <div class="guide">
      <nav class="toc" aria-label="Guide sections"><a href="#retinue-today">Next up</a>${sections.map(([k, t]) => `<a href="#retinue-${k}" class="${UI.sub.retinue === k ? 'on' : ''}">${esc(t)}</a>`).join('')}</nav>
      <div>
        <div class="card" id="g-today"><div class="spread"><h2>Next up</h2><a class="btn sm" href="#comb">Open Comb</a></div><div id="ret-next" class="muted small">Loading the AG’s calendar…</div></div>
        ${S_.map(([k, t, h]) => `<section class="card gsec" id="g-${k}"><div class="spread"><h2>${esc(t)}</h2><button class="btn sm" data-ged="${k}">${ui('pencil')}Edit</button></div>${h}</section>`).join('')}
        <section class="card gsec" id="g-gobag"><div class="grid2"><div><h2>Go-bag checklist</h2><p class="desc">Clear the ticks at the start of each week.</p>${list('bag')}<div class="row"><button class="btn sm" data-clear="bag">Clear ticks</button><a class="btn sm" href="#apiary-guide">Edit this list</a></div></div>
          <div><h2>Before each event</h2><p class="desc">Run this in the car before you walk in.</p>${list('ev')}<div class="row"><button class="btn sm" data-clear="ev">Clear ticks</button><a class="btn sm" href="#apiary-guide">Edit this list</a></div>
          <h4>My notes for this role</h4><textarea id="ret-notes" placeholder="Preferences, routines, favorite parking spots, who to ask for what…">${esc(DB().retinue.notes)}</textarea>
          <p class="tiny muted">${Store.shared ? 'Saved in the office’s database.' : 'Saved only in this browser, without encryption.'} Don’t put passwords, door or gate codes, card numbers, or anyone’s personal details here.</p></div></div></section>
      </div>
    </div>`;
    el.addEventListener('change', (e) => { const c = e.target.closest('[data-ck]'); if (c) { ck[c.dataset.ck] = c.checked; Store.save(); } });
    $('#ret-notes', el).addEventListener('input', (e) => { DB().retinue.notes = e.target.value; Store.save(); });
    $$('[data-ged]', el).forEach((b) => b.onclick = () => { const x = RET_SECTIONS.find((r) => r[0] === b.dataset.ged); editGuide('ret:' + x[0], x[1], x[2]); });
    $$('[data-clear]', el).forEach((b) => b.onclick = () => { for (const k of Object.keys(ck)) if (k.startsWith(b.dataset.clear + ':')) delete ck[k]; Store.save(); render(); });
    Graph.events('ag', today(), addDays(today(), 7)).then((evs) => {
      const n = evs.slice(0, 3);
      $('#ret-next', el).innerHTML = n.length ? n.map((e) => `<div class="item"><div class="body"><b>${esc(fmtDate(e.date))} · ${esc(fmtTime(e.start))}</b> ${esc(e.subject)}${S(e)}<div class="meta">${esc(e.location || 'No location')}</div></div><a class="btn sm" href="#comb">Card</a></div>`).join('') : `Nothing on the AG’s calendar in the next week.${DB().sampleMode ? '' : ' (Sample data is off, and Outlook isn’t connected yet.)'}`;
    });
  },
};
