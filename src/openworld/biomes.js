// Deterministic climate, elevation, district hubs and biome classification
// for the infinite procedural open world.
import {hash1, hash2, noise1, noise2, fbm2, ridged2} from './noise.js'

export const BIOME = {
  OCEAN: 0,
  BEACH: 1,
  COASTAL: 2,
  RIVER: 3,
  LAKE: 4,
  DENSE_FOREST: 5,
  TROPICAL_FOREST: 6,
  GRASSLAND: 7,
  COUNTRYSIDE: 8,
  DESERT: 9,
  MOUNTAIN: 10,
  SNOW_MOUNTAIN: 11,
  VILLAGE: 12,
  SUBURBAN: 13,
  CITY: 14,
  INDUSTRIAL: 15
}

export const BIOME_NAMES = [
  'Ocean', 'Coastline Beach', 'Coastal Cliffs', 'River Valley', 'Alpine Lake',
  'Dense Forest', 'Tropical Jungle', 'Open Grasslands', 'Countryside', 'Desert Dunes',
  'Rocky Mountains', 'Snow Mountains', 'Rural Village', 'Suburbs', 'Metropolitan City', 'Industrial District'
]

export const BIOME_COLORS = [
  [0.05, 0.16, 0.24], // ocean
  [0.76, 0.69, 0.52], // beach sand
  [0.36, 0.37, 0.30], // coastal cliff/scrub
  [0.24, 0.26, 0.18], // river bank
  [0.18, 0.28, 0.22], // lake shore
  [0.12, 0.21, 0.09], // dense forest
  [0.09, 0.26, 0.08], // tropical forest
  [0.31, 0.39, 0.15], // grasslands
  [0.27, 0.35, 0.14], // countryside
  [0.69, 0.54, 0.33], // desert dunes
  [0.34, 0.33, 0.31], // rocky mountain
  [0.85, 0.89, 0.94], // snow mountain
  [0.34, 0.36, 0.22], // village
  [0.29, 0.33, 0.19], // suburban
  [0.31, 0.31, 0.32], // city
  [0.32, 0.31, 0.29]  // industrial
]

// Deterministic regional hubs (city / suburban / village / industrial) placed along s.
// Hubs span ~900-1600 m of road and repeat organically without obvious periodicity.
export function hubAt(seed, s) {
  const cellLen = 2200
  const cell = Math.floor(s / cellLen)
  // Check current and neighbouring cells so hubs can straddle boundaries
  for (let c = cell - 1; c <= cell + 1; c++) {
    const r0 = hash1(seed + 401, c)
    if (r0 < 0.34) continue // gaps between settlements
    const center = (c + 0.2 + hash1(seed + 409, c) * 0.6) * cellLen
    const kindRoll = hash1(seed + 421, c)
    const halfLen = 280 + hash1(seed + 433, c) * 320
    const dist = Math.abs(s - center)
    if (dist > halfLen) continue
    const falloff = 1 - dist / halfLen
    const edge = falloff * falloff * (3 - 2 * falloff)
    // Choose hub type based on region moisture/temperature
    const temp = 0.5 + 0.5 * fbm2(seed + 501, center * 0.00035, 0.3, 3)
    const moist = 0.5 + 0.5 * fbm2(seed + 509, center * 0.0004, 7.1, 3)
    let type = BIOME.VILLAGE
    if (kindRoll > 0.82 && moist < 0.62) type = BIOME.CITY
    else if (kindRoll > 0.62) type = BIOME.SUBURBAN
    else if (kindRoll > 0.42 && temp > 0.48) type = BIOME.INDUSTRIAL
    else if (kindRoll > 0.28) type = BIOME.VILLAGE
    return { cell: c, center, halfLen, dist, edge, type, seed: (seed ^ (c * 2654435761)) | 0 }
  }
  return null
}

// Deterministic road elevation target (smoothed base profile along s)
export function roadAltitude(seed, s) {
  // Large-scale mountain / valley / coastal variation
  const macro = fbm2(seed + 17, s * 0.00022, 3.17, 4)
  const med = fbm2(seed + 23, s * 0.0009, 9.41, 3)
  // Occasional coastal stretches drop near sea level (~6-25m)
  const coast = Math.max(0, Math.min(1, (fbm2(seed + 31, s * 0.00016, 1.73, 3) + 0.12) * 1.8))
  // High mountain stretches climb up to 170-280m
  const peak = Math.pow(Math.max(0, fbm2(seed + 43, s * 0.00018, 5.52, 3) + 0.1), 1.35) * 220
  const base = 26 + (macro * 0.5 + 0.5) * 68 + med * 14 + peak * (1 - coast * 0.82)
  return Math.max(4, base)
}

