// Converts local D:\MODELS car archives into optimized, wheel-split GLB
// assets for the browser game (LOD0 / LOD1) plus public/models/cars/catalog.json.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import * as THREE from 'three'

const MODELS_DIR = 'D:/MODELS'
const OUT_DIR = 'd:/CARGAME/public/models/cars'
const TMP_DIR = 'C:/Users/xmany/.gemini/antigravity/brain/9ffb1410-b4f9-43bd-9e99-a64f68762cef/scratch/models_extract'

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
    paintHint: ['carbody_paint', 'paint', 'body', 'carbody']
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
    paintHint: ['car_paint', 'paint', 'body', 'blue', 'livery', 'mat_']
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
    paintHint: ['sauber_paint', 'paint', 'body']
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
    paintHint: ['redbull_paint', 'paint', 'body']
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
    paintHint: ['body_1', 'body_2', 'paint', 'body']
  },
  {
    id: 'thunder-hypercar',
    name: 'Thunder Master Mk II',
    year: '2026',
    type: 'Quad-Turbo W16 · Custom Hypercar',
    power: 1450, weight: 1340, speed: 420, grip: 1.32, edge: 1.05,
    zip: null,
    glb: 'thunder_master_hypercar_mark_ii_by_alex.ka..glb',
    targetWidth: 2.06,
    paintHint: ['body_thunder', 'paint', 'body']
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
    paintHint: ['paint', 'body', 'base.002']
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
  let off = 12
  let json = null, bin = null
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
  5120: ['readInt8', 1, 127],
  5121: ['readUInt8', 1, 255],
  5122: ['readInt16LE', 2, 32767],
  5123: ['readUInt16LE', 2, 65535],
  5125: ['readUInt32LE', 4, 1],
  5126: ['readFloatLE', 4, 1]
}
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

function readAccessor(json, bin, idx) {
  const acc = json.accessors[idx]
  const bv = json.bufferViews[acc.bufferView]
  const [fn, size, normDiv] = COMP_TYPES[acc.componentType]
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

const WHEEL_RE = /wheel|tire|tyre|tread|sidewall|rim|brake|caliper|disc|hub/i
const NON_WHEEL_RE = /steering.?wheel/i

function isWheelMat(name) {
  const s = (name || '').toLowerCase()
  if (NON_WHEEL_RE.test(s)) return false
  return WHEEL_RE.test(s)
}

function imageSize(buf) {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504E47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), mime: 'image/png' }
  }
  if (buf.length >= 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let off = 2
    while (off + 9 < buf.length) {
      if (buf[off] !== 0xFF) { off++; continue }
      const marker = buf[off + 1]
      if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
        return { w: buf.readUInt16BE(off + 7), h: buf.readUInt16BE(off + 5), mime: 'image/jpeg' }
      }
      const len = buf.readUInt16BE(off + 2)
      off += 2 + len
    }
    return { w: 256, h: 256, mime: 'image/jpeg' }
  }
  return { w: 256, h: 256, mime: 'image/png' }
}

function pngHasAlpha(buf) {
  if (buf.length < 26 || buf.readUInt32BE(0) !== 0x89504E47) return false
  const ct = buf[25] // PNG IHDR color type: 4=GA, 6=RGBA
  return ct === 4 || ct === 6
}

function compressImage(buf, origMime, maxDim, quality, keepPng) {
  const info = imageSize(buf)
  const maxSide = Math.max(info.w, info.h)
  const hasAlpha = origMime === 'image/png' && pngHasAlpha(buf)
  const wantPng = keepPng && hasAlpha
  if (maxSide <= maxDim && buf.length <= (maxDim <= 192 ? 18000 : 45000) && (wantPng || origMime === 'image/jpeg' || !hasAlpha)) {
    return { data: buf, mime: origMime }
  }
  const outMime = wantPng ? 'image/png' : 'image/jpeg'
  const ext = outMime === 'image/jpeg' ? 'jpg' : 'png'
  const tmpIn = path.join(TMP_DIR, `in_${Math.random().toString(36).slice(2)}.${origMime === 'image/jpeg' ? 'jpg' : 'png'}`)
  const tmpOut = path.join(TMP_DIR, `out_${Math.random().toString(36).slice(2)}.${ext}`)
  try {
    fs.mkdirSync(TMP_DIR, { recursive: true })
    fs.writeFileSync(tmpIn, buf)
    const vf = `scale='if(gt(iw,ih),min(${maxDim},iw),-2)':'if(gt(ih,iw),min(${maxDim},ih),-2)'`
    const args = ['-y', '-loglevel', 'error', '-i', tmpIn, '-vf', vf]
    if (outMime === 'image/jpeg') args.push('-q:v', String(quality || 6))
    else args.push('-compression_level', '9')
    args.push(tmpOut)
    execFileSync('ffmpeg', args, { stdio: 'pipe' })
    const res = fs.readFileSync(tmpOut)
    if (res.length && res.length < buf.length) return { data: res, mime: outMime }
  } catch {
    // fall through to original
  } finally {
    try { fs.unlinkSync(tmpIn) } catch {}
    try { fs.unlinkSync(tmpOut) } catch {}
  }
  return { data: buf, mime: origMime }
}

