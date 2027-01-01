/* Apis brand marks. The Apis bee (masthead, favicon, link preview) is a honeybee seen from above, in the same honey, brown
   and white as Deseret Docket's bee. Every page has a line icon in one family: 24px grid, 1.7 stroke, round joins, hexagons
   where they fit. Comb (three cells) set the style; the others follow it. */
'use strict';
const LOGO = {
  apis: (size = 40, cls = '') => `<svg class="mark ${cls}" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Apis"><g stroke="#2a2418" stroke-width="2" stroke-linecap="round" fill="none"><path d="M26.6 24.5 20 20.6M37.4 24.5 44 20.6M25.4 34.5l-7.6 3.4-2 5M38.6 34.5l7.6 3.4 2 5M25 41l-5.4 6-.4 5M39 41l5.4 6 .4 5"/><path d="M29.2 9.6C28.4 6 26 3.8 22.6 3.4M34.8 9.6C35.6 6 38 3.8 41.4 3.4"/></g><g fill="#f7fafc" stroke="#2a2418" stroke-width="1.5" stroke-linejoin="round"><path d="M28 27.5C22 25.5 10 29 8.2 35.4 7 40 14 41.4 19.6 38 24 35.3 27 31 28 27.5z"/><path d="M36 27.5C42 25.5 54 29 55.8 35.4 57 40 50 41.4 44.4 38 40 35.3 37 31 36 27.5z"/><path d="M28.5 24C22 14.5 8 11 3.8 17 0.4 22.5 8.5 29.5 17.5 29.2 22.5 29 26.5 27 28.5 24z"/><path d="M35.5 24C42 14.5 56 11 60.2 17 63.6 22.5 55.5 29.5 46.5 29.2 41.5 29 37.5 27 35.5 24z"/></g><clipPath id="apisbody"><path d="M32 28.5c6.6 0 10.4 5.3 10.4 12.3C42.4 50 37 57.6 32 61 27 57.6 21.6 50 21.6 40.8c0-7 3.8-12.3 10.4-12.3z"/></clipPath><path d="M32 28.5c6.6 0 10.4 5.3 10.4 12.3C42.4 50 37 57.6 32 61 27 57.6 21.6 50 21.6 40.8c0-7 3.8-12.3 10.4-12.3z" fill="#e3a52a"/><g clip-path="url(#apisbody)" fill="none" stroke="#2a2418" stroke-width="4"><path d="M20 36.5q12 4 24 0M20 44q12 4 24 0M20 51.5q12 4 24 0"/></g><path d="M29 57.5 32 62.5l3-5z" fill="#2a2418"/><path d="M32 28.5c6.6 0 10.4 5.3 10.4 12.3C42.4 50 37 57.6 32 61 27 57.6 21.6 50 21.6 40.8c0-7 3.8-12.3 10.4-12.3z" fill="none" stroke="#2a2418" stroke-width="1.5"/><ellipse cx="32" cy="23.2" rx="8.6" ry="7.8" fill="#e3a52a" stroke="#2a2418" stroke-width="1.5"/><path d="M32 8.4c4.6 0 7 2.7 7 5.7s-3 4.9-7 4.9-7-1.9-7-4.9 2.4-5.7 7-5.7z" fill="#2a2418"/><ellipse cx="27.4" cy="13.2" rx="1.5" ry="2.2" fill="#e3a52a" transform="rotate(18 27.4 13.2)"/><ellipse cx="36.6" cy="13.2" rx="1.5" ry="2.2" fill="#e3a52a" transform="rotate(-18 36.6 13.2)"/></svg>`,
};
/* The Attorney General's seal, used on the student application and the parent permission form. */
const agSeal = (size = 56) => `<img class="agseal" src="brand/ag-seal.png" width="${size}" height="${size}" alt="Seal of the Office of the Attorney General, State of Utah">`;

/* Small interface icons, the same set Deseret Docket uses. */
const UI_ICONS = {
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  pin: 'M12 21s-7-7.6-7-12a7 7 0 0 1 14 0c0 4.4-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  building: 'M4 21h16M6 21V8l6-4 6 4v13M10 21v-5h4v5M9.5 10.5h.01M14.5 10.5h.01',
  users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M18 15c2 .5 3 2.5 3 5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  file: 'M7 3h7l5 5v13H7zM14 3v5h5',
  dollar: 'M12 3v18M16 7c-1-1.5-2.5-2-4-2-2 0-4 1-4 3s2 3 4 3.5 4 1.5 4 3.5-2 3-4 3c-1.5 0-3-.5-4-2',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  check: 'M5 12l5 5L20 7',
  x: 'M6 6l12 12M18 6L6 18',
  home: 'M4 11l8-7 8 7M6 9v11h12V9',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  chart: 'M4 20V11M10 20V5M16 20v-6M2 20h20',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM19 19v2H6',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
  spark: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  table: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  repeat: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
  alert: 'M12 3l10 18H2zM12 10v5M12 18v.01',
  plus: 'M12 5v14M5 12h14',
  clipboard: 'M9 4h6v3H9zM8 5H5v16h14V5h-3M8 11h8M8 15h6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  swap: 'M4 8h14l-4-4M20 16H6l4 4',
  send: 'M3 11l18-8-8 18-2-8zM11 13l10-10',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-2-4-6-4-6-1.5S10 7 12 7zM12 7c2-4 6-4 6-1.5S14 7 12 7z',
  handshake: 'M3 11l4-4 4 2 3-2 4 1 3 3M3 11l5 5c1 1 2 1 3 0M8 13l3 3M11 11l4 4c1 1 2 1 3 0l3-4',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5M8 16h3',
  school: 'M2 9l10-5 10 5-10 5zM6 11.500v5c3 2.5 9 2.5 12 0v-5M22 9v6',
  car: 'M5 11l1.6-4.500A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.500L19 11M3.5 11h17v6h-17zM6.5 17v2M17.5 17v2M7 14h.01M17 14h.01',
  map: 'M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6zM9 4v14M15 6v14',
  sign: 'M3 20h18M5 16c3-8 5-12 7-11s-3 9-1 9 3-4 4-3-1 3 1 3 2-1 3-1',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  play: 'M8 5.500v13l10-6.500z',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  flask: 'M9 3h6M10 3v6L4.6 18.5A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 14.5h9',
  link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1',
};
// One stroked icon, sized to the text beside it. Used on sub-tabs, card headings, tiles and buttons.
const ui = (k, cls = '') => (UI_ICONS[k] ? `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${UI_ICONS[k]}"/></svg>` : '');

