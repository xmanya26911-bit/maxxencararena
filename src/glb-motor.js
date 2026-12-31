// Photorealistic PBR GLB vehicle wrapper compatible with Strada's Motor API.
// Loads packed GLBs from D:\MODELS with semantic material metadata
// (userData.mxClass written by tools/pack-mod-cars.mjs), upgrades surfaces
// with physical clearcoat paint, proper glass, alpha decals, emissive lamps,
// environment probe reflections, road grime, wet sheen and animated wheels.
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {paint, colours} from './motor.js'
import {designFor} from './livery.js'

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis
const loader = new GLTFLoader()

const SHADOW_CAST = new Set(['paint', 'paintAccent', 'carbon', 'chrome', 'rim', 'tire', 'wheel', 'disc', 'caliper', 'trim'])
const SHADOW_RECEIVE = new Set(['paint', 'paintAccent', 'carbon', 'chrome', 'rim', 'tire', 'wheel', 'disc', 'caliper', 'trim', 'interior'])
const DIRTABLE = new Set(['paint', 'paintAccent', 'carbon'])
const WETTABLE = new Set(['paint', 'paintAccent', 'carbon', 'chrome', 'rim', 'glass', 'wheel'])

export async function parseModGLB(arrayBuffer) {
  return await loader.parseAsync(arrayBuffer, '')
}

export function analyzeGLBCar(scene) {
  const box = new T.Box3().setFromObject(scene)
  const size = new T.Vector3()
  box.getSize(size)
  const wheels = {FL: null, FR: null, RL: null, RR: null}
  scene.traverse(o => {
    const m = /^Wheel_(FL|FR|RL|RR)$/i.exec(o.name || '')
    if (m) wheels[m[1].toUpperCase()] = o
  })
  const wheelMeta = {}
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    const obj = wheels[k]
    if (obj) {
      const wb = new T.Box3().setFromObject(obj)
      const ws = new T.Vector3(); wb.getSize(ws)
      const c = new T.Vector3(); wb.getCenter(c)
      wheelMeta[k] = {
        x: objectLocalX(obj, scene),
        y: c.y,
        z: objectLocalZ(obj, scene),
        radius: Math.max(0.24, Math.min(0.50, (ws.y + ws.z) * 0.25))
      }
    } else {
      const r = Math.max(0.30, Math.min(0.40, size.y * 0.28))
      const halfX = Math.max(0.7, size.x * 0.40)
      const frontZ = -size.z * 0.31
      const rearZ = size.z * 0.31
      wheelMeta[k] = {
        x: k.endsWith('L') ? -halfX : halfX,
        y: r,
        z: k.startsWith('F') ? frontZ : rearZ,
        radius: r
      }
    }
  }
  return {width: size.x, height: size.y, length: size.z, minY: box.min.y, wheels: wheelMeta}
}

function objectLocalX(obj, root) {
  const p = new T.Vector3(); obj.getWorldPosition(p); root.worldToLocal(p); return p.x
}
function objectLocalZ(obj, root) {
  const p = new T.Vector3(); obj.getWorldPosition(p); root.worldToLocal(p); return p.z
}

function inferClass(mat) {
  const n = (mat.name || '').toLowerCase()
  const transparent = !!mat.transparent
  if (/head.?light|headlights|front.?light/.test(n)) return 'lampHead'
  if (/rear.?light|rearlight|rearlamp|brakelight|tail.?light|glowing_glass_red|glassred/.test(n)) return 'lampRear'
  if (/glass.?amber|indicator/.test(n)) return 'lampAmber'
  if (/tyre|tire|tread|sidewall|ext_wheel/.test(n)) return 'tire'
  if (/caliper/.test(n)) return 'caliper'
  if (/disc|disk\d|rotor/.test(n)) return 'disc'
  if (/wheel.?hub|wheel2a|wheel_black|color_rims|alloy|(?:^|[_.])rim(?:[_.]|$)/.test(n) && !/rim_ao|trim|strip/.test(n)) return 'rim'
  if (/chrome|mirror|badge/.test(n)) return 'chrome'
  if (/glass|window|windshield|glazing|wccarbody/.test(n)) return 'glass'
  if (/decal|number|livery|logo|plate|grill2/.test(n)) return 'decal'
  if (/carbon/.test(n)) return 'carbon'
  if (/paint|carbody/.test(n)) return 'paint'
  if (transparent && mat.map) return 'decal'
  if (/interior|steer|seat/.test(n)) return 'interior'
  return 'trim'
}

