// Original vector miniatures. Each body is wrapped in its own SVG by the renderer.
export const ANATOMIES = ['crest', 'mantid', 'cyclops', 'frond', 'moth', 'amphibian', 'cephalid'];

const ink = '#172138';
const path = (d, fill, width = 0, stroke = ink) =>
  `<path d="${d}" fill="${fill}"${width ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;
const line = (d, color, width = 1) => path(d, 'none', width, color);
const oval = (x,y,rx,ry,fill,width = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${width ? ` stroke="${ink}" stroke-width="${width}"` : ''}/>`;
const dot = (x,y,r,fill,width) => oval(x,y,r,r,fill,width);
const group = (transform,art) => `<g transform="${transform}">${art}</g>`;
const gradient = (id, high, mid, low) => `<linearGradient id="${id}" x2="40%" y2="100%">
  <stop stop-color="${high}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${low}"/>
</linearGradient>`;

// Eyes are set a little to the right of the face centre to match the suit's turn.
function eye(x, y, w, h, iris) {
  return oval(x,y,w,h,iris,.85) + oval(x+w*.16,y+.12,w*.54,h*.75,'#101c32') +
    dot(x-w*.2,y-h*.38,Math.max(.45,w*.24),'#fff');
}

const faces = {
  crest:
    path('M12 16L15 12L13 9L19 11L22 7L24 11Q30 12 30 18L27 23L23 25L17 24L13 21Z','#5ad3b4',1) +
    path('M12 16L16 13L14 10L19 12L22 8L24 11L20 14Z','#beffcc') +
    path('M17 21L22 22L28 20L26 23L22 25L18 24Z','#ffe3aa') +
    eye(18.2,17.4,2.85,2.7,'#ffc764') + eye(26.8,16.7,2.3,2.5,'#ffc764') +
    path('M21 19L25 18.6L24 21Z','#276773') + line('M21 22Q23 23 25 21.7',ink,.75),
  mantid:
    path('M12 13L21 10L30 12L29 18L23 24L20 24L13 19Z','#bddd6b',1) +
    path('M14 13L21 10L29 12L21 15Z','#f3ffbb') +
    path('M17 19L22 21L28 18L23 24L21 24Z','#509773') +
    group('rotate(-25 16 16)',eye(15.8,16,3.9,4.6,'#ff826e')) +
    group('rotate(22 28 15)',eye(28.2,15.6,3,4.3,'#ff826e')) +
    path('M18 20L21.5 21L20 25L18.5 23ZM26 19L23 21L24 24L26 22Z','#fff0ba',.7),
  cyclops:
    path('M12 20C10 8 28 4 31 16L29 21Q23 27 16 23Z','#ca8dee',1) +
    path('M13 15Q19 5 28 12Q19 10 13 15','#ffdbfa') +
    oval(22,16.8,7.6,6.6,'#fff2cc',1.3) + eye(23.2,16.5,4.3,5,'#54f3dc') +
    dot(25,18,1,'#82d0fa') + line('M15 20L13.5 21M29 19.5L30 20','#fb9fc3',1.3),
  frond:
    path('M15 20C12 18 11 14 11 10Q16 11 18 15Q16 9 21 7Q25 10 24 14Q26 10 31 11L28 19L26 24L18 25Z','#8adc75',1) +
    path('M12 11L18 15L15 15ZM21 8L21 15L18.5 12ZM30 11L25 16L26 13Z','#eeffa2') +
    path('M16 17Q22 14 29 16L27 21L22 24L17 22Z','#c6ef80') +
    oval(19.5,18.8,1.85,2.6,ink) + oval(26.6,18.2,1.65,2.5,ink) +
    dot(19.3,18,.65,'#fff') + dot(26.4,17.4,.6,'#fff') +
    line('M22 21Q23 22.5 24.5 21','#39695b') + dot(16.4,21,1,'#ff9681') + dot(28.6,20,1,'#ff9681'),
  moth:
    path('M11 16Q12 12 17 11L16 9L21 10L24 8L24 11Q32 11 31 18L28 21L29 23L24 23L22 26L19 24L15 25L16 22L12 22Z','#ffcd87',.9) +
    path('M14 12L17 11L16 9L21 11L24 9L24 11L27 12L22 17Z','#fff6ce') +
    eye(16.8,17.3,4.5,4.7,'#73dcf1') + eye(27.7,16.5,3.45,4.4,'#73dcf1') +
    path('M21 20L24.4 19.5L23 23Z','#8d4d54',.6),
  amphibian:
    path('M12 17C9 9 20 8 21 13L24 13C25 8 32 9 31 16L32 19C31 25 15 28 12 21Z','#62dae2',1) +
    path('M14 20Q22 22 31 19Q27 25 21 25L16 23Z','#faf6b8') +
    eye(16.6,14.5,3.5,3.4,'#ffe171') + eye(27.7,13.8,2.85,3.25,'#ffe171') +
    line('M16 19.7Q24 23 30 18.6','#234b68',1.2) +
    dot(21,17,.6,'#277597') + dot(23.7,16.8,.6,'#277597') + dot(14,18.7,1,'#ffad88'),
  cephalid:
    path('M12 17Q12 9 20 9Q29 8 30 16L29 20L26 22L17 22Z','#ff92aa',.9) +
    path('M13 15Q15 9 22 10L25 11Q17 12 13 15','#ffdad2') +
    oval(18,16.5,3,2.5,'#ffe493',.9) + oval(27.1,16,2.5,2.4,'#ffe493',.85) +
    line('M16.8 16.6L19.6 16.4M26 16L28.6 15.8',ink,1.8) +
    line('M16 20Q16 24 12 22M20 20Q19 26 16 24M24 20Q23 26 21 25M28 19Q30 24 26 24',ink,3.9) +
    line('M16 20Q16 24 12 22M20 20Q19 26 16 24M24 20Q23 26 21 25M28 19Q30 24 26 24','#ff99ab',2.3)
};

