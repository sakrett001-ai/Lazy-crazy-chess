// Сборка assets/white-rook-rig.json: поза удержания (из export_pose.py) и корректирующие формы.
// Запуск: node tools/build-rig.mjs <pose_hold.json> <white_rook_correctives.json>
import {readFileSync,writeFileSync} from 'node:fs';
const [poseFile,corrFile]=process.argv.slice(2);
const pose=JSON.parse(readFileSync(poseFile,'utf8')),corr=JSON.parse(readFileSync(corrFile,'utf8'));
const r=x=>+x.toFixed(6);
// Кватернион позы — поворот кости относительно покоя в осях кости; в three.js
// это rest⁻¹·current той же кости (сверено по головам костей: 0,00 мм).
const stance=Object.fromEntries(Object.entries(pose.pose).map(([n,v])=>{const [w,x,y,z]=v.q;return[n.replace(/\./g,''),[x,y,z,w].map(r)];}));
const correctives=Object.fromEntries(Object.entries(corr.correctives).map(([k,c])=>[k,{bone:c.bone.replace(/\./g,''),c:c.c_xyz,cc:c.cc}]));
writeFileSync(new URL('../assets/white-rook-rig.json',import.meta.url),JSON.stringify({
 note:'Белая ладья: поза удержания (молот бойком на полу в правой руке, левая рука на верхнем крае стоящего щита) и корректирующие формы. Вес формы = clamp((q.x·c.x+q.y·c.y+q.z·c.z)/cc,0,1), q = rest⁻¹·current кости, w ≥ 0.',
 props:{hammer:'wristR',shield:'wristL'},stance,correctives}));
console.log('костей в позе',Object.keys(stance).length,'форм',Object.keys(correctives).length);
