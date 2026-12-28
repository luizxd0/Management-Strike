// node scripts/mirage.mjs [path to the 1024px Mirage radar]
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build, clear, field, isArenaDef, isOpen, layout, problems, siteCentre, trace, walkDist } from '../src/engine/maps.ts';
import { carve } from '../src/engine/starters.ts';
import { PROP } from '../src/engine/props.ts';

const require = createRequire(import.meta.url);
const { PNG } = require('../node_modules/playwright-core/lib/utilsBundle.js');
const { width, height, data } = PNG.sync.read(readFileSync(process.argv[2] ?? 'de_mirage_radar_psd.png'));
assert.equal(width, 1024);
assert.equal(height, 1024);
const w = 84, h = 72, pitch = 10.4, left = 89, top = 142;
const mask = Uint8Array.from({ length: width * height }, (_, i) => +(data[i * 4 + 3] >= 128));
const X = i => Math.round(left + i * pitch), Y = j => Math.round(top + j * pitch);
const grid = Array.from({ length: w * h }, (_, i) => {
  const x = i % w, y = Math.floor(i / w);
  let n = 0;
  for (let v = Y(y); v < Y(y+1); v++) for (let u = X(x); u < X(x+1); u++) n += mask[v*width+u];
  return 2*n >= (X(x+1)-X(x)) * (Y(y+1)-Y(y)) ? '1' : '0';
});

