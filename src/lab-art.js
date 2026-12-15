// Original artwork shared by the brush palette and the side-view chamber.
// A fixed palette keeps independently rasterized icons free of CSS dependencies.
const ink = '#172138', metal = '#e2ecf5', steel = '#869bb7', shade = '#506984'
const ice = '#84eeff', teal = '#3bafc4', amber = '#ffad52', gold = '#ffe19c'
const violet = '#c4acff', blue = '#519ffb', hot = '#ff7454', green = '#70e1b0'
const path = (d, fill = 'none', stroke = ink, width = 1.6) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`
const disk = (x, y, r, fill, stroke = ink) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`
const plate = path('M7 3h18l4 4v18l-4 4H7l-4-4V7Z', steel)
  + path('M7 3h18l4 4v14L24 26H7l-4-4V7Z', metal)
  + path('M9 7h14l2 2v14l-2 2H9l-2-2V9Z', shade)
const airlock = path('M3 30V5l3-3h20l3 3v25h-6V9H9v21Z', metal)
  + path('M3 23h6v7H3zm20 0h6v7h-6Z', steel)
  + path('M11 5h10', 'none', teal, 2)
const batteryShell = path('M12 2h8v4h-8Z', steel) + path('M7 6h18v24H7Z', metal)
  + path('M10 9h12v18H10Z', ink)
