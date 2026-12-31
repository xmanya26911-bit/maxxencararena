// Deterministic seeded noise, PRNG, and erosion-inspired fBm primitives used
// by both the open-world Web Worker and main thread (must stay pure/deterministic).

export function hash1(seed, x) {
  let h = Math.imul((seed | 0) ^ (x | 0), 0x27d4eb2d)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function hash2(seed, x, y) {
  let h = Math.imul((seed | 0) ^ Math.imul(x | 0, 0x1b873593), 0x27d4eb2d)
  h = Math.imul(h ^ Math.imul(y | 0, 0xcc9e2d51), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function mulberry32(seed) {
  let a = (seed >>> 0) || 1
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smooth = t => t * t * (3 - 2 * t)

// Smooth 2D value noise in [-1, 1]
export function noise2(seed, x, y) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = smooth(x - ix), fy = smooth(y - iy)
  const a = hash2(seed, ix, iy)
  const b = hash2(seed, ix + 1, iy)
  const c = hash2(seed, ix, iy + 1)
  const d = hash2(seed, ix + 1, iy + 1)
  const top = a + (b - a) * fx
  const bot = c + (d - c) * fx
  return (top + (bot - top) * fy) * 2 - 1
}

// 1D smooth value noise in [-1, 1]
export function noise1(seed, x) {
  const ix = Math.floor(x)
  const f = smooth(x - ix)
  const a = hash1(seed, ix) * 2 - 1
  const b = hash1(seed, ix + 1) * 2 - 1
  return a + (b - a) * f
}

export function fbm2(seed, x, y, octaves = 4, lacunarity = 2.03, gain = 0.5) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += noise2(seed + i * 131, x * freq, y * freq) * amp
    norm += amp
    freq *= lacunarity
    amp *= gain
  }
  return sum / norm
}

// Ridged multifractal for sharp mountain crests and erosion spines
export function ridged2(seed, x, y, octaves = 4, lacunarity = 2.07, gain = 0.52) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0, weight = 1
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise2(seed + i * 197, x * freq, y * freq))
    n = n * n * weight
    weight = Math.min(1, Math.max(0, n * 1.85))
    sum += n * amp
    norm += amp
    freq *= lacunarity
    amp *= gain
  }
  return sum / norm
}

export function fbm1(seed, x, octaves = 4, lacunarity = 2.0, gain = 0.5) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += noise1(seed + i * 137, x * freq) * amp
    norm += amp
    freq *= lacunarity
    amp *= gain
  }
  return sum / norm
}

// Domain-warped erosion-inspired height perturbator
export function warpedNoise(seed, x, y) {
  const wx = x + 0.38 * noise2(seed + 31, x * 0.5, y * 0.5)
  const wy = y + 0.38 * noise2(seed + 37, x * 0.5 + 4.2, y * 0.5 - 1.7)
  return fbm2(seed, wx, wy, 4)
}