function toPhysical(src) {
  if (src.isMeshPhysicalMaterial) return src.clone()
  const p = new T.MeshPhysicalMaterial()
  // MeshPhysicalMaterial.copy assumes a physical source; copy standard fields safely.
  T.MeshStandardMaterial.prototype.copy.call(p, src)
  p.userData = {...src.userData}
  return p
}

export class GlbMotor extends T.Group {
  constructor(data, uniformLib, common, tint, renderer) {
    super()
    this.data = data
    this.isGlb = true
    this.uniformLib = uniformLib
    this.renderer = renderer
    this.params = {
      ...uniformLib,
      paintRGB: {value: paint(tint)},
      coachFinish: {value: new T.Vector4(0, 0, 0, data.id)},
      brake: {value: 0},
      lamps: {value: 0},
      reverse: {value: 0},
      coatState: {value: new T.Vector4(0.85, 0.044, 0.044, 0.174)},
      sillState: {value: new T.Vector3(0.018, 0.018, 0)}
    }
    this.shell = new T.Group()
    this.shell.name = data.label || 'GLB Car'
    this.add(this.shell)
    this.rims = []
    this._materials = []
    this._paintMats = []
    this._accentMats = []
    this._rearMats = []
    this._headMats = []
    this.paintTint = tint
    this.partnerTint = undefined
    this._buildFromScene(data.gltf.scene)
    this.setPaint(tint)
  }

  _buildFromScene(root) {
    root.updateMatrixWorld(true)
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 8
    const probeTex = this.uniformLib?.probe?.value
    const wheelNodes = {}
    root.traverse(o => {
      const m = /^Wheel_(FL|FR|RL|RR)$/i.exec(o.name || '')
      if (m) wheelNodes[m[1].toUpperCase()] = o
    })

    const matCache = new Map()
    root.traverse(o => {
      if (!o.isMesh) return
      const oldMat = o.material
      const mats = Array.isArray(oldMat) ? oldMat : [oldMat]
      const upgraded = mats.map(mat => {
        if (matCache.has(mat)) return matCache.get(mat)
        const up = this._upgradeMaterial(mat, maxAniso, probeTex)
        matCache.set(mat, up)
        return up
      })
      o.material = Array.isArray(oldMat) ? upgraded : upgraded[0]
      const cls = upgraded[0]?.userData?.mxClass || 'trim'
      o.castShadow = SHADOW_CAST.has(cls)
      o.receiveShadow = SHADOW_RECEIVE.has(cls)
    })

    // Attach wheels at their packed hub transforms
    const order = ['FL', 'FR', 'RL', 'RR']
    for (const k of order) {
      const wObj = wheelNodes[k]
      if (wObj) {
        wObj.updateMatrixWorld(true)
        const pos = new T.Vector3()
        wObj.getWorldPosition(pos)
        root.worldToLocal(pos)
        const holder = new T.Group()
        holder.name = 'Rim_' + k
        holder.position.copy(pos)
        holder.rotation.order = 'YXZ'
        wObj.position.set(0, 0, 0)
        wObj.rotation.set(0, 0, 0)
        holder.add(wObj)
        this.add(holder)
        const wMeta = this.data.wheels?.[k] || {x: pos.x, y: pos.y, z: pos.z, radius: 0.34}
        holder.userData = {
          radius: wMeta.radius || 0.34,
          baseY: pos.y,
          baseX: pos.x,
          baseZ: pos.z,
          rideOffset: 0,
          hubShift: 0
        }
        this.rims[order.indexOf(k)] = holder
      }
    }
    // Attach body (everything excluding direct wheel nodes)
    for (const child of [...root.children]) {
      if (Object.values(wheelNodes).includes(child)) continue
      this.shell.add(child)
    }
    // Remove wheels from body if they were nested deeper under body children
    for (const k of order) {
      const wObj = wheelNodes[k]
      if (!wObj) continue
      // eslint-disable-next-line no-unused-expressions
      const idx = this.rims.findIndex(r => r && r.children.includes(wObj))
      if (idx >= 0 && wObj.parent && wObj.parent !== this.rims[idx]) this.rims[idx].attach(wObj)
    }
    // Fallback holders if GLB lacked wheel nodes
    for (let i = 0; i < 4; i++) {
      if (this.rims[i]) continue
      const k = order[i]
      const wMeta = this.data.wheels?.[k] || {x: (i % 2 ? 0.8 : -0.8), y: 0.34, z: (i < 2 ? -1.25 : 1.25), radius: 0.34}
      const holder = new T.Group()
      holder.position.set(wMeta.x, wMeta.y, wMeta.z)
      holder.rotation.order = 'YXZ'
      holder.userData = {radius: wMeta.radius || 0.34, baseY: wMeta.y, baseX: wMeta.x, baseZ: wMeta.z, rideOffset: 0, hubShift: 0}
      this.rims[i] = holder
      this.add(holder)
    }
  }

