// Render fine silhouette and contact lines only during character inspection
// and fights. A stationary board doesn't allocate this extra framebuffer.
import * as T from 'three';
export function ink(renderer){
 const target=new T.WebGLRenderTarget(1,1,{samples:Math.min(2,renderer.capabilities.maxSamples)});
 target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const size=new T.Vector2(),stepSize=new T.Vector2();
 const pen=new T.ShaderMaterial({
  uniforms:{picture:{value:target.texture},depth:{value:target.depthTexture},stepSize:{value:stepSize}},
  depthWrite:false,depthTest:false,
  vertexShader:'varying vec2 uv0; void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:`
    uniform sampler2D picture;
    uniform sampler2D depth;
    uniform vec2 stepSize;
    varying vec2 uv0;
    float at(vec2 v){return 1.-texture2D(depth,v).x;}
    void main(){
      float c=at(uv0);
      vec2 dx=vec2(stepSize.x,0.),dy=vec2(0.,stepSize.y);
      float lap=abs(2.*c-at(uv0-dx)-at(uv0+dx))+abs(2.*c-at(uv0-dy)-at(uv0+dy));
      vec4 src=texture2D(picture,uv0);
      float edge=smoothstep(.012,.068,lap/max(c,.0005));
      float penWeight=mix(.88,.51,smoothstep(.0001,.004,c));
      float alpha=max(src.a,edge*penWeight);
      vec3 color=src.rgb/max(.01,src.a);
      float lum=dot(color,vec3(.30,.56,.14));
      float bands=0.79+.13*smoothstep(.19,.215,lum)+.12*smoothstep(.55,.59,lum);
      color=color*bands+vec3(.007,.004,.012);
      color=mix(color,vec3(.017,.009,.022),edge*penWeight);
      gl_FragColor=vec4(color,alpha);
      #include <colorspace_fragment>
      gl_FragColor.rgb*=alpha;
    }`
 });
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),pen);quad.frustumCulled=false;scene.add(quad);
 return (world,eye)=>{
  renderer.getDrawingBufferSize(size);
  target.setSize(size.x,size.y);
  const width=Math.min(1.5,Math.max(.85,size.y/680));
  stepSize.set(width/size.x,width/size.y);
  renderer.setRenderTarget(target);renderer.render(world,eye);renderer.setRenderTarget(null);
  renderer.render(scene,camera);
 };
}