// Suits accommodate different crests, fronds, antennae and gills.
const crowns = {
  crest: path('M10 8L7 2L15 5L21 1L23 6L17 8Z','#66e2c4',1.4) +
    path('M10 4L15 6L20 3L16 7Z','#dbffcf'),
  mantid: line('M14 9L9 3L5 2M25 8L29 2H33',ink,3) +
    line('M14 9L9 3L5 2M25 8L29 2H33','#bdea75',1.4) +
    dot(5,2,1.5,'#fbffa6',.8) + dot(33,2,1.5,'#fbffa6',.8),
  cyclops: path('M11 7L13 2H23L26 7L21 9H16Z','url(#alloy)',1.4) +
    path('M15 4H22L23 6L16 7Z','#55e9ff',1),
  frond: path('M13 10Q7 9 6 3Q11 2 15 6Q15 2 19 .8Q23 2 22 6Q26 2 30 3Q29 8 23 10Z','#99e76f',1.45) +
    line('M10 5L15 9M19 3V9M26 5L22 9','#f5ffab',1.1),
  moth: path('M13 10Q3 9 3 1Q12 1 15 8ZM23 8Q27 1 35 1Q34 9 25 11Z','#ffcb87',1.45) +
    line('M6 4L13 9M31 4L25 9','#af6854',1.2),
  amphibian: path('M8 15Q1 13 1 8L6 9L6 6Q13 8 12 11ZM26 9Q30 5 35 5L34 8L37 8L31 14Z','#6bdbe4',1.35),
  cephalid: line('M15 8C14 2 7 2 8 5Q9 7 11 6M23 7Q22 2 28 3Q32 4 29 6',ink,4) +
    line('M15 8C14 2 7 2 8 5Q9 7 11 6M23 7Q22 2 28 3Q32 4 29 6','#ffa9b9',1.8)
};

const metal = 'url(#alloy)';
const enamel = 'url(#enamel)';