  _upgradeMaterial(src, maxAniso, probeTex) {
    const cls = src.userData?.mxClass || inferClass(src)
    const livery = !!src.userData?.mxLivery
    const matte = !!src.userData?.mxMatte
    const physical = ['paint', 'paintAccent', 'carbon', 'chrome', 'rim', 'glass', 'wheel', 'caliper'].includes(cls)
    const m = physical ? toPhysical(src) : (src.clone ? src.clone() : src)
    m.userData = {...(m.userData || {}), mxClass: cls, mxLivery: livery, mxMatte: matte}
    m.transmission = 0
    m.thickness = 0

    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
      const tex = m[key]
      if (tex) {
        tex.anisotropy = Math.min(maxAniso, 8)
        tex.needsUpdate = true
      }
    }
    if (probeTex) {
      m.envMap = probeTex
      m.envMapIntensity = 1.1
    }

    switch (cls) {
      case 'paint':
        if (!m.map) {
          m.roughness = Math.min(0.34, m.roughness ?? 0.35)
          m.metalness = Math.max(0.35, m.metalness ?? 0.4)
        } else if (livery) {
          m.roughness = Math.min(0.34, Math.max(0.2, m.roughness ?? 0.3))
          m.metalness = Math.min(0.25, m.metalness ?? 0.18)
        } else {
          m.roughness = Math.min(0.3, m.roughness ?? 0.3)
          m.metalness = Math.max(0.4, m.metalness ?? 0.4)
        }
        m.clearcoat = 1
        m.clearcoatRoughness = 0.045
        m.envMapIntensity = livery ? 1.25 : 1.45
        this._paintMats.push({mat: m, baseColor: m.color.clone(), livery})
        break
      case 'paintAccent':
        m.roughness = Math.min(0.32, m.roughness ?? 0.3)
        m.metalness = Math.max(0.22, m.metalness ?? 0.3)
        m.clearcoat = 0.85
        m.clearcoatRoughness = 0.06
        m.envMapIntensity = 1.3
        this._accentMats.push(m)
        break
      case 'carbon':
        m.roughness = 0.27
        m.metalness = 0.28
        m.clearcoat = 0.75
        m.clearcoatRoughness = 0.12
        m.envMapIntensity = 1.15
        break
      case 'glass':
        m.transparent = true
        m.opacity = Math.min(0.62, Math.max(0.34, (m.opacity && m.opacity > 0.2) ? m.opacity : 0.42))
        m.depthWrite = false
        m.side = T.DoubleSide
        m.roughness = 0.03
        m.metalness = 0.28
        m.envMapIntensity = 2.0
        m.clearcoat = 1
        m.clearcoatRoughness = 0.02
        if (!m.map && m.color.r > 0.5 && m.color.g > 0.5 && m.color.b > 0.5) m.color.setRGB(0.055, 0.08, 0.095)
        else if (m.map) m.color.multiplyScalar(0.86)
        break
      case 'decal':
        m.transparent = true
        m.opacity = 1
        m.depthWrite = false
        m.alphaTest = 0.01
        m.side = T.DoubleSide
        m.polygonOffset = true
        m.polygonOffsetFactor = -2
        m.polygonOffsetUnits = -2
        m.roughness = 0.32
        m.metalness = 0.15
        m.envMapIntensity = 1.0
        break
      case 'chrome':
        m.metalness = 1.0
        m.roughness = 0.07
        m.envMapIntensity = 1.7
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.3; m.clearcoatRoughness = 0.05 }
        if (!m.map && m.color.r > 0.85 && m.color.g > 0.85 && m.color.b > 0.85) m.color.setRGB(0.84, 0.87, 0.9)
        break
      case 'rim':
        m.metalness = matte ? 0.45 : 0.9
        m.roughness = matte ? 0.52 : 0.22
        m.envMapIntensity = matte ? 0.9 : 1.45
        if (m.isMeshPhysicalMaterial && !matte) { m.clearcoat = 0.35; m.clearcoatRoughness = 0.08 }
        break
      case 'tire':
        m.roughness = 0.92
        m.metalness = 0.02
        m.envMapIntensity = 0.35
        if (!m.map && m.color.r > 0.5) m.color.setRGB(0.025, 0.025, 0.027)
        break
      case 'wheel':
        m.roughness = 0.62
        m.metalness = 0.25
        m.envMapIntensity = 0.9
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.2; m.clearcoatRoughness = 0.35 }
        break
      case 'disc':
        m.metalness = 0.8
        m.roughness = 0.3
        m.envMapIntensity = 1.2
        break
      case 'caliper':
        m.metalness = 0.55
        m.roughness = 0.32
        m.envMapIntensity = 1.1
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.3; m.clearcoatRoughness = 0.1 }
        break
      case 'lampHead':
        m.emissive = new T.Color().setRGB(1.0, 0.93, 0.80)
        m.emissiveIntensity = 0.75
        if (m.emissiveMap) m.emissive.setRGB(1, 1, 1)
        m.roughness = 0.12
        m.metalness = 0.1
        m.transparent = false
        m.depthWrite = true
        m.opacity = 1
        m.envMapIntensity = 1.5
        this._headMats.push(m)
        break
      case 'lampRear':
        m.emissive = new T.Color().setRGB(1.0, 0.05, 0.02)
        m.emissiveIntensity = 0.85
        m.roughness = 0.18
        m.metalness = 0.1
        m.envMapIntensity = 1.4
        if (src.alphaMode === 'BLEND' || src.transparent) {
          m.transparent = true
          m.depthWrite = false
          m.side = T.DoubleSide
          m.opacity = Math.min(0.85, Math.max(0.45, m.opacity || 0.6))
        }
        this._rearMats.push(m)
        break
      case 'lampAmber':
        m.emissive = new T.Color().setRGB(1.0, 0.42, 0.02)
        m.emissiveIntensity = 0.75
        m.roughness = 0.2
        m.metalness = 0.1
        if (m.transparent) m.opacity = Math.min(0.8, Math.max(0.45, m.opacity || 0.55))
        break
      case 'emissive':
        if (!(m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05) && !m.emissiveMap) {
          m.emissive = new T.Color().setRGB(1.0, 0.45, 0.1)
        }
        if (m.emissiveIntensity < 0.5) m.emissiveIntensity = 1.2
        if (m.roughness < 0.2) m.roughness = 0.3
        break
      case 'interior':
        m.roughness = Math.max(0.42, m.roughness ?? 0.5)
        m.metalness = Math.min(0.45, m.metalness ?? 0.1)
        m.envMapIntensity = 0.5
        break
      default: // trim
        if (m.metalness >= 0.98 && m.roughness >= 0.95) { m.metalness = 0.05; m.roughness = 0.82 }
        else if (m.metalness >= 0.98 && m.roughness <= 0.12 && m.color.r < 0.12) { m.metalness = 0.55; m.roughness = 0.16 }
        m.envMapIntensity = 0.9
        break
    }

    // Inject wetness, road grime and class-specific lamp glow
    const u = this.params
    const isDirt = DIRTABLE.has(cls)
    const isWet = WETTABLE.has(cls)
    m.onBeforeCompile = shader => {
      shader.uniforms.uCoat = u.coatState
      shader.uniforms.uSill = u.sillState
      shader.uniforms.uBrake = u.brake
      shader.uniforms.uLamps = u.lamps
      shader.uniforms.uDamp = u.damp
      let vs = shader.vertexShader
      if (!vs.includes('varying vec3 vMxLocal'))
        vs = 'varying vec3 vMxLocal;\n' + vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMxLocal = position;')
      shader.vertexShader = vs
      let defines = ''
      if (cls === 'lampHead') defines += '#define MX_LAMP_HEAD\n'
      if (cls === 'lampRear') defines += '#define MX_LAMP_REAR\n'
      if (cls === 'lampAmber') defines += '#define MX_LAMP_AMBER\n'
      if (isDirt) defines += '#define MX_DIRT\n'
      if (isWet) defines += '#define MX_WET\n'
      let fs = defines + `varying vec3 vMxLocal;
uniform vec4 uCoat;
uniform vec3 uSill;
uniform float uBrake, uLamps, uDamp;
` + shader.fragmentShader
      if (isDirt) {
        fs = fs.replace('#include <map_fragment>', `#include <map_fragment>
#ifdef MX_DIRT
  float mxGrime = (1.0 - smoothstep(0.10, 0.56, vMxLocal.y)) * (0.16 + 0.42 * uSill.x + 0.26 * uSill.y);
  float mxStreak = 0.78 + 0.22 * sin(vMxLocal.x * 43.0 + vMxLocal.z * 29.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.50, 0.42), clamp(mxGrime * mxStreak, 0.0, 0.75));
#endif
  float mxWet = clamp(uCoat.x * 0.4 + uDamp * 0.55, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.87, mxWet);`)
      }
      if (isWet) {
        fs = fs.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor *= mix(1.0, 0.52, clamp(uCoat.x * 0.4 + uDamp * 0.6, 0.0, 1.0));`)
      }
      if (defines) {
        fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef MX_LAMP_HEAD
  totalEmissiveRadiance += vec3(1.0, 0.93, 0.80) * (0.32 + uLamps * 1.75);
#endif
#ifdef MX_LAMP_REAR
  totalEmissiveRadiance += vec3(1.0, 0.06, 0.02) * (0.34 + uBrake * 2.6 + uLamps * 0.55);
#endif
#ifdef MX_LAMP_AMBER
  totalEmissiveRadiance += vec3(1.0, 0.42, 0.02) * (0.28 + uLamps * 1.1);
#endif`)
      }
      shader.fragmentShader = fs
    }
    m.customProgramCacheKey = () => 'mx-' + cls + '-' + (isDirt ? 1 : 0) + '-' + (isWet ? 1 : 0)
    this._materials.push(m)
    return m
  }

  setPaint(tint) {
    this.paintTint = tint
    this.params.paintRGB.value.copy(paint(tint))
    const hex = colours[tint]?.[1] || '#626a76'
    const lin = new T.Color(hex)
    for (const item of this._paintMats) {
      if (item.livery) {
        // Preserve the original race livery texture colors
        item.mat.color.copy(item.baseColor)
      } else {
        item.mat.color.copy(item.baseColor).lerp(lin, 0.92)
      }
    }
    this.partnerTint = undefined
  }

  setDesign(order) {
    const [livery, clearcoat, rims] = designFor(order)
    for (const item of this._paintMats) {
      if (item.mat.isMeshPhysicalMaterial) {
        item.mat.clearcoat = clearcoat === 1 ? 0.45 : clearcoat === 2 ? 1.0 : 0.75
        item.mat.clearcoatRoughness = clearcoat === 1 ? 0.28 : 0.05
      }
    }
    for (const mat of this._accentMats) {
      if (mat.isMeshPhysicalMaterial) {
        mat.clearcoat = clearcoat === 1 ? 0.45 : 0.85
        mat.clearcoatRoughness = clearcoat === 1 ? 0.26 : 0.06
      }
    }
  }

  poseTraffic(t, lamps, shutter = false) {
    if (t.remote && t.tint !== this.partnerTint) {
      this.setPaint(t.tint)
      this.partnerTint = t.tint
    }
    const rear = t.rearWheel == null ? t.travel / (this.data.radius || 0.34) : t.rearWheel
    const front = t.frontWheel == null ? t.travel / (this.data.frontRadius || this.data.radius || 0.34) : t.frontWheel
    this.pose(rear, t.steer || 0, t.pitch || 0, t.roll || 0, t.heave || 0,
      t.brakeLight ?? t.brake ?? 0, lamps, t.reverseLight, front, t.visualRide ?? t.ride, shutter ? t : null)
  }

  pose(rollRad, steer, pitch, roll, heave, brake, light, reverse = 0, frontRad = rollRad, ride = null) {
    const turn = ride ? Math.tan(steer) : 0
    const rearZ = this.data.rear ?? 1.3
    const frontZ = this.data.front ?? -1.25
    const rack = turn * (this.data.offset || 0.8) / Math.max(0.5, rearZ - frontZ)
    for (let i = 0; i < 4; i++) {
      const wheel = this.rims[i]
      if (!wheel) continue
      const hub = wheel.userData
      const contact = ride?.wheels?.[(i + 2) % 4]
      hub.rideOffset = contact?.travel ?? 0
      wheel.position.y = hub.baseY + hub.rideOffset
      wheel.rotation.x = i >= 2 ? -rollRad : -frontRad
      if (i < 2) {
        wheel.rotation.y = ride ? -Math.atan(turn / (1 + (i === 0 ? -1 : 1) * rack)) : -steer
      } else {
        wheel.rotation.y = 0
      }
    }
    this.shell.rotation.set(pitch, 0, roll)
    this.shell.position.y = heave
    this.params.brake.value = brake
    this.params.lamps.value = light
    this.params.reverse.value = reverse ? 1 : 0
  }
}

export function createGlbMotor(data, uniformLib, common, tint, renderer) {
  return new GlbMotor(data, uniformLib, common, tint, renderer)
}