// Deterministic bridge / tunnel / overpass schedule for a chunk
export function roadStructures(seed, chunkIndex) {
  const s0 = chunkIndex * 80
  // Check for criss-crossing river valley or mountain ridge requiring bridge/tunnel
  const alt = roadAltitude(seed, s0 + 40)
  const ridge = fbm2(seed + 71, (s0 + 40) * 0.00055, 4.7, 3)
  const valley = fbm2(seed + 77, (s0 + 40) * 0.0006, 12.3, 3)
  const rBridge = hash1(seed + 101, chunkIndex)
  const rTunnel = hash1(seed + 107, chunkIndex)
  // Cluster spans into multi-chunk bridges/tunnels
  const bridgeBand = Math.floor(chunkIndex / 4)
  const tunnelBand = Math.floor(chunkIndex / 3)
  const isBridge = hash1(seed + 131, bridgeBand) > 0.76 && rBridge > 0.25
  const isTunnel = alt > 135 && hash1(seed + 139, tunnelBand) > 0.62 && rTunnel > 0.25 && !isBridge
  // Overpass / underpass every ~10-16 chunks
  const overBand = Math.floor(chunkIndex / 12)
  const isOverpass = !isBridge && !isTunnel && hash1(seed + 149, overBand) > 0.64 && (chunkIndex % 12) === 5
  const isRoundabout = !isBridge && !isTunnel && hash1(seed + 151, chunkIndex) > 0.938 && hubAt(seed, s0 + 40)?.type === BIOME.CITY
  const hub = hubAt(seed, s0 + 40)
  const cityFactor = hub ? hub.edge : 0
  // Streetlights and power poles
  const lights = cityFactor > 0.15 || isBridge || (rBridge > 0.71)
  const poles = !lights && cityFactor < 0.1 && rBridge > 0.35 && valley < 0.35
  return {
    isBridge: isBridge && cityFactor < 0.25,
    isTunnel: isTunnel && cityFactor < 0.2,
    isOverpass,
    isRoundabout,
    cityFactor,
    hubType: hub?.type ?? -1,
    lights,
    poles,
    guardRail: !isTunnel && (bridgeBand % 2 === 0 || cityFactor < 0.15 || valley > 0.05)
  }
}

// Deterministic 2D terrain elevation at fractional road coordinates (s, l).
// l = lateral offset from road centreline (+ is right/uphill, - is left/coast).
// Guaranteed continuous & deterministic for any real s and l.
export function terrainHeight(seed, s, l) {
  const alt = roadAltitude(seed, s)
  const a = Math.abs(l)
  const struct = roadStructures(seed, Math.floor(s / 80) & 0x3fffffff)
  const hub = hubAt(seed, s)

  // Road corridor smoothing: road sits on gentle grade near l=0
  if (a < 7) {
    const blend = a / 7
    const localNoise = noise2(seed + 211, s * 0.12, l * 0.25) * 0.14
    return alt + localNoise * blend
  }

  // Macro terrain fields
  const biomeField = fbm2(seed + 223, s * 0.00075, l * 0.00075, 4)
  const temp = 0.5 + 0.5 * fbm2(seed + 229, s * 0.0003, 2.4, 3) - (alt - 50) * 0.0009
  const moist = 0.5 + 0.5 * fbm2(seed + 233, s * 0.00045, 8.2, 3)

  // Ridges & valleys (erosion-inspired)
  const ridge = ridged2(seed + 241, s * 0.0022, l * 0.0022, 4)
  const detail = fbm2(seed + 251, s * 0.012, l * 0.012, 3)

  // Coastal falloff on negative l side during coastal/beach stretches
  const coastWave = 0.5 + 0.5 * fbm2(seed + 31, s * 0.00016, 1.73, 3)
  const isCoastSide = coastWave > 0.55 && l < -6
  let h

  if (isCoastSide) {
    // Descend toward sea level with beach cliffs and coves
    const d = -l - 6
    const shelf = Math.min(1, d / (55 + 35 * coastWave))
    const cliff = Math.sin(Math.min(1, shelf * 2.2) * Math.PI) * 2.4 * ridge
    const beachShelf = Math.max(-6.5, 1.2 - shelf * 10.5 + cliff + detail * (0.8 + shelf * 3.2))
    h = Math.min(alt * (1 - shelf * 0.86) + beachShelf, alt + 6)
    // Smooth near road
    const near = Math.min(1, d / 14)
    h = alt * (1 - near) + h * near
  } else {
    // General inland terrain: hills, mountains, plains, desert dunes, river cuts
    const sideBias = l > 0 ? 1.0 : 0.72
    const slopeStrength = 0.18 + 0.55 * Math.max(0, biomeField + 0.15)
    const distFade = Math.min(1, (a - 6) / (45 + 55 * Math.max(0.2, slopeStrength)))
    const hill = (ridge * 54 * Math.max(0.25, alt / 85) + biomeField * 32 + detail * 4.2) * sideBias
    // Desert dunes (parametric ripples) when hot & dry
    const desertness = Math.max(0, Math.min(1, (temp - 0.55) * 3.2)) * Math.max(0, Math.min(1, (0.45 - moist) * 4.0))
    const dune = Math.sin(s * 0.028 + l * 0.035 + biomeField * 4.5) * 5.2 + Math.sin(s * 0.015 - l * 0.022) * 3.4
    // River carving in valleys
    const riverBand = Math.abs(noise1(seed + 263, s * 0.0014 + 0.5) * 42 + 28)
    const riverCarve = (l > 12 && a > riverBand - 8 && a < riverBand + 8) ? -14 * (1 - Math.abs(a - riverBand) / 8) : 0
    // Road cut/fill grade: smoothly blend up/down near the road
    const cutFill = alt + (hill * 0.45 + dune * desertness * 0.45) * Math.min(1, (a - 6) / 16)
    h = alt + (cutFill - alt) * Math.min(1, (a - 6) / 22) + hill * distFade * 0.95 + dune * desertness * distFade * 0.65 + detail * distFade * 3.5 + riverCarve
  }

  // Bridge notch: carve steep valley under bridges
  if (struct.isBridge && a > 10 && a < 90) {
    const notch = 1 - Math.min(1, (a - 10) / 55)
    const dip = Math.min(h - 3, 22 + alt * 0.4) * notch
    h -= dip
  }

  // Tunnel hill overburden: tunnel bores through a hill/mountain
  if (struct.isTunnel && a < 80) {
    const over = Math.sin(Math.min(1, a / 80) * Math.PI) * (18 + alt * 0.12)
    h = Math.max(h, alt + over)
  }

  // Settlement flattening around hubs
  if (hub && a < 70) {
    const flat = hub.edge * (1 - Math.min(1, a / 70)) * 0.84
    h = h * (1 - flat) + (alt - Math.max(0, a - 7) * 0.06) * flat
  }

  // Ensure gentle continuous transition at l=7
  const ramp = Math.min(1, (a - 6) / 6)
  return alt + (h - alt) * ramp
}