// Keep the full-size room boundaries for drawing. Trace the exposed sides of
// each floor pixel, including courtyards, then simplify within one source pixel.
function simplify(points) {
  const [x,y] = points[0], [u,v] = points.at(-1), dx = u-x, dy = v-y;
  let far = 1, at = -1;
  for (let i=1; i<points.length-1; i++) {
    const [a,b] = points[i];
    const t = Math.max(0, Math.min(1, ((a-x)*dx+(b-y)*dy)/(dx*dx+dy*dy || 1)));
    const d = Math.hypot(a-x-t*dx, b-y-t*dy);
    if (d > far) { far = d; at = i; }
  }
  return at < 0 ? [points[0],points.at(-1)] : [...simplify(points.slice(0,at+1)).slice(0,-1), ...simplify(points.slice(at))];
}
function contours() {
  const edges = new Map();
  function edge(a,b) {
    if (!edges.has(a)) edges.set(a,[]);
    edges.get(a).push(b);
  }
  for (let i=0; i<mask.length; i++) if (mask[i]) {
    if (!mask[i-width]) edge(i,i+1);
    if (!mask[i+1]) edge(i+1,i+1+width);
    if (!mask[i+width]) edge(i+1+width,i+width);
    if (!mask[i-1]) edge(i+width,i);
  }
  const rings = [];
  for (const [start, out] of edges) while (out.length) {
    const points = [];
    let i = start;
    do {
      points.push([i%width, Math.floor(i/width)]);
      i = edges.get(i).pop();
    } while (i !== start);
    if (points.length < 12) continue;
    const line = simplify([...points,points[0]]).slice(0,-1);
    if (line.length >= 3) rings.push(line.map(([x,y]) => [+((x-left)/pitch).toFixed(4), +((y-top)/pitch).toFixed(4)]));
  }
  return rings;
}
const rings = contours();
// Rasterize the exported paths back at the source resolution. The union
// excludes the blank margins. Check the navigation grid separately.
function overlap() {
  let intersection = 0, union = 0;
  for (let y=0; y<height; y++) {
    const cuts = [], row = (y+.5-top)/pitch;
    for (const ring of rings) {
      let [x0,y0] = ring.at(-1);
      for (const [x1,y1] of ring) {
        if ((y0>row)!==(y1>row)) cuts.push(left+pitch*(x0+(row-y0)*(x1-x0)/(y1-y0)));
        x0=x1; y0=y1;
      }
    }
    cuts.sort((a,b)=>a-b);
    for (let x=0,k=0; x<width; x++) {
      while (cuts[k] <= x+.5) k++;
      const src = mask[y*width+x], dst = k%2;
      intersection += src & dst;
      union += src | dst;
    }
  }
  return { intersection, union, iou: intersection/union };
}
const score = overlap();
console.log('Native radar floor outline', score);
assert(score.iou >= .98);
const cells = [...grid], material = Array(w*h).fill('.');
function area(x,y,r,b,level,skin) {
  for (let j=y;j<=b;j++) for (let i=x;i<=r;i++) {
    const k = j*w+i;
    if (grid[k] === '0') continue;
    if (level) cells[k] = level;
    if (skin) material[k] = skin;
  }
}
// B apartments, kitchen, back alley and the ramp down beneath short.
area(7,1,34,7,'5','t');
area(30,7,50,11,'5','s');
area(44,4,50,6,'8','s');
area(44,1,66,3,null,'s');
area(30,8,34,11,'5','w');
area(37,9,46,12,'1','c');
area(43,9,46,12,'7','s');
area(35,9,36,11,'1','c');
area(35,10,37,11,'4','c');
area(7,6,23,7,'5','w');
area(2,8,9,16,null,'s');
area(10,10,17,17,null,'t');
area(7,24,23,32,null,'t');
// The lower passage goes under Short before opening at the foot of Window.
area(33,27,34,29,'4','s');
const under = carve(w,h,['1',[33,10,5,2],[33,10,2,20]]);
area(29,25,31,41,null,'w');
area(38,35,43,43,null,'s');
area(28,44,36,47,null,'s');
area(46,35,63,37,null,'d');
area(14,49,26,60,null,'s');
area(44,2,51,3,null,'s');
area(60,6,67,7,null,'t');
area(74,17,81,26,null,'s');
// Palace and the scaffold over the east edge of A.
area(71,48,74,51,'8','s');
area(71,52,74,60,'5','t');
area(54,56,74,65,'5','t');
area(53,56,56,62,'5','w');
area(50,46,62,48,null,'s');
area(58,49,64,52,null,'s');
area(60,62,62,64,'5','t');
const props = [];
function put(k,x,y,r=PROP[k].w,b=PROP[k].h,a=0,c) {
  props.push({k,x,y,w:r,h:b,a,...(c !== undefined && {c})});
}
// Apartments and the van jump. The breaks in the rail face the B courtyard.
put('van',9.1,5.4,2.5,4,12,2);
put('step',10.5,8.9,1.8,1.8);
put('drop',14,7.5,3,1);
put('drop',21,7.5,4,1);
put('drop',8,7.5,2,1);
put('railing',17.5,7.5,2.8,.4);
put('table',22.5,2.8,3,1.2);
put('rug',20,4.3,3.4,1.9,0,0);
put('planter',26,3.7);
put('boxes',33,4.2);
put('panel',26.5,6.5,4,.5);
put('panel',30.5,9.5,5,.5,90);
put('panel',39,8.5,8,.4);
put('panel',44,12.5,14,.4);
put('panel',34.5,10,3,.4,90);
put('panel',35.5,12,2,.4);
put('barrel',47.5,10.5,1,1,0,3);
put('steps',41,10.5,2.8,3.8,90);
put('boxes',61,2.6);
put('planter',63,2.7);
put('rack',66,3.6,2.5,1,90);
put('block',61,5.5,6,.6);
put('crate',62,7,1.5,1.5);
put('steps',69,6.8,3,3,90);
put('steps',78.5,14,3,5);
// B site pillars and stacks, bench, arches and the Market counter.
put('block',6,13,2.3,.8,90);
put('crate',12,11,2,2);
put('crate',16.5,11,1.8,2);
put('stack',16,16,2.2,3.2);
put('smallcrate',15,17);
put('pillar',10.5,17.5);
put('pillar',24.5,12.5);
put('smallcrate',23.5,18);
put('boxes',16,25.2);
put('table',14.5,26,2.6,1.4);
put('panel',15.5,24.5,5,.5);
put('opening',16.5,24.5,2,1,0,3);
put('rack',11,32,3.2,1);
put('rack',17,32,3,1);
put('barrel',23,31,1,1,0,3);
put('table',21.5,29.3,2.6,1.1);
put('boxes',27,36);
put('crate',27,41,1.6,1.6);
put('panel',27.5,39.5,5,.5,90);
// Mid, Sniper's Nest, Catwalk and Connector.
put('crate',36.4,18.6,1.5,1.5);
put('panel',34.5,22,4,.6,90);
put('panel',32,25.5,2,.5);
put('panel',32.5,30.5,9,.5,90);
put('opening',32.5,31.5,4,1,90,3);
put('crate',30,28.3,1.3,1.5);
put('smallcrate',30,34);
put('table',31.5,39,2.6,1,90);
put('panel',44,29,16,.6);
put('block',37,34,2,.8);
put('steps',52,32,5,7,90);
put('steps',41,38.2,3,5);
put('stack',59,32,2,3.4,43);
put('crate',60,30.5,1.5,1.5,45);
put('crate',60,33.5,1.5,1.5);
put('barrels',63,25,1.5,1.5,0,0);
put('planter',55.5,36.8);
put('smallcrate',38,41.5);
put('panel',35.5,45,2,.6,90);
// T ramp and Palace approach.
put('tarp',65.5,41.4,2.2,1.6,0,0);
put('panel',70,42.5,8,.6);
put('steps',60.5,50,3,3.5,90);
put('panel',58.5,51,3,.6,90);
put('boxes',51.5,47);
put('stack',50,49,1.5,3,90);
put('pillar',61.5,61.5);
put('pillar',65.5,61.5);
put('pillar',69,61.5);
put('rug',72.5,59,2.3,4.2,0,0);
put('table',65,64,3,1.2);
put('planter',70,57.6);
put('drop',53.5,57.5,3,1,90);
put('drop',53.5,60.5,2,1,90);
put('step',52,60,2,2,90);
// A site, ticket booth, CT stairs and spawn.
put('stack',54,54,1.8,2.8,35);
put('crate',42.5,59,2,2,-10);
put('bigcrate',41.2,59.5,2,2,-20);
put('crate',47.7,60.1,1.8,1.8,-9);
put('smallcrate',48.5,59);
put('stack',48,64,2,2.6,55);
put('crate',36.4,67.5,1.8,1.8,-15);
put('crate',35.7,66,1.6,1.6,-15);
put('block',35.2,63,2,.9,8);
put('steps',29.5,65,4.8,5.5,105);
put('planter',23,60);
put('block',17,54,3,.7);
const p=(x,y,z=0)=>({x:x+.5,y:y+.5,...(z && {z})});
const map = {
  id:'mirage', name:'Mirage', about:'Fight for Mid, drop from Palace onto A or take Apartments to B.',
  theme:'sunny', w,h, cells:cells.join(''), mat:material.join(''), under,
  sites:{A:[42,59,6,5],B:[11,10,6,8]}, atk:p(78,21), def:p(22,55),
  lanes:{
    A:[p(78,44),p(73,56),p(61,63)],
    M:[p(58,28),p(47,30),p(38,31)],
    B:[p(64,3),p(44,6),p(14,6)],
  },
  holds:{
    A:[p(59,48),p(56,49),p(52,51),p(49,53)],
    M:[p(52,30),p(48,30),p(46,31)],
    B:[p(32,3),p(27,5),p(20,5),p(16,6)],
  },
  props, tuned:true, labels:[
    ['T spawn',78,21],['CT spawn',21,56],['Palace',65,59],['Balcony',54.8,58],
    ['A ramp',61,50],['Tetris',51.6,50.5],['Stairs',45,48.7],['Jungle',32.8,46],
    ['Connector',41,41.6],['Ticket',35.7,64.7],['Triple',48,65],['Firebox',40,61.5],
    ['Top mid',59.7,27],['Mid',47.5,32],['Catwalk',46,26.8],['Window',30.6,32],
    ['Short',37.7,22.2],['Ladder',32,21],['Arches',25,14.7],['Market',15.7,30],
    ['Bench',5.8,11],['Van',8.9,5.5],['Apartments',19,4.3],['Kitchen',32,6],
    ['Back alley',39,7.8],['House',59,3.4],['Underpass',34,18.5,1],['Sniper’s nest',27.6,38.5],
  ],
};
const a=build(map);
assert(isArenaDef(map));
assert.deepEqual(problems(map),[]);
assert(!clear(a,a.atk,a.def));
for(const q of [...Object.values(map.lanes),...Object.values(map.holds)].flat())
  assert(isOpen(a,q.x,q.y,q.z), 'Blocked spot '+JSON.stringify(q));
assert(layout(map).tuned);
assert(trace(a,p(46,8),p(35,30)).some(q=>q.z===1), 'Underpass must cross beneath Short');
for (const s of ['A','B']) {
  const path = trace(a, map.lanes[s].at(-1), siteCentre(a,s));
  assert(path.some(q=>cells[Math.floor(q.y)*w+Math.floor(q.x)]==='5'), 'Missing approach from high ground at '+s);
}
for (const spawn of [a.atk,a.def]) {
  const costs = field(a,spawn);
  const isolated = Array.from(a.open.keys()).filter(i => a.open[i] && !Number.isFinite(costs[i]));
  assert.deepEqual(isolated,[]);
  console.log('Site distances', ...['A','B'].map(s=>walkDist(a,spawn,siteCentre(a,s))));
}
const out = new URL('../src/engine/arenas/',import.meta.url);
writeFileSync(new URL('mirage.json',out), JSON.stringify(map)+'\n');
writeFileSync(new URL('mirage-outline.json',out), JSON.stringify(rings)+'\n');