const artworks = {
  wall: path('M2 6 6 2h20l4 4v20l-4 4H6l-4-4Z', steel)
    + path('M6 2h20l4 4v15l-4 4H6l-4-4V6Z', metal)
    + path('M7 8h18M7 12h10', 'none', steel)
    + path('M18 26h7l4-4v4l-4 4H14Z', amber),
  door: airlock + path('M9 9h14v21H9Z', shade)
    + path('M16 9v21M9 24h14M9 14h14')
    + path('M13 18h6v4h-6Z', amber),
  openDoor: airlock,
  erase: path('M3 19 18 4q2-2 4 0l7 7q2 2 0 4L15 29H9l-6-6q-2-2 0-4Z', metal)
    + path('m10 12 8-8q2-2 4 0l7 7q2 2 0 4l-8 8Z', hot)
    + path('m15 11 5-5', 'none', '#ffccad', 2)
    + path('M18 28h10', 'none', steel, 2),
  air: path('M4 11h13a4 4 0 1 0-4-4M2 17h23a4 4 0 1 0-4-4M6 23h12a3 3 0 1 1-3 3', 'none', ice, 3),
  vacuum: disk(16, 16, 11, ink, steel) + disk(16, 16, 3, violet)
    + path('M3 7V3h4m18 0h4v4m0 18v4h-4M7 29H3v-4M3 3l7 7m19-7-7 7m7 19-7-7M3 29l7-7', 'none', violet, 2),
  water: path('M16 2C12 8 5 14 5 20a11 11 0 0 0 22 0c0-6-7-12-11-18Z', blue)
    + path('M16 2C12 8 5 14 5 20q10 6 21-4L16 2', ice, 'none')
    + path('M10 18q0-2 4-7', 'none', '#fff', 2),
  fuel: path('M5 13h4V9l3-4h12l4 5v18l-2 2H6l-2-2V15ZM14 9h9l-1-1h-7Z', amber)
    + path('M3 7h7v5H3Z', steel) + path('M9 15h14v11H9Zm0 0 14 11m0-11L9 26', 'none', '#8a4d32', 2)
    + disk(16, 20, 3, gold),
  ignite: path('M15 2q11 8 8 15l4-5C36 33 3 37 4 19q0-5 6-11l1 7q6-5 4-13Z', hot)
    + path('M16 13q13 14 0 16-10-3-4-11l1 4q4-4 3-9Z', gold, 'none'),
  vent: plate + path('M10 10h12v12H10Z', ink)
    + path('M11 11l10 10m0-10L11 21', 'none', violet, 3),
  outlet: path('M11 11l10 10m0-10L11 21', 'none', '#665f88', 2.4),
  seal: plate + path('M10 15h12v7H10Zm3 0v-3a3 3 0 0 1 6 0v3', amber),
  wire: path('M3 22h7l12-12h7', 'none', amber, 4)
    + disk(6, 22, 5, gold) + disk(26, 10, 5, gold)
    + disk(6, 22, 1.7, ink) + disk(26, 10, 1.7, ink),
  solar: path('M14 18h4v8h6v3H8v-3h6Z', metal) + disk(23, 8, 6, amber)
    + path('M6 8h20l5 15H1Z', '#386ed7')
    + path('M13 9 11 22m8-13 2 13M5 15h22', 'none', ice, 1.4)
    + path('M7 9h16', 'none', metal, 1.7),
  generator: plate + path('m16 7-6 11h5l-1 8 9-13h-6l2-6Z', amber)
    + path('M4 10v10m24-10v10', 'none', amber, 2),
  reactor: plate + disk(16, 16, 10, ink)
    + path('M16 7a9 9 0 1 1-9 9', 'none', violet, 3)
    + disk(16, 16, 6, violet) + disk(16, 16, 3, '#fff', violet)
    + path('M8 9h2v2H8Z', ice, 'none'),
  radiator: path('M4 7h24v5H4Zm0 14h24v5H4Z', teal)
    + [4, 10, 16, 22].map(x => path(`M${x} 4h5v24h-5Z`, metal)
      + path(`M${x+1} 20v7`, 'none', blue, 1.5)).join(''),
  batteryShell,
  battery: batteryShell + path('M12 23h8m-8-5h8m-8-5h8', 'none', green, 3),
  pump: plate + path('M13 26V16H8l8-10 8 10h-5v10Z', ice)
    + path('M13 22h6', 'none', teal),
  fan: plate + disk(16, 16, 11, ink)
    + [0, 90, 180, 270].map(a => `<g transform="rotate(${a} 16 16)">${path('M16 16Q7 8 16 7q5 0 0 9Z', ice, 'none')}</g>`).join('')
    + disk(16, 16, 3, metal),
  heater: plate + path('M11 21v-9a2.5 2.5 0 0 1 5 0v8a2.5 2.5 0 0 0 5 0v-9', 'none', hot, 3.8)
    + path('M11 20v-8a2.5 2.5 0 0 1 5 0v8a2.5 2.5 0 0 0 5 0v-9', 'none', gold, 1.6),
  toggle: path('M10 7h12a9 9 0 1 1 0 18H10a9 9 0 1 1 0-18Z', green) + disk(22, 16, 6, metal),
  flask: path('M11 3h10v3h-2v6l9 14q1 3-2 3H6q-3 0-2-3l9-14V6h-2Z', metal)
    + path('M11 18q3-2 10 0l6 10H5Z', teal)
    + disk(16, 23, 2, ice, 'none') + disk(26, 7, 3, amber) + disk(7, 12, 2.5, ice),
}

const symbols = {
  back: 'M20 6 10 16l10 10M10 16h17',
  reset: 'M5 14a11 11 0 1 1 2 9M5 5v9h9',
  run: 'M8 5v22l18-11Z',
  pause: 'M8 6h5v20H8Zm11 0h5v20h-5Z',
  step: 'M7 6v20l14-10ZM25 6v20',
  layers: 'M16 3 2 10l14 7 14-7ZM3 16l13 7 13-7M3 22l13 7 13-7',
  inspect: 'M11 4H4v7m17-7h7v7M4 21v7h7m17-7v7h-7M9 16a7 7 0 1 1 14 0 7 7 0 1 1-14 0Z',
  close: 'M6 6l20 20M6 26 26 6',
  day: 'M10 16a6 6 0 1 1 12 0 6 6 0 1 1-12 0ZM16 2v3m0 22v3M2 16h3m22 0h3M6 6l2 2m16 16 2 2M6 26l2-2M24 8l2-2',
  night: 'M16 4a12 12 0 1 0 12 12A9 9 0 0 1 16 4Z',
}

export function labArt(id) {
  const body = artworks[id] || path(symbols[id], ['run', 'pause'].includes(id) ? 'currentColor' : 'none', 'currentColor', 2.6)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}