/* Line icons (inner SVG only). ico(key, size) wraps them. */
const ICON_PATHS = {
  // Retinue: the queen's crown over a cell (the guide to attending the AG)
  retinue: '<path d="M5 11.5 4 5.5l4.2 3L12 3.5l3.8 5 4.2-3-1 6z"/><path d="M5 11.5h14"/><path d="M12 13.6l3.3 1.9v3.8L12 21.2l-3.3-1.9v-3.8z"/>',
  // Teneral: a young bee climbing out of its open cell
  teneral: '<path d="M6.3 13.6v5l5.7 3.2 5.7-3.2v-5"/><ellipse cx="12" cy="12.6" rx="2.5" ry="3.4"/><path d="M9.6 12.9h4.8"/><circle cx="12" cy="7.6" r="1.5"/><path d="M9.9 10.6C7.4 8.4 3.6 9.2 4.4 11.4c.6 1.5 3.3 1.4 5.5.3"/><path d="M14.1 10.6c2.5-2.2 6.3-1.4 5.5.8-.6 1.5-3.3 1.4-5.5.3"/><path d="M11.2 6.3 10.2 3.8M12.8 6.3l1-2.5"/>',
  // Swarm: the AG vehicle
  swarm: '<path d="M4.6 16.8H3.4v-3.4c0-.8.5-1.5 1.3-1.7L7 11l2.1-3.1c.4-.6 1-.9 1.7-.9h4.1c.7 0 1.3.3 1.7.9L18.7 11l1.6.5c.8.2 1.3.9 1.3 1.7v3.6h-1.2"/><path d="M9 16.8h6"/><path d="M7 11h11.7M12.6 7v4"/><circle cx="6.8" cy="16.9" r="2"/><circle cx="17.2" cy="16.9" r="2"/>',
  comb: '<path d="M7.5 3.5l3.5 2v4l-3.5 2-3.5-2v-4z"/><path d="M16.5 3.5l3.5 2v4l-3.5 2-3.5-2v-4z"/><path d="M12 12.5l3.5 2v4l-3.5 2-3.5-2v-4z"/>',
  // Pollen: a camera with a hexagon lens
  pollen: '<path d="M4.2 8.3h3L8.8 5.8h6.4l1.6 2.5h3a1.2 1.2 0 0 1 1.2 1.2v8.6a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 18.1V9.5a1.2 1.2 0 0 1 1.2-1.2z"/><path d="M12 10.1l3 1.75v3.5L12 17.1l-3-1.75v-3.5z"/><path d="M18 11h.01"/>',
  // Nectar: a thank-you note
  nectar: '<path d="M3.5 6.5h17v11.5h-17z"/><path d="M3.5 7l8.5 6.2L20.5 7"/><path d="M3.5 18l6.2-5.6M20.5 18l-6.2-5.6"/>',
  // Apiary: a Langstroth hive (telescoping cover, shallow super, deep body, bottom board, stand)
  apiary: '<path d="M2.8 3.6h18.4v2.6H2.8z"/><path d="M4.3 6.2h15.4v4.2H4.3zM4.3 10.4h15.4v6.4H4.3z"/><path d="M10.3 8.3h3.4M10.3 13.6h3.4"/><path d="M3.4 16.8h17.2v1.5H3.4z"/><path d="M9.5 16.8v-.9h5v.9"/><path d="M5.2 18.3v2.6M18.8 18.3v2.6"/>',
};
const ico = (key, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON_PATHS[key] || ''}</svg>`;
// The page mark: the icon in gold on a navy tile with a gold rule. Same for every page.
const markTile = (key, size = 56) => `<span class="mark navyback icotile" style="width:${size}px;height:${size}px">${ico(key, Math.round(size * 0.6))}</span>`;
const ICON = Object.assign(Object.fromEntries(Object.keys(ICON_PATHS).map((k) => [k, ico(k)])), {
  parking: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M9.5 17V7.5h3.6a2.9 2.9 0 0 1 0 5.8H9.5"/></svg>`,
  map: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/></svg>`,
});