function helmet(anatomy) {
  return path('M5 18C4 9 10 4 19 4C30 4 34 10 34 18L33 22Q30 29 21 29L13 28C8 26 5 23 5 18Z',metal,1.8) +
    crowns[anatomy] +
    path('M6 13Q9 6 18 6Q25 5 30 10L25 10Q15 8 10 16Z',enamel,.8) +
    line('M8 11Q14 4 24 7','#fffdf0',1.35) +
    path('M10 17C10 10 16 8 22 8C30 8 33 12 33 18C33 24 28 27 22 27C14 27 10 24 10 17Z','url(#glass)',1.6) +
    faces[anatomy] +
    // Visor catchlights and a blue reflected rim above the seal.
    line('M13 12Q15 9 20 9','#eeffff',1.55) + dot(12.1,14.4,.8,'#cffffd') +
    line('M32 18Q32 25 23 26','#74d8fe',1.1) +
    path('M4 16L6 13L10 14L11 21L8 24L5 22Z',metal,1.3) +
    oval(7.2,18.7,2,3,ink) + oval(7,18.4,1.2,2,'#5ef3f5') +
    path('M11 24L16 26L18 29L12 28L9 26ZM29 26L32 23L32 26L29 28Z',metal,1) +
    line('M12 26L15 27','#415176',1.2);
}

function boot(x, y) {
  return group(`translate(${x} ${y})`,
    path('M0 -9H8L7 -5L10 -3L10 0Q7 2 0 1L-1 -1Z','#465676',1.5) +
    path('M0 -8H8V-5L5 -4L0 -5Z',enamel,1) +
    path('M1 -3L6 -4L9 -2V-1L3 0Z',metal,.85));
}

function pressureSuit(working) {
  const rightHand = working ?
    // A lit survey console is visible even at map scale.
    path('M27 32L31 30L34 34L32 39L27 38Z',metal,1.3) +
    path('M25 31L36 28L37 36L27 39Z','#ffb041',1.45) +
    path('M27 32L35 30V34L28 36Z','#47fff5',1.15) +
    line('M29 33L33 32','#fffde0',1.2) + oval(31,38,2.5,1.8,'#405174',1.15) :
    path('M26 28L31 27L33 34L31 40L27 39Z',metal,1.35) +
    path('M27 35L33 34L33 38L31 40L27 39Z','#405174',1.35);

  return '<g opacity=".5">' + oval(19,48.2,15,3.6,'#13182a') + '</g>' +
    path('M4 24L10 21L14 22V39L9 41L4 38Z','#4a6181',1.5) +
    path('M3 27L6 24L9 25L8 36L6 38L3 36Z',metal,1.45) +
    path('M3 29L9 28L8 33L3 34Z','#ffaa40',1) +
    boot(21,47) + boot(10,49) +
    path('M10 26L17 23L28 25L30 35L28 42L20 44L11 42L9 36Z',enamel,1.65) +
    path('M11 27L16 27L19 40L13 40Z','#273857') +
    path('M11 38L20 40L29 38V41L20 43L11 41Z',metal,1.15) +
    path('M16 28L26 27L28 31L26 36L20 37L17 34Z',metal,1.05) +
    path('M19 31L26 30V34L20 35Z',ink) + line('M21 32.7L24 32.2','#68fff5',1.4) +
    path('M8 30Q9 25 14 26L17 32L14 37L8 36Z',enamel,1.4) +
    line('M9.5 30L11 28L13 28.3','#fff8e0',1.5) +
    path('M8 34L15 35L15 40L12 43L8 42L7 39Z','#425272',1.3) +
    path('M8 33L15 34L15 38L8 37Z',enamel,1) +
    line('M9 39L12 40','#8fa6bc',1) +
    rightHand;
}

// ViewBox 0 0 38 52, feet at (19,48). The pigment can come from a local save.
export function crewArt(color, anatomy = 'crest', working = false) {
  const pigment = typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : '#dfb06d';
  const species = ANATOMIES.includes(anatomy) ? anatomy : 'crest';
  return `<defs>
    ${gradient('alloy','#fffef1','#d6e2ee','#6c85aa')}
    <linearGradient id="enamel" x2="40%" y2="100%">
      <stop stop-color="#fff4c8"/><stop offset=".24" stop-color="${pigment}"/>
      <stop offset=".72" stop-color="${pigment}"/><stop offset="1" stop-color="#445278"/>
    </linearGradient>
    ${gradient('glass','#377daa','#193554','#122138')}
  </defs><g stroke-linejoin="round" stroke-linecap="round">${pressureSuit(working)}${helmet(species)}</g>`;
}

