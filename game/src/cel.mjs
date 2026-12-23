// Reproduce the colour bands of cinema-src/stage/art/cel.frag on animated
// geometry. Three supplies the same bones and shadow camera as the depth pass.
import * as T from 'three';

const vertexShader=/* glsl */`
 #include <common>
 #include <color_pars_vertex>
 #include <skinning_pars_vertex>
 #include <shadowmap_pars_vertex>
 varying vec3 P, N;
 void main(){
   #include <color_vertex>
   #include <beginnormal_vertex>
   #include <skinbase_vertex>
   #include <skinnormal_vertex>
   #include <defaultnormal_vertex>
   #include <begin_vertex>
   #include <skinning_vertex>
   #include <project_vertex>
   // worldpos_vertex only declares worldPosition when a shadow or map is
   // active. Keep world coordinates available in unshadowed views too.
   vec4 worldPosition=vec4(transformed,1.);
   #ifdef USE_INSTANCING
     worldPosition=instanceMatrix*worldPosition;
   #endif
   worldPosition=modelMatrix*worldPosition;
   P=worldPosition.xyz;
   N=inverseTransformDirection(transformedNormal,viewMatrix);
   #include <shadowmap_vertex>
 }
`;

const fragmentShader=/* glsl */`
 #include <common>
 #include <packing>
 #include <color_pars_fragment>
 #include <lights_pars_begin>
 #include <shadowmap_pars_fragment>
 #include <shadowmask_pars_fragment>
 varying vec3 P, N;

 // The cinema palette is painted in display values. Convert only at the
 // end so ink.mjs receives linear RGB even in the offscreen target.
 void main(){
   float sh=getShadowMask();
   vec3 w;
   #ifdef ARENA
     vec2 tile=P.xz/1.28;
     vec2 dist=abs(fract(tile)-.5);
     float edge=max(dist.x,dist.y);
     float aa=clamp(fwidth(edge)*.6,.0005,.015);
     float sq=mod(floor(tile.x)+floor(tile.y),2.);
     w=mix(vec3(.364,.343,.397),vec3(.105,.127,.205),sq);
     w+=vec3(.15,.068,.018)*smoothstep(-.55,2.2,-P.z);
     w+=vec3(.33,.125,.06)*exp(-abs(P.x)*3.1)*smoothstep(-.33,1.7,-P.z);
     float line=1.-smoothstep(.001,.0025+aa,abs(edge-.476));
     w=mix(w,vec3(.70,.365,.186),line*min(1.,.0025/aa));
     w=mix(w,vec3(.047,.037,.094),smoothstep(.491-aa,.491+aa,edge));
     w*=mix(vec3(.32,.33,.46),vec3(.98,.98,1.),sh);
     w*=.80+.20*smoothstep(0.,.72,abs(P.z)+.33*abs(P.x));
     w=mix(w,vec3(.48,.26,.28),smoothstep(1.62,3.50,-P.z)*.9);
   #else
     vec3 v=normalize(cameraPosition-P), n=normalize(N);
     if(dot(n,v)<0.)n=-n;
     #if NUM_DIR_LIGHTS > 0
       vec3 l=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
     #else
       vec3 l=normalize(vec3(-.68,1.,.45));
     #endif
     vec3 al=pow(max(vColor.rgb,vec3(0.)),vec3(.48));
     // Optional fourth attribute stores metallic coverage, never opacity.
     #ifdef USE_COLOR_ALPHA
       float metal=vColor.a;
     #else
       float metal=1.-smoothstep(.05,.23,al.r-al.b);
     #endif
     vec3 base=max((al-.22)*1.16+.174,vec3(.035,.036,.063));
     float a=dot(n,l), b=dot(n,normalize(vec3(.24,.44,.95)));
     float nv=max(0.,dot(n,v));
     float h=dot(n,normalize(l+v));
     vec3 shade=base*vec3(.55,.51,.61)+vec3(.015,.013,.052);
     vec3 mid=base*vec3(.94,.824,.77)+vec3(.016,.013,.039);
     vec3 sun=base*vec3(1.25,1.11,.92)+vec3(.075,.035,.015);
     // Lift front-facing planes on reverse shots. Fixing the fill to the
     // original camera would lose both eyes in the backlit elbow close-up.
     float reverse=smoothstep(.18,.86,-v.z);
     float fill=smoothstep(.30,.62,nv+.26*n.y)*reverse;
     shade=mix(shade,mid*vec3(.92,.97,1.07),fill*.65);
     w=mix(shade,mid,smoothstep(-.075,-.028,a*.64+.27*b+.09*nv-(1.-sh)*.51));
     w=mix(w,sun,smoothstep(.48,.52,a*sh));
     // Suppress sub-pixel sparkles in the beard and fabric as the camera
     // moves. The broad plate surfaces still carry crisp specular shapes.
     float detail=smoothstep(.34,1.6,length(fwidth(n)));
     float gloss=mix(.20,.94,metal)*mix(.40,1.,smoothstep(.25,.84,length(al)));
     float glint=smoothstep(.953,.965,h)*sh*gloss*(1.-detail*.90);
     w+=glint*vec3(1.,.886,.774)*(.38+.16*(1.-length(al)));
     float rim=dot(n,normalize(vec3(.5-P.x*1.5,.65,-.97)));
     w=mix(w,vec3(1.,.554,.249),smoothstep(.46,.565,rim)*smoothstep(.32,.67,1.-nv)*(.97-.60*detail));
     w+=vec3(.34,.56,.76)*smoothstep(.68,.705,dot(n,normalize(vec3(.99,.5,.1))))*smoothstep(.61,.80,1.-nv)*(.62-.37*detail);
     w=mix(w,vec3(.042,.027,.077),smoothstep(.86,.935,1.-nv)*.70);
     if(al.g>al.r*1.6 && al.b>al.r*1.5)w+=vec3(.0,.38,.39);
     if(al.r>.7 && al.g<.17)w+=vec3(.3,.038,.006);
     #ifdef GAUNTLET
       // Soft bounce from the tiles outlines each joint on the shaded side.
       float steel=1.-smoothstep(.025,.115,al.r-al.b);
       float facingHand=smoothstep(-.75,.73,dot(n,normalize(v+vec3(-.55,.64,.14))));
       w+=vec3(.105,.148,.187)*(.35+.65*facingHand)*steel*(1.-smoothstep(.28,.62,al.r));
       w+=vec3(.19,.12,.045)*(1.-steel)*facingHand*smoothstep(.42,.72,al.r);
     #endif
     // Keep the existing animated impact light at its actual contact point.
     #if NUM_POINT_LIGHTS > 0
       vec3 hit=pointLights[0].position-(viewMatrix*vec4(P,1.)).xyz;
       float d2=dot(hit,hit);
       float facing=max(0.,dot(hit,mat3(viewMatrix)*n))*inversesqrt(max(d2,.00001));
       w+=pointLights[0].color*vec3(1.,.92,.53)*(.14+.86*facing)/(.97+95.*d2);
     #endif
   #endif
   gl_FragColor=sRGBTransferEOTF(vec4(clamp(w,0.,1.),1.));
   #include <colorspace_fragment>
 }
`;

function material(arena){
 return new T.ShaderMaterial({
  name:arena?'Sunset arena':'Cel armour',
  defines:arena?{ARENA:1}:{},
  vertexColors:!arena,side:arena?T.FrontSide:T.DoubleSide,
  lights:true,uniforms:T.UniformsUtils.clone(T.UniformsLib.lights),
  vertexShader,fragmentShader
 });
}
export function celMaterial(glove=false){
 const m=material(false);
 if(glove)m.defines.GAUNTLET=1;
 return m;
}
export function arenaMaterial(){return material(true);}