function decimatePrimitive(pos, uv, idx, cell, keepYBounds) {
  if (cell <= 0 || pos.length === 0) return { pos, uv, idx }
  const n = pos.length / 3
  const map = new Map()
  const remap = new Int32Array(n)
  const outPos = [], outUv = []
  const inv = 1 / cell
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    const u = uv ? uv[i * 2] : 0, v = uv ? uv[i * 2 + 1] : 0
    const qx = Math.round(x * inv), qy = Math.round(y * inv), qz = Math.round(z * inv)
    const key = qx + ',' + qy + ',' + qz
    let id = map.get(key)
    if (id === undefined) {
      id = outPos.length / 3
      map.set(key, id)
      outPos.push(x, y, z)
      outUv.push(u, v)
    }
    remap[i] = id
  }
  const outIdx = []
  const seen = new Set()
  const triCount = Math.floor(idx.length / 3)
  for (let t = 0; t < triCount; t++) {
    const a = remap[idx[t * 3]], b = remap[idx[t * 3 + 1]], c = remap[idx[t * 3 + 2]]
    if (a === b || b === c || a === c) continue
    // avoid degenerates
    const ax = outPos[a * 3], ay = outPos[a * 3 + 1], az = outPos[a * 3 + 2]
    const bx = outPos[b * 3], by = outPos[b * 3 + 1], bz = outPos[b * 3 + 2]
    const cx = outPos[c * 3], cy = outPos[c * 3 + 1], cz = outPos[c * 3 + 2]
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const vx = cx - ax, vy = cy - ay, vz = cz - az
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    if (nx * nx + ny * ny + nz * nz < cell * cell * 1e-6) continue
    const k = a < b ? (b < c ? a + '_' + b + '_' + c : (a < c ? a + '_' + c + '_' + b : c + '_' + a + '_' + b))
      : (a < c ? b + '_' + a + '_' + c : (b < c ? b + '_' + c + '_' + a : c + '_' + b + '_' + a))
    if (seen.has(k)) continue
    seen.add(k)
    outIdx.push(a, b, c)
  }
  return {
    pos: new Float32Array(outPos),
    uv: new Float32Array(outUv),
    idx: new Uint32Array(outIdx)
  }
}

function computeNormals(pos, idx) {
  const norm = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const ia = idx[t] * 3, ib = idx[t + 1] * 3, ic = idx[t + 2] * 3
    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2]
    const bx = pos[ib], by = pos[ib + 1], bz = pos[ib + 2]
    const cx = pos[ic], cy = pos[ic + 1], cz = pos[ic + 2]
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const vx = cx - ax, vy = cy - ay, vz = cz - az
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    norm[ia] += nx; norm[ia + 1] += ny; norm[ia + 2] += nz
    norm[ib] += nx; norm[ib + 1] += ny; norm[ib + 2] += nz
    norm[ic] += nx; norm[ic + 1] += ny; norm[ic + 2] += nz
  }
  for (let i = 0; i < norm.length; i += 3) {
    const x = norm[i], y = norm[i + 1], z = norm[i + 2]
    const l = Math.hypot(x, y, z) || 1
    norm[i] = x / l; norm[i + 1] = y / l; norm[i + 2] = z / l
  }
  return norm
}

