/* The public "Request the Attorney General" form (request.html). Its answers map straight onto a Comb card:
   kind → type, role/roleDetail → Role, topic → Topic, attendees → Attendees, parking → Parking, requester → day-of contact.
   Add, remove or reword questions here; keep the ids that Comb uses (see acceptRequest in comb.js). */
'use strict';
const REQ_FIELDS = [
  { section: 'About you' },
  { id: 'reqName', label: 'Your name', type: 'text', req: true, half: true },
  { id: 'reqOrg', label: 'Organization', type: 'text', half: true },
  { id: 'reqEmail', label: 'Email', type: 'email', req: true, half: true },
  { id: 'reqPhone', label: 'Phone (for the day of the event)', type: 'tel', half: true },
  { section: 'The event' },
  { id: 'eventName', label: 'Name of the event or meeting', type: 'text', req: true },
  { id: 'kind', label: 'Is this a meeting or an event?', type: 'select', options: ['Event', 'Meeting'], req: true, half: true },
  { id: 'date', label: 'Date', type: 'date', req: true, half: true },
  { id: 'start', label: 'Start time', type: 'time', req: true, half: true },
  { id: 'end', label: 'End time', type: 'time', half: true },
  { id: 'location', label: 'Location (venue and full address, or “Virtual”)', type: 'text', req: true },
  { id: 'attendees', label: 'Who will be there?', type: 'textarea', hint: 'About how many people, who they are, and any officials or special guests (names and titles).' },
  { section: 'The Attorney General’s part' },
  { id: 'role', label: 'What would you like the Attorney General to do?', type: 'select', options: ['Keynote address', 'Remarks or a greeting', 'Panel or moderated conversation', 'Answer questions', 'Meeting', 'Attend', 'Other'], req: true, half: true },
  { id: 'roleDetail', label: 'Length and format', type: 'text', half: true, hint: 'For example: 15-minute keynote, then 10 minutes of Q&A' },
  { id: 'topic', label: 'Topic', type: 'text', hint: 'What should the Attorney General speak about or discuss?' },
  { section: 'Arrival' },
  { id: 'parking', label: 'Parking and drop-off', type: 'textarea', req: true, hint: 'Where should the car pull up and park? Is there a reserved spot, gate code, pass or a person meeting the car?' },
  { id: 'press', label: 'Will press be there?', type: 'select', options: ['No', 'Yes', 'Not sure'], half: true },
  { id: 'dress', label: 'Dress', type: 'select', options: ['Business attire', 'Business casual', 'Casual', 'Formal'], half: true },
  { id: 'notes', label: 'Anything else we should know?', type: 'textarea' },
];
