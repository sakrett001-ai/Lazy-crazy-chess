#version 330
uniform sampler2D subjects, sky;
uniform vec2 shift;
uniform float t;
uniform vec2 pixel;
in vec2 uv;
out vec4 color;
float hash(vec2 a){vec3 p=fract(a.xyx*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
void main(){
 vec4 c=texture(subjects,uv);
 vec3 v=c.rgb;
 if(c.a>24.0){
  v=texture(sky,vec2(uv.x,1.-uv.y)*vec2(.70,.75)+vec2(.15,.145)+shift).rgb;
 }
 float edge=0.;
 vec2 ds=pixel*1.1;
 float nearD=50.;
 for(int i=0;i<4;i++){
  vec4 p=texture(subjects,uv+vec2(i==0?ds.x:i==1?-ds.x:0.,i==2?ds.y:i==3?-ds.y:0.));
  nearD=min(nearD,p.a);
  if(c.a<14.){
   edge=max(edge,.88*smoothstep(.027,.06,abs(c.a-p.a)));
   edge=max(edge,.55*smoothstep(.44,.85,length(c.rgb-p.rgb)));
  }
 }
 if(c.a>14.&&nearD<14.)edge=.98;
 vec3 ink=vec3(.042,.023,.082);
 v=mix(v,ink,edge);
 v*=1.015-.18*dot(uv-.5,uv-.5);
 v+=(hash(gl_FragCoord.xy+floor(t*6.))-.5)*.035;
 color=vec4(v,1.);
}