const shadow = (rx, ry) => `<g opacity=".42">${oval(0,1,rx,ry,'#141632')}</g>`;

function bristleback(quiet) {
  const leg = path('M-4 -9L1 -11L4 -7L1 -3L1 0L-4 1L-4 -2L-1 -6Z','#695260',1.45) +
    path('M-3 -9L1 -11L3 -7L0 -6L-3 -7Z','#e7aa63',.85);
  const bristles = quiet ? '' : line('M-6 -20L-8 -27M2 -21V-29M10 -20L13 -26M16 -17L20 -21',ink,3.2) +
    line('M-6 -20L-8 -27M2 -21V-29M10 -20L13 -26M16 -17L20 -21','#ffe599',1.2);
  return shadow(21,6) +
    group('translate(-13 2) scale(.8)',leg) + group('translate(0 1) scale(.8)',leg) + group('translate(12 0) scale(.8)',leg) +
    path('M-14 -14C-11 -25 11 -27 19 -17Q25 -5 10 -3C-4 0 -18 -5 -14 -14Z','#ad6b4a',1.7) +
    path('M-6 -13Q7 -8 18 -15Q16 -5 3 -5L-5 -7Z','#f2b573') +
    group('translate(18 2)',leg) + group('translate(6 5)',leg) + group('translate(-6 6)',leg) +
    bristles +
    // Three overlapping plates over the orange flank.
    path('M5 -21L10 -22Q20 -20 21 -13L18 -9L6 -12Z','#bb7951',1.4) +
    path('M8 -20L11 -21Q18 -19 19 -16L13 -16Z','#ffcc7b') +
    path('M-5 -21Q0 -28 10 -22L14 -16L9 -9L0 -11Z','#e6a05a',1.45) +
    path('M-4 -21Q2 -26 9 -21L11 -18L3 -17Z','#ffdb87') +
    path('M-13 -17Q-11 -25 0 -24L4 -17L0 -9L-9 -11Z','#f4b156',1.4) +
    path('M-12 -17Q-9 -23 -1 -23L2 -19L-6 -16Z','#ffecaa') +
    line('M-3 -15L-4 -13M8 -15L7 -13M18 -14L17 -13','#ffe399',1.45) +
    path('M-24 -12Q-22 -19 -15 -19Q-6 -20 -6 -10L-10 -4L-18 -3L-23 -6Z','#e9a969',1.55) +
    path('M-22 -13Q-20 -18 -15 -18L-10 -16L-14 -12Z','#ffe7a4') +
    path('M-23 -7Q-19 -9 -13 -6L-11 -3L-16 -1L-23 -3Z','#ffe2a1',1.2) +
    oval(-22,-10,1.3,2.25,ink) + eye(-14.4,-10,2.7,2.75,'#76eed6') +
    path('M-21 -5Q-27 -5 -27 1L-23 1L-19 -3ZM-17 -4Q-15 2 -10 1L-11 -2L-14 -5Z','#f9cf85',1.1);
}

