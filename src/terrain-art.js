// Original vector scenery. Each fragment is used as an independent SVG image.
import { corners } from './hex.js';

const ink = '#172138';
const safeTint = (value, fallback) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const stops = colors => colors.map(([at, color, a = 1]) =>
  `<stop offset="${at}" stop-color="${color}" stop-opacity="${a}"/>`).join('');
const wash = (id, color) => `<radialGradient id="${id}">${stops([[0,color],[1,color,0]])}</radialGradient>`;
const path = (d, fill, a = 1) => `<path d="${d}" fill="${fill}" opacity="${a}"/>`;
const line = (d, stroke, width, a = 1) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" opacity="${a}"/>`;
const oval = (x,y,rx,ry,fill,a = 1) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${a}"/>`;

// Local, repeatable decoration, independent of world generation and simulation RNG.
function noise(seed) {
  let n = (seed | 0) + 1;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

// Same 32px isometric projection as projectGround. The top is centered at (0,0).
const rim = corners(0, 0).map(([u,v]) => [(u-v)*32/Math.SQRT2, (u+v)*16/Math.SQRT2]);
const hex = `M${rim.join(' ')}Z`;
const groundTones = ['#68617b','#625e77','#67607a','#655e75'];
const deckTones = ['#3f5168','#40536c','#42546d','#42526b'];
const floorTones = ['#58687d','#586b80','#5c6c81','#59697f'];

function dust(variant) {
  const random = noise(1289 * variant + 509);
  const marks = [
    'M-24 -4l6 -2 9 1 4 2 -6 -1 -9 2ZM6 8l5 -2 11 -1 -4 2Z',
    'M-20 1l13 -1 6 2 -6 2 1 -2ZM2 -12l9 2 4 2 -6 1 2 -2Z',
    'M-13 7l8 -3 7 1 -6 3ZM11 -6l7 -2 6 3 -5 -1Z',
    'M-2 -5l8 -2 8 3 -8 -1 -5 1ZM-21 3l10 2 -3 2Z',
  ];
  let art = path(marks[variant % 4], '#312c51', .21);
  // Sparse impact rims. Lower lips catch the light coming from the left.
  if (variant % 5 === 1) {
    const x = Math.round(random()*28 - 14), y = Math.round(random()*10 - 5);
    art += `<g transform="translate(${x} ${y})" opacity=".35">
      ${oval(.5,.8,5.4,2.55,'#a39ab6')}${oval(0,0,5.5,2.5,'#423c5e')}
      ${oval(.8,.5,4.5,1.85,'#625a74')}${oval(7,-2,1.7,.86,'#403b54')}</g>`;
  }
  for (let i=0; i<17; i++) {
    const x = Math.round(random()*49-25), y = Math.round(random()*24-12);
    const w = (random()*1.95+.55).toFixed(1);
    art += path(`M${x} ${y}l${w} -.4 -.4 1 -${w} .25Z`, i%3 ? '#312e50' : '#d9c4b6', i%3 ? .23 : .27);
  }
  return art;
}

function plating(deck, tone, variant) {
  return `<g stroke-linejoin="round">
    <path d="${hex}" fill="${tone}" stroke="#8fa5b7" stroke-width="1.2" transform="scale(.93 .90)"/>
    ${line('M-27 3L-20 -10 7 -13 19 -7 M-19 8L-7 13 20 9 26 -2',ink,.8,.7)}
    ${line('M-22 2L-18 -6 6 -9 21 -2 17 6 -6 9Z','#a2bbcd',.65,.38)}
    ${line('M-22 1L-18 -7 6 -10 21 -3 17 5 -6 8Z M-18 -7L-21 -10 M17 5L20 9',ink,.8,.48)}
    ${deck ? line('M-11 -4L4 -6 M-7 -2L8 -4 M-3 0L12 -2 M1 2L16 0 M5 4L15 2.6',ink,1.1,.56)
      : line(variant%2 ? 'M-17 3l6 3M11 -7l6 3' : 'M9 8l6 -.8M-14 -9l6 -.8','#b1c8d4',1,.58)}
    ${[[-25,2],[-7,11],[24,-3],[7,-12]].map(([x,y]) =>
      oval(x,y,1.15,.8,'#203049') + oval(x-.3,y-.3,.75,.46,'#bdd0d8')).join('')}
  </g>`;
}

function frost(variant) {
  return `<g transform="scale(${variant&1 ? -1 : 1} ${variant&2 ? -1 : 1})">
    ${path('M-33 2L-14 -5 0 1 -9 10 -21 11ZM9 -13L26 -4 15 -2 3 -7Z','#a1def1',.42)}
    ${path('M-4 -17L-13 -5 1 1 5 -6 18 -4 10 -17ZM-8 10L3 3 17 7 12 16Z','#385581',.39)}
    ${line('M-33 2L-14 -5 0 1 15 -2 16 -7 22 -11M-10 13L0 1 16 7 33 4M-14 -5L-6 -16','#c6f3ff',.84,.62)}
    ${path('M-24 6l6 -1 -2 2ZM7 -11l5 1 -3 1ZM6 10l3 -2 -1 2Z','#edffff',.66)}
  </g>`;
}

export function terrainArt(terrain, variant = 0, biomeColor) {
  if (terrain === 'void') return '';
  const v = variant & 15, deck = terrain === 'deck', metal = deck || terrain === 'floor';
  const ice = terrain === 'ice';
  const tone = ice ? '#6395b6' : (deck ? deckTones : metal ? floorTones : groundTones)[v%4];
  const faces = metal ? ['#304159','#203049','#16253d']
    : ice ? ['#427497','#355a83','#214269'] : ['#494361','#393552','#2b2946'];
  const sides = [2,1,0].map((i,k) => {
    const a = rim[i], b = rim[(i+5)%6];
    return `<path d="M${a}L${b}v5L${a[0]} ${a[1]+5}Z" fill="${faces[k]}" stroke="${faces[k]}" stroke-width=".7"/>`;
  }).join('');
  const tint = !metal && biomeColor ? path(hex,safeTint(biomeColor,tone),.18) : '';
  return `<defs><clipPath id="tile"><path d="${hex}"/></clipPath>
    <linearGradient id="light" x2=".25" y2="1">
      ${stops([[0,'#e4ecff',.09],[.5,'#bacbff',0],[1,'#10192f',.1]])}
    </linearGradient></defs>
    ${sides}
    <path d="${hex}" fill="${metal ? '#26344d' : tone}" stroke="${metal ? ink : tone}" stroke-width="1.15"/>
    ${tint}
    <g clip-path="url(#tile)">
      ${metal ? plating(deck,tone,v) : ice ? frost(v) : dust(v)}
      ${path(hex,'url(#light)')}
      ${line(hex,metal ? '#132337' : '#d6cce9',1.25,metal ? .75 : .135)}
    </g>`;
}

// Five values per crystal, from the cut crown to the deepest reflected light.
const crystal = {
  miststone: ['#e1ffed','#8df1cf','#4bc6aa','#278984','#275465'],
  emberite:  ['#fff0ab','#ffbb65','#e87b40','#9f4333','#612c3c'],
  duskshale: ['#fbe2ff','#d6a1ff','#a16ce8','#6341aa','#402c6e'],
  starfall:  ['#fffde1','#ffe988','#ecc249','#ae7931','#714531'],
  ice:       ['#f3ffff','#a9f1ff','#66c6f1','#3b89c8','#375a9d'],
};

function boulder(x,y,w,h) {
  const d = 'M-14 -5L-12 -15 -6 -20 4 -21 11 -17 15 -8 11 -2 0 1 -9 -1Z';
  return `<g transform="translate(${x} ${y}) scale(${w} ${h})">
    <path d="${d}" fill="#39374f" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
    ${path('M-14 -5L-12 -15 -5 -12 -7 -6 -9 -1Z','#77718a')}
    ${path('M-9 -1L-5 -12 2 -11 0 1Z','#625a76')}
    ${path('M2 -11L9 -14 5 -5 0 1Z','#4f4968')}
    ${path('M9 -14L11 -17 15 -8 5 -5Z','#474261')}
    ${path('M-12 -15L-6 -20 4 -21 11 -17 9 -14 2 -11 -5 -12Z','#a096a8')}
    ${path('M-12 -15L-6 -20 4 -21 1 -18 -6 -17 -5 -12Z','#c5b8bd')}
    ${path('M-3 -16L2 -17 8 -16 2 -13Z','#8c849c')}
    ${path('M-12 -10L-6 -8 -2 -9 3 -8 -2 -7 -6 -7ZM0 -5L6 -8 12 -9 5 -6Z','#2a2945',.63)}
    ${line('M-12 -15L-6 -20 1 -20.7M-5 -12L1 -11','#f9dcc7',.8,.7)}
  </g>`;
}

function prism(x,y,w,h,tilt,p) {
  return `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${w} ${h})">
    <path d="M-8 -19L-2 -28 5 -24 8 -19 7 -3 1 0 -6 -2Z" fill="${p[3]}"
          stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
    ${path('M-8 -19L-2 -16 -2 -1 -6 -2Z',p[1])}
    ${path('M-2 -16L4 -17 2 -1 1 0 -2 -1Z',p[2])}
    ${path('M-2 -28L5 -24 8 -19 4 -17 -2 -16 -8 -19Z',p[1])}
    ${path('M-2 -28L-2 -16 -8 -19Z',p[0])}
    ${path('M-2 -28L5 -24 8 -19 4 -17Z',p[2])}
    ${path('M-6 -2L-8 -11 -1 -5 7 -13 7 -3 1 0Z',p[4],.56)}
    ${path('M-7 -13L5 -22 2 -15 -6 -10Z',p[0],.4)}
    ${line('M-8 -19L-2 -16 4 -17M-2 -16L-2 -6',p[0],1,.9)}
    ${line('M-7 -18L-6 -9','#fff',1.3,.75)}
  </g>`;
}

const gleam = 'M0 -4L.8 -.9 4 0 .8 .7 0 4 -.7 .7 -4 0 -.7 -.9Z';

// Pass the surveyed mineral id as grade. Height and spacing vary by tile.
export function depositArt(kind, variant = 0, grade = 'emberite') {
  const v = variant & 3;
  const shadow = oval(4,3,23,8,'#14142f',.42) + oval(1,2,20,7,'#161630',.57);
  if (kind === 'rock') {
    const shift = [-6,6,-3,4][v];
    return shadow + boulder(-shift*1.85,-1,.74,.61) + boulder(shift,3,1.04,.88+v*.15) +
      boulder(4-shift,9,.61,.48) + boulder(-15,7,.32,.27);
  }
  if (kind !== 'ice' && kind !== 'ore') return '';
  const ice = kind === 'ice';
  const p = ice ? crystal.ice : Object.hasOwn(crystal,grade) ? crystal[grade] : crystal.emberite;
  const h = (ice ? 1.12 : .89) + v*.054, tilt = [-9,10,5,-5][v], shift = v%2 ? -2 : 2;
  return shadow +
    (ice ? '' : boulder(0,4,1.32,.66)) +
    prism(-8,-1,.71,h*.71,-28-v*3,p) +
    prism(9,-1,.78,h*.82,26+v*4,p) +
    prism(shift,1,ice ? 1 : .95,h,tilt,p) +
    (ice ? prism(-9,7,.75,.52,-20,p) : boulder(-8,8,.66,.43)) +
    prism(9,8,.64,.56,22,p) + prism(-1,10,.47,.39,-8,p) +
    (ice ? prism(-18,4,.4,.3,-37,p) : boulder(17,5,.42,.35)) +
    `<g transform="translate(${shift+tilt*.3-4} ${1-h*19})">${path(gleam,'#fffff5')}</g>`;
}

function solarGranules() {
  const random = noise(9237);
  let art = path('M-51 -12C-4 -40 37 9 35 -44L53 -25Q42 -2 27 3C60 14 45 41 22 40Q52 20 15 7T-51 -12ZM-42 8Q-38 37 -20 30T13 32Q0 29 -14 37T-42 8Z','#ef6129',.68);
  art += path('M-53 -6C-9 -35 21 21 40 -34Q39 3 7 -4T-53 -6ZM-2 16C50 -9 36 36 24 36Q42 8 -2 16Z','#fff989',.89);
  for (let i=0; i<170; i++) {
    const x = Math.round(96*random()-48), y = Math.round(96*random()-48);
    art += path(`M${x} ${y}l2 -1 3 1 -4 1.6Z`,i%3 ? '#fffab4' : '#f47528',.42);
  }
  return art;
}

function globeFeatures(v, color) {
  if (v === 0) return `
    ${oval(0,0,49,49,'#2c7890')}
    ${path('M-53 -8Q-34 -31 -27 -26L-21 -29 -15 -22 -3 -23 3 -16 12 -17 8 -9 -1 -6 -7 -1 -12 -3 -20 4 -34 -2 -45 6Z M-22 7L-10 5 4 10 7 18 -4 25 -13 37 -19 32 -18 19 -26 14Z M18 -38L46 -27 53 -11 35 7 25 4 23 -6 14 -10 15 -22 8 -26Z',color)}
    ${path('M-47 -6L-36 -19 -22 -23 -18 -17 -8 -14 -11 -6 -24 -2 -34 -6ZM-22 7L-13 8 -7 13 6 15 -12 21 -19 16ZM19 -21L29 -26 37 -23 24 -7Z','#498d71')}
    ${path('M-49 -32Q-23 -25 -11 -33L4 -31 10 -36 24 -34 40 -44 -1 -53Z M-40 31L-20 40 -1 38 16 33 35 35 22 55 -17 55Z','#deffff')}
    ${path('M-45 7Q-22 16 1 4L-10 5Q-1 0 17 2L4 5Q-18 21 -45 7ZM-11 -18Q19 -15 31 -25L22 -25Q39 -32 48 -28Q22 -12 -11 -18ZM-9 27Q11 29 37 19L32 25 -1 30Z','#e7ffff',.73)}`;
  if (v === 2) {
    const craters = [[-23,-20,12],[8,-14,5],[14,12,17],[-19,21,7],[-32,5,3],[7,35,3]];
    return `
      ${path('M-53 10L-16 -39 17 -35 -2 -21 12 -9 38 -13 56 0 34 44 -3 27 -21 38 -39 25Z','#597bab',.69)}
      ${path('M-45 0L-31 -8 -3 -7 2 4 -12 16 -18 12 -36 27ZM-18 -41L4 -33 9 -18 36 -28 50 -12 33 -44Z','#e1ffff',.63)}
      ${line('M-21 45L-19 24 -10 14 -15 -1 5 -8 10 -30 22 -47M-15 -1L-33 -5 -52 5','#416997',1.3,.9)}
      ${craters.map(([x,y,r]) => oval(x+1,y+1,r,r*.8,'#e2fdff') + oval(x,y,r,r*.8,'#415d82')
        + oval(x+1,y+1,r*.84,r*.64,'#87a3c4')).join('')}`;
  }
  const [cloud, canyon] = v === 1 ? ['#ffe6b1','#99462f'] : ['#ffeee5','#664d86'];
  return `
    ${path('M-50 -37Q-10 -18 29 -34L51 -22Q18 -15 1 -18T-55 -15Z M-50 12Q-31 23 11 19T54 8L54 23Q37 21 11 26T-50 18Z',cloud,.83)}
    ${path('M-50 -23C-34 -13 -5 -20 10 -16S38 -15 54 -21L52 -4Q24 4 -6 -6T-52 -10ZM-46 18Q-16 37 51 19L38 40Q10 52 -46 28Z',canyon,.82)}
    ${path('M-49 -14C-24 -20 -18 -9 7 -8S29 -3 56 -12Q31 1 6 -4T-49 -14ZM-37 30Q-4 39 38 26Q-5 45 -37 30Z',cloud,.49)}
    ${path('M-49 -8Q-15 -8 -3 2T52 -2L53 9Q7 22 -10 8T-49 -4Z',canyon,.57)}
    ${oval(-12,4,14,6,cloud,.77)}${oval(-13,3,10,4,canyon,.93)}${oval(-15,4,6,2,cloud,.45)}
    ${line('M-49 5Q-20 19 14 12T53 6 M-49 -23Q-26 -19 -2 -21T50 -27',cloud,1.7,.77)}`;
}

export function planetArt(kind, color, variant = 0) {
  const sun = kind === 'solar', v = variant & 3;
  const tint = sun ? '#ffb446' : safeTint(color, '#8fc3b7');
  const atmosphere = sun ? '#ffb048' : ['#94edff','#ffd390','#c8edff','#d7c2ff'][v];
  return `<defs>
    <clipPath id="disc"><circle r="48"/></clipPath>
    <radialGradient id="sky">${stops([[.75,atmosphere,.67],[.82,atmosphere,.3],[1,atmosphere,0]])}</radialGradient>
    <radialGradient id="phase" cx=".28" cy=".27" r=".79">
      ${stops(sun ? [[0,'#ffffaf',.82],[.75,'#ff6d20',.25],[1,'#fff58e',.9]] :
        [[0,'#fff7de',.42],[.27,'#ffe7cb',0],[.54,'#1a2d54',.21],[.73,'#0d1737',.84],[1,'#081028',.95]])}
    </radialGradient>
    <radialGradient id="limb">${stops([[.81,atmosphere,0],[.97,atmosphere,.18],[1,atmosphere,.57]])}</radialGradient>
    </defs>
    ${oval(0,0,60,60,'url(#sky)')}
    ${sun ? path('M-41 -16Q-68 -36 -42 -29T-25 -39Q-25 -30 -43 -33T-40 -23ZM41 -22Q59 -14 53 -8T45 8Q44 0 50 -10T39 -19ZM12 44Q7 61 -9 56T-16 44Q-17 54 -6 54T10 41Z','#ffb54d',.84) : ''}
    ${oval(0,0,48,48,tint)}
    <g clip-path="url(#disc)">
      <g transform="rotate(${[-14,16,-25,-20][v]})">${sun ? solarGranules() : globeFeatures(v,tint)}</g>
      ${oval(0,0,48,48,'url(#phase)')}${oval(0,0,48,48,'url(#limb)')}
      ${path('M-46 14A48 48 0 0 1 17 -45Q-10 -53 -32 -31Q-49 -14 -46 14Z',sun ? '#fff6a4' : '#ebffff',.79)}
    </g>`;
}

export function backdropArt() {
  const random = noise(602848);
  // A broken arc of gas, crossed by a dark dust lane. Soft gradients only.
  const clouds = ['#573e98','#316395','#9251a8','#208997','#060b1b'];
  let art = `<defs>
    <linearGradient id="night" x2=".58" y2="1">
      ${stops([[0,'#080f21'],[.45,'#111933'],[1,'#060d1d']])}
    </linearGradient>
    ${clouds.map((color,i) => wash('gas'+i,color)).join('')}
    ${wash('glint','#a1dafa')}</defs>
    <rect width="1600" height="1000" fill="url(#night)"/>
    ${oval(250,150,730,670,'url(#gas0)',.26)}
    ${oval(1300,900,840,660,'url(#gas1)',.29)}
    <g transform="translate(800 495) rotate(-24)">`;
  for (let i=0; i<88; i++) {
    const x = Math.round(2000*random()-1000);
    const y = 98*Math.sin(x/176) + random()*235 - 126;
    const hue = i>69 ? 4 : x>350 ? (i%2 ? 1 : 3) : i%3;
    art += oval(x,Math.round(y),Math.round(70+230*random()),Math.round(28+random()*114),
      `url(#gas${hue})`,hue===4 ? .39 : .14);
  }
  art += '</g>';
  // Batch faint stars by size and temperature to keep the backdrop inexpensive.
  for (const [count,r,color,a] of [[370,.8,'#b2cdf9',.36],[170,1.15,'#c6dfff',.56],[70,1.35,'#ffe3bc',.7]]) {
    let d = '';
    for (let i=0; i<count; i++) {
      d += `M${Math.floor(1600*random())} ${Math.floor(1000*random())}l${r} ${r} -${r} ${r} -${r} -${r}Z`;
    }
    art += path(d,color,a);
  }
  for (let i=0; i<38; i++) {
    const size = i%4 ? 1 : 1.75;
    art += `<g transform="translate(${Math.floor(1600*random())} ${Math.floor(1000*random())}) scale(${size})">
      ${oval(0,0,9,9,'url(#glint)',.36)}${path(gleam,'#e4faff',.9)}
    </g>`;
  }
  return art;
}
