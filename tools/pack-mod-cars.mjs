// Converts local D:\MODELS car archives into high-fidelity, wheel-split GLB
// assets for maxxencararena (LOD0 / LOD1) plus public/models/cars/catalog.json.
//
// Key improvements over the first pass:
//  - Transforms are baked into world space with proper winding flips for
//    negative-determinant nodes (mirrored parts) and intact vertex normals.
//  - Whole-model leveling from wheel contact plane so every car sits flat.
//  - Robust wheel hub detection via least-squares circle fitting of tire
//    geometry (material clusters or named wheel nodes), exact hub centering.
//  - Seam- and normal-preserving simplification using meshoptimizer WASM.
//  - Full-resolution PBR textures (up to 2K liveries/decals), proper alpha
//    preservation for transparent decals/glass, no destructive JPEG flattening.
//  - Semantic material metadata (extras.mxClass) consumed by src/glb-motor.js.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import * as THREE from 'three'
import { MeshoptSimplifier } from 'meshoptimizer'

const MODELS_DIR = 'D:/MODELS'
const OUT_DIR = 'd:/CARGAME/public/models/cars'
const TMP_DIR = 'C:/Users/xmany/.gemini/antigravity/brain/9ffb1410-b4f9-43bd-9e99-a64f68762cef/scratch/models_extract'
const ONLY = process.argv.find(a => a.startsWith('--only='))?.slice(7)?.split(',') || null

await MeshoptSimplifier.ready

const CAR_DEFS = [
  {
    id: 'porsche-911-gt1',
    name: 'Porsche 911 GT1',
    year: '1996',
    type: 'Twin-turbo Flat-6 · GT1 Homologation',
    power: 600, weight: 1000, speed: 310, grip: 1.18, edge: 1.0,
    zip: '1996-porsche-911-gt1.zip',
    glb: 'source/933_gt1.glb',
    targetWidth: 2.0,
    tireMats: ['tyre.001'],
    wheelGroupMats: ['tyre.001', 'rim.001', 'inner_rim.001', 'outer_rim.001', 'wheel_black.001', 'rotor.001'],
    lod0BodyTris: 110000, lod0WheelTris: 3800,
    lod1BodyTris: 16000, lod1WheelTris: 800,
    overrides: {
      'Carbody_paint.001': { cls: 'paint', livery: false },
      'black.001': { cls: 'carbon' },
      'carbon_fiber.001': { cls: 'carbon' },
      'unicolor_carbon_fiber2.001': { cls: 'carbon' },
      'blur_rim.001': { hidden: true },
      'blur_lip.001': { hidden: true },
      'tyre.001': { cls: 'tire' },
      'rim.001': { cls: 'rim' }, 'inner_rim.001': { cls: 'rim' }, 'outer_rim.001': { cls: 'rim' },
      'wheel_black.001': { cls: 'rim', matte: true }, 'rotor.001': { cls: 'disc' },
      'caliper.001': { cls: 'caliper' },
      'glass.001': { cls: 'glass' }, 'window.001': { cls: 'glass' },
      'PGT1CPITGLASS.001': { cls: 'glass' }, 'black_glass.001': { cls: 'glass' },
      'wccarbody.001': { cls: 'glass' }, 'WC_TEAM_WINDOWS_GL.001': { cls: 'glass' },
      'head_light.001': { cls: 'lampHead' }, 'Bulbs.001': { cls: 'lampHead' },
      'lightsssssss.001': { cls: 'lampHead' }, 'rearlamps.001': { cls: 'lampRear' },
      'indicators.001': { cls: 'lampAmber' }, 'frontindicator.001': { cls: 'lampAmber' },
      'intermitente_911GT1.001': { cls: 'lampAmber' },
      'badge_chrome.001': { cls: 'chrome' }, 'chrome.001': { cls: 'chrome' },
      'chrome2.001': { cls: 'chrome' }, 'mirror.001': { cls: 'chrome' },
      'emblem.001': { cls: 'chrome' }, 'badge.001': { cls: 'chrome' }, 'badge_2.001': { cls: 'chrome' },
      'badge3.001': { cls: 'trim' }, 'frame.001': { cls: 'trim' }, 'weatherstrip.001': { cls: 'trim' },
      'rubber_trim.001': { cls: 'trim' }, 'brakes.001': { cls: 'trim' }, 'misc.001': { cls: 'trim' },
    }
  },
  {
    id: 'alpine-a424',
    name: 'Alpine A424',
    year: '2024',
    type: 'Twin-Turbo Hybrid V6 · LMH Hypercar',
    power: 680, weight: 1030, speed: 340, grip: 1.24, edge: 1.0,
    zip: '2024-alpine-racing-a424.zip',
    glb: 'source/alpine_a424.glb',
    targetWidth: 2.02,
    tireMats: ['mat_63.001'],
    wheelGroupMats: ['mat_63.001', 'mat_33.001', 'mat_32.001', 'mat_13.001'],
    lod0BodyTris: 120000, lod0WheelTris: 5000,
    lod1BodyTris: 16000, lod1WheelTris: 900,
    overrides: {
      'Window': { cls: 'glass' },
      'Glowing_glass_red': { cls: 'lampRear' },
      'AR3DMat_PBR_Light_Cool_White': { cls: 'lampHead' },
      'AR3DMat_Procedural_Realistic_Mirror': { cls: 'chrome' },
      'mat_44.001': { cls: 'paint', livery: true },
      'mat_42.001': { cls: 'paintAccent' },
      'mat_29.001': { cls: 'paintAccent' },
      'mat_41.001': { cls: 'carbon' },
      'mat_61.001': { cls: 'carbon' },
      'mat_63.001': { cls: 'tire' },
      'mat_33.001': { cls: 'rim' }, 'mat_32.001': { cls: 'rim', matte: true }, 'mat_13.001': { cls: 'rim' },
      'mat_62.001': { cls: 'disc' },
      'mat_64.001': { cls: 'caliper' },
      'mat_49.001': { cls: 'interior' }, 'mat_50.001': { cls: 'interior' }, 'mat_45.001': { cls: 'interior' },
      'mat_48.001': { cls: 'interior' }, 'mat_53.001': { cls: 'interior' }, 'mat_46.001': { cls: 'interior' },
      'mat_51.001': { cls: 'interior' }, 'mat_56.001': { cls: 'interior' }, 'mat_28.001': { cls: 'interior' },
      'mat_24.001': { cls: 'interior' }, 'mat_25.001': { cls: 'interior' }, 'mat_26.001': { cls: 'interior' },
      'mat_27.001': { cls: 'interior' }, 'mat_54.001': { cls: 'interior' }, 'mat_55.001': { cls: 'interior' },
      'mat_52.001': { cls: 'interior' },
    }
  },
  {
    id: 'audi-r26',
    name: 'Audi R26 F1',
    year: '2026',
    type: '1.6L Turbo Hybrid V6 · Formula 1',
    power: 1000, weight: 798, speed: 360, grip: 1.34, edge: 0.96,
    zip: '2026-audi-r26.zip',
    glb: 'source/f1_2026_r26.glb',
    targetWidth: 1.92,
    tireMats: ['tread_medium.015'],
    wheelGroupMats: ['tread_medium.015', 'sidewall.015', 'sauber_wheel_hub.007', 'discs.015'],
    lod0BodyTris: 90000, lod0WheelTris: 3600,
    lod1BodyTris: 14000, lod1WheelTris: 800,
    overrides: {
      'rear_light_2.015': { cls: 'lampRear' },
      'glass.011': { cls: 'glass' },
      'sauber_carbon3.007': { cls: 'carbon' }, 'sauber_carbon1.007': { cls: 'carbon' },
      'sauber_number_27.005': { cls: 'decal' },
      'sauber_paint.007': { cls: 'paint', livery: true },
      'sauber_wheel_hub.007': { cls: 'rim' }, 'discs.015': { cls: 'disc' },
      'tread_medium.015': { cls: 'tire' }, 'sidewall.015': { cls: 'tire' },
      'sauber_decals.005': { cls: 'decal' },
      'chrome.012': { cls: 'chrome' }, 'chrome_ao.004': { cls: 'chrome' },
      'sauber_mirror_right.005': { cls: 'chrome' }, 'sauber_mirror_left.005': { cls: 'chrome' },
      'whitelight.003': { cls: 'lampHead' }, 'CLEARLED.003': { cls: 'lampHead' },
      'indicator_lights.007': { cls: 'lampAmber' }, 'indicator_lights.008': { cls: 'lampAmber' },
      'kers_red.003': { cls: 'emissive' }, 'kers_yellow.003': { cls: 'emissive' }, 'kers_green.003': { cls: 'emissive' },
      'sw_decals.007': { cls: 'decal' },
      'black_s.012': { cls: 'trim' },
    }
  },
  {
    id: 'redbull-rb22',
    name: 'Red Bull RB22 F1',
    year: '2026',
    type: '1.6L Turbo Hybrid V6 · Formula 1',
    power: 1000, weight: 798, speed: 362, grip: 1.36, edge: 0.96,
    zip: null,
    glb: '2026_redbull_rb22.glb',
    targetWidth: 1.92,
    tireMats: ['sidewall.007'],
    wheelGroupMats: ['sidewall.007', 'redbull_wheel_hub.007', 'discs.007'],
    lod0BodyTris: 90000, lod0WheelTris: 3600,
    lod1BodyTris: 14000, lod1WheelTris: 800,
    overrides: {
      'redbull_carbon3.007': { cls: 'carbon' }, 'redbull_carbon1.007': { cls: 'carbon' }, 'redbull_carbon2.007': { cls: 'carbon' },
      'redbull_mirror_right.005': { cls: 'chrome' },
      'redbull_paint.007': { cls: 'paint', livery: true },
      'redbull_number_3.005': { cls: 'decal' },
      'rear_light_2.007': { cls: 'lampRear' },
      'glass.005': { cls: 'glass' },
      'redbull_decals.005': { cls: 'decal' },
      'discs.007': { cls: 'disc' }, 'redbull_wheel_hub.007': { cls: 'rim' }, 'sidewall.007': { cls: 'tire' },
      'chrome.006': { cls: 'chrome' },
      'clearled.003': { cls: 'lampHead' },
      'kers_blue.003': { cls: 'emissive' },
      'sw_decals.004': { cls: 'decal' },
      'black_s.006': { cls: 'trim' },
    }
  },
  {
    id: 'mclaren-vision-gt',
    name: 'McLaren Ultimate Vision GT',
    year: '2026',
    type: 'Hybrid V8 Quad-Turbo · Concept Hypercar',
    power: 1150, weight: 1250, speed: 385, grip: 1.30, edge: 1.04,
    zip: 'mclaren-ultimate-vision-gt.zip',
    glb: 'source/mclaren_ultimate_vision_gt__updated__texture.glb',
    targetWidth: 2.06,
    tireMats: ['EXT_WHEEL'],
    wheelGroupMats: ['EXT_WHEEL', 'color_rims', 'rim_ao', 'white_center_rim'],
    lod0BodyTris: 85000, lod0WheelTris: 3800,
    lod1BodyTris: 14000, lod1WheelTris: 800,
    overrides: {
      'sm_56': { hidden: true }, 'sm_71': { hidden: true }, 'sm_72': { hidden: true },
      'win_int': { hidden: true }, 'wiper': { hidden: true },
      'EXT_WHEEL': { cls: 'tire' }, 'color_rims': { cls: 'rim' },
      'rim_ao': { cls: 'trim' }, 'white_center_rim': { cls: 'rim' },
      'EXT_BRAKEDISC': { cls: 'disc' },
      'INT_DISPLAY': { cls: 'interior' }, 'INT_DISPLAY_AT': { cls: 'interior' },
      'INT_DISPLAY_BLEND': { cls: 'interior' }, 'INT_DISPLAY_RPM': { cls: 'interior' },
      'Material_3': { cls: 'interior' }, 'black1': { cls: 'trim' },
      'body_1': { cls: 'paint', livery: false },
      'body_2': { cls: 'paintAccent' }, 'sm_152_T': { cls: 'paintAccent' }, 'metal_red': { cls: 'paintAccent' },
      'carbon_1': { cls: 'carbon' }, 'carbon_int': { cls: 'carbon' }, 'carbon_steer': { cls: 'carbon' },
      'glass': { cls: 'glass' }, 'sm_158': { cls: 'glass' },
      'headlights': { cls: 'lampHead' }, 'rear_lights': { cls: 'lampRear' }, 'sm_31_T': { cls: 'lampRear' },
      'material': { cls: 'decal' }, 'sm_110': { cls: 'decal' }, 'sm_115': { cls: 'decal' },
      'sm_16_T': { cls: 'emissive' }, 'sm_100': { cls: 'emissive' }, 'sm_43_T': { cls: 'emissive' },
      'metall1': { cls: 'chrome' }, 'plastic_gloss': { cls: 'trim' },
    }
  },
  {
    id: 'thunder-hypercar',
    name: 'Thunder Master Mk II',
    year: '2026',
    type: 'Quad-Turbo W16 · Custom Hypercar',
    power: 1450, weight: 1340, speed: 420, grip: 1.32, edge: 1.05,
    zip: null,
    glb: 'thunder_master_hypercar_mark_ii_by_alex.ka..glb',
    targetWidth: 2.24,
    tireMats: ['tire_tex2'],
    wheelGroupMats: ['tire_tex2', 'rim_black_tex1', 'rim_chrome_tex1', 'rim_bolts_tex1', 'brakdedisc_tex1'],
    lod0BodyTris: 43000, lod0WheelTris: 2600,
    lod1BodyTris: 12000, lod1WheelTris: 700,
    overrides: {
      'BODY_Thunder_Master_by_Alex_Ka': { cls: 'paint', livery: false },
      'TM_hood_emblem_tex1': { cls: 'chrome' },
      'black_chrome': { cls: 'chrome' }, 'chrome': { cls: 'chrome' },
      'engine_chrome_tex2': { cls: 'chrome' }, 'engine_alum_tex2': { cls: 'chrome' },
      'mirror_tex1': { cls: 'chrome' },
      'bolts_tex1': { cls: 'trim' },
      'brakdedisc_tex1': { cls: 'disc' },
      'brake2_reverse': { cls: 'lampRear' }, 'brakelights': { cls: 'lampRear' },
      'headlights_tex1': { cls: 'lampHead' }, 'side_reflector_tex1': { cls: 'lampAmber' },
      'grill2': { cls: 'decal' }, 'grill': { cls: 'trim' },
      'rim_black_tex1': { cls: 'rim', matte: true }, 'rim_bolts_tex1': { cls: 'rim' }, 'rim_chrome_tex1': { cls: 'rim' },
      'tire_tex2': { cls: 'tire' },
      'window_glass': { cls: 'glass' }, 'engine_glass_tex2': { cls: 'glass' },
      'black_aluminium': { cls: 'trim' }, 'black_mate': { cls: 'trim' }, 'black_plastic': { cls: 'trim' },
    }
  },
  {
    id: 'toyota-supra-mk4',
    name: 'Toyota Supra MK4 A80',
    year: '1998',
    type: 'Twin-Turbo 2JZ-GTE I6 · JDM Legend',
    power: 580, weight: 1420, speed: 305, grip: 1.12, edge: 1.01,
    zip: null,
    glb: 'toyota_supra_mk4_a80.glb',
    targetWidth: 2.02,
    tireMats: ['Wheel2A'],
    wheelNodeRegex: /(?:^|[_/])WHEEL_(FL|FR|RL|RR)(?:_|$)/i,
    caliperNodeRegex: /(?:^|[_/])CALIPER_/i,
    lod0BodyTris: 85000, lod0WheelTris: 2000,
    lod1BodyTris: 14000, lod1WheelTris: 650,
    overrides: {
      'Paint': { cls: 'paint', livery: false },
      'GlassMtl.002': { cls: 'glass' }, 'GlassMtl': { cls: 'glass' },
      'GlassRed.002': { cls: 'lampRear' }, 'GlassAmber.002': { cls: 'lampAmber' },
      'LightD': { cls: 'lampHead' },
      'Mirror': { cls: 'chrome' }, 'BadgeD': { cls: 'chrome' },
      'Carbon1.001': { cls: 'carbon' }, 'TexturedA.002': { cls: 'carbon' },
      'Carbon1M.002': { cls: 'carbon' }, 'Carbon2': { cls: 'carbon' }, 'Carbon2.002': { cls: 'carbon' },
      'Wheel2A': { cls: 'wheel' }, 'DISK1': { cls: 'disc' }, 'DISK2': { cls: 'disc' },
      'CaliperGloss.008': { cls: 'caliper' },
      'Base.002': { cls: 'trim', matte: true },
      'Coloured.002': { cls: 'trim' }, 'Coloured.003': { cls: 'trim' },
      'InteriorA': { cls: 'interior' }, 'InteriorA.001': { cls: 'interior' }, 'InteriorA.002': { cls: 'interior' },
      'InteriorColour1A': { cls: 'interior' },
      'EngineA.002': { cls: 'trim' },
      'License': { cls: 'decal' }, 'Material.001': { cls: 'trim' }, 'Material.002': { cls: 'trim' },
      'ManufacturerPlateD': { cls: 'trim' },
    }
  }
]

