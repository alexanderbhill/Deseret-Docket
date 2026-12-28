/* The Student Advisory Council application, matching the council's Microsoft Form question for question, with fixes for what
   the Microsoft Form couldn't do: parents sign the permission form online (permission.html) instead of emailing it, names and
   addresses are split so emails and mileage-style lookups work, phone numbers and birthdates are checked, and the
   Chair/Vice Chair question only appears for students who want to be considered.
   Shared by the public page (apply.html) and Teneral. ms: the Microsoft Form question it replaces, used to import the
   Forms export. type: text, email, tel, date, select, radio, textarea, agree, parentLink. showIf: only appears for
   that answer. note: shown above the question. */
'use strict';
const FORM_INTRO = 'High school juniors and seniors from anywhere in Utah are invited to apply. Members attend an hour-long meeting once a month on a Wednesday at the Utah State Capitol (or virtually for students who live far from Salt Lake City) and lead a civic engagement project in their community.';
const FORM_FIELDS = [
  { section: 'About you' },
  { id: 'firstName', label: 'First name', type: 'text', req: true, half: true, ms: 'first and last name' },
  { id: 'lastName', label: 'Last name', type: 'text', req: true, half: true },
  { id: 'email', label: 'Email address', type: 'email', req: true, half: true, ms: 'email address', hint: 'Council emails come here. Use one you check.' },
  { id: 'phone', label: 'Phone number', type: 'tel', req: true, half: true, ms: 'phone number' },
  { id: 'birthdate', label: 'Birthdate', type: 'date', req: true, half: true, ms: 'birthdate' },
  { id: 'street', label: 'Home street address', type: 'text', req: true, ms: 'home address' },
  { id: 'city', label: 'City', type: 'text', req: true, half: true },
  { id: 'zip', label: 'ZIP code', type: 'text', req: true, half: true, pattern: '^\\d{5}$', patternMsg: 'Enter a 5-digit ZIP code.' },
  { section: 'Your school' },
  { id: 'school', label: 'School name', type: 'text', req: true, half: true, ms: 'school name', list: 'schools' },
  { id: 'schoolCity', label: 'School city', type: 'text', req: true, half: true, ms: 'school address' },
  { id: 'grade', label: 'Current grade', type: 'radio', options: ['Junior', 'Senior', 'Other'], req: true, ms: 'current grade' },
  { id: 'gradeOther', label: 'What is your current grade or school situation?', type: 'textarea', req: true, showIf: ['grade', 'Other'], note: 'As a reminder, only current high school seniors and juniors are eligible to serve on the Student Advisory Council.' },
  { section: 'Parent or guardian' },
  { id: 'parentName', label: 'Parent or guardian name', type: 'text', req: true, half: true, ms: 'parent or guardian name' },
  { id: 'parentEmail', label: 'Parent or guardian email address', type: 'email', req: true, half: true, ms: 'parent or guardian email' },
  { id: 'parentPhone', label: 'Parent or guardian phone number', type: 'tel', req: true, half: true, ms: 'parent or guardian phone' },
  { id: 'parentLink', label: 'Permission form for your parent or guardian', type: 'parentLink' },
  { section: 'Commitment' },
  { id: 'agree', label: 'I agree to attend an hour-long meeting once a month on a Wednesday at the Utah State Capitol (or virtually if I live far from Salt Lake City) and lead a civic engagement project in my community.', type: 'agree', req: true, ms: 'do you agree to attend' },
  { id: 'attend', label: 'How will you usually attend?', type: 'radio', options: ['In person at the Capitol', 'Virtually'], req: true },
  { section: 'About your interests' },
  { id: 'why', label: 'Why do you want to be a member of the Utah Attorney General’s Student Advisory Council?', type: 'textarea', req: true, ms: 'why do you want to be a member' },
  { id: 'passion', label: 'What are you passionate about or interested in?', type: 'textarea', req: true, ms: 'passionate about' },
  { id: 'helped', label: 'How have you helped others in your community?', type: 'textarea', req: true, ms: 'helped others' },
  { id: 'accomplishment', label: 'What is one of your greatest accomplishments?', type: 'textarea', req: true, ms: 'greatest accomplishment' },
  { id: 'heard', label: 'How did you hear about the Student Advisory Council?', type: 'text', req: true, ms: 'how did you hear' },
  { section: 'Leadership' },
  { id: 'leader', label: 'Would you like to be considered for Chair or Vice Chair of the Council?', type: 'radio', options: ['Yes', 'No'], req: true, ms: 'chair or vice chair of the council' },
  { id: 'leaderWhy', label: 'What qualities and ideas would you bring to the Student Advisory Council if selected as Chair or Vice Chair?', type: 'textarea', req: true, showIf: ['leader', 'Yes'], ms: 'qualities and ideas' },
];
const ESSAYS = ['why', 'passion', 'helped', 'accomplishment', 'leaderWhy'];
const appName = (d) => `${d.firstName || ''} ${d.lastName || ''}`.trim();
const cleanPhone = (s) => { const d = String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : ''; };
const cleanSchool = (s) => String(s || '').trim().replace(/\bhigh\s*sch(?:o|oo)?l+\b/i, 'High School').replace(/\bhighschool\b/i, 'High School').replace(/\bhs\b\.?$/i, 'High School').replace(/\s{2,}/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const ageOn = (birth, on = today()) => { const b = parseYmd(birth), t = parseYmd(on); let a = t.getFullYear() - b.getFullYear(); if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) a--; return a; };
const PERMISSION_FORM_URL = 'permission.html'; // the online, signable form (a blank PDF is in forms/)
