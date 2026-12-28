// node scripts/train.mjs [path to the labeled 512px Train radar]
import assert from 'node:assert/strict';
import { traceRadar } from './radar.mjs';
import { build, clear, field, isArenaDef, isOpen, layout, problems, siteCentre, trace, walkDist } from '../src/engine/maps.ts';
import { PROP } from '../src/engine/props.ts';
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
const browser = await chromium.launch({ channel:'msedge', headless:true });
async function readRadar(path) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const { width, height } = image;
      const g = new OffscreenCanvas(width, height).getContext('2d');
      g.drawImage(image, 0, 0);
      const data = g.getImageData(0,0,width,height).data;
      const light = Array.from({ length:width*height }, (_,i) => Math.round((data[4*i]+data[4*i+1]+data[4*i+2])/3));
      return { width, height, light };
    }, 'data:image/webp;base64,'+readFileSync(path).toString('base64'));
  } finally {
    await browser.close();
  }
}
const { width, height, light } = await readRadar(process.argv[2] ?? 'De_train_radar.webp');
assert.equal(width,512);
assert.equal(height,512);
// On this labeled radar, the connected floor is brighter than the black
// coordinate grid. Remove callout pointers and letters outside the floor.
const mask = Uint8Array.from(light, v => +(v >= 40));
function blank(x,y,r,b) {
  for(let j=y;j<b;j++) mask.fill(0,j*width+x,j*width+r);
}
blank(0,175,122,305); // Train badge
blank(169,375,209,403); // Spools
blank(250,130,307,187); // Sandwich
blank(130,136,154,190); // T stairs
blank(369,220,421,238); // Camera
blank(375,286,440,312); // Chubby
blank(310,447,391,480); // Headshot
blank(125,354,138,380);
blank(451,315,460,335);
blank(484,380,505,410);
blank(231,104,249,121); // Dumpster
// Remove disconnected ornaments, fill small holes in lettering.
function clean(value, min) {
  const seen = new Uint8Array(mask.length);
  for (let i=0; i<mask.length; i++) if (!seen[i] && mask[i]===value) {
    seen[i]=1;
    const queue=[i];
    for (const j of queue) for (const k of [j+1,j-1,j+width,j-width]) if (!seen[k] && mask[k]===value) {
      seen[k]=1;
      queue.push(k);
    }
    if (queue.length<min) for (const j of queue) mask[j]=1-value;
  }
}
clean(1,5000);
clean(0,100);
const w=86,h=72,pitch=5.6,left=9.2,top=53;

