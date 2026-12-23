// Use the visible joints and shield geometry. All ordering is measured in
// the fighter's own frame. Left is anatomical, independent of screen side.
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';

export async function measure(dir){
 const root=resolve(dir),src=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
 const {createFighter}=await src('cast'),{duelPlan}=await src('action');
 const {dressRook,unpackRooks}=await src('rooks'),{METRES}=await src('flight');
 const raw=gunzipSync(readFileSync(resolve(root,'assets/rooks.bin.gz')));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const fighters=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1),rows=[];
 for(const t of [0,.2,.375,.45,.6,1.5,2.35]){
  plan.sample(t,...fighters);
  for(const f of fighters){
   const j=f.joints;
   const z=(node,y=0,d=0)=>f.root.worldToLocal(node.localToWorld(new Vector3(0,y,d))).z*100*METRES;
   rows.push({time_s:t,color:f.color,chest_deg:j.torso.rotation.y*180/Math.PI,
    leftShoulderLead_cm:z(j.leftArm)-z(j.rightArm),leftHandLead_cm:z(j.guard)-z(j.weapon),
    shieldLead_cm:z(j.shield,.012*f.scale,.145*f.scale)-z(j.hammer,.395*f.scale)});
  }
 }
 return {version:JSON.parse(readFileSync(resolve(root,'package.json'))).version,rows};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dirs=process.argv.slice(2),versions=[];
 for(const dir of dirs.length?dirs:['.'])versions.push(await measure(dir));
 console.log(JSON.stringify({scene:'HD a4xf4 variant 1, default grip',
  definitions:'Local +Z. Left shoulder and grip relative to their right counterparts. Shield boss relative to the centre of the hammer head, not a surface distance. After release the hammer moves freely.',
  versions},(_,v)=>typeof v==='number'?+v.toFixed(3):v,2));
}