function buildGLB(primitives, materials, images, textures) {
  // Pack buffers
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
  const outPrims = []
  for (const p of primitives) {
    if (!p.idx.length) continue
    const posBuf = Buffer.from(p.pos.buffer, p.pos.byteOffset, p.pos.byteLength)
    const normBuf = Buffer.from(p.norm.buffer, p.norm.byteOffset, p.norm.byteLength)
    const uvBuf = Buffer.from(p.uv.buffer, p.uv.byteOffset, p.uv.byteLength)
    const posView = addBufferView(posBuf, 34962)
    const normView = addBufferView(normBuf, 34962)
    const uvView = addBufferView(uvBuf, 34962)
    // Compute bounds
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
    const nVerts = p.pos.length / 3
    const use32 = nVerts > 65535
    const idxArr = use32 ? p.idx : Uint16Array.from(p.idx)
    const idxBuf = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength)
    const idxView = addBufferView(idxBuf, 34963)
    const idxAcc = accessors.push({ bufferView: idxView, componentType: use32 ? 5125 : 5123, count: idxArr.length, type: 'SCALAR' }) - 1
    const prim = {
      attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc },
      indices: idxAcc,
      material: p.material
    }
    outPrims.push(prim)
  }
  // Pack images & textures
  const outImages = [], outTextures = []
  for (const img of images) {
    const view = addBufferView(img.data, undefined)
    outImages.push({ bufferView: view, mimeType: img.mime, name: img.name })
    outTextures.push({ source: outImages.length - 1, sampler: 0 })
  }
  while (byteLength % 4 !== 0) { chunks.push(Buffer.alloc(4 - (byteLength % 4))); byteLength += 4 - (byteLength % 4) }
  const binBuf = Buffer.concat(chunks, byteLength)
  const gltf = {
    asset: { version: '2.0', generator: 'maxxencararena-pack-mod-cars' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Car', mesh: 0 }],
    meshes: [{ name: 'CarMesh', primitives: outPrims }],
    materials,
    textures: outTextures,
    images: outImages,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }]
  }
  const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8')
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4
  const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)])
  const totalLen = 12 + 8 + jsonPadded.length + 8 + binBuf.length
  const header = Buffer.alloc(12)
  header.write('glTF', 0, 'ascii')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(totalLen, 8)
  const jHead = Buffer.alloc(8)
  jHead.writeUInt32LE(jsonPadded.length, 0)
  jHead.writeUInt32LE(0x4E4F534A, 4)
  const bHead = Buffer.alloc(8)
  bHead.writeUInt32LE(binBuf.length, 0)
  bHead.writeUInt32LE(0x004E4942, 4)
  return Buffer.concat([header, jHead, jsonPadded, bHead, binBuf])
}

