// Photorealistic PBR GLB vehicle wrapper compatible with Strada's Motor API.
// Loads optimized wheel-split GLBs packed from D:\MODELS, upgrades materials
// with environment probe reflections, rain droplets, road dirt, clearcoat
// paint tint, headlights, brake lights and animated steering/spinning wheels.
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {paint, colours} from './motor.js'
import {designFor} from './livery.js'
import {setCoat} from './patina.js'

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis
const loader = new GLTFLoader()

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
  // Estimate wheel metadata from child meshes if wheel nodes absent (raw local GLBs)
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
        radius: Math.max(0.24, Math.min(0.46, Math.min(ws.y, ws.z) * 0.5))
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

function classifyMaterial(mat) {
  const n = (mat.name || '').toLowerCase()
  const col = mat.color
  const isPaint = /paint|body_1|body_2|carbody|sauber_paint|redbull_paint|body_thunder|^paint$|carpaint|livery/i.test(n)
  const isGlass = /glass|window|win_int|windshield|glazing/i.test(n) || (mat.transparent && mat.opacity < 0.92)
  const isRearLamp = /rear_light|brakelight|tail.?light|glowing_glass_red|brake2_reverse/i.test(n) ||
    (mat.emissive && mat.emissive.r > 0.35 && mat.emissive.g < 0.15 && mat.emissive.b < 0.12)
  const isHeadLamp = /headlight|front.?light/i.test(n) ||
    (mat.emissive && mat.emissive.r > 0.5 && mat.emissive.g > 0.45 && mat.emissive.b > 0.35)
  const isCarbon = /carbon/i.test(n)
  const isTire = /tire|tyre|tread|sidewall|rubber/i.test(n)
  const isRim = /rim|wheel_hub|wheel_black|wheel2a|ext_wheel|alloy|chrome/i.test(n)
  return {isPaint, isGlass, isRearLamp, isHeadLamp, isCarbon, isTire, isRim}
}

