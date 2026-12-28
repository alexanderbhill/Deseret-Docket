/* Apis starting data, known places, and the sample data. Sample data is one site-wide switch (masthead or Apiary):
   on, every tab is filled at once; off, every tab is emptied of it. Sample people, schools' contacts and events are
   made up and carry a "sample" label wherever they appear. */
'use strict';
const DEFAULTS = {
  settings: {
    homeLabel: 'House', homePlace: 'House (Cottonwood Heights)',
    mileageWorkbook: '2026 AG Mileage Log', mileageUrl: '', mileageSheetPattern: '{Month}', mileageColumns: 'Date, Start, Destination, Purpose, Miles',
    combTo: '', combCc: '', mapsEmbedKey: '', eaName: '', eaEmail: '', cardHolder: '', staff: [],
    updateTemplate: '', approveEmail: null, declineEmail: null, // null: the wording in teneral.js
    photoRoot: 'AG Photo Repository / 2026 Photos', requestFormUrl: '',
  },
  sample: {},
  guide: {}, // guide and handbook sections you've edited, by section
  retinue: { checks: {}, notes: '', lists: {} },
  sac: { members: [], applications: [], projects: [], graded: [], schools: [], roll: {}, slips: [], sentReminders: {}, seenMail: [] },
  swarm: { vehicle: null, service: [], logged: [], places: {}, overrides: {}, gmiles: {}, howto: {}, checks: {} },
  comb: { cards: {}, people: {}, parking: {}, added: [], requests: [], sent: [] },
  agendas: {},
  pollen: { done: {} },
  nectar: { contacts: [], thanks: [] },
};

/* Places Apis knows, for mileage estimates (straight line × 1.2 road factor until a maps service is connected).
   Add your own on Swarm → Places; anything typed there wins. */
const PLACES = {
  'House (Cottonwood Heights)': [40.6197, -111.8102, ['house', 'cottonwood heights']],
  'Utah State Capitol': [40.7774, -111.8882, ['capitol', 'state capitol', '350 n state', 'senate building', 'house building', 'east building', 'gold room']],
  'Salt Lake City International Airport': [40.7899, -111.9791, ['airport', 'slc international', 'slc airport']],
  'AG Office, Heber M. Wells Building': [40.7637, -111.8858, ['heber wells', '160 e 300 s', '160 east 300 south', 'heber m. wells']],
  'Salt Palace Convention Center': [40.7663, -111.8957, ['salt palace']],
  'University of Utah': [40.7649, -111.8421, ['university of utah', 'u of u', 'rice-eccles', 'huntsman center', 'quinney']],
  'Brigham Young University, Provo': [40.2518, -111.6493, ['byu', 'brigham young', 'provo']],
  'Utah Valley University, Orem': [40.2786, -111.7142, ['uvu', 'utah valley university', 'orem']],
  'Weber State University, Ogden': [41.1924, -111.9441, ['weber state']],
  'Eccles Conference Center, Ogden': [41.2216, -111.9706, ['eccles conference', 'ogden']],
  'Utah State University, Logan': [41.7452, -111.8097, ['usu', 'utah state university', 'logan']],
  'Utah Tech University, St. George': [37.1031, -113.5656, ['st. george', 'st george', 'utah tech']],
  'Cedar City': [37.6775, -113.0619, ['cedar city', 'suu', 'southern utah university']],
  'Lehi (Thanksgiving Point)': [40.4280, -111.8930, ['lehi', 'thanksgiving point', 'silicon slopes']],
  'Mountain America Expo Center, Sandy': [40.5658, -111.8930, ['expo center', 'sandy']],
  'Draper': [40.5247, -111.8638, ['draper']],
  'Park City': [40.6461, -111.4980, ['park city']],
  'West Valley City': [40.6916, -112.0011, ['west valley']],
  'Herriman': [40.5141, -112.0330, ['herriman']],
  'Riverton': [40.5219, -111.9391, ['riverton']],
  'South Jordan': [40.5622, -111.9297, ['south jordan']],
  'Layton': [41.0602, -111.9711, ['layton']],
  'Bountiful': [40.8894, -111.8808, ['bountiful']],
  'Farmington': [40.9805, -111.8874, ['farmington', 'davis county']],
  'Tooele': [40.5308, -112.2983, ['tooele']],
  'Heber City': [40.5070, -111.4135, ['heber city']],
  'Price': [39.5994, -110.8107, ['price']],
  'Vernal': [40.4555, -109.5287, ['vernal']],
  'Moab': [38.5733, -109.5498, ['moab']],
  'Richfield': [38.7725, -112.0841, ['richfield']],
  'Camp Williams': [40.4369, -111.9286, ['camp williams']],
  'Hill Air Force Base': [41.1240, -111.9730, ['hill afb', 'hill air force']],
};
const VIRTUAL = /(teams|zoom|webex|virtual|phone call|call-in|microsoft teams meeting|online)/i;