function glazefoot() {
  const foot = path('M-3 -10H4L3 -3L5 -1Q2 2 -5 0L-6 -2L-3 -4Z','#4c99a1',1.4) +
    path('M-3 -7L3 -8L2 -4L-2 -3Z','#8adbce') + line('M-3 -2V0M0 -2V0','#234d65',.8);
  return shadow(22,6.5) + group('translate(-14 0) scale(.8)',foot) + group('translate(16 0) scale(.8)',foot) +
    path('M14 -13Q22 -11 25 -19Q29 -8 18 -6L14 -6Z','#69bfc3',1.4) +
    path('M-15 -14C-9 -25 14 -22 19 -14C25 -3 11 0 -1 0Q-18 -2 -15 -14Z','#57aeb3',1.7) +
    path('M-11 -16Q-3 -24 13 -17L17 -13L11 -10L-10 -8Z','#87dfd1') +
    path('M-10 -7Q1 -5 13 -8Q7 1 -6 -2Z','#daefbf') +
    group('translate(-8 5)',foot) + group('translate(10 4)',foot) +
    `<g opacity=".86">
      ${path('M-10 -17Q-14 -23 -11 -32L-5 -29L-2 -39L6 -32L15 -35L14 -26L22 -25L16 -16Q6 -10 -10 -17Z','#55c6ce',1.55)}
      ${path('M-9 -19L-10 -30L-5 -27L-2 -36L4 -30L14 -33L10 -25L20 -24L13 -20L12 -24L2 -20L-1 -28L-5 -22Z','#b7ffdc')}
      ${path('M-4 -16L-2 -35L0 -16ZM4 -15L13 -32L8 -15ZM12 -16L20 -24L15 -17Z','#408bb8')}
      ${line('M-6 -17L-10 -29M1 -16L-2 -36M7 -16L13 -32M13 -17L19 -23','#ecfff8',1.4)}
    </g>` +
    dot(4,-11,1.35,'#defecb') + dot(8,-12,1,'#deffe4') + dot(11,-10,1.6,'#defecb') +
    path('M-24 -13Q-21 -21 -13 -19L-8 -17L-3 -20L-5 -13Q-4 -6 -13 -4Q-27 -2 -24 -13Z','#83dacf',1.55) +
    path('M-23 -13Q-20 -20 -12 -17L-9 -15Q-16 -17 -23 -11Z','#ddffdc') +
    path('M-24 -10L-21 -9L-10 -8Q-14 -2 -22 -5Z','#e6f1c1') +
    oval(-22,-12.2,1.45,2.4,ink) + eye(-13.5,-12.3,3.1,3.25,'#ffd079') +
    line('M-23 -8Q-20 -6 -16 -8','#285363',1.2) + dot(-9,-10,1.25,'#fdac9a');
}

function carcass(glazed, spoiled) {
  const hide = spoiled ? '#90795e' : glazed ? '#76aaa8' : '#bc976c';
  const edge = spoiled ? '#b9a46e' : glazed ? '#b4e5cf' : '#edd092';
  return shadow(22,5) +
    path('M-15 -5C-7 -17 15 -13 19 -7L18 -1L10 2L-6 3L-15 0Z',hide,1.6) +
    (glazed ?
      path('M-6 -9L3 -18L5 -12L17 -14L13 -8L6 -6Z',edge,1.3) :
      path('M-9 -7Q-6 -14 0 -13L3 -7L-2 -5ZM2 -13Q12 -13 14 -8L10 -5L5 -6Z',edge,1.3)) +
    path('M-3 -1L1 -3L4 5L0 6ZM8 -2L12 -4L16 3L12 4Z','#5a5563',1.2) +
    path('M-24 -5Q-20 -11 -11 -9L-6 -4L-9 3L-20 4L-24 1Z',hide,1.4) +
    line('M-19 -5L-14 0M-14 -5L-19 0',ink,1.8) +
    (spoiled ? line('M-12 -13C-17 -17 -9 -18 -13 -23M-5 -17Q-2 -19 -5 -22M6 -18Q10 -20 7 -25','#bfdf78',1.9) : '');
}

function tibble() {
  return shadow(9,3) + line('M-4 -5L-10 -8M-5 -3L-10 -3M-4 -1L-9 2','#ffe5c6',1.6) +
    `<g opacity=".92">${path('M-6 -6Q-1 -11 7 -7L9 -4L6 0Q0 3 -6 -1Z','#ffb590',1.25)}</g>` +
    oval(3,-4,3.4,3,'#b8ec98') + dot(-3,-4.6,1.5,ink) +
    line('M-2 -7L2 -8','#fff7dc',1.45);
}