function ensureExtract(def) {
  const direct = path.join(MODELS_DIR, def.glb)
  if (fs.existsSync(direct)) return direct
  const extracted = path.join(TMP_DIR, def.id, def.glb)
  if (fs.existsSync(extracted)) return extracted
  const zipPath = path.join(MODELS_DIR, def.zip)
  const out = path.join(TMP_DIR, def.id)
  fs.mkdirSync(out, { recursive: true })
  execFileSync('powershell', ['-NoProfile', '-Command',
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replace(/'/g, "''")}','${out.replace(/'/g, "''")}')`
  ], { stdio: 'pipe' })
  return extracted
}

function parseGLB(buf) {
  const magic = buf.toString('ascii', 0, 4)
  if (magic !== 'glTF') throw new Error('Not a GLB file')
  const version = buf.readUInt32LE(4)
  if (version !== 2) throw new Error('Unsupported GLB version ' + version)
  let off = 12, json = null, bin = null
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32LE(off)
    const type = buf.readUInt32LE(off + 4)
    const data = buf.subarray(off + 8, off + 8 + len)
    if (type === 0x4E4F534A) json = JSON.parse(data.toString('utf8'))
    else if (type === 0x004E4942) bin = data
    off += 8 + len
  }
  if (!json || !bin) throw new Error('Missing JSON or BIN chunk')
  return { json, bin }
}

function nodeMatrix(n) {
  const m = new THREE.Matrix4()
  if (n.matrix) return m.fromArray(n.matrix)
  const t = new THREE.Vector3(...(n.translation || [0, 0, 0]))
  const q = new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1]))
  const s = new THREE.Vector3(...(n.scale || [1, 1, 1]))
  return m.compose(t, q, s)
}

const COMP_TYPES = {
  5120: ['readInt8', 1], 5121: ['readUInt8', 1], 5122: ['readInt16LE', 2],
  5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4]
}
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

function readAccessor(json, bin, idx) {
  const acc = json.accessors[idx]
  if (acc.bufferView === undefined) return new Float32Array(acc.count * TYPE_COUNTS[acc.type])
  const bv = json.bufferViews[acc.bufferView]
  const [fn, size] = COMP_TYPES[acc.componentType]
  const comps = TYPE_COUNTS[acc.type]
  const count = acc.count
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0)
  const stride = bv.byteStride || comps * size
  const out = new Float32Array(count * comps)
  const normalized = !!acc.normalized
  for (let i = 0; i < count; i++) {
    const row = base + i * stride
    for (let c = 0; c < comps; c++) {
      let v = bin[fn](row + c * size)
      if (normalized) {
        if (acc.componentType === 5120) v = Math.max(-1, v / 127)
        else if (acc.componentType === 5121) v = v / 255
        else if (acc.componentType === 5122) v = Math.max(-1, v / 32767)
        else if (acc.componentType === 5123) v = v / 65535
      }
      out[i * comps + c] = v
    }
  }
  return out
}

function imageSize(buf) {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504E47) {
    const ct = buf[25]
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), mime: 'image/png', hasAlpha: ct === 4 || ct === 6 }
  }
  if (buf.length >= 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let off = 2
    while (off + 9 < buf.length) {
      if (buf[off] !== 0xFF) { off++; continue }
      const marker = buf[off + 1]
      if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
        return { w: buf.readUInt16BE(off + 7), h: buf.readUInt16BE(off + 5), mime: 'image/jpeg', hasAlpha: false }
      }
      const len = buf.readUInt16BE(off + 2)
      off += 2 + len
    }
    return { w: 256, h: 256, mime: 'image/jpeg', hasAlpha: false }
  }
  return { w: 256, h: 256, mime: 'image/png', hasAlpha: false }
}

