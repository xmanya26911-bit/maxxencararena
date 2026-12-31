// Dynamic day/night cycle, golden/blue hour lighting, dynamic clouds, lightning
// storms and snow weather. Feeds the existing LightRig shader uniforms cleanly.

export const lightingNames = ['Journey', 'Afternoon', 'Sunset', 'Golden hour', 'Blue hour', 'Night', '24h Cycle']
export const weatherModeNames = ['Changing', 'After rain', 'Rain', 'Dry', 'Thunderstorm', 'Snow']
export const timeSpeedNames = ['Slow', 'Normal', 'Fast']

export function dayPhase(hour) {
  // hour in [0, 24)
  const h = ((hour % 24) + 24) % 24
  if (h < 4.5 || h >= 21.5) return 'night'
  if (h < 6.7) return 'dawn'
  if (h < 10.5) return 'morning'
  if (h < 15.2) return 'day'
  if (h < 17.6) return 'golden'
  if (h < 19.2) return 'sunset'
  if (h < 20.4) return 'blue'
  return 'night'
}

// Evaluates sun elevation (radians), azimuth, dusk factor (0 day .. 1 night/golden),
// key/bounce/mist colors and exposure target for a given hour of day.
export function evaluateDayNight(hour, out = {}) {
  const h = ((hour % 24) + 24) % 24
  // Sun elevation: peak at ~11:00 (~1.02 rad), horizon at ~17:00 golden hour, below at night
  const theta = ((h - 5) / 24) * Math.PI * 2
  const rawY = Math.sin(theta) * 1.08 + 0.08
  const elev = rawY
  // Azimuth sweeps east (-Z to +X) across the day
  const az = -1.72 + (h / 24) * Math.PI * 2
  const sunY = Math.max(0.015, elev)
  out.sunX = Math.sin(az) * Math.cos(elev)
  out.sunY = sunY
  out.sunZ = -Math.cos(az) * Math.cos(elev)
  out.elevation = elev

  const night = Math.max(0, Math.min(1, (-elev + 0.03) / 0.45))
  const golden = Math.max(0, 1 - Math.min(1, Math.abs(elev - 0.16) / 0.36)) // near horizon
  const blue = Math.max(0, 1 - Math.min(1, Math.abs(elev + 0.12) / 0.32))
  const day = Math.max(0, Math.min(1, (elev - 0.08) / 0.45))

  // Dusk uniform: 0 midday .. ~0.7 golden .. ~0.86 blue .. ~0.96 night
  const dusk = Math.min(1, Math.max(0,
    night * 0.96 + blue * 0.78 + golden * 0.82 + (day < 0.2 ? 0.12 : 0)
  ))
  out.dusk = Math.min(1, Math.max(0, 0.12 + 0.84 * dusk))
  out.night = night
  out.golden = golden
  out.blue = blue
  out.phase = dayPhase(h)

  // Key light (sun/moon), ambient bounce and mist colors
  const warmKey = [1.16, 0.68, 0.34]
  const dayKey = [1.08, 0.95, 0.74]
  const nightKey = [0.24, 0.33, 0.52]
  const tWarm = Math.min(1, golden * 0.85 + blue * 0.55 + night * 0.15)
  let kx = dayKey[0] + (warmKey[0] - dayKey[0]) * tWarm
  let ky = dayKey[1] + (warmKey[1] - dayKey[1]) * tWarm
  let kz = dayKey[2] + (warmKey[2] - dayKey[2]) * tWarm
  kx = kx * (1 - night) + nightKey[0] * night
  ky = ky * (1 - night) + nightKey[1] * night
  kz = kz * (1 - night) + nightKey[2] * night
  out.keyR = kx; out.keyG = ky; out.keyB = kz

  const dayB = [0.46, 0.50, 0.56]
  const warmB = [0.40, 0.34, 0.40]
  const nightB = [0.06, 0.09, 0.16]
  const tB = Math.min(1, golden * 0.72 + blue * 0.88 + night * 0.95)
  out.bounceR = (dayB[0] * (1 - tB) + warmB[0] * tB) * (1 - night * 0.85) + nightB[0] * night * 0.85
  out.bounceG = (dayB[1] * (1 - tB) + warmB[1] * tB) * (1 - night * 0.85) + nightB[1] * night * 0.85
  out.bounceB = (dayB[2] * (1 - tB) + warmB[2] * tB) * (1 - night * 0.85) + nightB[2] * night * 0.85

  out.mistR = 0.73 + 0.08 * golden + 0.14 * blue - 0.28 * night
  out.mistG = 0.81 - 0.14 * golden - 0.02 * blue - 0.28 * night
  out.mistB = 0.88 - 0.24 * golden + 0.06 * blue - 0.14 * night

  out.exposure = 1.0 - 0.22 * night + 0.06 * golden
  out.streetLamps = Math.max(0, Math.min(1, night * 1.15 + blue * 0.72 + golden * 0.32))
  out.stars = night * (1 - blue * 0.4)
  return out
}

export class DayNightCycle {
  constructor() {
    this.hour = 15.5
    this.speed = 0.08 // hours per real minute at Normal (~5 min per hour -> 2h cycle)
    this.state = evaluateDayNight(this.hour)
    this.lightning = 0
    this._nextLightning = 4
    this._flash = 0
  }
  reset(hour = 15.5) {
    this.hour = ((hour % 24) + 24) % 24
    evaluateDayNight(this.hour, this.state)
  }
  update(dt, mode = 0, speedIndex = 1) {
    if (mode === 6) {
      // 24h cycle: fast index scales hours per second
      const hps = [0.004, 0.012, 0.032][speedIndex] ?? 0.012
      this.hour = (this.hour + dt * hps) % 24
      evaluateDayNight(this.hour, this.state)
    }
    // Lightning flash decay for thunderstorms
    if (this._flash > 0) {
      this._flash = Math.max(0, this._flash - dt * 4.5)
    }
    this.lightning = this._flash
    return this.state
  }
  strike(strength = 1) {
    this._flash = Math.max(this._flash, strength)
    this.lightning = this._flash
  }
  // Dynamic cloud drift factor over time
  cloudDrift(t) {
    return (t * 0.018) % 1
  }
}
