// Small drawings made of paths, used on machines (chalk, badges), in the notebook and on buttons.
export const GLYPHS = {
  'BACK FOOT': 'M20 12 L36 18 L31 31 L15 25 Z M17 26 L12 40 M29 31 L30 40 M8 40 H42 M3 14 H14 M10 9 L15 14 L10 19',
  'KICK HOP': 'M16 8 H32 V19 H16 Z M18 19 L13 27 M30 19 L35 27 M24 22 V34 M19 30 L24 36 L29 30 M8 42 H40 M14 38 L10 34 M34 38 L38 34',
  'CATCH': 'M15 15 L30 11 L34 23 L19 27 Z M20 28 L17 40 M32 24 L36 33 M8 40 H42 M40 14 C46 20 44 30 38 34 M38 28 L37 35 L44 35',
  'FLOOR KICK': 'M12 20 H34 V31 H12 Z M15 20 L10 12 M31 20 L36 12 M23 31 V40 M18 36 L23 41 L28 36 M6 44 H42 M38 27 C44 24 45 17 42 12 M38 15 L42 11 L46 16',
  'DIAMOND': 'M26 8 L42 24 L26 40 L10 24 Z M2 14 L18 16 L10 4 M13 5 L10 3 L9 8',
  'CAROM': 'M3 30 L19 20 L43 32 M37 27 L44 33 L36 35 M12 8 H26 V18 H12 Z M34 38 H46 V46 H34 Z',
  'SKIPPER': 'M3 12 L20 38 L42 16 M35 16 L43 15 L42 23 M6 42 H36',
  'THE BEND': 'M42 6 V20 C42 34 34 42 20 42 H6 M34 5 V18 C34 28 28 34 18 34 H5 M10 29 L5 34 L10 39',
  'TOP-HEAVY': 'M12 8 H36 V22 H12 Z M20 22 L20 40 M28 22 L28 40 M10 40 H38 M6 28 L12 34 M42 28 L36 34 M24 2 V6',
  'ONE-TWO': 'M4 16 H22 M17 11 L23 16 L17 21 M4 32 H22 M17 27 L23 32 L17 37 M32 10 L44 14 L40 36 L28 32 Z',
  'COLD BATH': 'M14 14 H34 V26 H14 Z M4 28 C8 24 12 32 16 28 S24 32 28 28 S36 32 44 28 M4 37 C8 33 12 41 16 37 S24 41 28 37 S36 41 44 37 M18 9 C16 6 20 5 18 2 M29 9 C27 6 31 5 29 2',
  'DEPTH CHARGE': 'M4 14 C8 10 12 18 16 14 S24 18 28 14 S36 18 44 14 M24 24 A7 7 0 1 1 23.9 24 M24 20 V17 M12 25 L8 22 M36 25 L40 22 M11 36 L6 38 M37 36 L42 38 M24 42 V46',
  'CLAY PIGEON': 'M12 6 H32 V16 H12 Z M15 16 L10 22 M29 16 L34 22 M8 44 L20 26 M20 34 V25 L12 27 M36 6 L44 2 M37 11 H46 M36 16 L43 20',
  'BOLT LEAP': 'M18 14 H30 V24 H18 Z M11 10 L6 7 V20 L11 18 M37 10 L42 7 V20 L37 18 M24 28 V40 M19 35 L24 41 L29 35 M10 45 H38 M20 7 V2 M28 7 V2',
  'GEYSER': 'M16 4 H32 V14 H16 Z M18 14 L13 20 M30 14 L35 20 M24 18 V34 M18 24 L24 17 L30 24 M12 26 V36 M36 26 V36 M3 40 C7 36 11 44 15 40 S23 44 27 40 S35 44 45 40',
  'HAMSTRING': 'M12 8 H36 V20 H12 Z M16 20 L12 30 L16 42 M32 20 L35 26 M31 34 L35 42 M25 25 L43 35 M43 25 L25 35 M6 42 H26',
  'POT PRESS': 'M10 34 L30 27 L34 36 L14 43 Z M6 45 H42 M12 5 A4 4 0 1 1 11.9 5 M12 13 L16 22 M12 23 L17 24 L18 18 M30 3 A4 4 0 1 1 29.9 3 M29 11 L27 20 M22 17 L26 22 L31 18',
  'LOW GUARD': 'M13 24 H35 V34 H13 Z M13 30 L4 34 V42 M35 30 L44 34 V42 M2 43 H46 M4 6 L20 14 L42 8 M36 4 L43 8 L38 14',
  'RECOIL RUN': 'M20 12 H36 V22 H20 Z M22 22 L14 30 L18 40 M32 22 L38 30 L32 40 M36 17 H46 M41 12 L46 17 L41 22 M14 13 H4 M14 21 H7 M12 40 H40',
};
/** the six standing rivals: a painted number and an animal */
export const BADGES = [
  { id: 'eel', no: '7', name: 'EEL', path: 'M8 12 C18 2 34 6 32 16 C31 24 14 20 13 28 C12 36 26 36 40 30 C32 42 6 44 5 29 C4 16 24 20 25 14 C25 10 16 10 13 15 Z M29 11 A2 2 0 1 0 29.1 11 Z' },
  { id: 'urchin', no: '31', name: 'URCHIN', path: 'M24 3 L27 13 L35 6 L33 16 L44 14 L36 22 L46 27 L35 29 L40 39 L30 34 L27 45 L22 35 L13 42 L15 31 L3 32 L12 25 L3 17 L14 17 L11 7 L20 13 Z' },
  { id: 'gull', no: '54', name: 'GULL', path: 'M2 14 C12 8 19 12 24 20 C29 12 36 8 46 14 C38 14 32 20 29 28 L36 38 L24 33 L12 38 L19 28 C16 20 10 14 2 14 Z' },
  { id: 'squid', no: '12', name: 'SQUID', path: 'M24 2 L36 16 L31 18 V28 L40 44 L32 40 L28 30 L27 45 L24 32 L21 45 L20 30 L16 40 L8 44 L17 28 V18 L12 16 Z' },
  { id: 'ray', no: '88', name: 'RAY', path: 'M24 6 C32 8 40 16 46 24 C38 25 32 28 27 33 L26 46 L23 46 L22 33 C16 28 10 25 2 24 C8 16 16 8 24 6 Z M19 15 A2 2 0 1 0 19.1 15 Z M29 15 A2 2 0 1 0 29.1 15 Z' },
  { id: 'whelk', no: '40', name: 'WHELK', path: 'M24 2 L30 10 L27 12 L36 18 L32 21 L43 29 C44 38 34 42 24 44 C26 38 20 36 12 38 C6 32 8 26 17 22 L13 19 L21 13 L18 10 Z' },
];
const I = (d, o = '') => `<svg viewBox="0 0 48 48" aria-hidden="true" ${o}>${d}</svg>`, S = 'fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"', F = 'fill="currentColor"';
/** button pictures */
export const ICON = {
  breaker: I(`<path ${F} d="M3 19h9v-3h10l3 2h7L43 7v34L32 30h-7l-3 2H12v-3H3z"/>`),
  needle: I(`<path ${F} d="M2 17h13v4h2v-4h3v4h3v-4h3v4h3v-4h3v5l14 2-14 2v5h-3v-4h-3v4h-3v-4h-3v4h-3v-4h-2v4H2z"/>`),
  spray: I(`<path ${F} d="M3 13h14v22H3z"/><path ${S} d="M20 15h13M20 24h15M20 33h13"/><path ${F} d="M39 11h4v4h-4zM42 22h4v4h-4zM39 33h4v4h-4z"/>`),
  mortar: I(`<path ${F} d="M10 38 6 24l9-5-3-6 5-3 19 21-4 5-6-1-6 8z"/><circle ${F} cx="37" cy="12" r="6"/><path ${S} d="M28 6c3-3 6-4 10-3"/>`),
  none: I(`<path ${S} d="M13 13l22 22M35 13L13 35"/>`),
  legs: I(`<path ${F} d="M10 8h28v9H10z"/><path ${S} d="M15 19l-7 9 6 10M33 19l7 9-6 10M24 22v14M18 31l6 6 6-6"/>`),
  floor: I(`<path ${F} d="M10 6h28v11H10z"/><path ${S} d="M24 21v15M17 30l7 7 7-7M6 43h36"/>`),
  catch: I(`<path ${F} d="M9 14l24-7 5 14-24 7z"/><path ${S} d="M40 20c5 8 1 17-8 19M36 33l-5 6 6 5"/>`),
  gyro: I(`<circle ${S} cx="24" cy="24" r="18"/><circle ${F} cx="24" cy="24" r="6"/><path ${S} d="M24 8v8M24 32v8M8 24h8M32 24h8"/>`),
  tank: I(`<path ${F} d="M24 3c8 11 14 18 14 27a14 14 0 0 1-28 0C10 21 16 14 24 3z"/>`),
  bolts: I(`<path ${F} d="M18 16h12v16H18z"/><path ${S} d="M13 12H4v24h9M35 12h9v24h-9M24 11V3M24 45v-8"/>`),
  crab: I(`<path ${F} d="M9 17h30l3 9-6 8H12l-6-8z"/><path ${S} d="M16 17v-6M32 17v-6M10 33l-5 9M38 33l5 9M17 36l-2 7M31 36l2 7"/>`),
  stilt: I(`<path ${F} d="M12 8h18l12 6-12 5H12z"/><path ${S} d="M17 20l-4 10 5 13M27 20l6 10-6 13"/>`),
  slab: I(`<path ${F} d="M3 28C5 13 15 9 24 9s19 4 21 19z"/><path ${F} d="M7 31h9v11H7zM32 31h9v11h-9z"/>`),
  pause: I(`<path ${F} d="M13 9h8v30h-8zM27 9h8v30h-8z"/>`), play: I(`<path ${F} d="M13 7l27 17-27 17z"/>`),
  book: I(`<path ${S} d="M24 13C18 8 11 8 5 9v29c6-1 13-1 19 4 6-5 13-5 19-4V9c-6-1-13-1-19 4zM24 13v29"/>`),
  gear: I(`<circle fill="none" stroke="currentColor" stroke-width="7.5" cx="24" cy="24" r="11"/><path fill="none" stroke="currentColor" stroke-width="8" d="M24 10V3M24 38v7M10 24H3M38 24h7M14.1 14.1l-5-5M33.9 33.9l5 5M33.9 14.1l5-5M14.1 33.9l-5 5"/>`),
  paint: I(`<path ${F} d="M6 9h30v13H6zM19 26h6v17h-6z"/><path ${S} d="M37 15h6v11H22"/>`),
  home: I(`<path ${F} d="M24 5l20 17h-6v20H28V30h-8v12H10V22H4z"/>`),
  hand: I(`<path fill="#FFF4DC" stroke="#1B1430" stroke-width="2.6" stroke-linejoin="round" d="M19 4c3 0 5 2 5 5v11l12 3c4 1 6 4 5 8l-2 9c-1 3-3 5-6 5H21c-3 0-5-1-7-3L6 31c-3-4 1-8 5-5l4 3V9c0-3 1-5 4-5z"/>`),
  test: I(`<path ${S} d="M5 30h12l5-16 6 24 5-14h10"/>`), sound: I(`<path ${F} d="M6 18h8l11-9v30l-11-9H6z"/><path ${S} d="M32 17c4 4 4 10 0 14M37 11c8 8 8 18 0 26"/>`), shake: I(`<path ${S} d="M11 14l28-5 4 24-28 5z"/><path ${F} d="M17 32l6-11 6 6 4-5 5 7z"/><path ${S} d="M4 22l3 17M8 6l-3 7M44 42l3-6"/>`), buzz: I(`<path ${S} d="M16 8h16v32H16zM22 34h4M9 15v18M39 15v18M3 20v8M45 20v8"/>`),
};
/** the aim ladder: one little machine, the aimed part filled */
const body = p => I(`<rect x="13" y="13" width="22" height="13" rx="4" ${p === 'body' ? F : S}/><path ${S} d="M17 28l-5 8 3 7M31 28l5 8-3 7"/>${p === 'top' ? `<rect x="15" y="4" width="18" height="8" rx="3" ${F}/>` : ''}${p === 'legs' ? `<path d="M17 28l-5 8 3 7M31 28l5 8-3 7" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}${p === 'deck' ? `<path ${S} d="M3 30l9 13M4 43h17"/>` : ''}`);
export const RUNG = { top: body('top'), body: body('body'), legs: body('legs'), deck: body('deck'), feet: I(`<rect x="13" y="6" width="22" height="12" rx="4" ${S}/><path ${S} d="M16 20l-6 8 3 8M32 20l6 8-3 8M24 21v17M17 32l7 8 7-8"/>`) };
