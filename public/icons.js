// Line icons (24px grid, 1.6 stroke). icon('xray') -> inline <svg>.
const P = {
  workstation: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/><path d="M7 10h2l1.5-3 3 6 1.5-3h2"/>',
  console: '<path d="M4 18h16"/><path d="M6 18l2-7h8l2 7"/><path d="M9 11V7a3 3 0 0 1 6 0v4"/><circle cx="9" cy="14.5" r="1"/><circle cx="15" cy="14.5" r="1"/>',
  xray: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 6v12M9 8.5c1.5.6 4.5.6 6 0M8.5 11.5c2 .8 5 .8 7 0M9 14.5c1.5.6 4.5.6 6 0"/>',
  blood: '<path d="M12 3.5s-5.5 6.2-5.5 10a5.5 5.5 0 0 0 11 0c0-3.8-5.5-10-5.5-10z"/><path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5"/>',
  us: '<path d="M9 3h6v4l-1 2h-4L9 7z"/><path d="M5.5 13a9 9 0 0 1 13 0M7.5 16a6 6 0 0 1 9 0M9.8 19a3 3 0 0 1 4.4 0"/>',
  ct: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M3.5 12H8M16 12h4.5"/>',
  bed: '<path d="M3 7v12M21 13v6M3 16h18"/><path d="M3 13h18v3H3z"/><circle cx="7" cy="10" r="1.6"/><path d="M10 13v-2.5h8a3 3 0 0 1 3 3"/>',
  lab: '<path d="M9 3h6M10 3v6l-5 9a1.5 1.5 0 0 0 1.3 2.2h11.4A1.5 1.5 0 0 0 19 18l-5-9V3"/><path d="M7.5 14h9"/>',
  scalpel: '<path d="M4 20l7-7"/><path d="M11 13l7.5-8.5c1 .9 1 2.6 0 3.6L13 14z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5 12h3l1.5-2.5 2 5L13 12h6"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  trackpad: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14" stroke-dasharray="2 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r=".8" fill="currentColor"/><circle cx="15" cy="15" r=".8" fill="currentColor"/><circle cx="15" cy="9" r=".8" fill="currentColor"/><circle cx="9" cy="15" r=".8" fill="currentColor"/>',
  sign: '<path d="M4 18c3 0 4-6 6-6s1 5 3 5 2-3 4-3 2 2 3 2"/><path d="M4 21h16"/>',
  chest: '<path d="M12 4v16"/><path d="M12 7c-3-1-6 1-6 5s1 7 3 7 3-2 3-4M12 7c3-1 6 1 6 5s-1 7-3 7-3-2-3-4"/>',
  abdomen: '<path d="M7 4c-1 5-1 11 0 16M17 4c1 5 1 11 0 16"/><circle cx="12" cy="13" r="1"/><path d="M9 8h6"/>',
  head: '<path d="M7 17c-2-2-3-4-3-7a8 8 0 0 1 16 0c0 2-.6 3.5-1.5 4.8L19 18h-3v3H9v-3"/>',
  bone: '<path d="M8 6.5a2 2 0 1 0-3 1.7L15.8 19a2 2 0 1 0 3.2-2.2l-.1-.1a2 2 0 1 0-1.7-3L6.5 3.2A2 2 0 1 0 5.1 6.3"/>',
  kidney: '<path d="M14 5c-4-2-9 1-9 7s5 9 9 7c-2-2-2-4 0-5s3 0 4-2-2-5-4-7z"/>',
};
export function icon(name, size = 20, cls = '') {
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.dot}</svg>`;
}
