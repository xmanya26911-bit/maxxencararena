import * as T from 'three'
import {random,heading,grade} from './route.js'

// Rain is integrated in world space. A periodic field around the eye keeps
// the number of drops bounded regardless of road length. The near field is
// empty to avoid drops in the cabin or a distracting full-frame white flash.
const vertex=/*glsl*/`
  uniform float clock,rain,dusk,resolutionY,under,canopy,damp,snowMix;
  uniform vec3 windApparent,viewerCell;
  attribute vec4 seed;
  varying vec2 uv0;
  varying float intensity;
  varying float vSnow;
  const vec3 dimensions=vec3(32.,16.,32.);
  void main(){
    float size=fract(seed.x*84.227);
    vSnow=snowMix;
    vec3 dropV=mix(vec3(1.48+size*.519,-8.5-seed.w*3.13,.77+size*.356),
                   vec3(.42+size*.38,-1.95-seed.w*.85,.26+size*.24),snowMix);
    vec3 offset=fract((seed.xyz+dropV*clock-viewerCell)/dimensions+.5)-.5;
    vec3 local=offset*dimensions;
    float dist=length(local);
    vec3 rel=dropV-windApparent*mix(1.,.28,snowMix);
    vec3 viewVelocity=mat3(viewMatrix)*rel;
    vec3 center=mat3(viewMatrix)*local;
    vec3 sight=normalize(center);
    vec3 axis=normalize(cross(viewVelocity,sight));
    vec3 trace=viewVelocity*(mix(.0058+size*.0053,.012+size*.014,snowMix));
    float pix=2.*max(.5,-center.z)/(projectionMatrix[1].y*resolutionY);
    float width=max(mix(.0023*size+.002,.0095*size+.005,snowMix),pix*.867);
    float fade=(1.-smoothstep(8.15,15.77,dist))*smoothstep(.97,2.38,dist);
    float strength=mix(.211,.468,size)*(.694+.306*rain);
    intensity=fade*strength*(1.-dusk*.234)*(1.-canopy*.162);
    vec3 eye=center+trace*position.y+axis*width*position.x;
    gl_Position=projectionMatrix*vec4(eye,1.);
    uv0=position.xy;
  }
`
const fragment=/*glsl*/`
  varying vec2 uv0;
  varying float intensity;
  varying float vSnow;
  uniform vec3 mist;
  void main(){
    float taper=mix((1.-abs(uv0.x))*(1.-uv0.y*uv0.y),(1.-length(uv0*vec2(1.,1.06))),vSnow);
    vec3 col=mix(mist*.819+.348,vec3(.92,.95,.99),vSnow);
    gl_FragColor=vec4(col,clamp(max(0.,intensity*taper),0.,1.));
  }
`

// The main buffer carries velocity categories in alpha. Translucent passes
// must leave those tags untouched or the paint acquires a trailing halo.
export const preserveTags={
  transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,
  blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
}
export function quad(){
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  g.setIndex([0,1,2,2,3,0])
  return g
}
export class Rainfall{
  constructor(scene,u){
    const g=quad(),rnd=random(45642)
    this.capacity=17736
    const seeds=new Float32Array(this.capacity*4)
    for(let i=0;i<seeds.length;i+=4){
      seeds[i]=rnd()*32
      seeds[i+1]=rnd()*16
      seeds[i+2]=rnd()*32
      seeds[i+3]=rnd()
    }
    g.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
    this.uniforms={...u,canopy:u.forest,windApparent:{value:new T.Vector3()},viewerCell:{value:new T.Vector3()},resolutionY:{value:1},snowMix:{value:0}}
    const m=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
      uniforms:this.uniforms,side:T.DoubleSide,...preserveTags})
    m.forceSinglePass=true
    const mesh=this.mesh=new T.Mesh(g,m)
    mesh.layers.set(2)
    mesh.name='Valley rain'
    mesh.frustumCulled=false
    mesh.renderOrder=203
    scene.add(mesh)
  }
  update(s,cam,h){
    const u=this.uniforms,mesh=this.mesh,rate=u.rain.value
    const snow = Math.max(0, Math.min(1, s.snow ?? 0))
    u.snowMix.value = snow
    const active = rate > .008 || snow > .01
    mesh.visible = active
    if (!mesh.visible) return
    const a=heading(s.d)+s.yaw,b=Math.sin(a),c=Math.cos(a),v=s.vel||0,t=s.sideVel||0
    u.windApparent.value.set(b*v+c*t,grade(s.d)*v,-c*v+b*t)
    const p=cam.position
    u.viewerCell.value.set(p.x%32,p.y%16,p.z%32)
    u.resolutionY.value=h
    mesh.geometry.instanceCount=Math.floor(this.capacity*Math.max(rate,snow))
  }
}
