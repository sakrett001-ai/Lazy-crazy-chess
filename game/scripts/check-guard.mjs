// Optional offline QA for an installed game checkout. Keep three-mesh-bvh
// out of the game bundle. In a temporary folder next to this file, install
// three@0.180.0 and three-mesh-bvh@0.10.1, then run
// node check-guard.mjs /path/to/game > guard-check.json
import {MeshBVH} from 'three-mesh-bvh';
import {Matrix4} from 'three';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
const root=resolve(process.argv[2]||'.');
const load=mod=>import(pathToFileURL(resolve(root,'src',mod+'.mjs')).href);
const {createFighter}=await load('cast'),{duelPlan}=await load('action'),
 {dressRook,unpackRooks}=await load('rooks'),{METRES}=await load('flight');
const raw=gunzipSync(readFileSync(resolve(root,'assets/rooks.bin.gz')));
const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
const hz=240,rows=[];
const relative=(a,b)=>new Matrix4().copy(a.matrixWorld).invert().multiply(b.matrixWorld);
function distance(a,b){
 const d=a.geometry.boundsTree.closestPointToGeometry(b.geometry,relative(a,b));
 return +(d.distance*METRES*1000).toFixed(2);
}
for(const color of ['wb','bw']){
 const actors=[...color].map(c=>dressRook(createFighter('r',c),suits[c]));
 const [attacker,defender]=actors.map(f=>['shield','hammer'].map(n=>{
  const obj=f.joints[n].getObjectByName(n+'-forged');
  obj.geometry.boundsTree??=new MeshBVH(obj.geometry);
  return obj;
 }));
 const [A,H]=attacker,[B,K]=defender;
 const pairs=[[A,B],[A,H],[B,K],[H,B]];
 for(let cells=1;cells<=7;cells++){
  const plan=duelPlan('r','r',cells,1);
  const end=plan.events.find(e=>e.style).at,last=Math.ceil(end*hz);
  const hits=pairs.map(()=>0),row={color,cells,samples:last+1,hits};
  for(let n=0;n<=last;n++){
   plan.sample(Math.min(n/hz,end),...actors);
   actors.forEach(f=>f.root.updateMatrixWorld(true));
   if(n===0&&cells===5)row.startClearance_mm=pairs.slice(0,3).map(args=>distance(...args));
   pairs.forEach(([a,b],i)=>{
    const mesh=a.geometry.boundsTree;
    if(mesh.intersectsGeometry(b.geometry,relative(a,b)))hits[i]++;
   });
  }
  if(cells===5)row.strikeClearance_mm=distance(H,B);
  if(hits.some(Boolean))process.exitCode=1;
  rows.push(row);
 }
}
console.log(JSON.stringify({
 hz,dependencies:{three:'0.180.0','three-mesh-bvh':'0.10.1'},variant:1,model:'HD',timing:'From t=0 through first impact, including exact impact timestamp.',
 pairs:['shield / shield','attacker shield / own hammer','defender shield / own hammer','attacker hammer / defender shield'],
 limits:'Triangle intersection counts at discrete samples. Grip, straps and bodies are not measured.',
 rows
},null,2));