function compressImage(buf, origMime, maxDim, quality, needAlpha) {
  const info = imageSize(buf)
  const maxSide = Math.max(info.w, info.h)
  const hasAlpha = origMime === 'image/png' && info.hasAlpha
  const usePng = needAlpha && hasAlpha
  // Keep small originals untouched to avoid generation loss
  const keepLimit = maxDim >= 1024 ? 220 * 1024 : 90 * 1024
  if (maxSide <= maxDim && buf.length <= keepLimit && (usePng || !needAlpha || !hasAlpha)) {
    if (usePng && hasAlpha) return { data: buf, mime: 'image/png', w: info.w, h: info.h }
    if (!needAlpha) return { data: buf, mime: origMime, w: info.w, h: info.h }
  }
  const outMime = usePng ? 'image/png' : 'image/jpeg'
  const ext = outMime === 'image/jpeg' ? 'jpg' : 'png'
  const tmpIn = path.join(TMP_DIR, `in_${Math.random().toString(36).slice(2)}.${origMime === 'image/jpeg' ? 'jpg' : 'png'}`)
  const tmpOut = path.join(TMP_DIR, `out_${Math.random().toString(36).slice(2)}.${ext}`)
  try {
    fs.mkdirSync(TMP_DIR, { recursive: true })
    fs.writeFileSync(tmpIn, buf)
    const scaleExpr = `scale='if(gte(iw,ih),min(${maxDim},iw),-2)':'if(gte(ih,iw),min(${maxDim},ih),-2)'`
    const args = ['-y', '-loglevel', 'error', '-i', tmpIn, '-vf', scaleExpr]
    if (outMime === 'image/jpeg') args.push('-pix_fmt', 'yuvj420p', '-q:v', String(quality || 3))
    else args.push('-pix_fmt', 'rgba', '-compression_level', '9')
    args.push(tmpOut)
    execFileSync('ffmpeg', args, { stdio: 'pipe' })
    const res = fs.readFileSync(tmpOut)
    const outInfo = imageSize(res)
    if (res.length && res.length < buf.length) return { data: res, mime: outMime, w: outInfo.w, h: outInfo.h }
    // Even if not smaller, JPEG/PNG result is valid; use encoded unless original was already acceptable
    if (res.length && res.length <= buf.length * 1.25) return { data: res, mime: outMime, w: outInfo.w, h: outInfo.h }
  } catch {
    // fall through
  } finally {
    try { fs.unlinkSync(tmpIn) } catch {}
    try { fs.unlinkSync(tmpOut) } catch {}
  }
  return { data: buf, mime: origMime, w: info.w, h: info.h }
}

// ---------------------------------------------------------------------------
// Material classification
// ---------------------------------------------------------------------------
function classifyPrim(def, prim) {
  const name = prim.matName || ''
  const low = name.toLowerCase()
  const nodeFull = (prim.nodeChain || []).join('/')
  // Supra trunk light uses the generic LightD material but sits on node TrunkLight
  if (/trunklight/i.test(nodeFull) && /light/i.test(low)) return { cls: 'lampRear' }
  const ov = def.overrides?.[name]
  if (ov) {
    if (ov.hidden) return { hidden: true }
    return { cls: ov.cls || 'trim', livery: !!ov.livery, matte: !!ov.matte }
  }
  if (def.caliperNodeRegex?.test(nodeFull)) return { cls: 'caliper' }

  const mat = prim.matDef || {}
  const bc = mat.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1]
  const hasBaseTex = !!mat.pbrMetallicRoughness?.baseColorTexture
  if ((mat.alphaMode === 'BLEND' || mat.alphaMode === 'MASK') && bc[3] === 0 && !hasBaseTex) {
    return { hidden: true }
  }
  if (/head.?light|headlights|front.?light|light.?cool.?white|whitelight|clear.?led/i.test(low)) return { cls: 'lampHead' }
  if (/rear.?light|rearlamp|brakelight|brake2_reverse|glowing_glass_red|glassred|tail.?light/i.test(low)) return { cls: 'lampRear' }
  if (/glass.?amber|indicator/i.test(low)) return { cls: 'lampAmber' }
  if (/tyre|tire|tread|sidewall/i.test(low) || /ext_wheel/i.test(low)) return { cls: 'tire' }
  if (/caliper/i.test(low)) return { cls: 'caliper' }
  if (/disc|disk\d|rotor/i.test(low)) return { cls: 'disc' }
  if (/rim(?:_|$|\.)/i.test(low) && !/rim_ao/i.test(low) || /wheel_hub|wheel2a|wheel_black|color_rims|wheel_lod|blur_rim|blur_lip|alloy/i.test(low)) return { cls: 'rim' }
  if (/chrome|mirror|badge/i.test(low)) return { cls: 'chrome' }
  if (/glass|window|windshield|glazing/i.test(low)) return { cls: 'glass' }
  if (/decal|number|logo|emblem|plate|grill2/i.test(low)) return { cls: 'decal' }
  if (/carbon/i.test(low)) return { cls: 'carbon' }
  if (/paint/i.test(low)) return { cls: 'paint', livery: hasBaseTex }
  if (/interior/i.test(low) || /^PGT|^porsche_cupr|gt3_gearsbk|rpmbar|mottled|^cloth|steeringwheel|gp21_cinture|vehicle_revs|generic_lcd|driver_color/i.test(low)) return { cls: 'interior' }
  if (/kers_/i.test(low) || /(?:^|_)lcd|display/i.test(low)) return { cls: 'emissive' }
  return { cls: 'trim' }
}

function matKeyFor(prim, spec) {
  return `${prim.matIdx}|${spec.cls}|${spec.livery ? 1 : 0}|${spec.matte ? 1 : 0}`
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
function computeBox(prims) {
  const box = new THREE.Box3()
  const v = new THREE.Vector3()
  for (const p of prims) {
    for (let t = 0; t < p.idx.length; t++) {
      const vi = p.idx[t]
      box.expandByPoint(v.set(p.pos[vi * 3], p.pos[vi * 3 + 1], p.pos[vi * 3 + 2]))
    }
  }
  return box
}

function solve3(Ain, bin) {
  const A = Ain.map(r => r.slice()), b = bin.slice()
  for (let i = 0; i < 3; i++) {
    let piv = i
    for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[piv][i])) piv = k
    if (Math.abs(A[piv][i]) < 1e-10) return null
    ;[A[i], A[piv]] = [A[piv], A[i]]; [b[i], b[piv]] = [b[piv], b[i]]
    for (let k = i + 1; k < 3; k++) {
      const f = A[k][i] / A[i][i]
      for (let q = i; q < 3; q++) A[k][q] -= f * A[i][q]
      b[k] -= f * b[i]
    }
  }
  const x = [0, 0, 0]
  for (let i = 2; i >= 0; i--) {
    let s = b[i]
    for (let k = i + 1; k < 3; k++) s -= A[i][k] * x[k]
    x[i] = s / A[i][i]
  }
  return x
}

function fitCircleYZ(points) {
  // Algebraic least squares circle fit in YZ plane: (y-a)^2 + (z-c)^2 = r^2
  let A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0]
  for (const [y, z] of points) {
    const row = [2 * y, 2 * z, 1], rhs = y * y + z * z
    for (let i = 0; i < 3; i++) {
      B[i] += row[i] * rhs
      for (let k = 0; k < 3; k++) A[i][k] += row[i] * row[k]
    }
  }
  const sol = solve3(A, B)
  if (!sol) return null
  const [cy, cz, k] = sol
  const r2 = k + cy * cy + cz * cz
  if (!(r2 > 0)) return null
  return { y: cy, z: cz, r: Math.sqrt(r2) }
}

function percentile(sorted, p) {
  if (!sorted.length) return 0
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))
  return sorted[i]
}

function computeNormalsForRaw(pos, idx) {
  const norm = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz
    norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz
    norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz
  }
  for (let i = 0; i < norm.length; i += 3) {
    const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1
    norm[i] /= l; norm[i + 1] /= l; norm[i + 2] /= l
  }
  return norm
}