/* ---------- sample data (dates move with today, so the demo always looks current) ---------- */
function sampleCalendar() {
  const t = today(), mon = weekStart(t), nextMon = addDays(mon, 7);
  const d = (base, n) => addDays(base, n);
  const ev = (date, start, end, subject, location, attendees = [], body = '', cat = []) => ({ id: 'ev-' + date + '-' + start.replace(':', ''), date, start, end, subject, location, attendees, body, categories: cat, sample: true });
  const A = (name, email) => ({ name, email });
  // the AG's calendar: this week and next (Comb, Swarm, Pollen), plus the last month (Swarm mileage)
  const ag = [
    ev(d(nextMon, 0), '08:00', '08:30', 'Senior staff meeting', 'AG Office, Heber M. Wells Building', [A('Chief of Staff (sample)', 'cos@example.gov')]),
    ev(d(nextMon, 0), '11:30', '13:00', 'Ogden Rotary Club luncheon: remarks on scams targeting seniors', 'Eccles Conference Center, 2415 Washington Blvd, Ogden', [A('Dana Whitlock (sample)', 'dana@example.org'), A('Marcus Feld (sample)', 'marcus@example.org')], `Staff: ${Aide.label}\nRole: 15-minute remarks on scams targeting seniors, then Q&A. Club president will introduce.\nParking: Reserved spot by the north doors; give the AG’s name at the gate.`),
    ev(d(nextMon, 1), '09:00', '10:00', 'Meeting with Utah County Sheriff on fentanyl task force', 'Utah County Security Center, Spanish Fork', [A('Sheriff staff (sample)', 'staff@example.gov')]),
    ev(d(nextMon, 1), '14:00', '14:30', 'Media interview: KSL on data privacy enforcement', 'Microsoft Teams Meeting', [A('KSL producer (sample)', 'producer@example.com')]),
    ev(d(nextMon, 2), '12:00', '13:00', 'Utah Valley University: Constitution Week student forum', 'Utah Valley University, Orem, Fulton Library', [A('Prof. Lena Ortiz (sample)', 'lortiz@example.edu')], `Staff: ${Aide.label}\nRole: Moderated conversation with students\nTopic: The role of a state attorney general`),
    ev(d(nextMon, 3), '10:00', '11:00', 'Legislative leadership check-in', 'Utah State Capitol, Senate Building', [A('Senate staff (sample)', 'senate@example.gov')]),
    ev(d(nextMon, 3), '18:00', '20:00', 'Herriman city holiday dinner', 'Herriman City Hall, 5355 W Herriman Main St', [A('Mayor’s office (sample)', 'mayor@example.gov')], `Staff: ${Aide.label}\nRole: Brief greeting\nParking: City Hall west lot`),
    ev(d(nextMon, 4), '07:15', '09:00', 'Flight to Washington, D.C. (NAAG winter meeting)', 'Salt Lake City International Airport', []),
    // this week
    ev(d(mon, 1), '12:00', '13:00', 'Park City Chamber: business roundtable on consumer protection', 'Park City Marriott, 1895 Sidewinder Dr, Park City', [A('Chamber director (sample)', 'chamber@example.org')]),
    ev(d(mon, 2), '15:00', '16:00', 'BYU Law School guest lecture', 'Brigham Young University, Provo, J. Reuben Clark Law School', [A('Dean’s office (sample)', 'dean@example.edu')]),
    ev(d(mon, 3), '09:30', '10:30', 'Tooele County Commission visit', 'Tooele County Building, 47 S Main St, Tooele', []),
  ];
  // last 4 weeks of driving for mileage
  const past = [
    [-25, '10:00', 'Weber State University: law day panel', 'Weber State University, Ogden'],
    [-25, '13:30', 'Layton police department visit', 'Layton Police Department, 429 Wasatch Dr, Layton'],
    [-22, '09:00', 'Press conference on robocall settlement', 'Utah State Capitol, Gold Room'],
    [-20, '11:00', 'Utah Tech University: civics address', 'Utah Tech University, St. George'],
    [-18, '17:30', 'Draper city council recognition', 'Draper City Hall, 1020 E Pioneer Rd, Draper'],
    [-15, '08:00', 'Flight to Boise (regional AG meeting)', 'Salt Lake City International Airport'],
    [-12, '12:00', 'Lehi tech luncheon on AI and consumer protection', 'Thanksgiving Point, Lehi'],
    [-11, '10:00', 'Bountiful senior center scam-awareness event', 'Bountiful Davis Senior Center, 726 S 100 E, Bountiful'],
    [-8, '19:00', 'University of Utah debate society Q&A', 'University of Utah, S.J. Quinney College of Law'],
    [-2, '13:00', 'Press conference on a consumer protection settlement', 'Utah State Capitol, Gold Room'],
    [-1, '10:00', 'Spanish Fork city leaders roundtable', 'Spanish Fork Library, 49 S Main St, Spanish Fork'],
  ].map(([n, s, subj, loc]) => ev(d(t, n), s, addHour(s), subj, loc));
  // my calendar: Student Advisory Council meetings (monthly, on a Wednesday, at the Capitol)
  const pastMeets = []; for (let k = 0; k < 10; k++) { const d0 = parseYmd(schoolYearStart(t)); const day = thirdWednesday(d0.getFullYear(), d0.getMonth() + k); if (day >= t) break; pastMeets.push(ev(day, '16:30', '17:30', 'Student Advisory Council monthly meeting', 'Utah State Capitol, Capitol Boardroom', [], 'Agenda: legacy project updates; guest speaker.')); }
  const mine = [
    ...pastMeets,
    ev(nextSacMeeting(t), '16:30', '17:30', 'Student Advisory Council monthly meeting', 'Utah State Capitol, Capitol Boardroom', [], 'Agenda: legacy project check-ins; guest speaker from the Consumer Protection Division.'),
    ev(nextSacMeeting(addDays(nextSacMeeting(t), 7)), '16:30', '17:30', 'Student Advisory Council monthly meeting', 'Utah State Capitol, Capitol Boardroom', [], 'Agenda: mock legislative hearing prep.'),
  ];
  return { ag: [...ag, ...past], mine };
}
function addHour(s) { const [h, m] = s.split(':').map(Number); return `${pad(Math.min(h + 1, 23))}:${pad(m)}`; }
function thirdWednesday(y, m) { const d = new Date(y, m, 1); while (d.getDay() !== 3) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 14); return ymd(d); }
function nextSacMeeting(t) { // the third Wednesday of this month, or of next month if it has passed
  const b = parseYmd(t);
  for (let k = 0; k < 3; k++) { const s = thirdWednesday(b.getFullYear(), b.getMonth() + k); if (s >= t) return s; }
  return addDays(t, 28);
}

