// Original 24-unit line drawings. IDs are internal UI constants.
const lines = {
  inspect:'M4 3l16 10-7 1-4 7z M14 15l6 6',
  mine:'M3 21L16 8 M5 4c6-2 17 6 15 15L14 10z M16 8l2-2',
  build:'M3 8l9-5 9 5-9 5z M3 8v9l9 5 9-5V8 M12 13v9 M7.5 5.5l9 5V15',
  repair:'M20 9a6 6 0 0 1-7 7l-6 6-4-4 6-6a6 6 0 0 1 7-8l-4 4 4 4z',
  remove:'M3 8h18 M7 8V5h10v3 M5 8l1 13h12l1-13 M10 12v5 M14 12v5',
  crew:'M7 15c-4 .5-5 2-5 5h14c0-3-1-4.5-5-5 M9 4a4 4 0 1 0 .1 0z M16 5a3.5 3.5 0 0 1 0 7 M17 15q5 0 5 5h-3',
  colony:'M2 20h20 M4 20V9l8-6 8 6v11 M8 20v-6h8v6 M10 9h4',
  regions:'M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M6 11C-10 31 35 2 18 7 M4 4h2 M5 3v2 M19 19h2 M20 18v2',
  log:'M5 3h15v18H5z M3 7h4 M3 12h4 M3 17h4 M10 8h6 M10 12h6 M10 16h3',
  save:'M4 3h12l5 5v13H4z M8 3v6h7V3 M8 21v-7h9v7',
  menu:'M3 6h18 M3 12h18 M3 18h18',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M9 9a3 3 0 1 1 5 2l-2 2v1 M12 17h.1',
  close:'M6 6l12 12M6 18L18 6', pause:'M8 5v14M16 5v14',
  plus:'M5 12h14 M12 5v14', minus:'M5 12h14',
  center:'M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M12 2v5 M12 17v5 M2 12h5 M17 12h5',
  cutaway:'M3 8l9-5 9 5-9 5z M3 13l9 5 9-5 M3 17l9 5 9-5',
  power:'M14 2L4 14h7l-1 8 10-12h-7z',
  water:'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z M9 15q0 3 3 3',
  gas:'M3 8h11a3 3 0 1 0-3-3 M2 12h17a2 2 0 1 1-2 2 M4 16h7a3 3 0 1 1-3 3',
  inventory:'M3 4h18v5H3z M5 9v11h14V9 M10 13h4'
};
export function icon(name) {
  return `<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${lines[name]}"/></svg>`;
}
export function mountIcons() {
  for (const node of document.querySelectorAll('[data-icon]')) {
    node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon));
  }
}

// Faceted mineral tokens at the same projection as the map.
const tokens = {
  alloy:['#c7dbeb','M1 13l12-7 8 1 2 5-13 7-9-2z','M1 13l8 1 12-7 M9 14l1 5'],
  ore:['#f59860','M2 17l2-8 6-6 9 2 3 9-7 7-8-1z','M4 9l8 3 7-7 M12 12l3 9 M10 3l2 9'],
  components:['#b1a1ff','M3 7l8-5 10 5v10l-9 5-9-5z','M3 7l9 5 9-5 M12 12v10 M7 5l9 5v4'],
  food:['#a9da77','M4 19Q0 6 21 3q0 19-17 16z','M3 21L17 8 M8 16v-5 M12 12h5'],
  water:['#68caff',lines.water,'M7 14q0 4 4 5'],
  fuel:['#ffbb4c','M7 3h10v4l3 3v11H4V8h3z','M8 11l8 7 M16 11l-8 7 M7 7h10'],
  cells:['#56dabe','M5 5h4V2h6v3h4v17H5z','M13 7l-4 6h6l-4 7']
};
export function stockIcon(name) {
  const token = tokens[name];
  if (!token) return icon(({air:'gas',ice:'water',tools:'repair',medicine:'plus'})[name] || 'inventory');
  const [fill, shape, facets] = token;
  return `<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24"><path fill="${fill}" d="${shape}"/><path fill="none" stroke="#172138" stroke-opacity=".65" stroke-width="1.6" d="${facets}"/></svg>`;
}