// Detect the 4 wheel hubs from tire geometry using indexed triangles.
function detectWheelHubs(def, prims, rawCenter, rawSize, rawFrontPlusZ) {
  const isTirePrim = p => {
    const cls = p.spec?.cls
    return def.tireMats?.includes(p.matName) || cls === 'tire'
  }
  const clusters = new Map()
  const addSample = (key, x, y, z) => {
    let c = clusters.get(key)
    if (!c) { c = { pts: [], minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9, tris: 0 }; clusters.set(key, c) }
    c.pts.push([x, y, z])
  }
  for (const p of prims) {
    if (!isTirePrim(p)) continue
    // Named wheel node fast-path
    const nm = def.wheelNodeRegex?.exec((p.nodeChain || []).join('/'))
    let forcedKey = null
    if (nm) forcedKey = nm[1].toUpperCase()
    const { pos, idx } = p
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2]
      const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3
      const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3
      const cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3
      if (cy > rawCenter.y + rawSize.y * 0.34) continue // wheels live in lower ~85% of car height
      const front = rawFrontPlusZ ? cz >= rawCenter.z : cz <= rawCenter.z
      const key = forcedKey || ((front ? 'F' : 'R') + (cx >= rawCenter.x ? 'P' : 'N'))
      const cl = clusters.get(key) || { pts: [], minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9, tris: 0 }
      if (!clusters.has(key)) clusters.set(key, cl)
      cl.tris++
      for (const vi of [a, b, c]) {
        const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2]
        cl.pts.push([x, y, z])
        if (x < cl.minX) cl.minX = x; if (x > cl.maxX) cl.maxX = x
        if (y < cl.minY) cl.minY = y; if (y > cl.maxY) cl.maxY = y
        if (z < cl.minZ) cl.minZ = z; if (z > cl.maxZ) cl.maxZ = z
      }
    }
  }
  const hubs = []
  for (const [key, cl] of clusters.entries()) {
    if (cl.tris < 4) continue
    // initial center from bbox
    let cy = (cl.minY + cl.maxY) / 2, cz = (cl.minZ + cl.maxZ) / 2
    let r0 = Math.max(cl.maxY - cl.minY, cl.maxZ - cl.minZ) * 0.5
    // sample at most 1200 unique-ish vertices for circle fit
    let pts = cl.pts
    if (pts.length > 1600) {
      const step = Math.floor(pts.length / 1200)
      const sub = []
      for (let i = 0; i < pts.length; i += step) sub.push(pts[i])
      pts = sub
    }
    // outlier rejection around initial bbox center
    const filtered = pts.filter(([, y, z]) => Math.hypot(y - cy, z - cz) <= r0 * 1.25)
    const fit = fitCircleYZ(filtered.length > 8 ? filtered.map(([, y, z]) => [y, z]) : pts.map(([, y, z]) => [y, z]))
    if (fit) { cy = fit.y; cz = fit.z }
    // collect radial distances from fit center on full cl.pts (subsampled)
    const dists = cl.pts.map(([, y, z]) => Math.hypot(y - cy, z - cz)).sort((a, b) => a - b)
    const rOuter = percentile(dists, 0.985)
    // robust x bounds
    const xs = cl.pts.map(([x]) => x).sort((a, b) => a - b)
    const x0 = percentile(xs, 0.01), x1 = percentile(xs, 0.99)
    hubs.push({
      key, cx: (x0 + x1) * 0.5, cy, cz, radius: rOuter, halfWidth: (x1 - x0) * 0.5, tris: cl.tris,
      minY: cy - rOuter, maxY: cy + rOuter
    })
  }
  // fallback if fewer than 4 hubs detected: naive quadrants
  if (hubs.length !== 4) {
    console.warn(`  WARN: detected ${hubs.length} tire clusters, number keys: ${[...clusters.keys()].join(',')}; using spatial fallback`)
    const fz = rawFrontPlusZ ? 1 : -1
    const rx = Math.max(0.3, rawSize.x * 0.4)
    const rz = Math.max(0.3, rawSize.z * 0.3)
    const rr = Math.max(0.25, rawSize.y * 0.27)
    return [
      { key: 'F_N', cx: rawCenter.x - rx, cy: rawBoxMin(rawCenter, rawSize) + rr, cz: rawCenter.z + fz * rz, radius: rr, halfWidth: rx * 0.25, fallback: true },
      { key: 'F_P', cx: rawCenter.x + rx, cy: rawBoxMin(rawCenter, rawSize) + rr, cz: rawCenter.z + fz * rz, radius: rr, halfWidth: rx * 0.25, fallback: true },
      { key: 'R_N', cx: rawCenter.x - rx, cy: rawBoxMin(rawCenter, rawSize) + rr, cz: rawCenter.z - fz * rz, radius: rr, halfWidth: rx * 0.25, fallback: true },
      { key: 'R_P', cx: rawCenter.x + rx, cy: rawBoxMin(rawCenter, rawSize) + rr, cz: rawCenter.z - fz * rz, radius: rr, halfWidth: rx * 0.25, fallback: true },
    ]
  }
  return hubs
}
function rawBoxMin(center, size) { return center.y - size.y * 0.5 }

// ---------------------------------------------------------------------------
// Mesh simplification (seam + normal + UV preserving)
// ---------------------------------------------------------------------------
function compactMesh(pos, norm, uv, uv1, idx) {
  const n = pos.length / 3
  const map = new Int32Array(n).fill(-1)
  const outIdx = new Uint32Array(idx.length)
  let next = 0
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i]
    let nv = map[v]
    if (nv === -1) { nv = next++; map[v] = nv }
    outIdx[i] = nv
  }
  const outPos = new Float32Array(next * 3)
  const outNorm = new Float32Array(next * 3)
  const outUv = new Float32Array(next * 2)
  const outUv1 = new Float32Array(next * 2)
  for (let v = 0; v < n; v++) {
    const nv = map[v]
    if (nv === -1) continue
    outPos[nv * 3] = pos[v * 3]; outPos[nv * 3 + 1] = pos[v * 3 + 1]; outPos[nv * 3 + 2] = pos[v * 3 + 2]
    outNorm[nv * 3] = norm[v * 3]; outNorm[nv * 3 + 1] = norm[v * 3 + 1]; outNorm[nv * 3 + 2] = norm[v * 3 + 2]
    outUv[nv * 2] = uv[v * 2]; outUv[nv * 2 + 1] = uv[v * 2 + 1]
    if (uv1) { outUv1[nv * 2] = uv1[v * 2]; outUv1[nv * 2 + 1] = uv1[v * 2 + 1] }
  }
  return { pos: outPos, norm: outNorm, uv: outUv, uv1: outUv1, idx: outIdx }
}

function weldByPosUv(pos, norm, uv, uv1, idx) {
  const n = pos.length / 3
  const map = new Map()
  const remap = new Int32Array(n)
  const outPos = [], outUv = [], outUv1 = [], outNorm = [], counts = []
  const inv = 1e4
  for (let i = 0; i < n; i++) {
    const key = Math.round(pos[i * 3] * inv) + ',' + Math.round(pos[i * 3 + 1] * inv) + ',' + Math.round(pos[i * 3 + 2] * inv) +
      '|' + Math.round(uv[i * 2] * inv) + ',' + Math.round(uv[i * 2 + 1] * inv)
    let id = map.get(key)
    if (id === undefined) {
      id = outPos.length / 3
      map.set(key, id)
      outPos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
      outUv.push(uv[i * 2], uv[i * 2 + 1])
      outUv1.push(uv1 ? uv1[i * 2] : 0, uv1 ? uv1[i * 2 + 1] : 0)
      outNorm.push(0, 0, 0)
      counts.push(0)
    }
    remap[i] = id
    outNorm[id * 3] += norm[i * 3]
    outNorm[id * 3 + 1] += norm[i * 3 + 1]
    outNorm[id * 3 + 2] += norm[i * 3 + 2]
    counts[id]++
  }
  for (let id = 0; id < counts.length; id++) {
    const l = Math.hypot(outNorm[id * 3], outNorm[id * 3 + 1], outNorm[id * 3 + 2]) || 1
    outNorm[id * 3] /= l; outNorm[id * 3 + 1] /= l; outNorm[id * 3 + 2] /= l
  }
  const wIdx = new Uint32Array(idx.length)
  let wc = 0
  for (let t = 0; t < idx.length; t += 3) {
    const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]]
    if (a === b || b === c || a === c) continue
    wIdx[wc++] = a; wIdx[wc++] = b; wIdx[wc++] = c
  }
  return {
    pos: new Float32Array(outPos), norm: new Float32Array(outNorm),
    uv: new Float32Array(outUv), uv1: new Float32Array(outUv1),
    idx: wIdx.subarray(0, wc)
  }
}