const SAMPLE_STUDENTS = [
  ['Emma Larsen', 'Herriman High School', 'Junior', 'Jordan'], ['Noah Castillo', 'West High School', 'Senior', 'Salt Lake'], ['Ava Thompson', 'Lone Peak High School', 'Junior', 'Alpine'],
  ['Liam Nguyen', 'Skyline High School', 'Junior', 'Granite'], ['Sofia Martinez', 'Box Elder High School', 'Senior', 'Box Elder'], ['Mason Reid', 'Mountain Ridge High School', 'Junior', 'Jordan'],
  ['Isabella Kim', 'Logan High School', 'Junior', 'Logan City'], ['Ethan Brooks', 'Desert Hills High School', 'Senior', 'Washington County'], ['Mia Patel', 'Bingham High School', 'Junior', 'Jordan'],
  ['Lucas Fernandez', 'Viewmont High School', 'Senior', 'Davis'], ['Charlotte Young', 'Park City High School', 'Junior', 'Park City'], ['Benjamin Ali', 'Timpview High School', 'Junior', 'Provo City'],
];
const emailOf = (name) => name.toLowerCase().replace(/[^a-z ]/g, '').replace(' ', '.') + '@students.example.org';
function sampleSac() {
  const t = today();
  const members = SAMPLE_STUDENTS.map(([name, school, grade, district], i) => ({
    id: 'm' + i, name, email: emailOf(name), school, grade, district, phone: `(801) 555-01${pad(i)}`,
    parentName: 'Parent of ' + name.split(' ')[0], parentEmail: 'parent.' + emailOf(name), joined: addDays(t, -100),
    slip: i % 4 === 3 ? null : { name: i % 2 ? 'Signed online' : 'permission-slip.pdf', method: i % 2 ? 'digital' : 'upload', date: addDays(t, -95), photo: i === 5 ? 'no' : 'yes' }, attend: i === 4 || i === 7 || i === 6 ? 'Virtually' : 'In person at the Capitol', leader: i % 3 === 0, role: '', notes: '', sample: true,
    answers: { why: 'I want to learn how state government protects people and bring that back to my school. (sample answer)', leaderWhy: i % 3 === 0 ? 'I lead my school’s student government and would make sure every member, including those joining virtually, has a voice. (sample answer)' : '' },
  }));
  const meet = nextSacMeeting(t);
  const mail = (i, subj, body, n = -2, attach) => ({ id: 'mail-sample-' + i, from: members[i].email, fromName: members[i].name, subject: subj, body, date: addDays(t, n), attachment: attach || null, sample: true });
  const inbox = [
    { id: 'mail-sample-slip', from: 'parent.' + emailOf(SAMPLE_STUDENTS[3][0]), fromName: 'Parent of ' + SAMPLE_STUDENTS[3][0].split(' ')[0], subject: 'Signed permission form', body: 'Attached is the signed permission form for my son. Thank you!', date: addDays(t, -1), attachment: { name: 'Permission form - signed.pdf', text: '' }, sample: true },
    mail(0, 'Legacy project proposal: Herriman Scam Shield', `Here is my legacy project proposal.\n\nTitle: Herriman Scam Shield\nProblem: Seniors in Herriman are getting text and phone scams, and my grandpa almost lost $2,000 last spring.\nPlan: Partner with the Herriman senior center and the AG's Consumer Protection Division to run three 45-minute workshops in February and March, with a one-page handout in English and Spanish.\nGoal: Reach 75 seniors, and survey them before and after to see if they can spot the five most common scams.\nTimeline: Feb: book the room and make the handout. Mar: run workshops. Apr: report results to the council.\nHelp I need: a speaker from Consumer Protection for at least one workshop.`, -4),
    mail(3, 'my legacy project', `Hi, my project idea is to make an Instagram account about online safety for teens. I will post tips.`, -2),
    mail(8, 'Legacy Project - Mia Patel and Lucas Fernandez', `Attached is our joint legacy project proposal for the Student Advisory Council. Lucas Fernandez (lucas.fernandez@students.example.org) is my partner.`, -1, { name: 'Patel-Fernandez Legacy Proposal.docx', text: `Project: Know Your Rights Before You Drive.\nWe will build a 20-minute presentation for driver's ed classes at Bingham and Viewmont about what to do in a traffic stop, car crash reporting, and car-buying scams. We will ask the AG's office to review the content. We will present to at least four driver's ed classes by May and collect feedback forms. Materials: slides, a QR code to a one-page guide.` }),
  ];
  const graded = [
    { id: 'g1', sample: true, title: 'Cyberbullying peer mentors (2025)', text: 'Train 12 peer mentors at two junior highs to recognize cyberbullying, with a counselor partner and a pre/post survey.', comments: 'Strong, specific partner and a clear way to measure success. Lock in your counselor contact this month and set dates for both trainings. Think about how the program continues after you graduate: who takes it over?' },
    { id: 'g2', sample: true, title: 'Social media awareness posts (2025)', text: 'Post online safety tips on a new Instagram account.', comments: 'Good topic, but this needs more shape. Who exactly is the audience, and how will you reach them beyond your own followers? Set a number goal (posts, reach, a partner school) and a timeline. Consider partnering with a school counselor or the AG’s Internet Crimes Against Children unit to make the content trustworthy.' },
    { id: 'g3', sample: true, title: 'Food drive for crime victims shelter (2025)', text: 'Collect canned food at my high school for a shelter that serves victims of domestic violence.', comments: 'Meaningful cause and a doable plan. Connect it more directly to the AG office’s work: could you add a short awareness piece about victim resources? Confirm with the shelter what they actually need most before you start collecting.' },
  ];
  const applications = [
    { id: 'a1', submitted: addDays(t, -3), status: 'pending', sample: true, data: { firstName: 'Jacob', lastName: 'Sorensen', email: 'jacob.sorensen@students.example.org', phone: '(435) 555-0142', birthdate: '2009-03-14', street: '100 Sample St', city: 'Cedar City', zip: '84720', school: 'Cedar High School', schoolCity: 'Cedar City', grade: 'Junior', parentName: 'Karen Sorensen', parentEmail: 'karen.s@example.com', parentPhone: '(435) 555-0198', slip: null, agree: true, attend: 'Virtually', why: 'I want to be a prosecutor someday and want to help my school learn about online scams.', passion: 'Mock trial and debate.', helped: 'I tutor middle schoolers in math every week.', accomplishment: 'Taking my mock trial team to state.', heard: 'My government teacher', leader: 'Yes', leaderWhy: 'I would set up a group chat and agenda so virtual members can take part fully.' } },
    { id: 'a2', submitted: addDays(t, -1), status: 'pending', sample: true, data: { firstName: 'Grace', lastName: 'Okafor', email: 'grace.okafor@students.example.org', phone: '(801) 555-0177', birthdate: '2008-07-02', street: '200 Example Ave', city: 'Midvale', zip: '84047', school: 'Hillcrest High School', schoolCity: 'Midvale', grade: 'Senior', parentName: 'Chidi Okafor', parentEmail: 'chidi.o@example.com', parentPhone: '(801) 555-0111', slip: null, agree: true, attend: 'In person at the Capitol', why: 'Our community deals with a lot of fentanyl problems and I want to do something about it.', passion: 'Public health and running.', helped: 'I organized a drug-awareness week at my school.', accomplishment: 'Starting a peer support club.', heard: 'A friend on the council', leader: 'No', leaderWhy: '' } },
  ];
  const schools = [
    ['Herriman High School', 'Jordan', 'Herriman'], ['Mountain Ridge High School', 'Jordan', 'Herriman'], ['West High School', 'Salt Lake', 'Salt Lake City'], ['Skyline High School', 'Granite', 'Millcreek'],
    ['Lone Peak High School', 'Alpine', 'Highland'], ['Logan High School', 'Logan City', 'Logan'], ['Desert Hills High School', 'Washington County', 'St. George'], ['Cedar High School', 'Iron County', 'Cedar City'],
    ['Uintah High School', 'Uintah', 'Vernal'], ['Grand County High School', 'Grand', 'Moab'],
  ].map(([name, district, city], i) => ({ id: 's' + i, name, district, city, email: i % 3 === 2 ? '' : `counseling@${name.split(' ')[0].toLowerCase()}.example.org`, contact: 'Counseling office', sentAt: null, sample: true }));
  // roll for the meetings already held this school year
  const roll = {}, start = schoolYearStart(t);
  for (let k = 0; k < 10; k++) {
    const d0 = parseYmd(start); const y = d0.getFullYear(), m = d0.getMonth() + k;
    const date = thirdWednesday(y, m); if (date >= t) break;
    const key = date.slice(0, 7), st = {};
    members.forEach((mm, i) => { const r = (i * 7 + k * 3) % 11; st[mm.id] = r === 0 || r === 1 ? 'A' : (i === 6 || i === 7) ? 'V' : 'P'; });
    roll[key] = { date, s: st, sample: true };
  }
  return { members, inbox, graded, applications, schools, roll };
}
function sampleSwarm() {
  return {
    vehicle: { name: 'AG vehicle', year: '2024', make: 'Chevrolet', model: 'Tahoe', color: 'Black', plate: 'SAMPLE1', fo: '', regExpires: addDays(today(), 41), insurance: 'State Risk Management (card in the glovebox)', odometer: 18240, nextMiles: 20100, nextDate: addDays(today(), 50), tiresLast: addDays(today(), -160), washLast: addDays(today(), -9), parkedAt: 'Capitol east parking garage', keys: 'One set with the aide, a spare with the chief of staff', notes: 'Keep the go-bag in the rear cargo bin.', sample: true },
  };
}
function samplePeople() {
  return {
    'Dana Whitlock (sample)': { title: 'President, Ogden Rotary Club' },
    'Marcus Feld (sample)': { title: 'Program chair, Ogden Rotary Club' },
    'Prof. Lena Ortiz (sample)': { title: 'Professor of political science, UVU' },
  };
}
function sampleRequests() {
  const t = today();
  return [
    { id: 'rq1', submitted: addDays(t, -2), status: 'new', sample: true, data: { reqName: 'Jordan Pace (sample)', reqOrg: 'Riverton Chamber of Commerce', reqEmail: 'jordan@example.org', reqPhone: '(801) 555-0144', eventName: 'Riverton Chamber annual awards lunch', kind: 'Event', date: addDays(t, 24), start: '12:00', end: '13:30', location: 'Riverton City Hall, 12830 S Redwood Rd, Riverton', attendees: 'About 120 business owners; Mayor Example (sample); Chamber board', role: 'Keynote address', roleDetail: '15-minute keynote on protecting small businesses from scams, then 10 minutes of Q&A', topic: 'Scams targeting small businesses', parking: 'Reserved stall by the north entrance; a volunteer will meet the car', press: 'Local paper', dress: 'Business casual', notes: '' } },
    { id: 'rq2', submitted: addDays(t, -1), status: 'new', sample: true, data: { reqName: 'Ms. Alvarez (sample)', reqOrg: 'Copper Hills High School civics class', reqEmail: 'alvarez@example.edu', reqPhone: '', eventName: 'Classroom visit', kind: 'Meeting', date: addDays(t, 31), start: '10:00', end: '10:45', location: 'Copper Hills High School, West Jordan', attendees: '30 seniors in AP Government', role: 'Answer student questions', roleDetail: '', topic: 'What a state attorney general does', parking: '', press: 'No', dress: '', notes: 'We can do a virtual visit if that is easier.' } },
  ];
}
function sampleContacts() {
  const t = parseYmd(today());
  const md = (n) => { const d = new Date(t); d.setDate(d.getDate() + n); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  return [
    { id: 'c1', name: 'Rep. Example One (sample)', role: 'Utah House', district: 'HD 00', spouse: 'Pat', birthday: md(2), email: '', notes: '', sample: true },
    { id: 'c2', name: 'Sen. Example Two (sample)', role: 'Utah Senate', district: 'SD 00', spouse: 'Jordan', birthday: md(6), email: '', notes: '', sample: true },
    { id: 'c3', name: 'Mayor Example Three (sample)', role: 'Mayor', district: '', spouse: '', birthday: md(20), email: '', notes: '', sample: true },
  ];
}

/* ---------- the sample switch ----------
   loadSamples adds sample data to every tab without touching your own entries; clearSamples takes it all out again. */
function loadSamples(d) {
  const sac = sampleSac(), sw = sampleSwarm(), keepMine = (arr) => (arr || []).filter((x) => !x.sample);
  d.sac.members = [...keepMine(d.sac.members), ...sac.members];
  d.sac.applications = [...keepMine(d.sac.applications), ...sac.applications];
  d.sac.schools = [...keepMine(d.sac.schools), ...sac.schools];
  d.sac.graded = [...keepMine(d.sac.graded), ...sac.graded];
  for (const [k, r] of Object.entries(sac.roll)) if (!d.sac.roll[k]) d.sac.roll[k] = r;
  d.sample = { inbox: sac.inbox };
  d.sac.seenMail = (d.sac.seenMail || []).filter((id) => !String(id).startsWith('mail-sample'));
  d.sac.projects = keepMine(d.sac.projects);
  if (!d.swarm.vehicle) { d.swarm.vehicle = sw.vehicle; }
  Object.assign(d.comb.people, samplePeople());
  d.comb.requests = [...keepMine(d.comb.requests), ...sampleRequests()];
  d.nectar.contacts = [...keepMine(d.nectar.contacts), ...sampleContacts()];
  setTimeout(() => typeof scanInbox === 'function' && scanInbox().then(() => typeof render === 'function' && document.getElementById('page') && render()), 0); // turn the sample inbox into project tiles
}
function clearSamples(d) {
  const keep = (a) => (a || []).filter((x) => !x.sample);
  const sampleIds = new Set(d.sac.members.filter((m) => m.sample).map((m) => m.id));
  d.sac.members = keep(d.sac.members); d.sac.applications = keep(d.sac.applications); d.sac.schools = keep(d.sac.schools);
  d.sac.projects = keep(d.sac.projects); d.sac.graded = keep(d.sac.graded);
  for (const k of Object.keys(d.sac.roll)) { const r = d.sac.roll[k]; if (r.sample) delete d.sac.roll[k]; else for (const id of sampleIds) delete r.s[id]; }
  if (d.swarm.vehicle?.sample) d.swarm.vehicle = null;
  d.swarm.service = keep(d.swarm.service); d.comb.requests = keep(d.comb.requests); d.nectar.contacts = keep(d.nectar.contacts);
  for (const k of Object.keys(d.comb.people)) if (k.includes('(sample)')) delete d.comb.people[k];
  for (const k of Object.keys(d.agendas || {})) if (d.agendas[k].sample) delete d.agendas[k];
  d.sample = {};
}
