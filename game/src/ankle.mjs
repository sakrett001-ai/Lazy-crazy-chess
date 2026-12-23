// Foot pitch is measured in the boot's sagittal plane, with a vertical
// tibia as zero. The moving foot can release. A planted boot keeps its
// existing flat sole and world anchor; this pass never relocates a hip.
// Design settings for this rig, not clinical limits. See Baumbach et al.
// (2014), doi:10.1186/1471-2474-15-246, on loaded vs unloaded measures.
const rad=Math.PI/180;
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
// C1 onset, then linear correction at the end of a six-degree transition.
function excess(x){
 const d=3*rad;
 return x<=-d?0:x>=d?x:(x+d)**2/(4*d);
}

export function settleAnkles(f,targets,collapse=0){
 // The collapse pass regrounds the deformed suit after rotating the root.
 const falling=smooth(collapse/.25);
 for(const {b,t} of targets){
  const gap=Math.max(0,t.y-b.base.y);
  if(!falling&&gap<1e-9)continue;
  // The IK pass just levelled the boot. Transform ankle → knee from the
  // shin into that boot frame. Positive pitch lowers the toe.
  const v=b.foot.position.clone().negate().applyQuaternion(b.foot.quaternion.clone().invert());
  const pitch=Math.atan2(v.z,v.y);
  const wanted=excess(pitch-21*rad)-excess(-pitch-40*rad);
  if(!wanted)continue;
  // SD and HD boot vertex bounds, relative to the ankle. The furthest
  // toe (or heel) drops by at most this radius times sin(abs(pitch)).
  // Reserve clearance for the swing and blend without a hard angle clip.
  const extent=(wanted>0?.128:.063)*f.scale;
  const room=.92*gap/extent;
  const u=room/Math.abs(wanted);
  const free=u<.7?u:u>1.3?1:1-(1.3-u)**2/1.2;
  const angle=wanted*(free+(1-free)*falling);
  b.foot.rotateX(angle);
 }
}