export class GlbMotor extends T.Group {
  constructor(data, uniformLib, common, tint, renderer) {
    super()
    this.data = data
    this.isGlb = true
    this.uniformLib = uniformLib
    this.renderer = renderer
    const u = this.params = {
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
    this._rearMats = []
    this._headMats = []
    this.paintTint = tint
    this._buildFromScene(data.gltf.scene)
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

    root.traverse(o => {
      if (!o.isMesh) return
      const oldMat = o.material
      const mats = Array.isArray(oldMat) ? oldMat : [oldMat]
      const upgraded = mats.map(mat => this._upgradeMaterial(mat, maxAniso, probeTex))
      o.material = Array.isArray(oldMat) ? upgraded : upgraded[0]
      // Ensure shadows & frustum culling work naturally
      o.castShadow = true
      o.receiveShadow = true
    })

    // Attach wheels
    const order = ['FL', 'FR', 'RL', 'RR']
    for (const k of order) {
      const wObj = wheelNodes[k]
      if (wObj) {
        // Detach into rim group placed at wheel center
        wObj.updateMatrixWorld(true)
        const pos = new T.Vector3()
        root.getWorldPosition(pos) // 0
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
    // Attach body (everything excluding wheel nodes)
    for (const child of [...root.children]) {
      if (Object.values(wheelNodes).includes(child)) continue
      this.shell.add(child)
    }
    // Fallback procedural rims if GLB had no Wheel_* nodes
    if (this.rims.length < 4 || this.rims.some(r => !r)) {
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
  }

  _upgradeMaterial(src, maxAniso, probeTex) {
    const m = src.clone ? src.clone() : src
    const cls = classifyMaterial(m)
    // Performance: drop heavy unused maps if any, set anisotropy & env reflection
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
      const tex = m[key]
      if (tex) {
        tex.anisotropy = Math.min(maxAniso, 8)
        tex.needsUpdate = true
      }
    }
    if (probeTex) {
      m.envMap = probeTex
      m.envMapIntensity = cls.isGlass ? 1.6 : cls.isCarbon ? 1.15 : cls.isPaint ? 1.35 : 1.1
    }
    if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
      if (cls.isPaint) {
        m.roughness = Math.min(0.32, m.roughness ?? 0.3)
        m.metalness = Math.max(0.32, m.metalness ?? 0.4)
        if ('clearcoat' in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.06 }
        this._paintMats.push({mat: m, baseColor: m.color.clone()})
      } else if (cls.isGlass) {
        m.transparent = true
        m.opacity = Math.min(0.68, m.opacity ?? 0.55)
        m.roughness = 0.06
        m.metalness = 0.35
        m.depthWrite = false
        m.envMapIntensity = 1.75
      } else if (cls.isCarbon) {
        m.roughness = 0.24
        m.metalness = 0.38
        m.envMapIntensity = 1.2
      } else if (cls.isTire) {
        m.roughness = 0.88
        m.metalness = 0.02
      } else if (cls.isRim) {
        m.roughness = 0.22
        m.metalness = 0.85
      }
      if (cls.isRearLamp) this._rearMats.push(m)
      if (cls.isHeadLamp) this._headMats.push(m)
    }
    // Inject wetness, rain droplets, dirt accumulation and brake/headlight glow
    const u = this.params
    m.onBeforeCompile = shader => {
      shader.uniforms.uCoat = u.coatState
      shader.uniforms.uSill = u.sillState
      shader.uniforms.uBrake = u.brake
      shader.uniforms.uLamps = u.lamps
      shader.uniforms.uReverse = u.reverse
      shader.uniforms.uDamp = u.damp
      shader.vertexShader = 'varying vec3 vGlbWorld;\nvarying vec3 vGlbLocal;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGlbWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGlbLocal = transformed;'
      )
      shader.fragmentShader = `
        varying vec3 vGlbWorld;
        varying vec3 vGlbLocal;
        uniform vec4 uCoat;
        uniform vec3 uSill;
        uniform float uBrake, uLamps, uReverse, uDamp;
      ` + shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        // Road grime along lower sills and behind arches
        float lowGrime = (1.0 - smoothstep(0.12, 0.62, vGlbLocal.y)) * (0.32 + 0.45 * uSill.x + 0.28 * uSill.y);
        float streak = 0.72 + 0.28 * sin(vGlbLocal.x * 37.0 + vGlbLocal.z * 23.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.20, 0.16, 0.12), lowGrime * streak * 0.36);
        // Wet darkening & rain sheen
        float wet = clamp(uCoat.x * 0.42 + uDamp * 0.25, 0.0, 1.0);
        gl_FragColor.rgb *= mix(1.0, 0.88, wet);
        // Rear brake / tail glow
        float rearBoost = clamp(uBrake * 2.2 + 0.42, 0.42, 3.4);
        gl_FragColor.rgb += vec3(1.0, 0.07, 0.025) * max(0.0, gl_FragColor.r - max(gl_FragColor.g, gl_FragColor.b) * 1.35) * rearBoost * 0.85;
        // Headlamp glow
        float lampGlow = 0.45 + uLamps * 2.0;
        gl_FragColor.rgb += vec3(1.0, 0.94, 0.82) * max(0.0, min(gl_FragColor.r, gl_FragColor.g) - gl_FragColor.b * 0.92) * lampGlow * 0.35;
      `
      )
    }
    this._materials.push(m)
    return m
  }

  setPaint(tint) {
    this.paintTint = tint
    this.params.paintRGB.value.copy(paint(tint))
    const rgb = typeof tint === 'string' ? new T.Color(tint) : new T.Color(colours[tint]?.[1] || '#626a76')
    rgb.convertLinearToSRGB()
    for (const item of this._paintMats) {
      item.mat.color.copy(item.baseColor).lerp(rgb, 0.82)
      item.mat.needsUpdate = true
    }
    this.partnerTint = undefined
  }

  setDesign(order) {
    const [livery, clearcoat, rims] = designFor(order)
    for (const item of this._paintMats) {
      if (item.mat.isMeshPhysicalMaterial) {
        item.mat.clearcoat = clearcoat === 1 ? 0.45 : clearcoat === 2 ? 1.0 : 0.5
        item.mat.clearcoatRoughness = clearcoat === 1 ? 0.28 : 0.06
      }
    }
  }

  poseTraffic(t, lamps, shutter = false) {
    if (t.remote && t.tint !== this.partnerTint) {
      this.setPaint(t.tint)
      this.partnerTint = t.tint
    }
    const rear = t.rearWheel == null ? t.travel / (this.data.radius || 0.34) : t.rearWheel
    const front = t.frontWheel == null ? t.travel / (this.data.frontRadius || 0.34) : t.frontWheel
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