async function convertCar(def) {
  const glbPath = ensureExtract(def)
  const raw = fs.readFileSync(glbPath)
  const { json, bin } = parseGLB(raw)
  console.log(`\n=== Converting ${def.name} (${def.id}) from ${(raw.length / 1048576).toFixed(1)} MB ===`)

  // Gather primitives from scene graph
  const rawPrims = []
  const baseBox = new THREE.Box3()
  const normalMat = new THREE.Matrix3()
  function visit(idx, parentMatrix) {
    const node = json.nodes[idx]
    const world = parentMatrix.clone().multiply(nodeMatrix(node))
    if (node.mesh !== undefined) {
      for (const pr of json.meshes[node.mesh].primitives || []) {
        if (pr.attributes?.POSITION === undefined) continue
        const posArr = readAccessor(json, bin, pr.attributes.POSITION)
        let normArr = pr.attributes.NORMAL !== undefined ? readAccessor(json, bin, pr.attributes.NORMAL) : null
        const uvArr = pr.attributes.TEXCOORD_0 !== undefined ? readAccessor(json, bin, pr.attributes.TEXCOORD_0) : null
        const idxArr = pr.indices !== undefined ? readAccessor(json, bin, pr.indices) : Array.from({ length: posArr.length / 3 }, (_, i) => i)
        const matIdx = pr.material ?? 0
        const matName = json.materials?.[matIdx]?.name || ('mat_' + matIdx)
        const count = posArr.length / 3
        normalMat.getNormalMatrix(world)
        const v = new THREE.Vector3(), n = new THREE.Vector3()
        const worldPos = new Float32Array(count * 3)
        const worldNorm = normArr ? new Float32Array(count * 3) : null
        // Approximate transform to determine bounds & scale
        for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 2000))) {
          v.set(posArr[i * 3], posArr[i * 3 + 1], posArr[i * 3 + 2]).applyMatrix4(world)
          baseBox.expandByPoint(v)
        }
        rawPrims.push({ posArr, normArr, uvArr, idxArr, world, normalMat: normalMat.clone(), matIdx, matName })
      }
    }
    for (const c of node.children || []) visit(c, world)
  }
  const sceneRoots = (json.scenes?.[json.scene ?? 0]?.nodes) || [0]
  for (const r of sceneRoots) visit(r, new THREE.Matrix4())

  // Quick pass to compute exact bounds & orientation from all prims
  for (const p of rawPrims) {
    const count = p.posArr.length / 3
    const v = new THREE.Vector3()
    const step = Math.max(1, Math.floor(count / 3000))
    for (let i = 0; i < count; i += step) {
      v.set(p.posArr[i * 3], p.posArr[i * 3 + 1], p.posArr[i * 3 + 2]).applyMatrix4(p.world)
      baseBox.expandByPoint(v)
    }
  }
  const size = new THREE.Vector3(); baseBox.getSize(size)
  const center = new THREE.Vector3(); baseBox.getCenter(center)

  // Detect if +Z is front or rear:
  // Check rear-light / front-light material names and height profile.
  let rearLightZ = 0, rearLightCount = 0, headLightZ = 0, headLightCount = 0
  let yPosZ = 0, yNegZ = 0
  for (const p of rawPrims) {
    const mn = p.matName.toLowerCase()
    const isRear = /rear.?light|brakelight|tail.?light|glowing_glass_red/i.test(mn)
    const isHead = /headlight|front.?light/i.test(mn)
    const count = p.posArr.length / 3
    const step = Math.max(1, Math.floor(count / 200))
    const v = new THREE.Vector3()
    for (let i = 0; i < count; i += step) {
      v.set(p.posArr[i * 3], p.posArr[i * 3 + 1], p.posArr[i * 3 + 2]).applyMatrix4(p.world)
      const relZ = (v.z - center.z) / (size.z * 0.5)
      const relY = v.y - baseBox.min.y
      if (relZ > 0.55) yPosZ = Math.max(yPosZ, relY)
      if (relZ < -0.55) yNegZ = Math.max(yNegZ, relY)
      if (isRear) { rearLightZ += relZ; rearLightCount++ }
      if (isHead) { headLightZ += relZ; headLightCount++ }
    }
  }
  let flip180 = false
  if (rearLightCount > 0 && headLightCount > 0) {
    // Rear lights must be behind (-Z forward). If rearLightZ < headLightZ, model faces -Z already -> flip to put rear at +Z.
    flip180 = (rearLightZ / rearLightCount) < (headLightZ / headLightCount)
  } else if (rearLightCount > 0) {
    flip180 = (rearLightZ / rearLightCount) < -0.05
  } else {
    // In Strada local frame front is -Z, rear is +Z (taller roof/engine/wing is at +Z).
    // If the -Z side is taller (yNegZ > yPosZ), model faces +Z and must rotate 180° so rear is at +Z.
    flip180 = yNegZ > yPosZ + 0.05
  }
  console.log(`  raw size: ${size.toArray().map(v => v.toFixed(2))} | yPosZ=${yPosZ.toFixed(2)} yNegZ=${yNegZ.toFixed(2)} | flip180=${flip180}`)

  // Normalize scale & position:
  // width = size.x -> targetWidth; keep real proportions.
  const scale = def.targetWidth / Math.max(0.1, size.x)
  // Build normalizer matrix: flip 180° around Y if needed, scale, center X/Z, ground Y=0
  const normMatrix = new THREE.Matrix4()
  const flipQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), flip180 ? Math.PI : 0)
  const scl = new THREE.Vector3(scale, scale, scale)
  const midShift = new THREE.Vector3(-center.x, -baseBox.min.y, -center.z)
  normMatrix.compose(midShift, new THREE.Quaternion(), scl).premultiply(new THREE.Matrix4().compose(new THREE.Vector3(), flipQuat, new THREE.Vector3(1, 1, 1)))
  // Wait: compose order: apply normMatrix to raw point: quickly verify: new M().makeRotationY -> multiply scale -> multiply translate
  const T1 = new THREE.Matrix4().makeTranslation(-center.x, -baseBox.min.y, -center.z)
  const S1 = new THREE.Matrix4().makeScale(scale, scale, scale)
  const R1 = new THREE.Matrix4().makeRotationY(flip180 ? Math.PI : 0)
  const finalTransform = new THREE.Matrix4().multiplyMatrices(R1, new THREE.Matrix4().multiplyMatrices(S1, T1))

  // Transform all rawPrims into normalized space
  const totalPrims = []
  const fullBox = new THREE.Box3()
  for (const p of rawPrims) {
    const count = p.posArr.length / 3
    const m = new THREE.Matrix4().multiplyMatrices(finalTransform, p.world)
    const nm = new THREE.Matrix3().getNormalMatrix(m)
    const pos = new Float32Array(count * 3)
    const norm = new Float32Array(count * 3)
    const uv = p.uvArr ? new Float32Array(p.uvArr) : new Float32Array(count * 2)
    const v = new THREE.Vector3(), n = new THREE.Vector3()
    for (let i = 0; i < count; i++) {
      v.set(p.posArr[i * 3], p.posArr[i * 3 + 1], p.posArr[i * 3 + 2]).applyMatrix4(m)
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z
      fullBox.expandByPoint(v)
      if (p.normArr) {
        n.set(p.normArr[i * 3], p.normArr[i * 3 + 1], p.normArr[i * 3 + 2]).applyMatrix3(nm).normalize()
        norm[i * 3] = n.x; norm[i * 3 + 1] = n.y; norm[i * 3 + 2] = n.z
      }
    }
    const idx = Uint32Array.from(p.idxArr)
    if (!p.normArr) {
      const gen = computeNormals(pos, idx)
      norm.set(gen)
    }
    totalPrims.push({ pos, norm, uv, idx, matIdx: p.matIdx, matName: p.matName, isWheelMat: isWheelMat(p.matName) })
  }
  const finalWidth = size.x * scale
  const finalHeight = size.y * scale
  const finalLength = size.z * scale
  console.log(`  normalized: W=${finalWidth.toFixed(2)} H=${finalHeight.toFixed(2)} L=${finalLength.toFixed(2)}`)

  // Determine wheel centers: first try from wheel materials, fallback to spatial quadrants
  const wheelStats = {}
  for (const p of totalPrims) {
    if (!p.isWheelMat) continue
    const count = p.pos.length / 3
    for (let i = 0; i < count; i++) {
      const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2]
      if (y > finalHeight * 0.72) continue
      const qz = z < 0 ? 'F' : 'R' // -Z forward
      const qx = x < 0 ? 'L' : 'R'
      const k = qz + qx
      const st = wheelStats[k] || (wheelStats[k] = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9, n: 0 })
      st.minX = Math.min(st.minX, x); st.maxX = Math.max(st.maxX, x)
      st.minY = Math.min(st.minY, y); st.maxY = Math.max(st.maxY, y)
      st.minZ = Math.min(st.minZ, z); st.maxZ = Math.max(st.maxZ, z)
      st.n++
    }
  }
  const wheelKeys = ['FL', 'FR', 'RL', 'RR']
  const wheels = {}
  for (const k of wheelKeys) {
    const st = wheelStats[k]
    if (st && st.n > 15) {
      wheels[k] = {
        x: (st.minX + st.maxX) * 0.5,
        y: (st.minY + st.maxY) * 0.5,
        z: (st.minZ + st.maxZ) * 0.5,
        rx: (st.maxX - st.minX) * 0.5,
        ry: (st.maxY - st.minY) * 0.5,
        rz: (st.maxZ - st.minZ) * 0.5
      }
    }
  }
  console.log('  wheel material stats:', Object.keys(wheels).map(k => `${k}:z=${wheels[k].z.toFixed(2)},y=${wheels[k].y.toFixed(2)},r=${Math.max(wheels[k].ry, wheels[k].rz).toFixed(2)}`).join(' | '))

  // Compute fallback wheel geometry from standard proportions
  const halfW = finalWidth * 0.5
  const wheelR = Math.max(0.31, Math.min(0.42, finalHeight * 0.29))
  const frontZ = -finalLength * 0.31
  const rearZ = finalLength * 0.31
  const trackX = Math.max(halfW - 0.17, halfW * 0.78)
  const defaultWheels = {
    FL: { x: -trackX, y: wheelR, z: frontZ, rx: 0.14, ry: wheelR, rz: wheelR },
    FR: { x: trackX, y: wheelR, z: frontZ, rx: 0.14, ry: wheelR, rz: wheelR },
    RL: { x: -trackX, y: wheelR, z: rearZ, rx: 0.15, ry: wheelR, rz: wheelR },
    RR: { x: trackX, y: wheelR, z: rearZ, rx: 0.15, ry: wheelR, rz: wheelR }
  }
  // Merge detected wheel stats with fallback when radius looks sane
  const finalWheels = {}
  for (const k of wheelKeys) {
    const w = wheels[k]
    const rEst = w ? Math.min(w.ry, w.rz) : wheelR
    const stdX = k.endsWith('L') ? -trackX : trackX
    const valid = w && rEst >= 0.24 && rEst <= 0.48 && Math.abs(w.z) > finalLength * 0.18 && Math.abs(w.x) > halfW * 0.42
    finalWheels[k] = {
      x: valid ? w.x : stdX,
      y: valid ? w.y : defaultWheels[k].y,
      z: valid ? w.z : defaultWheels[k].z,
      radius: valid ? Math.max(0.26, Math.min(0.44, rEst)) : wheelR
    }
  }
  // Enforce symmetry across left/right on each axle
  for (const pair of [['FL', 'FR'], ['RL', 'RR']]) {
    const ax = (Math.abs(finalWheels[pair[0]].x) + Math.abs(finalWheels[pair[1]].x)) * 0.5
    finalWheels[pair[0]].x = -ax
    finalWheels[pair[1]].x = ax
  }
  console.log('  final wheels:', Object.entries(finalWheels).map(([k, w]) => `${k}(${w.x.toFixed(2)},${w.y.toFixed(2)},${w.z.toFixed(2)} r=${w.radius.toFixed(2)})`).join(' '))

  // Split triangles into body + 4 wheel groups
  const bodyGroups = new Map()
  const wheelGroups = { FL: new Map(), FR: new Map(), RL: new Map(), RR: new Map() }

  function pushTri(targetMap, matIdx, pos, uv, norm, a, b, c, origin) {
    let bucket = targetMap.get(matIdx)
    if (!bucket) {
      bucket = { pos: [], uv: [], norm: [], idx: [] }
      targetMap.set(matIdx, bucket)
    }
    for (const vi of [a, b, c]) {
      const idx = bucket.pos.length / 3
      bucket.pos.push(pos[vi * 3] - origin.x, pos[vi * 3 + 1] - origin.y, pos[vi * 3 + 2] - origin.z)
      bucket.norm.push(norm[vi * 3], norm[vi * 3 + 1], norm[vi * 3 + 2])
      bucket.uv.push(uv[vi * 2], uv[vi * 2 + 1])
      bucket.idx.push(idx)
    }
  }

  const zeroOrigin = { x: 0, y: 0, z: 0 }
  for (const p of totalPrims) {
    const { pos, norm, uv, idx, matIdx, isWheelMat: moveWheel } = p
    const triCount = Math.floor(idx.length / 3)
    for (let t = 0; t < triCount; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2]
      let targetWheel = null
      if (moveWheel) {
        const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3
        const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3
        const cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3
        if (cy < finalHeight * 0.7) {
          const qz = cz < 0 ? 'F' : 'R'
          const qx = cx < 0 ? 'L' : 'R'
          const candidate = qz + qx
          const wc = finalWheels[candidate]
          if (Math.abs(cz - wc.z) < wc.radius * 1.45 && Math.abs(cx - wc.x) < wc.radius * 1.55) {
            targetWheel = candidate
          }
        }
      }
      if (targetWheel) {
        pushTri(wheelGroups[targetWheel], matIdx, pos, uv, norm, a, b, c, finalWheels[targetWheel])
      } else {
        pushTri(bodyGroups, matIdx, pos, uv, norm, a, b, c, zeroOrigin)
      }
    }
  }

  // Also do spatial fallback for models without named wheel materials (e.g. Alpine?)
  const wheelTriCount = wheelKeys.reduce((s, k) => s + [...wheelGroups[k].values()].reduce((a, v) => a + v.idx.length / 3, 0), 0)
  if (wheelTriCount < 200) {
    console.log('  applying spatial wheel extraction fallback...')
    // Rebuild with spatial detection
    const body2 = new Map()
    for (const k of wheelKeys) wheelGroups[k].clear()
    for (const p of totalPrims) {
      const { pos, norm, uv, idx, matIdx } = p
      const triCount = Math.floor(idx.length / 3)
      for (let t = 0; t < triCount; t++) {
        const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2]
        const va = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]]
        const vb = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]]
        const vc = [pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]]
        const cy = (va[1] + vb[1] + vc[1]) / 3
        const cx = (va[0] + vb[0] + vc[0]) / 3
        const cz = (va[2] + vb[2] + vc[2]) / 3
        let target = null
        if (cy < finalHeight * 0.62 && Math.abs(cx) > finalWidth * 0.24) {
          for (const k of wheelKeys) {
            const wc = finalWheels[k]
            const ok = [va, vb, vc].every(v => {
              const dy = v[1] - wc.y, dz = v[2] - wc.z, dx = v[0] - wc.x
              return (dy * dy + dz * dz) < (wc.radius * 1.16) ** 2 && Math.abs(dx) < wc.radius * 0.95
            })
            if (ok) { target = k; break }
          }
        }
        if (target) pushTri(wheelGroups[target], matIdx, pos, uv, norm, a, b, c, finalWheels[target])
        else pushTri(body2, matIdx, pos, uv, norm, a, b, c, zeroOrigin)
      }
    }
    bodyGroups.clear()
    for (const [k, v] of body2) bodyGroups.set(k, v)
  }

  // Measure decimation budgets:
  // LOD0 ~ 42k tris max (body 34k + wheels 2k each), LOD1 ~ 9k tris max.
  function countTris(groupMaps) {
    let n = 0
    for (const mp of groupMaps) for (const b of mp.values()) n += b.idx.length / 3
    return n
  }
  const rawBodyTris = countTris([bodyGroups])
  const rawWheelTris = countTris(wheelKeys.map(k => wheelGroups[k]))
  console.log(`  tris: body=${Math.round(rawBodyTris)} wheels=${Math.round(rawWheelTris)}`)

  // Build material remapping & optimized textures
  function buildLOD(lodName, maxBodyTris, maxWheelTris, texMaxDim, texQ) {
    // Find cell size for body
    let cell = rawBodyTris > maxBodyTris ? 0.01 : 0
    if (cell) {
      for (let it = 0; it < 8; it++) {
        let tris = 0
        for (const b of bodyGroups.values()) {
          const pos = new Float32Array(b.pos)
          const uv = new Float32Array(b.uv)
          const idx = new Uint32Array(b.idx)
          tris += decimatePrimitive(pos, uv, idx, cell).idx.length / 3
        }
        if (tris <= maxBodyTris) break
        cell *= 1.45
      }
    }
    let wheelCell = rawWheelTris > maxWheelTris ? 0.012 : 0
    if (wheelCell) {
      for (let it = 0; it < 8; it++) {
        let tris = 0
        for (const k of wheelKeys) for (const b of wheelGroups[k].values()) {
          const pos = new Float32Array(b.pos), uv = new Float32Array(b.uv), idx = new Uint32Array(b.idx)
          tris += decimatePrimitive(pos, uv, idx, wheelCell).idx.length / 3
        }
        if (tris <= maxWheelTris) break
        wheelCell *= 1.45
      }
    }

    // Texture map: only include images referenced by used materials
    const usedMats = new Set()
    for (const matIdx of bodyGroups.keys()) usedMats.add(matIdx)
    for (const k of wheelKeys) for (const matIdx of wheelGroups[k].keys()) usedMats.add(matIdx)

    // Gather image buffers referenced by textures of used materials
    const imageCache = new Map() // origImageIdx -> newImageIdx
    const texCache = new Map()     // origTexIdx -> newTexIdx
    const outImages = [], outTextures = []
    function mapTex(origTexIdx) {
      if (origTexIdx === undefined || origTexIdx === null) return undefined
      if (texCache.has(origTexIdx)) return texCache.get(origTexIdx)
      const t = json.textures?.[origTexIdx]
      if (!t || t.source === undefined) return undefined
      let newImgIdx = imageCache.get(t.source)
      if (newImgIdx === undefined) {
        const im = json.images?.[t.source]
        if (!im || im.bufferView === undefined) return undefined
        const bv = json.bufferViews[im.bufferView]
        const rawImg = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)
        const origMime = im.mimeType || 'image/png'
        const keepPng = origMime === 'image/png' && /glass|window|light|decal|number|badge|logo|emblem|sign/i.test(im.name || '')
        const compressed = compressImage(rawImg, origMime, texMaxDim, texQ, keepPng)
        newImgIdx = outImages.length
        outImages.push({ data: compressed.data, mime: compressed.mime, name: im.name || ('img_' + newImgIdx) })
      }
      imageCache.set(t.source, newImgIdx)
      const newTexIdx = outTextures.length
      outTextures.push({ source: newImgIdx, sampler: 0 })
      texCache.set(origTexIdx, newTexIdx)
      return newTexIdx
    }

    // Build material list
    const matRemap = new Map()
    const outMats = []
    for (const origMatIdx of usedMats) {
      const src = json.materials?.[origMatIdx] || { name: 'default' }
      const mat = JSON.parse(JSON.stringify(src))
      // Remap textures cleanly; drop any slot whose source texture is unavailable
      const remapSlot = (container, key, sourceObj) => {
        if (!sourceObj) return
        const ni = mapTex(sourceObj.index)
        if (ni === undefined) delete container[key]
        else container[key] = { ...sourceObj, index: ni }
      }
      remapSlot(mat.pbrMetallicRoughness, 'baseColorTexture', src.pbrMetallicRoughness?.baseColorTexture)
      remapSlot(mat.pbrMetallicRoughness, 'metallicRoughnessTexture', src.pbrMetallicRoughness?.metallicRoughnessTexture)
      remapSlot(mat, 'normalTexture', src.normalTexture)
      remapSlot(mat, 'occlusionTexture', src.occlusionTexture)
      remapSlot(mat, 'emissiveTexture', src.emissiveTexture)
      const newIdx = outMats.length
      matRemap.set(origMatIdx, newIdx)
      outMats.push(mat)
    }

    // Build decimated primitives
    const prims = []
    function addGroup(map, cellSize) {
      for (const [origMatIdx, b] of map) {
        let pos = new Float32Array(b.pos)
        let uv = new Float32Array(b.uv)
        let idx = new Uint32Array(b.idx)
        if (cellSize > 0) {
          const dec = decimatePrimitive(pos, uv, idx, cellSize)
          pos = dec.pos; uv = dec.uv; idx = dec.idx
        }
        if (!idx.length) continue
        const norm = computeNormals(pos, idx)
        prims.push({ pos, norm, uv, idx, material: matRemap.get(origMatIdx) })
      }
    }
    addGroup(bodyGroups, cell)
    for (const k of wheelKeys) {
      // Tag wheel group with custom extra material? Simpler: keep material indices, and mark wheel prims via separate node!
      // Actually we encode wheel groups as separate meshes in the GLB: mesh 0 = body, meshes 1..4 = FL,FR,RL,RR
      // We'll handle node assignment after: let's store which wheel each prim belongs to
      const before = prims.length
      addGroup(wheelGroups[k], wheelCell)
      for (let i = before; i < prims.length; i++) prims[i].wheel = k
    }

    // Separate meshes: node 0 body, nodes 1-4 wheels placed at wheel centers!
    const bodyPrims = prims.filter(p => !p.wheel)
    const wheelPrimsByKey = { FL: [], FR: [], RL: [], RR: [] }
    for (const p of prims) if (p.wheel) wheelPrimsByKey[p.wheel].push(p)

    // Pack GLB manually with multiple meshes/nodes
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
    function packPrimList(list) {
      const out = []
      for (const p of list) {
        const posBuf = Buffer.from(p.pos.buffer, p.pos.byteOffset, p.pos.byteLength)
        const normBuf = Buffer.from(p.norm.buffer, p.norm.byteOffset, p.norm.byteLength)
        const uvBuf = Buffer.from(p.uv.buffer, p.uv.byteOffset, p.uv.byteLength)
        const posView = addBufferView(posBuf, 34962)
        const normView = addBufferView(normBuf, 34962)
        const uvView = addBufferView(uvBuf, 34962)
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
        const nVerts = p.pos.length / 3
        const use32 = nVerts > 65535
        const idxArr = use32 ? p.idx : Uint16Array.from(p.idx)
        const idxBuf = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength)
        const idxView = addBufferView(idxBuf, 34963)
        const idxAcc = accessors.push({ bufferView: idxView, componentType: use32 ? 5125 : 5123, count: idxArr.length, type: 'SCALAR' }) - 1
        out.push({ attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc }, indices: idxAcc, material: p.material })
      }
      return out
    }
    const meshes = []
    const nodes = [{ name: 'Body', mesh: 0 }]
    meshes.push({ name: 'BodyMesh', prims: packPrimList(bodyPrims) })
    // fix key name 'primitives'
    meshes[0] = { name: 'BodyMesh', primitives: meshes[0].prims }; delete meshes[0].prims
    for (const k of wheelKeys) {
      const wPrims = packPrimList(wheelPrimsByKey[k])
      const wNodeIdx = nodes.length
      nodes.push({
        name: 'Wheel_' + k,
        mesh: meshes.length,
        translation: [finalWheels[k].x, finalWheels[k].y, finalWheels[k].z]
      })
      meshes.push({ name: 'WheelMesh_' + k, primitives: wPrims })
      nodes[0].children ??= []
      nodes[0].children.push(wNodeIdx)
    }
    // Pack images & textures (outTextures indices reference outImages positions)
    const outImagesFinal = []
    for (const img of outImages) {
      const view = addBufferView(img.data, undefined)
      outImagesFinal.push({ bufferView: view, mimeType: img.mime, name: img.name })
    }
    const outTexturesFinal = outTextures
    while (byteLength % 4 !== 0) { chunks.push(Buffer.alloc(4 - (byteLength % 4))); byteLength += 4 - (byteLength % 4) }
    const binBuf = Buffer.concat(chunks, byteLength)
    const gltf = {
      asset: { version: '2.0', generator: 'maxxencararena-pack-mod-cars' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes,
      meshes,
      materials: outMats,
      textures: outTexturesFinal,
      images: outImagesFinal,
      samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
      accessors, bufferViews, buffers: [{ byteLength: binBuf.length }]
    }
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

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const l0 = buildLOD('l0', 30000, 14000, 320, 6)
  const l1 = buildLOD('l1', 7000, 3600, 128, 8)
  const l0Path = path.join(OUT_DIR, `${def.id}-l0.glb`)
  const l1Path = path.join(OUT_DIR, `${def.id}-l1.glb`)
  fs.writeFileSync(l0Path, l0)
  fs.writeFileSync(l1Path, l1)
  console.log(`  wrote ${path.basename(l0Path)}: ${(l0.length / 1024).toFixed(0)} KB | ${path.basename(l1Path)}: ${(l1.length / 1024).toFixed(0)} KB`)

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
    width: +finalWidth.toFixed(3),
    height: +finalHeight.toFixed(3),
    length: +finalLength.toFixed(3),
    wheelbase: +(finalWheels.FL.z - finalWheels.RL.z).toFixed(3),
    track: +(finalWheels.FR.x - finalWheels.FL.x).toFixed(3),
    wheels: Object.fromEntries(wheelKeys.map(k => [k, {
      x: +finalWheels[k].x.toFixed(3),
      y: +finalWheels[k].y.toFixed(3),
      z: +finalWheels[k].z.toFixed(3),
      radius: +finalWheels[k].radius.toFixed(3)
    }])),
    lod0: `./models/cars/${def.id}-l0.glb`,
    lod1: `./models/cars/${def.id}-l1.glb`,
    bytes: { l0: l0.length, l1: l1.length }
  }
}

const catalog = []
for (const def of CAR_DEFS) {
  try {
    const entry = await convertCar(def)
    catalog.push(entry)
  } catch (err) {
    console.error(`FAILED ${def.id}:`, err)
  }
}
fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(catalog, null, 2))
console.log(`\nDone. Packed ${catalog.length}/${CAR_DEFS.length} cars.`)