function fungalcap(stage) {
  const grown = stage === 'mature';
  function mushroom(x, y, scale) {
    return group(`translate(${x} ${y}) scale(${scale})`,
      path('M-1 -16Q-1 -7 -4 0L0 2L4 0L2 -16Z','#d6c3df',1.5) +
      path('M-1 -10L2 -11L2 0L0 1Z','#9476ae') +
      oval(0,-13,10,4.5,'#5a437e',1.4) +
      line('M-6 -11L-2 -13M-3 -10L0 -13M4 -10L2 -13M7 -11L4 -13','#af80de',1.2) +
      path('M-11 -13C-9 -26 8 -28 11 -14Q1 -11 -11 -13Z',grown ? '#af7eee' : '#876bb1',1.4) +
      path('M-9 -15Q-5 -24 4 -21L0 -19L-5 -15Z',grown ? '#f4bcff' : '#b7a3d5') +
      line('M-9 -13Q0 -11 10 -14',grown ? '#96fff2' : '#baa9cc',1.5) +
      (grown ? dot(1,-17,1.55,'#edfffd') + dot(5,-18,1,'#ffd5fa') : ''));
  }
  if (stage === 'sparse') return mushroom(0,2,.65);
  return shadow(15,4) + mushroom(-2,1,1) +
    (stage === 'growing' ? '' : mushroom(-11,2,.55)) + mushroom(8,4,.71);
}

function sunberry(stage) {
  const ready = stage === 'mature';
  const leaf = path('M0 1Q-7 -10 1 -21Q8 -9 0 1Z','#50a791',1.35) +
    path('M0 0Q-6 -10 1 -19Z','#abe598');
  const fruit = path('M-4 -1L-1 -4L3 -3L4 1L1 5L-3 3Z',ready ? '#ff9b3a' : '#daca79',1.25) +
    path('M-3 -1L-1 -3L2 -2L0 1Z','#fff09e');
  const berry = (x,y) => group(`translate(${x} ${y}) scale(${ready ? 1 : .62})`,fruit);
  return shadow(13,3.5) + group('rotate(-47) scale(.86)',leaf) + group('rotate(31)',leaf) +
    (stage === 'sparse' ? '' :
      group('rotate(-12) scale(.97)',leaf) + group('rotate(68) scale(.78)',leaf) +
      group('translate(0 2) rotate(-73) scale(.65)',leaf)) +
    (ready || stage === 'budding' ?
      line('M-7 -11L0 -1L9 -9M0 -1L0 -18','#8d8050',1.75) +
      berry(0,-17) + berry(-8,-9) + berry(9,-8) + berry(1,-5) : '');
}

function lichen(stage, variant) {
  const count = stage === 'mature' ? 4 : stage === 'budding' ? 3 : stage === 'growing' ? 2 : 1;
  const mat = path('M-6 0L-3 -3L1 -2L3 -4L6 0L1 2L-4 2Z','#829a71',.9,'#4a5063') +
    path('M-4 0L-3 -2L0 -1L3 -3L4 -1L0 0Z','#bec885');
  const patches = [[0,2,1],[9,-2,.84],[-10,-2,.8],[-2,-4,.68]];
  return group(variant % 2 ? 'scale(-1 1)' : 'scale(1)',
    patches.slice(0,count).map(([x,y,s]) => group(`translate(${x} ${y}) scale(${s})`,mat)).reverse().join(''));
}

// ViewBox -28 -44 56 58. Growth scaling and animal status overlays belong to the map.
export function creatureArt(kind, { dead = false, spoiled = false, quiet = false, stage = 'mature', variant = 0 } = {}) {
  let art;
  if (kind === 'glazefoot' || kind === 'bristleback') {
    if (dead || spoiled) art = carcass(kind === 'glazefoot',spoiled);
    else art = kind === 'glazefoot' ? glazefoot() : bristleback(quiet);
  } else if (kind === 'tibble') art = tibble();
  else if (kind === 'lichen') art = stage === 'bare' ? '' : lichen(stage,variant);
  else if (kind === 'fungalcap' || kind === 'sunberry') {
    if (stage === 'bare') art = line('M-5 1L-1 -1L4 -1','#53435b',1.5);
    else art = kind === 'fungalcap' ? fungalcap(stage) : sunberry(stage);
  } else return '';
  return `<g stroke-linejoin="round" stroke-linecap="round">${art}</g>`;
}
