// Deterministic background Web Worker for the infinite open-world engine.
// Generates chunk terrain, road, bridges/tunnels/overpasses/roundabouts/buildings,
// streetlights, power poles, guardrails, biome vegetation descriptors and water.
import {hash1, hash2, mulberry32, noise2, fbm2} from './noise.js'
import {roadAltitude, terrainHeight, roadStructures, hubAt, sampleBiome, BIOME} from './biomes.js'
import {OPEN_CHUNK, ROAD_HALF, openRoadPoint, roadFrame, roadPointWorld, openTunnelShade} from './roadnet.js'

const LAT_TABLE = [
  [-240, -140, -84, -48, -26, -14, -7.2, 0, 7.2, 14, 26, 48, 84, 140, 240],
  [-200, -80, -24, 0, 24, 80, 200, 360]
]
const LAT_TABLE_FAR = [-520, -180, 0, 180, 520, 960]

function makeMeshBuilder() {
  return {
    pos: [],
    norm: [],
    uv: [],
    col: [],
    mat: [], // vec4: x=matId, y=light/emissive, z=roughness/metal, w=aux
    idx: [],
    vert(x, y, z, nx, ny, nz, u, v, r, g, b, m0 = 0, m1 = 0, m2 = 0, m3 = 0) {
      const i = this.pos.length / 3
      this.pos.push(x, y, z)
      this.norm.push(nx, ny, nz)
      this.uv.push(u, v)
      this.col.push(r, g, b)
      this.mat.push(m0, m1, m2, m3)
      return i
    },
    quad(a, b, c, d) {
      this.idx.push(a, b, c, a, c, d)
    },
    box(cx, cy, cz, sx, sy, sz, rotY, r, g, b, m0, m1 = 0, m2 = 0.5, m3 = 0) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5
      const c = Math.cos(rotY), s = Math.sin(rotY)
      const pt = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c]
      const nrm = (x, y, z) => [x * c + z * s, y, -x * s + z * c]
      const faces = [
        [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], nrm(0, 0, 1)],
        [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], nrm(0, 0, -1)],
        [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], nrm(1, 0, 0)],
        [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], nrm(-1, 0, 0)],
        [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], nrm(0, 1, 0)],
        [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], nrm(0, -1, 0)]
      ]
      for (const [p0, p1, p2, p3, nn] of faces) {
        const a = pt(...p0), b1 = pt(...p1), c1 = pt(...p2), d1 = pt(...p3)
        const i0 = this.vert(a[0], a[1], a[2], nn[0], nn[1], nn[2], 0, 0, r, g, b, m0, m1, m2, m3)
        const i1 = this.vert(b1[0], b1[1], b1[2], nn[0], nn[1], nn[2], sx, 0, r, g, b, m0, m1, m2, m3)
        const i2 = this.vert(c1[0], c1[1], c1[2], nn[0], nn[1], nn[2], sx, sy, r, g, b, m0, m1, m2, m3)
        const i3 = this.vert(d1[0], d1[1], d1[2], nn[0], nn[1], nn[2], 0, sy, r, g, b, m0, m1, m2, m3)
        this.quad(i0, i1, i2, i3)
      }
    },
    finish() {
      if (!this.idx.length) return null
      return {
        pos: new Float32Array(this.pos),
        norm: new Float32Array(this.norm),
        uv: new Float32Array(this.uv),
        col: new Float32Array(this.col),
        mat: new Float32Array(this.mat),
        idx: new Uint32Array(this.idx)
      }
    }
  }
}

