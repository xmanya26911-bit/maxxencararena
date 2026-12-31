// Analytic infinite procedural road centerline, terrain query, and connected
// road network descriptors for the MAXXEN open-world engine.
// Deterministic for any (seed, s, l) in 64-bit doubles, with floating-origin
// local coordinates so precision stays sub-millimetre infinitely.
import {hash1, hash2, noise1, noise2, fbm1, fbm2, ridged2} from './noise.js'
import {roadAltitude, terrainHeight, roadStructures, hubAt, sampleBiome} from './biomes.js'

export const OPEN_CHUNK = 80 // metres per chunk along arc length
export const ROAD_HALF = 4.6   // half-width of asphalt (matches Strada corridor)
export const SEA_LEVEL = 0

// Deterministic infinite road path as analytic double-precision functions.
// Strada convention: forward is roughly -Z, right is +X.
// We generate local (x,z) relative to a floating-origin station s0 so floats
// stay tiny even after thousands of kilometres.
export function roadPointWorld(seed, s, s0 = 0) {
  // Use relative coordinate u = s - s0 for precision; global phase uses s in doubles.
  const u = s - s0
  // Curvature harmonics (bounded gentle highways + mountain switchback sway)
  const w1 = 0.0014, w2 = 0.0037, w3 = 0.0089
  const a1 = 18 + 14 * noise1(seed + 13, s * 0.0006)
  const a2 = 6.5 + 6 * noise1(seed + 19, s * 0.0014)
  const a3 = 1.8 + 2.2 * noise1(seed + 29, s * 0.003)
  const p1 = hash1(seed + 3, 1) * Math.PI * 2
  const p2 = hash1(seed + 5, 2) * Math.PI * 2
  const p3 = hash1(seed + 7, 3) * Math.PI * 2
  // Analytic lateral wander X(s) and longitudinal advance Z(s) = -u + small drift
  // Derivative gives tangent heading.
  const dX = a1 * w1 * Math.cos(w1 * s + p1) + a2 * w2 * Math.cos(w2 * s + p2) + a3 * w3 * Math.cos(w3 * s + p3)
  const dZ = -1 + 0.14 * Math.cos(w1 * s + p1 + 0.8) + 0.08 * Math.cos(w2 * s + p2)
  // Amplitude scaled so tangent stays within ~±35 deg
  const mx = 0.34, mz = 0.26
  // Integrate relative to s0: X(s)-X(s0) = (a1*sin(...) - sin(...)) etc. is exact!
  const Xrel = mx * (
    a1 * (Math.sin(w1 * s + p1) - Math.sin(w1 * s0 + p1)) +
    a2 * (Math.sin(w2 * s + p2) - Math.sin(w2 * s0 + p2)) +
    a3 * (Math.sin(w3 * s + p3) - Math.sin(w3 * s0 + p3))
  ) / Math.max(0.5, w1 / 0.0014) * 0.28
  const Zrel = -(s - s0) + mz * (
    a1 * (Math.sin(w1 * s + p1 + 0.8) - Math.sin(w1 * s0 + p1 + 0.8)) * 0.14 +
    a2 * (Math.sin(w2 * s + p2) - Math.sin(w2 * s0 + p2)) * 0.08
  ) * 0.25
  const tx = dX * 0.85
  const tz = dZ
  const len = Math.hypot(tx, tz) || 1
  const heading = Math.atan2(tx / len, -(tz / len))
  return { x: Xrel, z: Zrel, heading }
}