function simplifyBucket(bucket, targetTris, maxError) {
  const rawTris = bucket.idx.length / 3
  if (targetTris >= rawTris * 0.98 || rawTris <= 96) return { ...bucket, rawTris, err: 0, welded: false }
  const { pos, norm, uv, uv1 } = bucket
  const idx = bucket.idx
  const n = pos.length / 3
  // Attributes: unit normals + UV centered & scaled so their magnitude is comparable
  let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9
  for (let i = 0; i < n; i++) {
    const u = uv[i * 2], v = uv[i * 2 + 1]
    if (u < minU) minU = u; if (u > maxU) maxU = u
    if (v < minV) minV = v; if (v > maxV) maxV = v
  }
  const su = 2 / Math.max(1e-3, maxU - minU), sv = 2 / Math.max(1e-3, maxV - minV)
  const cu = (minU + maxU) * 0.5, cv = (minV + maxV) * 0.5
  const attrs = new Float32Array(n * 5)
  for (let i = 0; i < n; i++) {
    attrs[i * 5] = norm[i * 3]
    attrs[i * 5 + 1] = norm[i * 3 + 1]
    attrs[i * 5 + 2] = norm[i * 3 + 2]
    attrs[i * 5 + 3] = (uv[i * 2] - cu) * su
    attrs[i * 5 + 4] = (uv[i * 2 + 1] - cv) * sv
  }
  const runSimplify = (p, no, u, u1, ix, vAttrSource) => {
    const nn = p.length / 3
    let at = vAttrSource
    if (!at) {
      let miU = 1e9, maU = -1e9, miV = 1e9, maV = -1e9
      for (let i = 0; i < nn; i++) {
        const uu = u[i * 2], vv = u[i * 2 + 1]
        if (uu < miU) miU = uu; if (uu > maU) maU = uu
        if (vv < miV) miV = vv; if (vv > maV) maV = vv
      }
      const sU = 2 / Math.max(1e-3, maU - miU), sV = 2 / Math.max(1e-3, maV - miV)
      const cU = (miU + maU) * 0.5, cV = (miV + maV) * 0.5
      at = new Float32Array(nn * 5)
      for (let i = 0; i < nn; i++) {
        at[i * 5] = no[i * 3]; at[i * 5 + 1] = no[i * 3 + 1]; at[i * 5 + 2] = no[i * 3 + 2]
        at[i * 5 + 3] = (u[i * 2] - cU) * sU; at[i * 5 + 4] = (u[i * 2 + 1] - cV) * sV
      }
    }
    const tgtIdx = Math.max(3, Math.round(targetTris * 3))
    const [newIdx, err] = MeshoptSimplifier.simplifyWithAttributes(
      ix, p, 3, at, 5, [1.4, 1.4, 1.4, 0.85, 0.85], null, Math.min(tgtIdx, ix.length), maxError, []
    )
    if (!newIdx || newIdx.length < 3) return null
    return { compacted: compactMesh(p, no, u, u1, newIdx), err }
  }
  const runSimplifyUv = (p, u, u1, ix) => {
    const nn = p.length / 3
    let miU = 1e9, maU = -1e9, miV = 1e9, maV = -1e9
    for (let i = 0; i < nn; i++) {
      const uu = u[i * 2], vv = u[i * 2 + 1]
      if (uu < miU) miU = uu; if (uu > maU) maU = uu
      if (vv < miV) miV = vv; if (vv > maV) maV = vv
    }
    const sU = 2 / Math.max(1e-3, maU - miU), sV = 2 / Math.max(1e-3, maV - miV)
    const cU = (miU + maU) * 0.5, cV = (miV + maV) * 0.5
    const at = new Float32Array(nn * 2)
    for (let i = 0; i < nn; i++) {
      at[i * 2] = (u[i * 2] - cU) * sU
      at[i * 2 + 1] = (u[i * 2 + 1] - cV) * sV
    }
    const tgtIdx = Math.max(3, Math.round(targetTris * 3))
    const [newIdx, err] = MeshoptSimplifier.simplifyWithAttributes(
      ix, p, 3, at, 2, [0.4, 0.4], null, Math.min(tgtIdx, ix.length), maxError, []
    )
    if (!newIdx || newIdx.length < 3) return null
    const compacted = compactMesh(p, new Float32Array(nn * 3), u, u1, newIdx)
    // Recompute clean smooth normals for welded/simplified interior & wheel parts
    const newN = compacted.pos.length / 3
    const norm = new Float32Array(newN * 3)
    for (let t = 0; t < compacted.idx.length; t += 3) {
      const a = compacted.idx[t] * 3, b = compacted.idx[t + 1] * 3, c = compacted.idx[t + 2] * 3
      const ux = compacted.pos[b] - compacted.pos[a], uy = compacted.pos[b + 1] - compacted.pos[a + 1], uz = compacted.pos[b + 2] - compacted.pos[a + 2]
      const vx = compacted.pos[c] - compacted.pos[a], vy = compacted.pos[c + 1] - compacted.pos[a + 1], vz = compacted.pos[c + 2] - compacted.pos[a + 2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz
      norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz
      norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz
    }
    for (let i = 0; i < norm.length; i += 3) {
      const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1
      norm[i] /= l; norm[i + 1] /= l; norm[i + 2] /= l
    }
    compacted.norm = norm
    return { compacted, err }
  }
  let res = null
  try {
    res = runSimplify(pos, norm, uv, uv1, idx, attrs)
  } catch (e) {
    console.warn('    simplify failed:', e.message)
  }
  if (!res) return { ...bucket, rawTris, err: 0, welded: false }
  let chosen = { ...bucket, ...res.compacted, rawTris, err: res.err || 0, welded: false }
  const directTris = chosen.idx.length / 3
  // If the mesh is split by hard normals/seams so simplifier got stuck, weld
  // by position+UV (preserves texture seams) and retry with averaged normals.
  if (directTris > targetTris * 1.22 && rawTris > 400) {
    try {
      const w = weldByPosUv(pos, norm, uv, uv1, idx)
      const wTris = w.idx.length / 3
      if (wTris > targetTris && (w.pos.length / 3 < n * 0.94 || wTris < rawTris * 0.98)) {
        const wres = runSimplifyUv(w.pos, w.uv, w.uv1, w.idx)
        if (process.env.DEBUG_SIMPLIFY && rawTris > 3000) console.log(`    [weld] raw=${rawTris} tgt=${Math.round(targetTris)} direct=${Math.round(directTris)} wVerts=${w.pos.length / 3}/${n} wTris=${wTris} -> ${wres ? Math.round(wres.compacted.idx.length / 3) : 'null'} err=${wres?.err?.toFixed(4)}`)
        if (wres && wres.compacted.idx.length / 3 < directTris * 0.94) {
          chosen = { ...w, ...wres.compacted, rawTris, err: wres.err || 0, welded: true }
        }
      }
    } catch (e) {
      if (process.env.DEBUG_SIMPLIFY) console.log('    [weld] error', e.message)
      // keep direct result
    }
  }
  return chosen
}

// ---------------------------------------------------------------------------
// GLB writer
// ---------------------------------------------------------------------------
function packGLB(bodyPrims, wheelPrims, hubsFinal, outMats, textures, images, wheelOrder, opts = {}) {
  const includeUV1 = !!opts.includeUV1
  const chunks = []
  let byteLength = 0
  const bufferViews = [], accessors = []
  function addBufferView(data, target) {
    while (byteLength % 4 !== 0) { chunks.push(Buffer.alloc(4 - (byteLength % 4))); byteLength += 4 - (byteLength % 4) }
    const offset = byteLength
    chunks.push(data)
    byteLength += data.length
    const bv = { buffer: 0, byteOffset: offset, byteLength: data.length }
    if (target) bv.target = target
    bufferViews.push(bv)
    return bufferViews.length - 1
  }
  function packPrims(list) {
    const out = []
    for (const p of list) {
      if (!p.idx.length) continue
      const posBuf = Buffer.from(p.pos.buffer, p.pos.byteOffset, p.pos.byteLength)
      const normBuf = Buffer.from(p.norm.buffer, p.norm.byteOffset, p.norm.byteLength)
      const uvBuf = Buffer.from(p.uv.buffer, p.uv.byteOffset, p.uv.byteLength)
      const posView = addBufferView(posBuf, 34962)
      const normView = addBufferView(normBuf, 34962)
      const uvView = addBufferView(uvBuf, 34962)
      let uv1View = -1
      if (includeUV1) {
        const uv1Data = p.uv1 || new Float32Array((p.pos.length / 3) * 2)
        uv1View = addBufferView(Buffer.from(uv1Data.buffer, uv1Data.byteOffset, uv1Data.byteLength), 34962)
      }
      let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9
      for (let i = 0; i < p.pos.length; i += 3) {
        const x = p.pos[i], y = p.pos[i + 1], z = p.pos[i + 2]
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      const posAcc = accessors.push({ bufferView: posView, componentType: 5126, count: p.pos.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] }) - 1
      const normAcc = accessors.push({ bufferView: normView, componentType: 5126, count: p.norm.length / 3, type: 'VEC3' }) - 1
      const uvAcc = accessors.push({ bufferView: uvView, componentType: 5126, count: p.uv.length / 2, type: 'VEC2' }) - 1
      const uv1Acc = includeUV1 ? accessors.push({ bufferView: uv1View, componentType: 5126, count: p.pos.length / 3, type: 'VEC2' }) - 1 : -1
      const nVerts = p.pos.length / 3
      const use32 = nVerts > 65535
      const idxArr = use32 ? p.idx : Uint16Array.from(p.idx)
      const idxBuf = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength)
      const idxView = addBufferView(idxBuf, 34963)
      const idxAcc = accessors.push({ bufferView: idxView, componentType: use32 ? 5125 : 5123, count: idxArr.length, type: 'SCALAR' }) - 1
      const attributes = { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc }
      if (includeUV1) attributes.TEXCOORD_1 = uv1Acc
      out.push({
        attributes,
        indices: idxAcc,
        material: p.material,
        mode: 4
      })
    }
    return out
  }
  const meshes = []
  const nodes = [{ name: 'Body', mesh: 0 }]
  meshes.push({ name: 'BodyMesh', primitives: packPrims(bodyPrims) })
  for (const k of wheelOrder) {
    const wPrims = packPrims(wheelPrims[k] || [])
    if (!wPrims.length) continue
    const wNodeIdx = nodes.length
    const h = hubsFinal[k]
    nodes.push({ name: 'Wheel_' + k, mesh: meshes.length, translation: [h.x, h.y, h.z] })
    meshes.push({ name: 'WheelMesh_' + k, primitives: wPrims })
    nodes[0].children ??= []
    nodes[0].children.push(wNodeIdx)
  }
  const outImagesFinal = []
  for (const img of images) {
    const view = addBufferView(img.data, undefined)
    outImagesFinal.push({ bufferView: view, mimeType: img.mime, name: img.name })
  }
  while (byteLength % 4 !== 0) { chunks.push(Buffer.alloc(4 - (byteLength % 4))); byteLength += 4 - (byteLength % 4) }
  const binBuf = Buffer.concat(chunks, byteLength)
  const gltf = {
    asset: { version: '2.0', generator: 'maxxencararena-pack-mod-cars-v2' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes,
    materials: outMats,
    textures,
    images: outImagesFinal,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors, bufferViews, buffers: [{ byteLength: binBuf.length }]
  }
  if (opts.extensionsUsed?.length) gltf.extensionsUsed = opts.extensionsUsed
  const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8')
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4
  const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)])
  const totalLen = 12 + 8 + jsonPadded.length + 8 + binBuf.length
  const header = Buffer.alloc(12)
  header.write('glTF', 0, 'ascii'); header.writeUInt32LE(2, 4); header.writeUInt32LE(totalLen, 8)
  const jHead = Buffer.alloc(8); jHead.writeUInt32LE(jsonPadded.length, 0); jHead.writeUInt32LE(0x4E4F534A, 4)
  const bHead = Buffer.alloc(8); bHead.writeUInt32LE(binBuf.length, 0); bHead.writeUInt32LE(0x004E4942, 4)
  return Buffer.concat([header, jHead, jsonPadded, bHead, binBuf])
}