const {grid,rings} = traceRadar({width,height,mask,w,h,pitch,left,top});
const cells=[...grid], mat=Array(w*h).fill('.');
function area(x,y,r,b,level,skin) {
  for(let j=y;j<=b;j++) for(let i=x;i<=r;i++) {
    const k=j*w+i;
    if(level==='0') cells[k]='0';
    if(cells[k]==='0') continue;
    if(level) cells[k]=level;
    if(skin) mat[k]=skin;
  }
}
// Preserve the sub-cell partitions between stairs, A Main and the yard,
// and the wall separating the CT approach from the B train shed.
area(28,15,28,38,'0');
area(35,29,35,41,'0');
area(72,54,72,66,'0');
area(26,15,27,44,null,'c');
area(29,13,34,29,null,'t');
area(29,30,34,46,null,'w');
area(36,21,83,41,null,'a');
area(23,45,34,61,null,'c');
area(53,42,65,50,null,'m');
area(36,54,71,66,null,'c');
area(74,53,84,69,null,'a');
// Upper B descends to the back of the shed. Players can drop from the
// catwalk onto the site, or follow the ramp to Headshot.
area(25,62,28,65,'8','m');
area(25,66,28,69,'5','m');
area(29,67,65,69,'5','m');
area(66,67,69,69,'9','m');
const props=[];
function put(k,x,y,r=PROP[k].w,b=PROP[k].h,a=0,c) {
  props.push({k,x,y,w:r,h:b,a,...(c!==undefined && {c})});
}
// A yard. The derailed car points toward the two lanes at Old Bomb.
put('rail',60,26.5,46,2.35);
put('rail',50.5,31.5,26,2.35);
put('rail',45.5,38.9,16,2.35);
put('rail',67.5,38.9,30,2.35);
put('boxcar',42.5,26.5,10,2.3,0,1);
put('boxcar',56.5,26.5,10,2.3,0,3);
put('boxcar',48,31.5,10,2.25,0,0);
put('tanker',56.5,36.2,10.3,2.5,-20,5);
put('boxcar',73.5,39,10,2.35,0,2);
put('machine',39.5,35.5,2.5,2);
put('crate',37,40,1.8,1.8);
put('barrels',62,22.5,1.6,1.5,0,3);
put('smallcrate',53.5,22.5);
put('block',67,24.5,3,.65);
put('generator',80,34.5,1.8,1.2);
put('drain',65.5,26.5,1,1);
put('rubble',59.5,38,2,1);
put('cracks',47.5,39.6,2,1.6);
put('line',61.8,36,4.3,.2,90,4);
// T spawn, alley, ivy and main.
put('van',12,14,2.4,5.1,91,3);
put('barrel',4.5,11.5,1,1,0,5);
put('stack',17,8,1.8,2,90);
put('skip',37,11.5,3.7,1.7,0,3);
put('boxes',33.5,4.5,1.5,1.5);
put('pipes',48.5,11,3,1.5,90);
put('barrel',50.5,4.5,1,1,0,0);
put('drain',60.5,5.5);
put('rack',65.5,7.5,2,.9,90);
put('boxes',73.5,3.5,1.6,1.7);
put('bush',71.5,10.5,1.3,1.5);
put('bush',69.5,17,1,2.5);
put('crate',73.5,23,1.8,1.8);
put('steps',27,19,1.8,5);
put('steps',27,33,1.8,5);
put('table',33,15,3,1.1);
put('rack',29.5,20,3.6,.9,90);
put('smallcrate',33.5,23.5);
put('machine',30.5,29,1.7,1.8);
put('panel',31,31.5,3,.4);
put('steps',33,36,2,3);
put('drain',37.5,44.5);
put('line',36,42.3,1.8,.22,0,4);
// B yard and catwalk.
put('rail',53.5,55.5,35,2.35);
put('rail',53.5,60.3,35,2.35);
put('rail',53.5,65,35,2.35);
put('boxcar',44.5,55.5,10,2.3,0,2);
put('boxcar',64,55.5,10,2.3,0,0);
put('boxcar',46.5,60.3,10,2.3,0,3);
put('boxcar',59,60.3,10,2.3,0,4);
put('tanker',57.5,65,10,2.4,0,5);
put('tank',37.5,62.7,2.1,2.1);
put('barrel',38.5,64.5,1,1,0,1);
put('crate',68.5,65.5,1.5,1.5);
put('pillar',70.5,55.5);
put('pillar',70.5,64.5);
put('steps',27,64,3.7,4);
put('drop',41,67.5,6,1);
put('drop',52,67.5,5,1);
put('drop',63,67.5,4,1);
put('railing',47,67.5,5,.35);
put('railing',58,67.5,6,.35);
put('ramp',31,52.5,2.7,5,90);
put('boxes',24.5,59.6,2,1.8);
put('pipes',24.5,46.5,2.6,1);
put('rack',23.5,54.5,3.5,.85,90);
// Connector, CT stairs and the loading yard.
put('steps',55.5,44,3.5,3);
put('railing',61,46.5,3,.4);
put('step',54.5,42.5,1.3,1.3);
put('steps',82.5,47.5,3.8,4);
put('truck',78,57.8,2.6,5,90,2);
put('drain',75.5,55.5);
put('forklift',82,65,1.7,3,150,4);
put('stack',75.5,65,1.8,3,90);
put('line',77,55,5,.2,0,2);
const p=(x,y)=>({x:x+.5,y:y+.5});
const map={
  id:'train',name:'Train',about:'Take Ivy to flank A, push through Main or drop from the catwalk onto B.',
  w,h, theme:'facility', cells:cells.join(''),mat:mat.join(''),props,
  sites:{A:[51,33,11,8],B:[41,57,11,7]},atk:p(8,10),def:p(77,52),
  lanes:{
    A:[p(24,9),p(32,18),p(35,26)],
    M:[p(38,7),p(70,6),p(71,25)],
    B:[p(26,19),p(26,42),p(31,52)],
  },
  holds:{
    // Behind the cars, out of sight of the ways in, so attackers have to come close.
    A:[p(63,37),p(65,41),p(55,40),p(60,31)],
    M:[p(79,30),p(65,24),p(80,27)],
    B:[p(55,62),p(66,58),p(66,53),p(55,57)],
  },
  tuned:true,labels:[
    ['T spawn',7.6,10.6],['Dumpster',37.6,13.5],['Alley',52,6.4],['Pigeons',70.2,5.9],
    ['Ivy',70.5,16.2],['A3',73.2,26.6],['Kitchen',32.3,19],['T stairs',26.7,22],
    ['A Main',32.1,26.9],['Popdog',38.1,44.4],['Olof',42,24.6],['Sandwich',49.5,27],
    ['Hell',58.5,23.1],['E box',40,37.8],['Camera',62,31.4],['Old bomb',66.2,39.3],
    ['A1',74,36.9],['A2',74,41.3],['Heaven',58.6,43.4],['Z connector',59,48.2],
    ['CT stairs',82.4,47.3],['CT spawn',78,53.7],['B halls',25.8,56.5],['B ramp',32,52.9],
    ['Sidewalk',52,52.9],['Upper B',31.8,69],['Catwalk',46,69],['Headshot',65.7,68.9],
    ['Spools',37.7,60.1],['Back site',68.6,60.4],
  ]
};
const a=build(map);
assert(isArenaDef(map));
assert.deepEqual(problems(map),[]);
assert(!clear(a,a.atk,a.def));
for (const q of [...Object.values(map.lanes),...Object.values(map.holds)].flat())
  assert(isOpen(a,q.x,q.y), 'Blocked spot '+JSON.stringify(q));
assert(layout(map).tuned);
for (const spawn of [a.atk,a.def]) {
  const costs=field(a,spawn);
  assert(!a.open.some((open,i)=>open && !Number.isFinite(costs[i])));
  console.log('Site distances', ...['A','B'].map(s=>walkDist(a,spawn,siteCentre(a,s))));
}
assert(trace(a,p(28,68),siteCentre(a,'B')).some(q=>Math.floor(q.y)===67 && q.x>36));
const out = new URL('../src/engine/arenas/',import.meta.url);
writeFileSync(new URL('train.json',out), JSON.stringify(map)+'\n');
writeFileSync(new URL('train-outline.json',out), JSON.stringify(rings)+'\n');
