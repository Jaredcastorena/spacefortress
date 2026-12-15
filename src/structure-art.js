// Original miniature outpost art. One isolated SVG per sprite, viewBox="-40 -60 80 82".
// Origin = floor center. Angled faces rise 1 for every 2 horizontal units.
const ink = '#172138', seam = '#405575', ivory = '#fffcef', ice = '#a8faff';
const amber = '#ffad40', orange = '#ef732c', red = '#f56c57', green = '#78efbe';
const PAINT = {
  hull: ['#fffdf1','#e8edf2','#b1c5db'], face: ['#e6e9ea','#95afc6'],
  shade: ['#91a8c3','#516788'], iron: ['#8096af','#485e81','#26354f'],
  steel: ['#edf3ed','#b7cbd3','#576e94','#3f5073'],
  stripe: ['#ffe99a','#ffbb47','#e26b2b','#85402c'],
  amber: ['#ffe6a3','#ffaa32','#e76b26'], copper: ['#a65231','#703542'],
  panel: ['#7fd8ff','#3984d6','#3845a0','#29265d'], black: ['#314463','#101729'],
  cobalt: ['#7adcff','#339cef','#3454ae'], pool: ['#69edfb','#27a8d2','#264c8c'],
  teal: ['#a8ffe4','#43c7bd','#22768b'], fern: ['#bbf566','#4ac48c','#1f666d'],
  heat: ['#fffad3','#ffbd3e','#ff702b','#b1274d'], violet: ['#f9e1ff','#b498fa','#6258bf'],
};
const paint = id => `url(#${id})`;
const gradients = Object.entries(PAINT).map(([id, colors]) => {
  const across = id === 'steel' || id === 'stripe';
  const stops = colors.map((c,i) => `<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('');
  return [paint(id), `<linearGradient id="${id}" x2="${across ? 1 : 0.38}" y2="${across ? 0 : 1}">${stops}</linearGradient>`];
});
const metal = [paint('hull'),paint('face'),paint('shade')];
const dark = [paint('iron'),'#495d80','#293855'];
const gold = [paint('amber'),orange,paint('copper')];
const black = paint('black'), steel = paint('steel'), stripe = paint('stripe');
const materials = {
  alloy: metal,
  sunwire: ['#ffdda9','#d89061','#985052'],
  frostglass: ['#d9ffff','#7ae6ea','#3698bb'],
  composite: ['#e2e0ff','#b0abdf','#6a6baa'],
};
const repeat = (n, fn) => Array.from({length:n}, (_,i)=>fn(i)).join('');
const group = (transform, body) => `<g transform="${transform}">${body}</g>`;
const at = (x,y,body) => group(`translate(${x} ${y})`,body);
const dim = (opacity, body) => `<g opacity="${opacity}">${body}</g>`;
function brush(fill, color, width) {
  return `fill="${fill}"${color ? ` stroke="${color}" stroke-width="${width}"` : ''}`;
}
const path = (d,fill,color,width=1.45) => `<path d="${d}" ${brush(fill,color,width)}/>`;
const line = (d,color=ink,width=1.4) => path(d,'none',color,width);
const oval = (x,y,rx,ry,fill,color,width=1.4) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" ${brush(fill,color,width)}/>`;
const dot = (x,y,r,color) => oval(x,y,r,r,color);
const rect = (x,y,w,h,fill,color,r=0.8) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${brush(fill,color,1.2)}/>`;
const pipe = (d,color=steel,w=4) => line(d,ink,w+2.5) + line(d,color,w);
const halo = (x,y,r,color) => dim(.14,dot(x,y,r,color)) + dim(.28,dot(x,y,r*.65,color));
const lens = (x,y,c) => dot(x,y,2.6,ink)+dot(x,y,1.7,c)+dot(x-.5,y-.6,.6,ivory);

// Beveled machinery case, point to point width = 2w. Small parts have tighter bevels.
function casework(x,y,w,h,[top,left,right]=metal,k=Math.min(4,w*.2)) {
  const a=w-k, b=a/2, v=k/2;
  return at(x,y,
    path(`M${-a} ${v}l${a-k} ${b-v}h${2*k}l${a-k} ${v-b}v${-h}H${-a}Z`,left,ink) +
    path(`M${k} ${b}l${a-k} ${v-b}v${-h}H${k}Z`,right) +
    path(`M${-k} ${b}h${2*k}v${-h}H${-k}Z`,right) +
    line(`M${-a} ${v}l${a-k} ${b-v}h${2*k}l${a-k} ${v-b}v${-h}M${-k} ${b}v${-h}m${k*2} 0v${h}`,ink,1) +
    at(0,-h,path(`M${-a} ${-v}L${-k} ${-b}H${k}L${a} ${-v}V${v}L${k} ${b}H${-k}L${-a} ${v}Z`,top,ink,1.25)+
    line(`M${1-a} ${-v}L${1-k} ${1-b}H${k}`,ivory,.85)));
}
function drum(x,y,r,h,body=steel,cap=metal[0]) {
  const v=r*.45;
  return at(x,y,path(`M${-r} 0a${r} ${v} 0 0 0 ${2*r} 0v${-h}H${-r}Z`,body,ink)+
    oval(0,-h,r,v,cap,ink,1.2));
}
const rack = (w=29,h=5) => casework(0,0,w,h,dark)+casework(0,-h,w,2);
const grille = (x,y,n=4) => at(x,y,repeat(n,i=>line(`M${i*3} ${1.5*i}v4`,ink,1.65)));
const consolePanel = (x,y,light) => at(x,y,group('skewY(-26.565)',
  rect(-6,-4,12,8,black,ink,1.4)+rect(-4.3,-2.5,5,4,light)+dot(3,-1,1,amber)+dot(3,1.5,.6,ice)));

// Shared hex footprint at radius 32, including the non-horizontal third front face.
const footprint = 'M-30.91 -4.14L-8.28 -15.45L22.63 -11.31L30.91 4.14L8.28 15.45L-22.63 11.31Z';
const hex = (scale,fill,color,width=1.4) => group(`scale(${scale})`,path(footprint,fill,color,width));
function wall({material,cutaway}, finish) {
  const h = cutaway ? 9 : 32;
  const [top,left,right] = finish;
  return at(0,-h,
    path(`M-30.91 -4.14L-22.63 11.31L8.28 15.45L30.91 4.14v${h}L8.28 ${h+15.45}L-22.63 ${h+11.31}L-30.91 ${h-4.14}Z`,left,ink) +
    path(`M8.28 15.45L30.91 4.14v${h}L8.28 ${h+15.45}Z`,right,ink,1.2) +
    path(`M-30.91 -4.14L-22.63 11.31v${h}L-30.91 ${h-4.14}Z`,right,ink,1.1) +
    at(0,h-4,line('M-30 -2L-22 11L8 15.2L30.4 4.2',ink,4.5)+line('M-19 11.4L5 14.7',seam,1.5)) +
    (cutaway ? '' :
      group('matrix(1 .134 0 1 -22 11.5)',
        rect(2,3,26,22,left,seam,2)+rect(2.5,5,25,4,amber)+rect(2.5,8,25,1,orange)+
        line('M3 4H27M4 11V22H14',ivory,.9)+rect(16,16,10,6,black)+
        rect(17,17,8,2,ice)+rect(17,20,4,1,seam)+line('M6 17v3m3 -3v3',seam,1.6))+
      group('matrix(1 -.5 0 1 8.3 15.45)',
        rect(2,3,18,22,right,ink,1.8)+rect(2.5,5,17,4,orange)+
        rect(5,13,12,8,black)+line('M7 15H15M7 18H15',seam,1.8))) +
    hex(1,top,ink)+hex(.84,'none',finish===metal?'#9bafc1':right,1.1)+
    line('M-29 -4L-8 -14.5L22 -10.5',ivory,1.5)+
    path('M-26 -1L-20 9L5 12.5L1 9L-17 6.5Z',material==='sunwire'?orange:'#acbfd1')+
    line('M-19 7L-9 8.3',amber,2.5)+
    line('M14 -9L19 -8.3L24 1M8 12L13 9.5',seam,1.1)+
    line('M15 -5l2 4m1 -4l2 4',seam,1.5)+
    dot(-18,-5,1,seam)+dot(20,3,1,seam));
}
function pressureDoor({open}, finish) {
  const [top,left,right] = finish;
  const leaf = path('M-17 -1V-23L-11 -29H0V2Z',left,ink)+
    path('M-14 -3V-21L-10 -25H-3V-4Z',right,seam,1)+
    path('M-13 -14V-21L-10 -24H-4V-14Z',black,ink)+
    path('M-12 -20L-10 -22H-5V-19L-12 -16Z',ice)+line('M-13 -9H-4',amber,3);
  return hex(.93,black,seam)+hex(.77,'none',amber,2)+
    path('M-24 -3V-28L-14 -38H13L23 -27V-3L16 0V-24L10 -30H-10L-16 -24V0Z',right,ink)+
    (open ? path('M-14 0L-7 -3H7L14 0L7 4H-7Z',seam)+line('M-9 0H9',green,2)
      : leaf+group('scale(-1 1)',leaf)+line('M0 -27V1',ink,2.4))+
    path('M-23 0V-25L-14 -34H14L23 -25V0L17 3V-22L11 -28H-11L-17 -22V3Z',left,ink)+
    path('M-23 -25L-24 -28L-14 -38H13L23 -28V-25L14 -34H-14Z',top,ink,1)+
    line('M-20 -19v8M20 -19v8',orange,4)+rect(-8,-34,16,6,black,ink,2)+
    rect(-6,-32.5,12,3,open?green:amber);
}

// Projected vectors from center to edge midpoints, clockwise from north.
const ports = [[19.596,-9.798],[26.769,3.586],[7.173,13.384],[-19.596,9.798],[-26.769,-3.586],[-7.173,-13.384]];
function conduits(color) {
  const routes = ports.map(([x,y])=>`M0 0L${x} ${y}`).join('');
  return line(routes,ink,6.8)+line(routes,color,3.8)+at(0,-1,line(routes,ivory,.8));
}
function utility(id,{open,light}) {
  const power = id==='cable'||id==='powerRiser', gas=id.startsWith('gas');
  const accent=power?amber:gas?green:'#57beff';
  const floor = conduits(accent);
  if (id==='cable') return floor+drum(0,0,7,3,steel,black)+oval(0,-3,4,2,accent);
  if (id.endsWith('Riser')) {
    return floor+rack(19,4)+drum(0,-6,10,24,steel)+
      drum(0,-11,10.5,12,accent,ink)+drum(0,-23,10,12,steel)+
      oval(0,-35,7,3,black,ink)+oval(0,-35,4,1.8,accent)+
      line('M-5 -23L0 -27L5 -23M0 -26V-10M-5 -14L0 -10L5 -14',ink,3)+lens(8,-27,light);
  }
  const valve = open===false ? red : amber;
  return floor+drum(0,0,9,6,steel,accent)+drum(0,-6,3,4)+
    oval(0,-10,7,3.6,'none',ink,4)+oval(0,-10,7,3.6,'none',valve,2.2)+
    line(open===false?'M0 -13v6':'M-6 -10H6',valve,2.4);
}
function contact(id,{variant,open}) {
  const [x,y]=ports[variant]||ports[1];
  const fuse = id==='fuseBox', reach=fuse ? .61 : .73;
  const a=reach*x, b=reach*y;
  const arm = fuse ? `M${-a} ${-13-b-(open?6:0)}l${2*a} ${2*b}` :
    `M${-a} ${-13-b}l${open?a*.7:2*a} ${open?-17:2*b}`;
  return rack(27,5)+casework(0,-7,16,3,dark)+
    drum(-a,-b-7,4,6,stripe)+drum(a,b-7,4,6,stripe)+
    pipe(arm,fuse?ivory:amber,fuse?6:4)+
    (fuse ? line(`M${-a*.45} ${-13-b*.45-(open?6:0)}l${a*.9} ${b*.9}`,open?red:green,5)
      : dot(-a,-b-13,3,seam)) + lens(0,1,open?red:green);
}
function railing(id,{variant=18,open}) {
  const gate=id==='pastureGate';
  const rail = ([x,y]) => open ? pipe(`M0 -18l${x*.28} ${y*.28-6}`,amber,2.5) :
    pipe(`M0 -16l${x} ${y}M0 -6l${x} ${y}`,gate?amber:'#c0d1d9',2.2)+
    line(`M${x*.57} ${y*.57-15}v8`,seam,2.8);
  const linked=ports.filter((_,i)=>variant & (1<<i));
  return linked.map(rail).join('')+casework(0,0,7,21)+casework(0,-15,7,4,gold)+
    (gate?lens(0,-21,open?amber:green):'');
}
function stairwell({open=true}) {
  return hex(.88,paint('iron'),ink)+hex(.69,black,amber,2)+
    (open ? repeat(5,i=>at(-2*i,2.8*i,line('M-3 -7L12 0',steel,2.6)))+
      pipe('M-20 2V-11L-6 -18V-6M4 11V-2L18 -9V4',amber,2.3)
      : at(0,-3,hex(.71,metal[0],ink)+hex(.48,'none',seam,2)+line('M-11 0H11',orange,3)));
}

// Starter colony. Keep distinctive silhouettes visible when scaled to a single tile.
function array(advanced,light) {
  const cells = advanced ? paint('teal') : paint('panel');
  const grid=repeat(7,i=>line(`M${i*6} 0V24`,ice,.7))+line('M0 8H36M0 16H36',ice,.8);
  const bank = rect(-1,-1,38,26,metal[0],ink,1.3)+rect(0,0,36,24,cells,ink)+
    dim(.66,grid)+dim(.25,path('M5 0H11L19 24H13ZM13 0H15L23 24H21ZM25 0H30L36 17V24H33Z',ivory))+
    line('M18 0V24',ink,2.5)+line('M17 0V24',metal[0],1.5)+
    line('M1 0H35M0 1V23',ice,1);
  return casework(0,0,15,5,dark)+casework(0,-5,10,12)+
    pipe('M0 -9L-18 -19M0 -9L19 -21',amber,3)+
    (advanced ? pipe('M-23 -23L-31 -34M17 -26L25 -38',amber,4)+
      path('M-32 -31L-19 -45L12 -37L26 -40L18 -23Z',paint('panel'),ink)+
      line('M-24 -32L-17 -41L6 -35',ice,1.3):'')+
    path('M-30 -17L6 -6L30 -28V-24L6 -2L-30 -13Z',paint('iron'),ink)+
    group('matrix(1 .306 -.958 .88 -6 -38)',bank)+
    line('M-29 -14L-23 -12M0 -5L5 -3',amber,2.4)+lens(6,-5,light);
}
function bunk(medical,light) {
  // Sleeping pod aligned along the ground axis. Bright quilt stays visible under the canopy.
  const quilt=medical?paint('teal'):paint('cobalt');
  return path('M-26 1L7 -15L26 -6V4L-6 18L-26 9Z',paint('shade'),ink)+
    path('M-26 1L-6 10V18L-26 9Z',paint('face'),ink)+
    path('M-26 1L6 -16L26 -6L-6 10Z',metal[0],ink)+
    line('M-2 11L22 0',ink,2.6)+line('M1 10L8 7',light,1.8)+
    path('M-23 -2L4 -17Q6 -18 9 -17L23 -10V-6L-6 7L-23 0Z',paint('face'),ink,1.2)+
    path('M-23 -2L4 -17Q6 -18 9 -17L23 -10L-6 4Z',ivory,seam,1)+
    path('M-21 -4L-6 -12L13 -4V1L-6 8V4Z',quilt,seam,1)+
    path('M-11 -9L-6 -12L13 -4V0L9 2V-2Z',medical?ivory:amber)+
    path('M-5 -14Q-5 -17 4 -20L17 -14Q20 -11 11 -7Z',metal[0],seam,1.1)+
    line('M-1 -15L10 -10',ivory,1.6)+
    (medical ? pipe('M-18 -4V-32H-9',steel,2)+rect(-16,-32,8,12,ice,ink,2)+
      path('M-13 -31h3v3h2v3h-2v3h-3v-3h-2v-3h2Z',red)+
      pipe('M21 -7V-21',steel,2.8)+consolePanel(21,-22,light)
      : path('M-7 -15Q-5 -27 4 -27L12 -23L25 -16L16 -10L9 -8Z',black,ink)+
        path('M-7 -15Q-6 -28 5 -29L21 -22Q28 -19 27 -7L17 -2Q18 -14 10 -18L1 -22Q-4 -21 -5 -14Z',metal[0],ink)+
        path('M17 -2Q18 -12 13 -15Q18 -21 23 -20Q28 -17 27 -7Z',paint('shade'),ink,1.1)+
        line('M-1 -26L14 -19',ivory,2)+line('M6 -27L18 -22',amber,2.7)+line('M20 -12L24 -14',light,2))+
    path('M-27 -7L-23 -9L-4 0V9L-7 12L-27 3Z',paint('face'),ink)+
    path('M-27 -7L-23 -9L-4 0L-8 2Z',ivory,ink,1)+
    line('M-23 0L-12 5',medical?red:orange,2.8);
}
function battery(light,level=3) {
  const cell = drum(0,-6,8,23,steel)+drum(0,-10,8.3,14,black,ink)+
    repeat(3,i=>rect(-5,-21+4*i,10,2.5,level>=3-i?light:seam))+drum(0,-24,8.3,5,stripe)+drum(0,-29,4,3);
  return rack(27)+at(0,-5,cell)+at(-12,0,cell)+at(12,0,cell)+at(0,6,cell)+
    path('M-2 -20H3L0 -15H4L-3 -8L-1 -13H-5Z',amber,ink,1);
}
function scrubber(light) {
  const fin = path('M-1 0Q-11 -6 -2 -8L1 -3L0 0Z',metal[0],ink,.8);
  const fan = dot(0,0,11,ink)+dot(0,0,9.7,light)+dot(0,0,8.5,black)+
    repeat(6,i=>group(`rotate(${i*60})`,fin))+dot(0,0,3,ink)+dot(0,0,1.5,amber);
  return rack(29)+drum(12,-8,9,27,paint('teal'))+drum(12,-12,9.3,4)+drum(12,-31,9.3,5)+
    oval(12,-36,5,2,black)+pipe('M12 -36V-43L-6 -36V-26',steel,3.6)+
    casework(-4,-5,22,26)+casework(-4,-30,22,3,gold)+
    casework(-4,-33,22,4)+oval(-4,-37,10,4,black,ink)+
    repeat(4,i=>line(`M${-11+i*3} -39l4 4`,seam,1.5))+
    group('matrix(.85 .425 0 1 -13 -14)',fan)+consolePanel(7,-17,light)+
    line('M3 -8L11 -12M3 -5L11 -9',ink,1.7);
}
function garden(farm,light,planted) {
  const stalk = path('M0 0Q-13 -3 -11 -11Q-4 -11 0 -5Q-2 -13 5 -18Q10 -14 4 -6Q10 -12 14 -9Q13 -1 0 0Z',paint('fern'),ink,1.1)+
    line('M-8 -8L1 -2L5 -14M1 -2L10 -7','#ddff9a',.95);
  const leaves=at(-4,-9,stalk)+at(6,-6,stalk)+at(-8,-2,group('scale(.83)',stalk))+
    at(8,-1,group('scale(.65)',stalk));
  const bed=drum(0,0,23,6,steel)+oval(0,-6,20,9,black,ink)+oval(0,-6,18,7,'#493541')+
    (planted ? leaves : line('M-12 -5L-5 -9M-4 -3L4 -8M4 -2L11 -6','#805552',1.5));
  if(!farm) return bed+line('M-14 2L-8 4M9 4L14 2',orange,2.5);
  return bed+
    dim(.35,path('M-23 -6C-23 -46 23 -46 23 -6A23 10 0 0 1 -23 -6Z',paint('teal')))+
    line('M-23 -6C-23 -46 23 -46 23 -6',ink,2.3)+
    line('M-22 -7C-22 -45 22 -45 22 -7',ice,1.25)+
    line('M-21 -16Q1 -1 21 -16M-14 1Q-15 -24 0 -36Q15 -24 14 1',ivory,1.4)+
    dim(.75,path('M-19 -18Q-14 -32 -4 -32Q-11 -28 -13 -20Z',ivory))+
    drum(0,-35,6,2,steel)+oval(0,-37,4,1.5,light)+
    line('M-21 1Q0 13 21 1',ink,4)+line('M-17 3Q0 11 17 3',light,2)+consolePanel(0,5,light);
}
function refinery({active,light}) {
  const heat=active?paint('heat'):paint('amber');
  const stack=drum(0,0,6,23,steel)+drum(0,-5,6.3,5,stripe)+
    drum(0,-18,6.5,5,stripe)+oval(0,-23,4.5,2,black)+oval(0,-23,3,1,orange);
  return rack(30,6)+casework(0,-8,26,19,dark)+
    at(9,-27,stack)+at(19,-19,stack)+
    pipe('M-18 -10V-29L-5 -35V-23',orange,5)+
    drum(-4,-11,13,25,steel)+drum(-4,-27,13.5,6,stripe)+drum(-4,-35,12,4,dark[1])+
    oval(-4,-39,9,4,black,ink)+oval(-4,-39,7,2.8,heat)+
    path('M-14 -3V-16L-10 -21H2L6 -16V-3Z',paint('iron'),ink)+
    path('M-11 -5V-15L-8 -18H0L3 -15V-5Z',heat,ink)+
    line('M-8 -17V-6M-4 -17V-6M0 -17V-6',ink,2)+
    path('M-12 -6H4L0 6H-17Z',paint('iron'),ink)+path('M-10 -5H1L-2 2H-13Z',heat)+
    casework(14,-6,11,13)+consolePanel(16,-13,light)+
    (active?halo(-4,-39,11,amber)+halo(-5,-9,12,amber):'');
}
function cargo() {
  function crate(palette) {
    return casework(0,0,15,12,palette,2)+
      path('M-8 -14L3 -8V3L7 1V-10L-4 -16Z',black)+
      path('M8 -14L-3 -8V3L-7 1V-10L4 -16Z',black)+
      line('M-10 -5L-9 -4M9 -5L10 -6',ivory,2);
  }
  return hex(.95,paint('iron'),ink)+hex(.81,'none',amber,2)+
    at(0,-6,crate(dark))+at(-13,0,crate(metal))+at(13,0,crate(metal))+
    at(0,7,crate(gold))+at(0,-9,crate(gold));
}

function tank(id,{open}) {
  const gas=id.startsWith('gas'), bulk=id.endsWith('Reservoir');
  const r=bulk?19:13, h=bulk?26:21;
  const contents=gas?paint('teal'):paint('pool');
  const mark = gas ? repeat(3,i=>at(i*4-4,i%2?-3:1,dot(0,0,2,ivory))) :
    path('M0 -7Q-9 5 0 5Q9 5 0 -7Z',ivory);
  return rack(bulk?29:22)+drum(0,-7,r,h,contents)+
    drum(0,-7,r+.5,4,steel,contents)+drum(0,-h-4,r+.5,6,steel)+
    drum(0,-h-10,r*.6,3,steel,dark[0])+drum(0,-h-13,4,4,stripe)+
    line(`M-6 ${-h-17}h12`,open===false?red:green,2.4)+
    line(`M${2-r} ${-h+2}v${h-13}`,ice,1.6)+
    at(-4,bulk?-12:-11,mark)+
    rect(r-7,-h-2,5,h-9,black,ink)+repeat(3,i=>rect(r-6,-h+1+i*3,3,1,ice));
}
function pump(id,light) {
  const gas=id.startsWith('gas');
  const color=gas?green:'#6ecaff';
  const shell=conduits(color)+casework(0,0,21,8)+casework(0,-8,21,3,dark);
  const rotor=drum(0,-11,11,7,steel,black)+oval(0,-18,8,3.5,color)+
    line('M-6 -18H6M-2 -21L2 -15M2 -21L-2 -15',seam,1.6)+oval(0,-18,3,1.5,ink);
  switch(id) {
    case 'waterPump':case 'gasPump':
      return shell+pipe('M-21 -4V-13L21 -13V-4',color,5)+rotor+lens(0,-2,light);
    case 'waterIntake':
      return shell+casework(-5,-11,14,5,dark)+
        repeat(5,i=>line(`M${i*3-15} -18l8 4`,ice,1.5))+
        pipe('M-18 0V-6L-8 -11M11 -9V-20L5 -23',color,4)+lens(0,-2,light);
    case 'waterOutlet':
      return shell+oval(-3,-11,11,5,ink)+oval(-3,-11,9,3,paint('pool'))+
        pipe('M8 -12V-27L-4 -21V-18',steel,5)+oval(-4,-18,3,1.5,ink)+
        lens(0,-2,light);
    case 'gasExtractor':
      return shell+at(-5,2,rotor)+drum(10,-11,7,19,paint('teal'))+
        drum(10,-26,7.4,5)+pipe('M10 -31L0 -36L-7 -32V-22',steel,3);
    case 'gasVent':
      return shell+casework(0,-11,19,3)+repeat(5,i=>line(`M${-13+i*4} ${-13-i*2}l11 5.5`,ink,2))+
        line('M-12 -7L-4 -3',color,2.7);
    case 'bilgePump':
      return shell+pipe('M-2 -13L-19 -8V2L-8 7',color,4)+at(5,-1,rotor)+
        pipe('M6 -19V-26L18 -20V-14',steel,3)+oval(-8,7,3,2,black,ink);
  }
}
function processors(id,light) {
  const configuration = {
    waterReclaimer: [stripe,paint('pool')],
    fuelSynthesizer: [paint('pool'),stripe],
    atmosphere: [paint('teal'),paint('teal')],
  };
  const [a,b]=configuration[id];
  const chamber = (h,fill)=>drum(0,-7,10,h,fill)+drum(0,-9,10.5,4)+
    drum(0,-h-3,10.5,6,steel)+oval(0,-h-9,7,3,black)+
    line(`M-7 ${-h+2}V-13`,ivory,1.6);
  const fuel=id==='fuelSynthesizer', equal=id==='atmosphere';
  return rack(29)+at(-11,0,chamber(equal?25:20,a))+at(11,0,chamber(equal?25:29,b))+
    pipe(`M-11 ${equal?-34:-29}V-42L11 -48V${equal?-34:-38}`,steel,4)+
    (fuel?path('M7 -19Q4 -23 11 -31Q12 -25 15 -25Q21 -17 10 -16Z',paint('heat'),ink,1)
      : equal ? line('M-18 -21H-4M4 -21H18',ivory,2.4)
      : repeat(3,i=>line(`M-19 ${-12-i*5}q8 3 16 0`,seam,2)))+
    casework(0,4,13,13)+consolePanel(3,-4,light);
}
function turbine(id,light) {
  if(id==='reactor') {
    return rack()+drum(0,-7,15,33,paint('violet'))+
      repeat(3,i=>drum(0,-10-i*10,16,4,steel,black)+oval(0,-14-i*10,13,5,paint('violet')))+
      pipe('M-18 -4V-30L-13 -39M18 -4V-30L13 -39',stripe,4)+
      drum(0,-37,15,6,steel)+oval(0,-43,11,5,black,ink)+oval(0,-43,8,3.5,light)+
      pipe('M0 -2V-29',steel,5)+lens(0,-30,light);
  }
  if(id==='radiator') return rack(29)+pipe('M-20 -8L15 -25M-11 -3L21 -18',orange,4)+
    repeat(5,i=>at(12-6*i,-9+i*3,
      path('M-9 -5V-29L-6 -32L11 -24V6Z',paint('iron'),ink)+
      path('M-9 -29L-6 -32L11 -24L8 -21Z',ivory,ink,1)+line('M8 -20V2',orange,1.8)))+
    grille(-17,-24,3);
  return rack(28)+casework(0,-7,25,15)+
    drum(0,-22,14,5,steel,black)+oval(0,-27,12,5,light)+
    repeat(5,i=>group(`translate(0 -27) scale(1 .45) rotate(${72*i})`,path('M0 0L0 -12Q11 -9 0 0Z',black)))+
    grille(-17,-11)+consolePanel(11,-10,light);
}
function kitchen(id,light) {
  const bench = rack(29,11)+grille(-17,-4)+consolePanel(11,-3,light);
  if(id==='galley') return bench+casework(0,-13,25,2)+
    drum(-9,-15,9,7,steel)+drum(-9,-22,4,2,stripe)+
    pipe('M-17 -20h-6M-1 -20H3',seam,2.5)+
    oval(10,-15,8,4,ink)+oval(10,-15,6,2.5,orange)+
    pipe('M5 -21v-9L15 -25v3',steel,2.5);
  if(id==='grainMill') return bench+casework(-5,-13,16,14)+
    path('M-21 -36L-13 -23L-4 -18L4 -23L12 -36Z',stripe,ink)+
    path('M-21 -36L-4 -44L12 -36L-4 -28Z',metal[0],ink)+
    path('M-16 -36L-4 -41L7 -36L-4 -31Z',paint('amber'),ink,1)+
    drum(13,-12,8,5,steel,black)+repeat(3,i=>dot(9+i*4,-17-(i%2)*2,2,ivory));
  if(id==='iceProcessor') return bench+casework(0,-13,22,10)+
    oval(0,-23,15,6,paint('pool'),ink)+
    path('M-11 -23L-14 -32L-6 -38L3 -34L10 -36L13 -26L5 -20Z',paint('pool'),ink)+
    path('M-14 -32L-6 -38L3 -34L-3 -28ZM3 -34L10 -36L4 -27Z',ice)+
    line('M-3 -28V-22M4 -27L13 -26',ivory);
  return bench+drum(0,-12,17,15,paint('teal'))+drum(0,-24,17.5,5,steel,black)+
    oval(0,-29,13,6,paint('fern'),ink)+line('M-9 -29L0 -25L9 -29L0 -33L-4 -30H3',ivory,1.5)+
    pipe('M0 -17L14 -10L22 -14V-21',stripe,4);
}

function bench(id,light) {
  const desk=rack(29,13)+grille(-18,-7)+consolePanel(11,-4,light);
  const arm = pipe('M14 -17V-30L4 -40L-6 -34V-30',amber,5)+
    lens(14,-30,ivory)+lens(4,-40,ivory)+line('M-10 -27V-31H-2V-27',ink,2.5);
  switch(id) {
    case 'toolbench':
      return desk+casework(-7,-15,11,6,dark)+casework(-7,-21,14,3)+
        pipe('M8 -10V-26L16 -30',steel,3)+line('M11 -34L19 -26',ink,6)+line('M11 -34L19 -26',orange,3);
    case 'artisan':
      return desk+drum(0,-15,11,4,steel,black)+drum(0,-19,4,8,stripe)+
        oval(0,-28,6,3,amber,ink)+pipe('M-16 -15V-31L-7 -36',seam,2)+
        path('M-7 -37L-2 -35L-1 -28L-12 -33Z',paint('amber'),ink);
    case 'fabricator':
      return desk+casework(-6,-13,15,4,dark)+casework(-6,-17,9,5)+arm;
    case 'medlab':
      return desk+casework(5,-16,19,19)+
        path('M0 -32H5V-28H9V-23H5V-19H0V-23H-4V-28H0Z',red,ivory,1)+
        repeat(3,i=>at(i*7-15,-11+i*2,drum(0,0,3.4,12,i===1?paint('violet'):paint('teal'))+drum(0,-11,3.6,3)));
    case 'airlockController':
      return desk+casework(0,-15,19,17)+
        path('M-15 -34L6 -41L16 -35V-21L-7 -14L-15 -19Z',black,ink)+
        path('M-6 -29L14 -35V-23L-6 -17Z',paint('pool'),seam)+
        line('M-1 -21V-27L9 -30V-24M4 -28V-23',ice,1.7)+lens(-11,-23,light);
  }
}
function art(hologram,light) {
  const ring = oval(0,0,17,7,'none',ink,5)+oval(0,0,17,7,'none',stripe,3.2);
  const base=rack(21)+drum(0,-7,11,5,steel,black)+oval(0,-12,9,4,light);
  if(hologram) return base+dim(.28,path('M-6 -11L-18 -31H18L6 -11Z',paint('pool')))+
    halo(0,-31,18,ice)+dot(0,-31,10,paint('cobalt'))+
    group('translate(0 -31) rotate(-22)',oval(0,0,17,5,'none',ice,1.6))+
    path('M12 -47l2 4l4 1l-4 2l-2 4l-1 -4l-4 -2l4 -1Z',ivory)+dot(-15,-37,1.8,amber);
  return base+drum(0,-12,4,7)+group('translate(0 -30) rotate(48)',ring)+
    group('translate(0 -30) rotate(-48)',ring)+dot(0,-30,5,paint('violet'))+
    line('M-5 -32Q-2 -28 3 -25',ivory,2.5);
}
function habitat(id,light) {
  switch(id) {
    case 'commons':
      return casework(0,-6,12,11,dark)+drum(0,-16,17,4,steel)+
        path('M-8 -20L0 -24L8 -20L0 -16Z',paint('teal'),seam,1)+
        dot(3,-20,1.6,orange)+dot(-2,-21,1.6,ink)+
        [-1,1].map(sign=>drum(17*sign,2,8,7,steel,paint('amber'))).join('')+
        drum(0,9,8,7,steel,paint('amber'));
    case 'sanitary':
      return rack(24)+casework(0,-7,21,30)+drum(0,-37,9,3,steel,black)+
        group('matrix(1 .5 0 1 -16 -30)',rect(0,0,12,23,paint('shade'),ink,2)+rect(2,3,8,4,light)+dot(9,14,1,ivory))+
        consolePanel(9,-17,light);
    case 'husbandryPost':
      return rack(26)+casework(-14,-4,8,23)+casework(-14,-27,8,4,gold)+
        pipe('M-14 -21L-6 -17V-11',steel,3)+drum(6,-5,14,7,steel,black)+
        oval(6,-12,11,4,paint('fern'))+line('M-1 -13l3 2l2 -4m3 3l4 -2',ivory,1.3);
    case 'trap':
      return rack(22)+drum(0,-6,13,6,stripe,black)+oval(0,-12,8,4,paint('fern'))+
        repeat(5,i=>line(`M${-12+6*i} -10v-12`,steel,2.3))+
        drum(0,-22,13,4,steel,black)+oval(0,-26,9,4,light)+
        path('M-7 -7V-16Q0 -23 7 -16V-7Z',black,ink)+dot(0,-13,2.5,green);
  }
}

function landing(dock) {
  const markers=ports.map(([x,y])=>at(x*.88,y*.88,oval(0,0,3,1.6,amber,ink,1))).join('');
  return hex(1,black,ink)+at(0,-3,hex(.99,paint('iron'),ink)+hex(.91,'none',ivory,1)+
    oval(0,0,18,9,black,amber,1.7)+markers+
    (dock ? line('M-11 0H11M-7 -3L-11 0L-7 3M7 3L11 0L7 -3',ivory,2)
      : line('M-11 -4L2 3M-2 -3L11 4M-5 0H5',ivory,2.8)));
}
function shuttleCraft() {
  const nacelle = path('M-6 -5V-17L1 -26L8 -23L7 -8L1 -2Z',paint('face'),ink)+
    path('M0 -18L8 -23L7 -8L1 -2Z',paint('shade'),ink,1.1)+
    path('M-6 -11L1 -8L7 -12V-8L1 -4L-6 -7Z',paint('amber'))+
    path('M-6 -6L1 -3L7 -7L6 -1L1 2L-5 0Z',black,ink)+line('M-3 -3L1 -1L5 -4',ice,1.6);
  return oval(0,-4,20,8,ink)+
    path('M-33 -12L2 -33L31 -18L27 -11L4 -10L-18 -5Z',paint('iron'),ink)+
    at(-22,-7,nacelle)+
    path('M-19 -13L-12 -34L7 -42L19 -33L20 -17L5 -7L-14 0L-20 -4Z',paint('shade'),ink)+
    path('M-20 -7L-12 -34L7 -42L19 -33L17 -22L-5 -9Z',metal[0],ink)+
    path('M-20 -7L-5 -9L-4 -3L-15 1L-20 -3Z',paint('face'),ink,1)+
    path('M-16 -21L-11 -32L-3 -36L7 -31L10 -23L-4 -16Z',black,ink)+
    path('M-14 -23L-10 -31L-2 -34L5 -30L-5 -20Z',paint('pool'))+
    path('M-3 -19L6 -29L8 -24Z',paint('cobalt'))+line('M-11 -26L-9 -30L-3 -32',ivory,2)+
    path('M3 -39L10 -54L16 -51L15 -33Z',metal[0],ink)+line('M9 -49L15 -46',orange,3)+
    path('M-1 -10L15 -18L25 -8L21 -4L2 -5Z',metal[0],ink)+
    line('M-14 -12L-6 -14M-2 -11L3 -14',orange,3)+at(19,-5,nacelle)+
    line('M-17 -5L-10 -6',ice,1.8)+lens(4,-7,amber);
}
function salvage() {
  return path('M-29 0L-18 -6L13 -10L28 0L13 10L-7 11Z',black,ink)+
    group('translate(8 -10) rotate(17)',casework(0,0,21,19,dark)+
      path('M-16 -18L3 -31L17 -26L17 -14L9 -19L3 -15L-1 -21Z',paint('panel'),ink)+
      line('M-10 -21L3 -28L12 -24M-2 -25L3 -19',ice,1.2))+
    pipe('M-9 -7L-18 -28L-27 -32M-8 -9L9 -35',seam,2.5)+
    group('translate(-7 4) rotate(-14)',casework(0,0,18,14)+grille(-11,-7,3)+
      path('M-14 -15L-7 -20L2 -17L7 -20L11 -14L-1 -10Z',black,ink)+
      line('M-6 -16L-3 -20L3 -15',orange,2.3))+at(15,4,casework(0,0,9,5,gold));
}
function comet() {
  const spike=path('M-10 -5L-13 -23L-3 -35L8 -30L12 -9L4 0Z',paint('pool'),ink)+
    path('M-12 -23L-3 -34L7 -30L-1 -21Z',ivory)+
    path('M-12 -22L-2 -20L4 -1L-9 -6Z',ice)+
    path('M-1 -20L8 -29L4 -3Z',paint('cobalt'));
  return group('translate(-11 2) rotate(-20)',spike)+group('translate(6 -3) scale(1.25)',spike)+
    group('translate(11 7) rotate(25) scale(.8)',spike)+group('translate(-5 10) scale(.69)',spike);
}
function collector() {
  return rack(24)+drum(0,-7,10,17,stripe)+drum(0,-21,15,7)+
    path('M-27 -33Q0 -4 27 -33Z',stripe,ink)+oval(0,-33,27,12,paint('amber'),ink)+
    oval(0,-33,22,9,paint('heat'),ink,1)+
    repeat(8,i=>group(`translate(0 -33) scale(1 .45) rotate(${45*i})`,line('M0 0V-21',ivory,1.8)))+
    drum(0,-33,5,16)+oval(0,-49,4,2,ice,ink);
}

function model(id,opts) {
  const {light,material}=opts;
  const finish=Object.hasOwn(materials,material)?materials[material]:metal;
  switch(id) {
    case 'wall': return wall(opts,finish);
    case 'door': return pressureDoor(opts,finish);
    case 'floor': return hex(1,finish[2],ink)+hex(.87,'none',finish[1],1)+hex(.55,paint('iron'),ink)+
      line('M-24 -3L-12 -9M13 9L25 3',amber,1.6);
    case 'gasPipe': case 'waterPipe': case 'cable':
    case 'powerRiser': case 'gasRiser': case 'waterRiser': return utility(id,opts);
    case 'breaker': case 'fuseBox': return contact(id,opts);
    case 'stairwell': return stairwell(opts);
    case 'fence': case 'pastureGate': return railing(id,opts);
    case 'solar': case 'advanced': return array(id==='advanced',light);
    case 'bunk': case 'medicalCot': return bunk(id==='medicalCot',light);
    case 'battery': return battery(opts.variant===undefined ? light : ice,opts.variant);
    case 'scrubber': return scrubber(light);
    case 'planter': case 'farm': return garden(id==='farm',light,id==='farm'||opts.variant!==0);
    case 'refinery': return refinery(opts);
    case 'stockpile': return cargo();
    case 'waterTank': case 'gasTank': case 'waterReservoir': case 'gasReservoir': return tank(id,opts);
    case 'waterPump': case 'gasPump': case 'waterIntake': case 'waterOutlet':
    case 'gasVent': case 'gasExtractor': case 'bilgePump': return pump(id,light);
    case 'waterReclaimer': case 'fuelSynthesizer': case 'atmosphere': return processors(id,light);
    case 'climate': case 'reactor': case 'radiator': return turbine(id,light);
    case 'galley': case 'grainMill': case 'iceProcessor': case 'recycler': return kitchen(id,light);
    case 'toolbench': case 'artisan': case 'fabricator': case 'medlab': case 'airlockController': return bench(id,light);
    case 'holo': case 'sculpture': return art(id==='holo',light);
    case 'commons': case 'sanitary': case 'husbandryPost': case 'trap': return habitat(id,light);
    case 'dock': case 'shuttle': return landing(id==='dock');
    case 'shuttleCraft': return shuttleCraft();
    case 'salvage': return salvage();
    case 'volatile': return comet();
    case 'collector': return collector();
    default: return '';
  }
}

// Light indicators follow powered, furnace glow follows active. Material tints walls,
// doors and floor. Cutaway lowers walls. Open operates doors, contacts, gates, valves
// and hatches. Variant is a DIRECTIONS bit mask for fences and a direction index for
// electrical contacts. Battery variant 0–3 sets charge bars. Planter variant 0 leaves
// soil bare for actual crop sprites. The renderer owns damage, tank fill and arrows.
export function structureArt(id,opts={}) {
  const body=model(id,{...opts,light:opts.powered===false?'#536587':ice});
  if(!body) return '';
  const defs=gradients.filter(([ref])=>body.includes(ref)).map(([,entry])=>entry).join('');
  const shadow=['floor','wall','gasPipe','waterPipe','cable','dock','shuttle'].includes(id)
    ? '' : dim(.38,oval(2,3,24,10,'#090e21'));
  return `<defs>${defs}</defs><g stroke-linejoin="round" stroke-linecap="round">${shadow}${body}</g>`;
}
