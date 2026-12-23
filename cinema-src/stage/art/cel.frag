#version 330
uniform vec3 eye,hit;
uniform float intensity;
uniform mat4 svp;
uniform sampler2DShadow depth;
uniform int mode;
in vec2 tex;uniform sampler2D oak;
in vec3 P,N,C;
out vec4 result;
float shadow(vec3 p){
 vec3 s=(svp*vec4(p,1)).xyz*.5+.5;
 return texture(depth,s-vec3(0,0,.001));
}
void main(){
 vec3 n=normalize(N),v=normalize(eye-P),l=normalize(vec3(-.68,1.,.45));if(dot(n,v)<0.)n=-n;
 float d=distance(eye,P);vec3 al=pow(max(C,0.),vec3(.48));
 if(tex.x>-.5)al*=texture(oak,tex).rgb;
 float sh=shadow(P+n*.004);
 vec3 w;
 if(mode==1){
   vec2 tile=(P.xz+vec2(.05,.73))/1.46;
   float e=max(abs(fract(tile.x)-.5),abs(fract(tile.y)-.5));
   float sq=mod(floor(tile.x)+floor(tile.y),2.);
   w=mix(vec3(.105,.127,.205),vec3(.364,.343,.397),sq);
   w+=vec3(.15,.068,.018)*smoothstep(-1.,4.,-P.z);
   w+=vec3(.33,.125,.06)*exp(-abs(P.x)*2.2)*smoothstep(-.6,3.,-P.z);
   if(e>.493)w=vec3(.047,.037,.094);
   if(e>.475&&e<.478)w=vec3(.70,.365,.186);
   w*=mix(vec3(.28,.29,.42),vec3(.98,.98,1),sh);
   w*=.8+.2*smoothstep(0.,1.2,abs(P.z)+.33*abs(P.x));
   w=mix(w,vec3(.48,.26,.28),smoothstep(2.9,6.,-P.z)*.9);
   result=vec4(w,20.);return;
 }
 float a=dot(n,l);
 vec3 base=(al-vec3(.22)) * 1.16+.174;
 base=max(vec3(.035,.036,.063),base);
 float b=dot(n,normalize(vec3(.24,.44,.95)));
 float h=dot(n,normalize(l+v));float NV=max(0.,dot(n,v));
 float warmth=length(al);
 vec3 light=vec3(1.,.886,.774);
 vec3 shade=base*vec3(.51,.47,.57)+vec3(.015,.013,.056);
 vec3 mid=base*vec3(.94,.824,.77)+vec3(.016,.013,.039);
 vec3 sun=base*vec3(1.25,1.11,.92)+vec3(.075,.035,.015);
 w=mix(shade,mid,smoothstep(-.075,-.038,a*.64+.36*b-(1.-sh)*.51));
 w=mix(w,sun,smoothstep(.48,.51,a*sh));
 float glint=smoothstep(.952,.959,h)*sh; if(tex.y< -1.5) glint*=.055;
 w+=glint*light*(.38+.16*(1.-warmth));
 float rim=dot(n,normalize(vec3(.5-P.x*.88,.65,-.97)));
 w=mix(w,vec3(1.,.554,.249),smoothstep(.46,.565,rim)*smoothstep(.32,.67,1.-NV)*.97);
 w+=vec3(.34,.56,.76)*smoothstep(.68,.705,dot(n,normalize(vec3(.99,.5,.1))))*smoothstep(.61,.80,1.-NV)*.62;
 w=mix(w,vec3(.042,.027,.077),smoothstep(.86,.935,1.-NV)*.70);
 if(al.g>al.r*1.6 && al.b>al.r*1.5)w+=vec3(.0,.38,.39);
 if(al.r>.7&&al.g<.17)w+=vec3(.3,.038,.006);
 if(intensity>0.)w+=intensity*vec3(1.,.572,.258)*max(0.,dot(normalize(hit-P),n))/(.8+27.*dot(hit-P,hit-P));
 result=vec4(w,d);
}