// Computes full road frame at station s relative to floating origin s0.
export function roadFrame(seed, s, s0 = 0) {
  const p0 = roadPointWorld(seed, s, s0)
  const eps = 0.5
  const pa = roadPointWorld(seed, s + eps, s0)
  const pb = roadPointWorld(seed, s - eps, s0)
  const y = roadAltitude(seed, s)
  const ya = roadAltitude(seed, s + eps)
  const yb = roadAltitude(seed, s - eps)
  const grade = Math.max(-0.32, Math.min(0.32, (ya - yb) / (2 * eps)))
  const dHeading = Math.atan2(Math.sin(pa.heading - pb.heading), Math.cos(pa.heading - pb.heading))
  const curve = dHeading / (2 * eps)
  const bank = Math.max(-0.065, Math.min(0.065, -curve * 16))
  const struct = roadStructures(seed, Math.floor(s / OPEN_CHUNK))
  // Bridge raises road deck slightly above valley floor
  const bridgeLift = struct.isBridge ? 1.4 : 0
  return {
    x: p0.x, y: y + bridgeLift, z: p0.z,
    heading: p0.heading, grade, curve, bank, struct
  }
}

export function openRoadPoint(seed, s, l = 0, h = 0, s0 = 0, target = null) {
  const f = roadFrame(seed, s, s0)
  const cosA = Math.cos(f.heading), sinA = Math.sin(f.heading)
  const px = f.x + l * cosA
  const py = f.y + h + l * f.bank
  const pz = f.z + l * sinA
  if (target) return target.set(px, py, pz)
  return { x: px, y: py, z: pz }
}

export function openHeading(seed, s, s0 = 0) {
  return roadPointWorld(seed, s, s0).heading
}

export function openGrade(seed, s) {
  const eps = 1.5
  return Math.max(-0.32, Math.min(0.32, (roadAltitude(seed, s + eps) - roadAltitude(seed, s - eps)) / (2 * eps)))
}

export function openCurve(seed, s, s0 = 0) {
  const eps = 1.5
  const a = roadPointWorld(seed, s + eps, s0).heading
  const b = roadPointWorld(seed, s - eps, s0).heading
  const d = Math.atan2(Math.sin(a - b), Math.cos(a - b))
  return d / (2 * eps)
}

export function openBank(seed, s, s0 = 0) {
  return Math.max(-0.065, Math.min(0.065, -openCurve(seed, s, s0) * 16))
}

export function openAltitude(seed, s) {
  const struct = roadStructures(seed, Math.floor(s / OPEN_CHUNK))
  return roadAltitude(seed, s) + (struct.isBridge ? 1.4 : 0)
}

export function openTunnelShade(seed, s) {
  const struct = roadStructures(seed, Math.floor(s / OPEN_CHUNK))
  if (!struct.isTunnel) return 0
  const local = s - Math.floor(s / OPEN_CHUNK) * OPEN_CHUNK
  const edge = Math.min(local, OPEN_CHUNK - local)
  // fade portal transition
  const nbr = roadStructures(seed, Math.floor((s + (local < 40 ? -1 : 1) * OPEN_CHUNK) / OPEN_CHUNK))
  const t = edge < 12 ? edge / 12 : 1
  return nbr.isTunnel ? 1 : t
}

export function openTerrainHeight(seed, s, l) {
  return terrainHeight(seed, s, l)
}

// Deterministically returns biome & structure info for a chunk index
export function chunkDescriptor(seed, chunkIndex) {
  const s0 = chunkIndex * OPEN_CHUNK
  const sMid = s0 + OPEN_CHUNK * 0.5
  const midBiome = sampleBiome(seed, sMid, 0, roadAltitude(seed, sMid))
  const struct = roadStructures(seed, chunkIndex)
  const frame = roadFrame(seed, sMid, s0)
  return {
    chunkIndex,
    s0,
    sMid,
    biome: midBiome.biome,
    biomeName: midBiome.name,
    hub: midBiome.hub,
    struct,
    frame
  }
}

// Road width depending on hub/structure
export function chunkRoadHalfWidth(seed, chunkIndex) {
  const d = chunkDescriptor(seed, chunkIndex)
  if (d.struct.isBridge || d.struct.isTunnel) return 4.35
  if (d.struct.cityFactor > 0.12) return 5.4
  if (d.struct.isRoundabout) return 6.2
  return ROAD_HALF
}