// ---------------------------------------------------------------------------
// Main conversion
// ---------------------------------------------------------------------------
async function convertCar(def) {
  const glbPath = ensureExtract(def)
  const raw = fs.readFileSync(glbPath)
  const { json, bin } = parseGLB(raw)
  console.log(`\n=== Converting ${def.name} (${def.id}) from ${(raw.length / 1048576).toFixed(1)} MB ===`)

  const srcMats = json.materials || []
  const matUsesUV1 = srcMats.some(m => [
    m.pbrMetallicRoughness?.baseColorTexture, m.pbrMetallicRoughness?.metallicRoughnessTexture,
    m.normalTexture, m.occlusionTexture, m.emissiveTexture
  ].some(t => t && t.texCoord === 1))
  const matUsesTexTransform = srcMats.some(m => [
    m.pbrMetallicRoughness?.baseColorTexture, m.pbrMetallicRoughness?.metallicRoughnessTexture,
    m.normalTexture, m.occlusionTexture, m.emissiveTexture
  ].some(t => t?.extensions?.KHR_texture_transform))
  const packOpts = {
    includeUV1: matUsesUV1,
    extensionsUsed: matUsesTexTransform ? ['KHR_texture_transform'] : []
  }
  // 1. Gather primitives with baked world transforms
  const rawPrims = []
  const normalMat = new THREE.Matrix3()
  let flippedPrims = 0
  function visit(idx, parent, chain) {
    const node = json.nodes[idx]
    const world = parent.clone().multiply(nodeMatrix(node))
    const nextChain = [...chain, node.name || ('#' + idx)]
    if (node.mesh !== undefined) {
      for (const pr of json.meshes[node.mesh].primitives || []) {
        if (pr.attributes?.POSITION === undefined) continue
        const posArr = readAccessor(json, bin, pr.attributes.POSITION)
        let normArr = pr.attributes.NORMAL !== undefined ? readAccessor(json, bin, pr.attributes.NORMAL) : null
        const uvArr = pr.attributes.TEXCOORD_0 !== undefined ? readAccessor(json, bin, pr.attributes.TEXCOORD_0) : null
        const uv1Arr = pr.attributes.TEXCOORD_1 !== undefined ? readAccessor(json, bin, pr.attributes.TEXCOORD_1) : null
        const idxArr = pr.indices !== undefined ? readAccessor(json, bin, pr.indices) : Array.from({ length: posArr.length / 3 }, (_, i) => i)
        const count = posArr.length / 3
        const det = world.determinant()
        normalMat.getNormalMatrix(world)
        const v = new THREE.Vector3(), n = new THREE.Vector3()
        const pos = new Float32Array(count * 3)
        const norm = new Float32Array(count * 3)
        const uv = new Float32Array(count * 2)
        const uv1 = new Float32Array(count * 2)
        for (let i = 0; i < count; i++) {
          v.set(posArr[i * 3], posArr[i * 3 + 1], posArr[i * 3 + 2]).applyMatrix4(world)
          pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z
          if (normArr) {
            n.set(normArr[i * 3], normArr[i * 3 + 1], normArr[i * 3 + 2]).applyMatrix3(normalMat)
            const l = n.length() || 1
            norm[i * 3] = n.x / l; norm[i * 3 + 1] = n.y / l; norm[i * 3 + 2] = n.z / l
          }
          if (uvArr) { uv[i * 2] = uvArr[i * 2]; uv[i * 2 + 1] = uvArr[i * 2 + 1] }
          if (uv1Arr) { uv1[i * 2] = uv1Arr[i * 2]; uv1[i * 2 + 1] = uv1Arr[i * 2 + 1] }
        }
        let ids = Uint32Array.from(idxArr, x => Math.round(x))
        if (det < 0) {
          // baked negative-determinant transform flips winding -> restore CCW
          for (let t = 0; t < ids.length; t += 3) { const tmp = ids[t + 1]; ids[t + 1] = ids[t + 2]; ids[t + 2] = tmp }
          flippedPrims++
        }
        if (!normArr) {
          const gen = computeNormalsForRaw(pos, ids)
          norm.set(gen)
        }
        // normalize normals after compute
        for (let i = 0; i < norm.length; i += 3) {
          const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1
          norm[i] /= l; norm[i + 1] /= l; norm[i + 2] /= l
        }
        const matIdx = pr.material ?? 0
        const matDef = json.materials?.[matIdx] || { name: 'default' }
        const matName = matDef.name || ('mat_' + matIdx)
        const prim = {
          pos, norm, uv, uv1, idx: ids, matIdx, matName, matDef,
          nodeName: node.name || '', nodeChain: nextChain, det
        }
        prim.spec = classifyPrim(def, prim)
        rawPrims.push(prim)
      }
    }
    for (const c of node.children || []) visit(c, world, nextChain)
  }
  const sceneRoots = (json.scenes?.[json.scene ?? 0]?.nodes) || [0]
  for (const r of sceneRoots) visit(r, new THREE.Matrix4(), [])

  const rawBox = computeBox(rawPrims)
  const rawSize = new THREE.Vector3(); rawBox.getSize(rawSize)
  const rawCenter = new THREE.Vector3(); rawBox.getCenter(rawCenter)
  console.log(`  raw bounds: W=${rawSize.x.toFixed(2)} H=${rawSize.y.toFixed(2)} L=${rawSize.z.toFixed(2)} | negative-det flipped prims=${flippedPrims}`)

  // 2. Detect raw orientation from lamps (front is +Z in all source models)
  let lampHeadZ = 0, headN = 0, lampRearZ = 0, rearN = 0
  for (const p of rawPrims) {
    if (p.spec?.cls !== 'lampHead' && p.spec?.cls !== 'lampRear') continue
    for (let i = 0; i < p.idx.length; i++) {
      const vi = p.idx[i]
      if (p.spec.cls === 'lampHead') { lampHeadZ += p.pos[vi * 3 + 2]; headN++ }
      else { lampRearZ += p.pos[vi * 3 + 2]; rearN++ }
    }
  }
  let rawFrontPlusZ = true
  if (headN > 20 && rearN > 20) {
    rawFrontPlusZ = lampHeadZ / headN >= lampRearZ / rearN
    console.log(`  lamps: headZ=${(lampHeadZ / headN).toFixed(2)} rearZ=${(lampRearZ / rearN).toFixed(2)} -> raw front ${rawFrontPlusZ ? '+Z' : '-Z'}`)
  } else {
    console.log(`  lamps insufficient (headN=${headN}, rearN=${rearN}) -> default raw front +Z`)
  }

  // 3. Wheel hub detection on untouched raw world geometry
  let rawHubs = detectWheelHubs(def, rawPrims, rawCenter, rawSize, rawFrontPlusZ)
  for (const h of rawHubs) {
    console.log(`  raw hub ${h.key}: c=(${h.cx.toFixed(2)},${h.cy.toFixed(2)},${h.cz.toFixed(2)}) r=${h.radius.toFixed(3)} w=${(h.halfWidth * 2).toFixed(2)} tris=${h.tris}`)
  }

  // 4. Level the car using wheel contact plane + align axle line to Z and front to -Z
  const contactPts = rawHubs.map(h => [h.cx, h.cy - h.radius, h.cz])
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0]
  for (const [x, y, z] of contactPts) {
    const row = [1, x, z]
    for (let i = 0; i < 3; i++) { B[i] += row[i] * y; for (let k = 0; k < 3; k++) A[i][k] += row[i] * row[k] }
  }
  const plane = solve3(A, B)
  const qLevel = new THREE.Quaternion()
  let tiltDeg = 0
  if (plane) {
    const [a, bx, bz] = plane
    const n = new THREE.Vector3(-bx, 1, -bz).normalize()
    tiltDeg = Math.acos(Math.max(-1, Math.min(1, n.y))) * 180 / Math.PI
    if (tiltDeg > 0.02 && tiltDeg < 12) {
      qLevel.setFromUnitVectors(n, new THREE.Vector3(0, 1, 0))
    }
  }
  console.log(`  wheel plane tilt: ${tiltDeg.toFixed(2)} deg`)
  const Rlevel = new THREE.Matrix4().makeRotationFromQuaternion(qLevel)
  const leveledHubs = rawHubs.map(h => {
    const v = new THREE.Vector3(h.cx, h.cy, h.cz).applyMatrix4(Rlevel)
    return { ...h, lx: v.x, ly: v.y, lz: v.z }
  })
  const frontHubs = leveledHubs.filter(h => rawFrontPlusZ ? h.key.startsWith('F') : h.key.startsWith('R'))
  const rearHubs = leveledHubs.filter(h => rawFrontPlusZ ? h.key.startsWith('R') : h.key.startsWith('F'))
  const midFront = new THREE.Vector3().add(new THREE.Vector3(frontHubs[0].lx, 0, frontHubs[0].lz)).add(new THREE.Vector3(frontHubs[1].lx, 0, frontHubs[1].lz)).multiplyScalar(0.5)
  const midRear = new THREE.Vector3().add(new THREE.Vector3(rearHubs[0].lx, 0, rearHubs[0].lz)).add(new THREE.Vector3(rearHubs[1].lx, 0, rearHubs[1].lz)).multiplyScalar(0.5)
  const L = midFront.clone().sub(midRear)
  const yaw = Math.PI - Math.atan2(L.x, L.z)
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
  const Rtotal = new THREE.Matrix4().makeRotationFromQuaternion(qYaw).multiply(Rlevel)

  // Apply rotation to all primitives (positions + normals)
  for (const p of rawPrims) {
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (let i = 0; i < p.pos.length; i += 3) {
      v.set(p.pos[i], p.pos[i + 1], p.pos[i + 2]).applyMatrix4(Rtotal)
      p.pos[i] = v.x; p.pos[i + 1] = v.y; p.pos[i + 2] = v.z
      n.set(p.norm[i], p.norm[i + 1], p.norm[i + 2]).applyMatrix4(Rtotal)
      const l = n.length() || 1
      p.norm[i] = n.x / l; p.norm[i + 1] = n.y / l; p.norm[i + 2] = n.z / l
    }
  }
  const rotHubs = rawHubs.map(h => {
    const v = new THREE.Vector3(h.cx, h.cy, h.cz).applyMatrix4(Rtotal)
    return { ...h, x: v.x, y: v.y, z: v.z }
  })
  const alignedBox = computeBox(rawPrims)
  const alignedSize = new THREE.Vector3(); alignedBox.getSize(alignedSize)
  const alignedCenter = new THREE.Vector3(); alignedBox.getCenter(alignedCenter)
  // Ground Y from wheel contacts (after leveling); fallback to bbox min
  let groundY = Math.min(...rotHubs.map(h => h.y - h.radius))
  if (!Number.isFinite(groundY)) groundY = alignedBox.min.y
  // Scale
  const scale = def.targetWidth ? def.targetWidth / Math.max(0.1, alignedSize.x) : (def.targetLength || 4.6) / Math.max(0.1, alignedSize.z)
  const shift = new THREE.Vector3(-alignedCenter.x, -groundY, -alignedCenter.z)
  const Mfinal = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(shift.x, shift.y, shift.z))
  // Transform all prims into final normalized space
  for (const p of rawPrims) {
    for (let i = 0; i < p.pos.length; i += 3) {
      p.pos[i] = (p.pos[i] + shift.x) * scale
      p.pos[i + 1] = (p.pos[i + 1] + shift.y) * scale
      p.pos[i + 2] = (p.pos[i + 2] + shift.z) * scale
    }
    // normals unaffected by uniform scale + translation
  }
  const finalBox = computeBox(rawPrims)
  const finalSize = new THREE.Vector3(); finalBox.getSize(finalSize)
  console.log(`  aligned W=${(alignedSize.x * scale).toFixed(2)} H=${(alignedSize.y * scale).toFixed(2)} L=${(alignedSize.z * scale).toFixed(2)} scale=${scale.toFixed(3)} ground=${groundY.toFixed(3)} minY=${finalBox.min.y.toFixed(3)}`)

  // 5. Final wheel hubs & labels
  const hubsByKey = {}
  for (const h of rotHubs) {
    const fx = (h.x + shift.x) * scale
    const fy = (h.y + shift.y) * scale
    const fz = (h.z + shift.z) * scale
    const label = (fz < 0 ? 'F' : 'R') + (fx < 0 ? 'L' : 'R')
    const entry = {
      key: label, x: fx, y: fy, z: fz,
      radius: +(h.radius * scale).toFixed(3),
      halfWidth: Math.max(0.11, h.halfWidth * scale)
    }
    hubsByKey[label] = entry
  }
  // Ensure all 4 exist & refine: radius should equal ground-contact distance (cy when ground=0)
  const wheelOrder = ['FL', 'FR', 'RL', 'RR']
  for (const k of wheelOrder) {
    if (!hubsByKey[k]) throw new Error('Missing wheel hub ' + k)
  }
  // Use fitted radius, capped by center height (tire touches ground)
  for (const k of wheelOrder) {
    const h = hubsByKey[k]
    h.radius = +Math.min(h.radius, Math.max(0.2, h.y)).toFixed(3)
  }
  console.log('  final hubs:', wheelOrder.map(k => {
    const h = hubsByKey[k]; return `${k}(${h.x.toFixed(2)},${h.y.toFixed(2)},${h.z.toFixed(2)} r=${h.radius.toFixed(3)} w=${(h.halfWidth * 2).toFixed(2)})`
  }).join(' '))

  // 6. Material palette (shared across LODs)
  const matSpecs = new Map() // key -> { origMatIdx, matDef, spec, outIdx, name }
  const outMatDefsSource = []
  for (const p of rawPrims) {
    if (p.spec.hidden) continue
    const key = matKeyFor(p, p.spec)
    if (!matSpecs.has(key)) {
      const spec = { ...p.spec }
      const rawMat = p.matDef
      const cloned = JSON.parse(JSON.stringify(rawMat || { name: p.matName }))
      const origIdx = p.matIdx
      const name = p.matName + (spec.cls === 'trim' ? '' : `__${spec.cls}`)
      cloned.name = name
      // Strip unsupported material-level extensions (handled semantically by glb-motor)
      delete cloned.extensions
      cloned.extras = { ...(cloned.extras || {}), mxClass: spec.cls, mxLivery: !!spec.livery, mxMatte: !!spec.matte }
      if (!cloned.pbrMetallicRoughness) cloned.pbrMetallicRoughness = {}
      const pbr = cloned.pbrMetallicRoughness
      if (!pbr.baseColorFactor) pbr.baseColorFactor = [1, 1, 1, 1]
      if (spec.cls === 'decal') {
        cloned.alphaMode = 'BLEND'
        cloned.doubleSided = true
      } else if (spec.cls === 'glass') {
        cloned.alphaMode = 'BLEND'
        cloned.doubleSided = true
        if (!pbr.baseColorFactor[3] || pbr.baseColorFactor[3] < 0.15) pbr.baseColorFactor[3] = 0.42
      } else if (spec.cls === 'lampRear') {
        cloned.emissiveFactor = [1.0, 0.05, 0.02]
        if (cloned.alphaMode === 'BLEND') cloned.doubleSided = true
      } else if (spec.cls === 'lampHead') {
        cloned.emissiveFactor = [1.0, 0.94, 0.84]
      } else if (spec.cls === 'lampAmber') {
        cloned.emissiveFactor = [1.0, 0.42, 0.02]
      } else if (spec.cls === 'emissive') {
        if (!cloned.emissiveFactor || cloned.emissiveFactor.every(v => v < 1e-4)) {
          cloned.emissiveFactor = rawMat?.extensions?.KHR_materials_emissive_strength ? [1, 1, 1] : [1, 0.45, 0.1]
        }
      }
      matSpecs.set(key, { key, origMatIdx: origIdx, matDef: cloned, spec, name })
      outMatDefsSource.push(matSpecs.get(key))
    }
  }
  // Build outMats per LOD (remapped textures)
  function buildLOD(lodName, cfg) {
    const lod = lodName
    // Determine texture usage across all output materials
    const texUses = new Map() // origTexIdx -> { roles:Set, maxDim, q, needAlpha, srcImageIdx }
    function noteTex(origTexIdx, role, maxDim, q, needAlpha) {
      if (origTexIdx === undefined || origTexIdx === null) return
      const t = json.textures?.[origTexIdx]
      if (!t || t.source === undefined) return
      let u = texUses.get(origTexIdx)
      if (!u) { u = { roles: new Set(), maxDim: 0, q: 9, needAlpha: false, srcImageIdx: t.source }; texUses.set(origTexIdx, u) }
      u.roles.add(role)
      u.maxDim = Math.max(u.maxDim, maxDim)
      u.q = Math.min(u.q, q)
      if (needAlpha) u.needAlpha = true
    }
    const hi = lod === 'l0'
    for (const m of outMatDefsSource) {
      const src = json.materials?.[m.origMatIdx] || {}
      const cls = m.spec.cls
      const pbr = src.pbrMetallicRoughness || {}
      if (pbr.baseColorTexture) {
        if (cls === 'paint' || cls === 'paintAccent') noteTex(pbr.baseColorTexture.index, 'paint', hi ? 2048 : 1024, hi ? 3 : 5, false)
        else if (cls === 'decal') {
          const isSw = /sw_decals|steering/i.test(m.name)
          noteTex(pbr.baseColorTexture.index, 'decal', hi ? (isSw ? 1024 : 2048) : (isSw ? 256 : 1024), hi ? (isSw ? 4 : 2) : 4, true)
        }
        else if (cls === 'tire') noteTex(pbr.baseColorTexture.index, 'tire', hi ? 1024 : 512, hi ? 4 : 6, false)
        else if (cls === 'lampHead' || cls === 'lampRear' || cls === 'glass') noteTex(pbr.baseColorTexture.index, 'small', hi ? 512 : 256, hi ? 5 : 7, cls === 'glass')
        else noteTex(pbr.baseColorTexture.index, 'other', hi ? 1024 : 512, hi ? 5 : 7, false)
      }
      if (src.normalTexture) noteTex(src.normalTexture.index, 'normal', hi ? 1024 : 512, hi ? 4 : 6, false)
      if (pbr.metallicRoughnessTexture) noteTex(pbr.metallicRoughnessTexture.index, 'mr', hi ? 512 : 256, hi ? 6 : 8, false)
      if (src.occlusionTexture) noteTex(src.occlusionTexture.index, 'ao', hi ? 512 : 256, hi ? 6 : 8, false)
      if (src.emissiveTexture) noteTex(src.emissiveTexture.index, 'emissive', hi ? 1024 : 512, hi ? 4 : 6, false)
    }
    const outImages = [], outTextures = [], texRemap = new Map(), imgRemap = new Map()
    let totalImgBytes = 0
    for (const [origTexIdx, use] of texUses.entries()) {
      let newImgIdx = imgRemap.get(use.srcImageIdx)
      if (newImgIdx === undefined) {
        const im = json.images?.[use.srcImageIdx]
        if (!im || im.bufferView === undefined) continue
        const bv = json.bufferViews[im.bufferView]
        const rawImg = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)
        const origMime = im.mimeType || 'image/png'
        const comp = compressImage(rawImg, origMime, use.maxDim, use.q, use.needAlpha)
        newImgIdx = outImages.length
        outImages.push({ data: comp.data, mime: comp.mime, name: im.name || ('img_' + newImgIdx) })
        imgRemap.set(use.srcImageIdx, newImgIdx)
        totalImgBytes += comp.data.length
      } else {
        // If another texture referenced same image with stronger alpha need, not expected in practice
      }
      const newTexIdx = outTextures.length
      outTextures.push({ source: newImgIdx, sampler: 0 })
      texRemap.set(origTexIdx, newTexIdx)
    }
    // Build outMats array with remapped textures
    const outMats = [], matOutIdx = new Map(), classByOutIdx = {}
    for (const m of outMatDefsSource) {
      const src = json.materials?.[m.origMatIdx] || {}
      const mat = JSON.parse(JSON.stringify(m.matDef))
      const remapSlot = (container, key, srcObj) => {
        if (!srcObj) return
        if (srcObj.index === undefined) { delete container[key]; return }
        const ni = texRemap.get(srcObj.index)
        if (ni === undefined) { delete container[key]; return }
        container[key] = { ...srcObj, index: ni }
      }
      remapSlot(mat.pbrMetallicRoughness, 'baseColorTexture', src.pbrMetallicRoughness?.baseColorTexture)
      remapSlot(mat.pbrMetallicRoughness, 'metallicRoughnessTexture', src.pbrMetallicRoughness?.metallicRoughnessTexture)
      remapSlot(mat, 'normalTexture', src.normalTexture)
      remapSlot(mat, 'occlusionTexture', src.occlusionTexture)
      remapSlot(mat, 'emissiveTexture', src.emissiveTexture)
      const outIdx = outMats.length
      matOutIdx.set(m.key, outIdx)
      classByOutIdx[outIdx] = m.spec.cls
      outMats.push(mat)
    }

    // 7. Split triangles into body / wheel buckets
    const bodyBuckets = new Map()
    const wheelBuckets = { FL: new Map(), FR: new Map(), RL: new Map(), RR: new Map() }
    let rawBodyTris = 0, rawWheelTris = 0
    const pushTriGroups = (prim, primId, groupTriangles, isWheel, hubPos) => {
      const bucketMap = isWheel ? wheelBuckets[isWheel] : bodyBuckets
      const matIdx = matOutIdx.get(matKeyFor(prim, prim.spec))
      const bkey = `${matIdx}#${primId}`
      let bucket = bucketMap.get(bkey)
      if (!bucket) { bucket = { matIdx, pos: [], norm: [], uv: [], uv1: [], idx: [] }; bucketMap.set(bkey, bucket) }
      const localMap = new Map()
      const { pos, norm, uv, uv1 } = prim
      for (const vi of groupTriangles) {
        let nv = localMap.get(vi)
        if (nv === undefined) {
          nv = bucket.pos.length / 3
          localMap.set(vi, nv)
          const px = pos[vi * 3] - (hubPos ? hubPos.x : 0)
          const py = pos[vi * 3 + 1] - (hubPos ? hubPos.y : 0)
          const pz = pos[vi * 3 + 2] - (hubPos ? hubPos.z : 0)
          bucket.pos.push(px, py, pz)
          bucket.norm.push(norm[vi * 3], norm[vi * 3 + 1], norm[vi * 3 + 2])
          bucket.uv.push(uv[vi * 2], uv[vi * 2 + 1])
          bucket.uv1.push(uv1 ? uv1[vi * 2] : 0, uv1 ? uv1[vi * 2 + 1] : 0)
        }
        bucket.idx.push(nv)
      }
    }

    for (let pi = 0; pi < rawPrims.length; pi++) {
      const p = rawPrims[pi]
      if (p.spec.hidden) continue
      const { pos, idx } = p
      const isWheelGroupMat = def.wheelGroupMats?.includes(p.matName)
      const forcedKey = (() => {
        if (!def.wheelNodeRegex) return null
        if (def.caliperNodeRegex?.test((p.nodeChain || []).join('/'))) return null
        const m = def.wheelNodeRegex.exec((p.nodeChain || []).join('/'))
        return m ? m[1].toUpperCase() : null
      })()
      const triCount = idx.length / 3
      if (forcedKey && wheelBuckets[forcedKey]) {
        const group = []
        for (let t = 0; t < triCount; t++) { group.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]) }
        // verify label via centroid (should already match after rotation)
        rawWheelTris += triCount
        pushTriGroups(p, pi, group, forcedKey, hubsByKey[forcedKey])
        continue
      }
      const bodyGroups = []
      const wheelGroups = { FL: [], FR: [], RL: [], RR: [] }
      let anyWheel = false
      for (let t = 0; t < triCount; t++) {
        const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2]
        let target = null
        if (isWheelGroupMat) {
          const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3
          const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3
          const cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3
          let best = null, bestScore = 1e9
          for (const k of wheelOrder) {
            const h = hubsByKey[k]
            const rad = Math.hypot(cy - h.y, cz - h.z)
            const dx = Math.abs(cx - h.x)
            if (rad <= h.radius * 1.13 && dx <= h.halfWidth + 0.045) {
              const score = rad / h.radius + dx / (h.halfWidth + 0.045)
              if (score < bestScore) { bestScore = score; best = k }
            }
          }
          target = best
        }
        if (target) { wheelGroups[target].push(a, b, c); anyWheel = true; rawWheelTris++ }
        else { bodyGroups.push(a, b, c); rawBodyTris++ }
      }
      if (bodyGroups.length) pushTriGroups(p, pi, bodyGroups, null, null)
      if (anyWheel) {
        for (const k of wheelOrder) if (wheelGroups[k].length) pushTriGroups(p, pi, wheelGroups[k], k, hubsByKey[k])
      }
    }
    console.log(`  [${lod}] raw split tris: body=${Math.round(rawBodyTris)} wheels=${Math.round(rawWheelTris)} (${wheelOrder.map(k => Math.round([...wheelBuckets[k].values()].reduce((s, b) => s + b.idx.length / 3, 0))).join('/')})`)

    // 8. Simplify & pack primitives
    function processGroup(bucketMap, targetTris, maxErr, isL0) {
      let rawTotal = 0, interiorRaw = 0, decalRaw = 0
      for (const b of bucketMap.values()) {
        const rawT = b.idx.length / 3
        rawTotal += rawT
        const cls = classByOutIdx[b.matIdx]
        if (cls === 'interior') interiorRaw += rawT
        else if (cls === 'decal') decalRaw += rawT
      }
      const intRatio = isL0 ? 0.22 : 0.06
      const intTarget = Math.min(interiorRaw, Math.round(interiorRaw * intRatio))
      const decalTarget = isL0 ? decalRaw : Math.round(decalRaw * 0.55)
      const extRaw = Math.max(0, rawTotal - interiorRaw - decalRaw)
      const extTarget = Math.max(64, targetTris - intTarget - decalTarget)
      const extRatio = extRaw > extTarget && extRaw > 0 ? extTarget / extRaw : 1
      const prims = []
      let outTris = 0, maxUsedErr = 0
      for (const b of bucketMap.values()) {
        const matIdx = b.matIdx
        let pos = new Float32Array(b.pos), norm = new Float32Array(b.norm), uv = new Float32Array(b.uv), uv1 = new Float32Array(b.uv1), idx = new Uint32Array(b.idx)
        const rawT = idx.length / 3
        const cls = classByOutIdx[matIdx]
        let tgt = rawT
        let eLim = maxErr
        if (cls === 'interior') {
          tgt = Math.max(32, Math.round(rawT * intRatio))
          eLim = maxErr * (isL0 ? 4 : 1)
        } else if (cls === 'decal') {
          if (isL0) { tgt = rawT }
          else { tgt = Math.max(16, Math.round(rawT * 0.55)); eLim = maxErr * 0.6 }
        } else if (extRatio < 1 && rawT > 96) {
          tgt = Math.max(12, Math.round(rawT * extRatio))
        }
        if (tgt < rawT * 0.98 && rawT > 96) {
          const res = simplifyBucket({ pos, norm, uv, uv1, idx }, tgt, eLim)
          pos = res.pos; norm = res.norm; uv = res.uv; uv1 = res.uv1; idx = res.idx
          maxUsedErr = Math.max(maxUsedErr, res.err || 0)
        }
        if (!idx.length) continue
        outTris += idx.length / 3
        prims.push({ pos, norm, uv, uv1, idx, material: matIdx })
      }
      return { prims, outTris, maxUsedErr }
    }
    const isL0 = lod === 'l0'
    const bodyRes = processGroup(bodyBuckets, cfg.bodyTris, cfg.bodyErr, isL0)
    const wheelPrims = {}
    let wheelTrisTotal = 0, wheelErr = 0
    for (const k of wheelOrder) {
      const wRes = processGroup(wheelBuckets[k], cfg.wheelTris, cfg.wheelErr, isL0)
      wheelPrims[k] = wRes.prims
      wheelTrisTotal += wRes.outTris
      wheelErr = Math.max(wheelErr, wRes.maxUsedErr)
    }
    const glb = packGLB(bodyRes.prims, wheelPrims, hubsByKey, outMats, outTextures, outImages, wheelOrder, packOpts)
    console.log(`  [${lod}] packed: body=${Math.round(bodyRes.outTris)} tris wheels=${Math.round(wheelTrisTotal)} tris | mats=${outMats.length} imgs=${outImages.length} (${(totalImgBytes / 1024).toFixed(0)} KB) | err body=${bodyRes.maxUsedErr.toFixed(5)} wheel=${wheelErr.toFixed(5)} | file=${(glb.length / 1024).toFixed(0)} KB`)
    return { glb, bodyTris: bodyRes.outTris, wheelTris: wheelTrisTotal }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const l0 = buildLOD('l0', { bodyTris: def.lod0BodyTris, wheelTris: def.lod0WheelTris, bodyErr: 0.01, wheelErr: 0.012 })
  const l1 = buildLOD('l1', { bodyTris: def.lod1BodyTris, wheelTris: def.lod1WheelTris, bodyErr: 0.25, wheelErr: 0.16 })
  const l0Path = path.join(OUT_DIR, `${def.id}-l0.glb`)
  const l1Path = path.join(OUT_DIR, `${def.id}-l1.glb`)
  fs.writeFileSync(l0Path, l0.glb)
  fs.writeFileSync(l1Path, l1.glb)
  console.log(`  wrote ${path.basename(l0Path)}: ${(l0.glb.length / 1024).toFixed(0)} KB | ${path.basename(l1Path)}: ${(l1.glb.length / 1024).toFixed(0)} KB`)

  const fw = hubsByKey
  const avg = (a, b) => (a + b) * 0.5
  const finalWheels = {}
  for (const k of wheelOrder) {
    finalWheels[k] = {
      x: +fw[k].x.toFixed(3), y: +fw[k].y.toFixed(3), z: +fw[k].z.toFixed(3),
      radius: +fw[k].radius.toFixed(3)
    }
  }
  // Symmetrize reports slightly for physics sanity
  const frontZ = avg(fw.FL.z, fw.FR.z), rearZ = avg(fw.RL.z, fw.RR.z)
  const frontTrack = avg(Math.abs(fw.FL.x), Math.abs(fw.FR.x)) * 2
  const rearTrack = avg(Math.abs(fw.RL.x), Math.abs(fw.RR.x)) * 2
  console.log(`  catalog: L=${+(finalSize.z).toFixed(3)} W=${+(finalSize.x).toFixed(3)} H=${+(finalSize.y).toFixed(3)} wheelbase=${+(frontZ - rearZ).toFixed(3)} track=${+frontTrack.toFixed(3)}/${+rearTrack.toFixed(3)}`)
  return {
    id: def.id,
    name: def.name,
    year: def.year,
    type: def.type,
    power: def.power,
    weight: def.weight,
    speed: def.speed,
    grip: def.grip,
    edge: def.edge,
    width: +finalSize.x.toFixed(3),
    height: +finalSize.y.toFixed(3),
    length: +finalSize.z.toFixed(3),
    wheelbase: +(fw.FL.z - fw.RL.z).toFixed(3),
    track: +frontTrack.toFixed(3),
    wheels: finalWheels,
    lod0: `./models/cars/${def.id}-l0.glb`,
    lod1: `./models/cars/${def.id}-l1.glb`,
    bytes: { l0: l0.glb.length, l1: l1.glb.length },
    triangles: { l0: { body: l0.bodyTris, wheels: l0.wheelTris }, l1: { body: l1.bodyTris, wheels: l1.wheelTris } }
  }
}

const catalog = []
for (const def of CAR_DEFS) {
  if (ONLY && !ONLY.includes(def.id)) continue
  try {
    const entry = await convertCar(def)
    catalog.push(entry)
  } catch (err) {
    console.error(`FAILED ${def.id}:`, err)
    if (ONLY) throw err
  }
}
// If filtering, merge into existing catalog rather than clobbering
const catalogPath = path.join(OUT_DIR, 'catalog.json')
if (ONLY && fs.existsSync(catalogPath)) {
  const prev = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
  const merged = CAR_DEFS.map(d => catalog.find(c => c.id === d.id) || prev.find(c => c.id === d.id)).filter(Boolean)
  fs.writeFileSync(catalogPath, JSON.stringify(merged, null, 2))
  console.log(`\nDone (partial). Packed ${catalog.length} cars; catalog merged.`)
} else {
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2))
  console.log(`\nDone. Packed ${catalog.length}/${CAR_DEFS.length} cars.`)
}