// Classifies biome and returns physical/climate/vegetation/building params.
export function sampleBiome(seed, s, l, height) {
  const alt = height ?? terrainHeight(seed, s, l)
  const a = Math.abs(l)
  const temp = 0.5 + 0.5 * fbm2(seed + 229, s * 0.0003, 2.4, 3) - (alt - 40) * 0.0011
  const moist = 0.5 + 0.5 * fbm2(seed + 233, s * 0.00045, l * 0.00045 + 8.2, 3)
  const hub = hubAt(seed, s)

  let biome
  if (alt < 0.4) biome = BIOME.OCEAN
  else if (alt < 2.2 && a < 95) biome = BIOME.BEACH
  else if (alt > 158 && temp < 0.46) biome = BIOME.SNOW_MOUNTAIN
  else if (alt > 115) biome = BIOME.MOUNTAIN
  else if (a > 10 && a < 36 && moist > 0.7 && Math.abs(alt - roadAltitude(seed, s)) > 7) biome = BIOME.RIVER
  else if (hub && hub.edge > 0.12 && a < 85) {
    biome = hub.type
  } else if (temp > 0.64 && moist > 0.62) biome = BIOME.TROPICAL_FOREST
  else if (temp > 0.60 && moist < 0.42) biome = BIOME.DESERT
  else if (moist > 0.56) biome = BIOME.DENSE_FOREST
  else if (a < 50 && alt < 26 && moist > 0.45) biome = BIOME.COASTAL
  else if (moist > 0.44) biome = BIOME.COUNTRYSIDE
  else biome = BIOME.GRASSLAND

  // Subtle river/lake basin detection
  if (biome !== BIOME.OCEAN && biome !== BIOME.BEACH && l > 0) {
    const riverBand = Math.abs(noise1(seed + 263, s * 0.0014 + 0.5) * 42 + 28)
    if (Math.abs(l - riverBand) < 5.5 && alt < 95) biome = BIOME.RIVER
  }

  const snow = biome === BIOME.SNOW_MOUNTAIN ? 1 : Math.max(0, Math.min(1, (alt - 130) / 55)) * (temp < 0.58 ? 1 : 0)
  const color = BIOME_COLORS[biome]
  const hubEdge = hub ? hub.edge : 0
  return {
    biome,
    name: BIOME_NAMES[biome],
    color,
    temp,
    moist,
    snow,
    hub,
    hubEdge,
    city: biome === BIOME.CITY,
    suburban: biome === BIOME.SUBURBAN,
    industrial: biome === BIOME.INDUSTRIAL,
    village: biome === BIOME.VILLAGE,
    water: biome === BIOME.OCEAN || biome === BIOME.LAKE || biome === BIOME.RIVER,
    sand: biome === BIOME.BEACH || biome === BIOME.DESERT
  }
}