export function buildChunkData(seed, chunkIndex, lod = 0, originS = 0) {
  const s0 = chunkIndex * OPEN_CHUNK
  const sMid = s0 + OPEN_CHUNK * 0.5
  const s1 = s0 + OPEN_CHUNK

  // Chunk local anchor: road frame at sMid relative to current floating origin originS.
  // Wait: roadPointWorld(seed, s, sMid) returns coords relative to sMid, so local frame
  // is centered at sMid road surface. To convert to scene coords we compute groupPos separately.
  const anchor = roadFrame(seed, sMid, sMid)
  const anchorY = anchor.y

  function toLocal(s, l, h = 0) {
    const f = roadFrame(seed, s, sMid)
    const cosA = Math.cos(f.heading), sinA = Math.sin(f.heading)
    return [
      f.x + l * cosA,
      f.y - anchorY + h + l * f.bank,
      f.z + l * sinA
    ]
  }
  function terrainLocal(s, l) {
    const f = roadFrame(seed, s, sMid)
    const th = terrainHeight(seed, s, l)
    const cosA = Math.cos(f.heading), sinA = Math.sin(f.heading)
    // On bridge/tunnel segments, terrain drops below the deck
    const struct = roadStructures(seed, Math.floor(s / OPEN_CHUNK))
    let ty = th
    if (struct.isBridge && Math.abs(l) < 12) ty = Math.min(ty, f.y - 3.5)
    return [
      f.x + l * cosA,
      ty - anchorY + l * f.bank,
      f.z + l * sinA
    ]
  }

  const midBiome = sampleBiome(seed, sMid, 0, roadAltitude(seed, sMid))
  const struct = roadStructures(seed, chunkIndex)
  const hub = hubAt(seed, sMid)
  const hubEdge = hub ? hub.edge : 0
  const fSolid = makeMeshBuilder()
  const fRoad = makeMeshBuilder()

  // 1) TERRAIN MESH (LOD-dependent)
  // Build longitudinal rows across chunk (at least 3 rows for smooth curvature even at far LOD)
  const rows = lod === 0 ? 9 : lod === 1 ? 5 : 3
  const latRow = lod === 0 ? LAT_TABLE[0] : lod === 1 ? LAT_TABLE[1] : LAT_TABLE_FAR
  const latN = latRow.length
  const tPos = new Float32Array(rows * latN * 3)
  const tNorm = new Float32Array(rows * latN * 3)
  const tCol = new Float32Array(rows * latN * 3)
  const tMeta = new Float32Array(rows * latN * 4) // (l/100, biomeId/16, snow, water/slope)
  const tIdx = []
  for (let r = 0; r < rows; r++) {
    const s = s0 + (s1 - s0) * (r / (rows - 1))
    for (let c = 0; c < latN; c++) {
      const l = latRow[c]
      const p = terrainLocal(s, l)
      const i = (r * latN + c) * 3
      tPos[i] = p[0]; tPos[i + 1] = p[1]; tPos[i + 2] = p[2]
      const info = sampleBiome(seed, s, l, p[1] + anchorY)
      const mi = (r * latN + c) * 4
      tCol[i] = info.color[0]; tCol[i + 1] = info.color[1]; tCol[i + 2] = info.color[2]
      tMeta[mi] = l / 100
      tMeta[mi + 1] = info.biome / 16
      tMeta[mi + 2] = info.snow
      tMeta[mi + 3] = info.water ? 1 : Math.max(0, Math.min(1, (p[1] + anchorY) / 35))
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < latN; c++) {
      const v = (r * latN + c) * 3
      const left = (r * latN + Math.max(0, c - 1)) * 3
      const right = (r * latN + Math.min(latN - 1, c + 1)) * 3
      const up = (Math.min(rows - 1, r + 1) * latN + c) * 3
      const dn = (Math.max(0, r - 1) * latN + c) * 3
      // Tangent along lateral (c+) and longitudinal (r+)
      const ax = tPos[right] - tPos[left], ay = tPos[right + 1] - tPos[left + 1], az = tPos[right + 2] - tPos[left + 2]
      const bx = tPos[up] - tPos[dn], by = tPos[up + 1] - tPos[dn + 1], bz = tPos[up + 2] - tPos[dn + 2]
      // Cross product; ensure +Y up
      let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz }
      const len = Math.hypot(nx, ny, nz) || 1
      tNorm[v] = nx / len; tNorm[v + 1] = ny / len; tNorm[v + 2] = nz / len
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < latN - 1; c++) {
      const a = r * latN + c
      const b = a + 1
      const d = (r + 1) * latN + c
      const e = d + 1
      tIdx.push(a, b, e, a, e, d)
    }
  }

  // 2) ROAD SURFACE + SHOULDERS + MARKINGS (every chunk, all LODs)
  const roadHalf = struct.cityFactor > 0.12 ? 5.1 : struct.isBridge || struct.isTunnel ? 4.35 : ROAD_HALF
  const roadSteps = lod === 0 ? 10 : 3
  const roadLats = [-roadHalf - 0.65, -roadHalf, -roadHalf * 0.5, 0, roadHalf * 0.5, roadHalf, roadHalf + 0.65]
  const roadN = roadLats.length
  const roadBase = []
  for (let r = 0; r <= roadSteps; r++) {
    const s = s0 + (s1 - s0) * (r / roadSteps)
    const f = roadFrame(seed, s, sMid)
    const tunnel = struct.isTunnel ? 1 : 0
    for (let c = 0; c < roadN; c++) {
      const l = roadLats[c]
      const shoulder = Math.abs(l) > roadHalf
      const crown = -0.00115 * l * l
      const p = toLocal(s, l, crown - (shoulder ? 0.06 : 0))
      const n0 = f.bank
      const base = fSolid.vert(
        p[0], p[1], p[2],
        -Math.cos(f.heading) * n0, 1, -Math.sin(f.heading) * n0,
        l, s,
        0.22, 0.22, 0.23,
        1, tunnel, shoulder ? 0.9 : (struct.isBridge ? 0.65 : 0.42), roadHalf // matId 1 = asphalt/road
      )
      roadBase.push(base)
    }
  }
  for (let r = 0; r < roadSteps; r++) {
    for (let c = 0; c < roadN - 1; c++) {
      const a = r * roadN + c
      const b = a + 1
      const d = (r + 1) * roadN + c
      const e = d + 1
      fSolid.quad(a, b, e, d)
    }
  }

  // 3) STRUCTURES (only detailed near / mid LOD to keep far LOD fast)
  if (lod <= 1) {
    const shaped = lod === 0
    // 3a) BRIDGE viaduct: piers + deck sides + pillars
    if (struct.isBridge) {
      for (const sOff of [16, 48, 76]) {
        const ss = s0 + sOff
        if (ss >= s1) continue
        const f = roadFrame(seed, ss, sMid)
        const p = toLocal(ss, 0, 0)
        // Deck underside beam
        if (shaped) {
          fSolid.box(p[0], p[1] - 0.55, p[2], roadHalf * 2 + 1.2, 0.72, OPEN_CHUNK / 3 + 1.5, -f.heading, 0.52, 0.50, 0.47, 2, 0, 0.8)
          // Concrete piers descending to valley floor
          const valleyY = terrainHeight(seed, ss, 0)
          const pierH = Math.max(4, (p[1] + anchorY) - valleyY + 2)
          for (const side of [-1, 1]) {
            const pl = side * (roadHalf - 1.2)
            const pp = toLocal(ss, pl, 0)
            fSolid.box(pp[0], pp[1] - 0.9 - pierH * 0.5, pp[2], 1.3, pierH, 1.3, -f.heading, 0.46, 0.44, 0.41, 2, 0, 0.85)
          }
          // Guardrails along bridge edges
          for (const side of [-1, 1]) {
            const gl = side * (roadHalf + 0.18)
            const gp = toLocal(ss, gl, 0.62)
            fSolid.box(gp[0], gp[1], gp[2], 0.14, 0.32, OPEN_CHUNK / 3 + 0.5, -f.heading, 0.68, 0.71, 0.75, 3, 0, 0.35, 0.92)
          }
        }
      }
    }

    // 3b) TUNNEL bore & portals
    if (struct.isTunnel) {
      const segs = lod === 0 ? 5 : 2
      for (let k = 0; k < segs; k++) {
        const sa = s0 + (s1 - s0) * (k / segs)
        const sb = s0 + (s1 - s0) * ((k + 1) / segs)
        const pa = toLocal(sa, 0, 0), pb = toLocal(sb, 0, 0)
        const dx = pb[0] - pa[0], dz = pb[2] - pa[2], len = Math.hypot(dx, dz) || 1
        const midX = (pa[0] + pb[0]) * 0.5, midZ = (pa[2] + pb[2]) * 0.5
        const ang = Math.atan2(dx, -dz)
        // Tunnel ceiling slab & side walls (box shell open underneath)
        fSolid.box(midX, (pa[1] + pb[1]) * 0.5 + 5.6, midZ, roadHalf * 2 + 2.4, 1.1, len + 0.4, -ang, 0.16, 0.17, 0.18, 2, 0, 0.9)
        for (const side of [-1, 1]) {
          const off = side * (roadHalf + 0.85)
          const wx = midX + Math.cos(-ang) * off, wz = midZ + Math.sin(-ang) * off
          fSolid.box(wx, (pa[1] + pb[1]) * 0.5 + 2.4, wz, 0.65, 6.4, len + 0.3, -ang, 0.24, 0.24, 0.25, 2, 0, 0.88)
        }
        // Ceiling strip lights
        if (shaped) {
          for (const frac of [0.25, 0.75]) {
            const ls = sa + (sb - sa) * frac
            const lp = toLocal(ls, 0, 5.0)
            fSolid.box(lp[0], lp[1], lp[2], 1.4, 0.16, 0.5, 0, 1.0, 0.88, 0.62, 4, 1.0, 0.2)
          }
        }
      }
      // Portal frames at chunk entry/exit if tunnel starts/ends
      const prevT = roadStructures(seed, chunkIndex - 1).isTunnel
      const nextT = roadStructures(seed, chunkIndex + 1).isTunnel
      for (const [ss, needPortal] of [[s0 + 1, !prevT], [s1 - 1, !nextT]]) {
        if (!needPortal) continue
        const f = roadFrame(seed, ss, sMid)
        const pp = toLocal(ss, 0, 0)
        for (const side of [-1, 1]) {
          const lp = toLocal(ss, side * (roadHalf + 1.1), 3.4)
          fSolid.box(lp[0], lp[1], lp[2], 1.3, 7.2, 1.6, -f.heading, 0.42, 0.41, 0.39, 2, 0, 0.8)
        }
        const top = toLocal(ss, 0, 6.6)
        fSolid.box(top[0], top[1], top[2], roadHalf * 2 + 3.6, 1.5, 1.9, -f.heading, 0.44, 0.43, 0.41, 2, 0, 0.8)
      }
    }

    // 3c) OVERPASS / UNDERPASS cross road bridge
    if (struct.isOverpass) {
      const f = roadFrame(seed, sMid, sMid)
      const p = toLocal(sMid, 0, 0)
      const ang = -f.heading
      // Cross deck passing over road
      fSolid.box(p[0], p[1] + 6.4, p[2], 64, 1.15, 9.2, ang, 0.48, 0.47, 0.45, 2, 0, 0.82)
      for (const side of [-1, 1]) {
        const pp = toLocal(sMid + side * 11, 0, 0)
        if (shaped) {
          fSolid.box(pp[0], pp[1] + 2.9, pp[2], 2.2, 5.8, 7.8, ang, 0.42, 0.41, 0.39, 2, 0, 0.85)
        }
        // Side barriers
        const bp = toLocal(sMid, 0, 0)
        const bx = bp[0] + Math.cos(ang) * side * 4.4, bz = bp[2] + Math.sin(ang) * side * 4.4
        fSolid.box(bx, p[1] + 7.3, bz, 64, 0.85, 0.34, ang, 0.62, 0.64, 0.67, 2, 0, 0.45)
      }
    }

    // 3d) ROUNDABOUT plaza / junction island next to road
    if (struct.isRoundabout) {
      const f = roadFrame(seed, sMid, sMid)
      const p = toLocal(sMid, 8.6, 0)
      fSolid.box(p[0], p[1] + 0.32, p[2], 10.5, 0.65, 10.5, -f.heading + 0.785, 0.42, 0.43, 0.40, 2, 0, 0.75)
      fSolid.box(p[0], p[1] + 1.6, p[2], 2.4, 3.2, 2.4, -f.heading, 0.55, 0.54, 0.52, 2, 0, 0.5)
    }

    // 3e) STREETLIGHTS (urban / highway / bridge / coastal)
    if (struct.lights) {
      const step = shaped ? 20 : 40
      for (const side of [-1, 1]) {
        for (let sd = (side > 0 ? 10 : 26); sd < OPEN_CHUNK; sd += step) {
          const ss = s0 + sd
          const f = roadFrame(seed, ss, sMid)
          const gl = side * (roadHalf + 0.9)
          const base = toLocal(ss, gl, 0)
          const lampH = 7.4
          const armLen = 2.6
          const cosH = Math.cos(f.heading), sinH = Math.sin(f.heading)
          // Pole
          fSolid.box(base[0], base[1] + lampH * 0.5, base[2], 0.18, lampH, 0.18, -f.heading, 0.24, 0.26, 0.29, 3, 0, 0.35, 0.85)
          // Arm reaching over road
          const ax = base[0] - side * Math.cos(f.heading) * armLen * 0.5
          const az = base[2] - side * Math.sin(f.heading) * armLen * 0.5
          // Wait: lateral +l is (cos(heading), sin(heading)) in X,Z (from roadFrame: px = x + l*cosA, pz = z + l*sinA)
          const armX = base[0] - cosH * side * armLen * 0.5
          const armZ = base[2] - sinH * side * armLen * 0.5
          fSolid.box(armX, base[1] + lampH - 0.15, armZ, armLen, 0.14, 0.16, -f.heading, 0.25, 0.27, 0.30, 3, 0, 0.35, 0.85)
          // Warm lamp emitter head (matId 4)
          const headX = base[0] - cosH * side * armLen
          const headZ = base[2] - sinH * side * armLen
          fSolid.box(headX, base[1] + lampH - 0.38, headZ, 0.62, 0.18, 0.34, -f.heading, 1.0, 0.86, 0.58, 4, 1.0, 0.2)
        }
      }
    }

    // 3f) POWER LINES / TELEPHONE POLES (rural / countryside / suburbs)
    if (struct.poles && shaped) {
      for (const side of [-1, 1]) {
        if (side > 0) continue
        for (let sd = 8; sd < OPEN_CHUNK; sd += 40) {
          const ss = s0 + sd
          const f = roadFrame(seed, ss, sMid)
          const gl = -(roadHalf + 3.4)
          const base = toLocal(ss, gl, 0)
          const H = 8.8
          // Wooden pole
          fSolid.box(base[0], base[1] + H * 0.5, base[2], 0.24, H, 0.24, -f.heading, 0.22, 0.17, 0.12, 5, 0, 0.85)
          // Crossarm
          fSolid.box(base[0], base[1] + H - 0.9, base[2], 0.14, 0.18, 2.6, -f.heading, 0.20, 0.16, 0.11, 5, 0, 0.85)
          // Wires to next pole
          const nextS = ss + 40
          const nb = toLocal(nextS, gl, 0)
          for (const off of [-1.05, 0, 1.05]) {
            const cosH = Math.cos(f.heading), sinH = Math.sin(f.heading)
            const x1 = base[0] + cosH * off, z1 = base[2] + sinH * off, y1 = base[1] + H - 0.8
            const x2 = nb[0] + cosH * off, z2 = nb[2] + sinH * off, y2 = nb[1] + H - 0.8
            const segs = 4
            let px = x1, py = y1, pz = z1
            for (let k = 1; k <= segs; k++) {
              const t = k / segs
              const cx = x1 + (x2 - x1) * t
              const cy = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 0.72
              const cz = z1 + (z2 - z1) * t
              // Thin wire ribbon
              const i0 = fSolid.vert(px, py, pz, 0, 1, 0, 0, 0, 0.06, 0.06, 0.07, 3, 0, 0.4, 1)
              const i1 = fSolid.vert(cx, cy, cz, 0, 1, 0, 0, 1, 0.06, 0.06, 0.07, 3, 0, 0.4, 1)
              const i2 = fSolid.vert(cx, cy - 0.05, cz, 0, 1, 0, 0, 1, 0.06, 0.06, 0.07, 3, 0, 0.4, 1)
              const i3 = fSolid.vert(px, py - 0.05, pz, 0, 1, 0, 0, 0, 0.06, 0.06, 0.07, 3, 0, 0.4, 1)
              fSolid.quad(i0, i1, i2, i3)
              px = cx; py = cy; pz = cz
            }
          }
        }
      }
    }

    // 3g) GUARDRAILS along roads without hubs
    if (struct.guardRail && struct.cityFactor < 0.12 && !struct.isTunnel) {
      const sides = struct.isBridge ? [-1, 1] : (hash1(seed + 307, chunkIndex) > 0.55 ? [-1, 1] : [-1])
      for (const side of (lod === 1 ? [sides[0]] : sides)) {
        const gl = side * (roadHalf + 0.24)
        const pseudoF = makeMeshBuilder
        const steps = shaped ? 4 : 1
        for (let k = 0; k < steps; k++) {
          const sa = s0 + (s1 - s0) * (k / steps)
          const sb = s0 + (s1 - s0) * ((k + 1) / steps)
          const pa = toLocal(sa, gl, 0.58), pb = toLocal(sb, gl, 0.58)
          const dx = pb[0] - pa[0], dz = pb[2] - pa[2], len = Math.hypot(dx, dz) || 1
          const midX = (pa[0] + pb[0]) * 0.5, midZ = (pa[2] + pb[2]) * 0.5
          const ang = Math.atan2(dx, -dz)
          fSolid.box(midX, (pa[1] + pb[1]) * 0.5, midZ, 0.11, 0.28, len + 0.15, -ang, 0.68, 0.71, 0.75, 3, 0, 0.32, 0.92)
          if (shaped && k % 2 === 0) {
            fSolid.box(pa[0], pa[1] - 0.32, pa[2], 0.10, 0.9, 0.10, -ang, 0.38, 0.40, 0.43, 3, 0, 0.45, 0.8)
          }
        }
      }
    }

    // 3h) PROCEDURAL BUILDINGS per settlement type
    if (hub && hubEdge > 0.05) {
      const rng = mulberry32((seed ^ (chunkIndex * 7919)) >>> 0)
      const kind = hub.type
      const spacing = kind === BIOME.CITY ? 22 : kind === BIOME.INDUSTRIAL ? 34 : 16
      const nearFirst = lod === 0
      for (const side of [-1, 1]) {
        const startOff = side > 0 ? 8 : 44
        for (let off = startOff; off < OPEN_CHUNK; off += spacing) {
          const ss = s0 + off + (rng() - 0.5) * 5
          const f = roadFrame(seed, ss, sMid)
          const cosH = Math.cos(f.heading), sinH = Math.sin(f.heading)
          const r = rng(), r2 = rng(), r3 = rng(), r4 = rng()
          let latMin, latSetback, depth, width, height, colR, colG, colB, matKind

          if (kind === BIOME.CITY) {
            latSetback = roadHalf + 9 + r2 * 12
            depth = 11 + r3 * 12
            width = 10 + r4 * 10
            height = (r > 0.55 ? 28 : 12) + r2 * (r > 0.72 ? 64 : 26)
            // Modern glass/steel/concrete skyline colors
            const pal = [[0.34, 0.37, 0.41], [0.48, 0.50, 0.53], [0.22, 0.26, 0.32], [0.56, 0.50, 0.44], [0.18, 0.21, 0.25]]
            const c = pal[Math.floor(r3 * pal.length)]
            colR = c[0]; colG = c[1]; colB = c[2]
            matKind = 6 // tower with procedural lit windows
          } else if (kind === BIOME.INDUSTRIAL) {
            latSetback = roadHalf + 11 + r2 * 8
            depth = 12 + r3 * 10
            width = 14 + r4 * 14
            height = 7 + r2 * 9
            colR = 0.44 + r * 0.12; colG = 0.45 + r * 0.10; colB = 0.47 + r * 0.10
            matKind = 7 // corrugated warehouse
          } else if (kind === BIOME.SUBURBAN) {
            latSetback = roadHalf + 8 + r2 * 4.5
            depth = 7.5 + r3 * 2.5
            width = 8.5 + r4 * 3.2
            height = 5.4 + r * 2.2
            colR = 0.68 + r2 * 0.16; colG = 0.63 + r3 * 0.14; colB = 0.55 + r4 * 0.2
            matKind = 6 // residential
          } else {
            // Rural village
            latSetback = roadHalf + 9 + r2 * 7
            depth = 7 + r3 * 3
            width = 7.5 + r4 * 3.6
            height = 4.8 + r * 2.4
            colR = 0.68 + r2 * 0.14; colG = 0.58 + r3 * 0.12; colB = 0.44 + r4 * 0.16
            matKind = 6
          }
          if (!nearFirst && r < 0.35) continue
          const lat = side * (latSetback + depth * 0.5)
          const wp = terrainLocal(ss, lat)
          const baseY = Math.max(wp[1], toLocal(ss, side * roadHalf, 0)[1] - 0.5)
          const yBottom = baseY - anchorY + wp[1] - (wp[1] - (f.y + f.bank * lat - anchorY)) * 0.15
          // Wait: terrainLocal returns local y already (ty - anchorY)
          const groundY = wp[1]
          const cx = wp[0], cz = wp[2]
          // Main building body
          fSolid.box(cx, groundY + height * 0.5, cz, depth, height, width, -f.heading, colR, colG, colB, matKind, 0, 0.45, 1)
          // Roof cap / architectural detail
          if (kind === BIOME.CITY && nearFirst) {
            fSolid.box(cx, groundY + height + 0.8, cz, depth * 0.55, 1.6, width * 0.55, -f.heading, 0.28, 0.30, 0.33, 3, 0, 0.35, 0.85)
            if (r > 0.75) {
              fSolid.box(cx, groundY + height + 4.2, cz, 0.35, 6.5, 0.35, 0, 0.35, 0.37, 0.40, 3, 0, 0.4, 0.9)
            }
          } else if (kind === BIOME.INDUSTRIAL && nearFirst) {
            // Silo / chimney
            const sx = cx + cosH * side * (depth * 0.3), sz = cz + sinH * side * (depth * 0.3)
            fSolid.box(sx, groundY + height + 3.5, sz, 2.4, 7, 2.4, -f.heading, 0.55, 0.56, 0.58, 3, 0, 0.5, 0.8)
          } else if ((kind === BIOME.SUBURBAN || kind === BIOME.VILLAGE) && nearFirst) {
            // Pitched roof block
            fSolid.box(cx, groundY + height + 0.8, cz, depth * 0.92, 1.4, width * 0.92, -f.heading, 0.36 + r2 * 0.1, 0.22 + r3 * 0.08, 0.17, 2, 0, 0.7, 0)
          }
        }
      }
    }
  }

  // 4) DETERMINISTIC BIOME VEGETATION & ROCKS
  // Only near/mid LOD (LOD2 is silhouette terrain + distant mountains)
  const species = []
  if (lod <= 1) {
    const rng = mulberry32((seed ^ (chunkIndex * 2654435761)) >>> 0)
    const maxInst = lod === 0 ? 70 : 26
    const counts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] // 0 oak, 1 pine, 2 snow fir, 3 palm/tropical, 4 birch, 5 cypress, 6 cactus, 7 shrub, 8 rock, 9 grass
    const buckets = Array.from({length: 10}, () => [])
    const pushTree = (sp, s, l, scale) => {
      if (counts[sp] >= maxInst) return
      const wp = terrainLocal(s, l)
      const yWorld = wp[1] + anchorY
      if (yWorld < 0.55) return // underwater
      // Avoid buildings in hubs
      if (hub && Math.abs(l) < roadHalf + 26 && hubEdge > 0.1) return
      if (Math.abs(l) < roadHalf + 2.2) return
      const rot = rng() * Math.PI * 2
      const shade = 0.82 + rng() * 0.34
      buckets[sp].push(wp[0], wp[1] - 0.15, wp[2], scale * shade, rot, shade * (0.9 + rng() * 0.2), shade, shade * (0.85 + rng() * 0.25))
      counts[sp]++
    }

    const samples = lod === 0 ? 64 : 28
    for (let i = 0; i < samples; i++) {
      const ss = s0 + rng() * OPEN_CHUNK
      const side = rng() < 0.5 ? -1 : 1
      const distRaw = Math.pow(rng(), 1.55)
      const latMag = 7.5 + distRaw * (lod === 0 ? 85 : 145)
      const l = side * latMag
      const info = sampleBiome(seed, ss, l, terrainHeight(seed, ss, l))
      const b = info.biome
      if (b === BIOME.OCEAN) continue
      // Select species by biome
      if (b === BIOME.SNOW_MOUNTAIN) {
        if (rng() < 0.72) pushTree(2, ss, l, 1.0 + rng() * 0.8)
        else pushTree(8, ss, l, 0.7 + rng() * 1.4)
      } else if (b === BIOME.MOUNTAIN) {
        if (rng() < 0.55) pushTree(1, ss, l, 0.85 + rng() * 0.75)
        else if (rng() < 0.7) pushTree(8, ss, l, 0.8 + rng() * 1.6)
        else pushTree(7, ss, l, 0.6 + rng() * 0.7)
      } else if (b === BIOME.TROPICAL_FOREST) {
        if (rng() < 0.52) pushTree(3, ss, l, 0.9 + rng() * 0.8)
        else if (rng() < 0.75) pushTree(0, ss, l, 0.85 + rng() * 0.75)
        else pushTree(7, ss, l, 0.7 + rng() * 0.9)
      } else if (b === BIOME.DENSE_FOREST) {
        const r = rng()
        if (r < 0.42) pushTree(0, ss, l, 0.9 + rng() * 0.85)
        else if (r < 0.70) pushTree(1, ss, l, 0.85 + rng() * 0.8)
        else if (r < 0.86) pushTree(4, ss, l, 0.8 + rng() * 0.7)
        else pushTree(7, ss, l, 0.6 + rng() * 0.8)
      } else if (b === BIOME.DESERT) {
        const r = rng()
        if (r < 0.28) pushTree(6, ss, l, 0.8 + rng() * 0.7)
        else if (r < 0.54) pushTree(7, ss, l, 0.55 + rng() * 0.65)
        else pushTree(8, ss, l, 0.55 + rng() * 1.1)
      } else if (b === BIOME.BEACH || b === BIOME.COASTAL) {
        const r = rng()
        if (r < 0.32) pushTree(3, ss, l, 0.85 + rng() * 0.65)
        else if (r < 0.58) pushTree(5, ss, l, 0.85 + rng() * 0.7)
        else if (r < 0.82) pushTree(7, ss, l, 0.5 + rng() * 0.6)
        else pushTree(8, ss, l, 0.6 + rng() * 1.0)
      } else if (b === BIOME.COUNTRYSIDE || b === BIOME.GRASSLAND) {
        const r = rng()
        if (r < 0.36) pushTree(0, ss, l, 0.8 + rng() * 0.75)
        else if (r < 0.54) pushTree(4, ss, l, 0.75 + rng() * 0.7)
        else if (r < 0.66) pushTree(5, ss, l, 0.8 + rng() * 0.65)
        else if (r < 0.84) pushTree(7, ss, l, 0.55 + rng() * 0.7)
      } else if (b === BIOME.VILLAGE || b === BIOME.SUBURBAN) {
        const r = rng()
        if (r < 0.42) pushTree(0, ss, l, 0.8 + rng() * 0.6)
        else if (r < 0.68) pushTree(4, ss, l, 0.75 + rng() * 0.5)
        else pushTree(7, ss, l, 0.5 + rng() * 0.6)
      } else if (b === BIOME.CITY || b === BIOME.INDUSTRIAL) {
        if (Math.abs(l) > roadHalf + 18 && rng() < 0.55) pushTree(0, ss, l, 0.75 + rng() * 0.45)
      }
    }

    // Roadside grass tufts & undergrowth near road (LOD0 only)
    if (lod === 0) {
      for (let i = 0; i < 22; i++) {
        const ss = s0 + rng() * OPEN_CHUNK
        const side = rng() < 0.5 ? -1 : 1
        const l = side * (roadHalf + 1.0 + rng() * 7.5)
        const info = sampleBiome(seed, ss, l, terrainHeight(seed, ss, l))
        if (info.biome === BIOME.OCEAN || info.biome === BIOME.BEACH || info.biome === BIOME.DESERT || info.biome === BIOME.CITY || info.biome === BIOME.INDUSTRIAL) continue
        pushTree(9, ss, l, 0.75 + rng() * 0.75)
      }
    }
    for (let k = 0; k < buckets.length; k++) {
      species.push(buckets[k].length ? new Float32Array(buckets[k]) : null)
    }
  } else {
    for (let k = 0; k < 10; k++) species.push(null)
  }

  // 5) WATER SURFACE packet when sea/ocean/beach or river/lake present
  let water = null
  let hasWater = false
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < latN; c++) {
      const yW = tPos[(r * latN + c) * 3 + 1] + anchorY
      if (yW < 0.35) { hasWater = true; break }
    }
  }
  if (hasWater) {
    const wPos = [], wUv = [], wIdx = []
    const wlats = lod === 2 ? [-520, 0, 960] : [-240, -110, -34, 0, 34, 110, 240]
    const wrows = rows
    for (let r = 0; r < wrows; r++) {
      const s = s0 + (s1 - s0) * (r / (wrows - 1))
      for (let c = 0; c < wlats.length; c++) {
        const l = wlats[c]
        const p = toLocal(s, l, -anchorY) // sea level y=0 -> local y = -anchorY
        wPos.push(p[0], -anchorY, p[2])
        wUv.push(p[0], p[2])
      }
    }
    for (let r = 0; r < wrows - 1; r++) {
      for (let c = 0; c < wlats.length - 1; c++) {
        const a = r * wlats.length + c, b = a + 1, d = (r + 1) * wlats.length + c, e = d + 1
        wIdx.push(a, b, e, a, e, d)
      }
    }
    water = { pos: new Float32Array(wPos), uv: new Float32Array(wUv), idx: new Uint32Array(wIdx) }
  }

  return {
    chunkIndex,
    s0,
    sMid,
    lod,
    biome: midBiome.biome,
    biomeName: midBiome.name,
    struct,
    terrain: { pos: tPos, norm: tNorm, col: tCol, meta: tMeta, idx: new Uint32Array(tIdx) },
    structures: fSolid.finish(),
    species,
    water
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = ({data}) => {
    const {jobId, seed, chunkIndex, lod} = data
    try {
      const chunk = buildChunkData(seed, chunkIndex, lod)
      const transfers = []
      if (chunk.terrain) transfers.push(chunk.terrain.pos.buffer, chunk.terrain.norm.buffer, chunk.terrain.col.buffer, chunk.terrain.meta.buffer, chunk.terrain.idx.buffer)
      if (chunk.structures) transfers.push(chunk.structures.pos.buffer, chunk.structures.norm.buffer, chunk.structures.uv.buffer, chunk.structures.col.buffer, chunk.structures.mat.buffer, chunk.structures.idx.buffer)
      for (const sp of chunk.species) if (sp) transfers.push(sp.buffer)
      if (chunk.water) transfers.push(chunk.water.pos.buffer, chunk.water.uv.buffer, chunk.water.idx.buffer)
      self.postMessage({jobId, ok: true, chunk}, transfers)
    } catch (err) {
      self.postMessage({jobId, ok: false, error: String(err?.message || err)})
    }
  }
}
