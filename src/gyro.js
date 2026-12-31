// Device gyroscope steering for mobile phones.
// Projects gravity onto the screen's horizontal axis so tilting left/right
// works identically in both landscape orientations and portrait.
import {clamp} from './route.js'

const DEG = Math.PI / 180

export function screenAngle() {
  if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
    return screen.orientation.angle
  }
  if (typeof window !== 'undefined' && typeof window.orientation === 'number') {
    return window.orientation
  }
  return 0
}

// Returns screen-space rightward gravity component (-1..1, positive = right tilt).
export function tiltFromOrientation(beta, gamma, angle = 0) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return 0
  const b = clamp(beta, -90, 90) * DEG
  const g = clamp(gamma, -90, 90) * DEG
  const gx = Math.sin(g)
  const gy = -Math.sin(b) * Math.cos(g)
  const a = angle * DEG
  // screen-right in device frame: angle 0 -> +X, 90 -> -Y, 180 -> -X, -90 -> +Y
  return gx * Math.cos(a) - gy * Math.sin(a)
}

export function shapeGyro(input, zero = 0, {range = 0.52, deadzone = 0.07, sensitivity = 1} = {}) {
  const delta = input - zero
  const norm = delta / Math.max(0.12, range / Math.max(0.35, sensitivity))
  const abs = Math.abs(norm)
  if (abs <= deadzone) return 0
  const curved = Math.min(1, (abs - deadzone) / (1 - deadzone))
  return Math.sign(norm) * Math.pow(curved, 1.18) * Math.min(1.15, sensitivity)
}

export class GyroSteer {
  constructor() {
    this.enabled = false
    this.supported = typeof window !== 'undefined' && ('DeviceOrientationEvent' in window)
    this.available = false
    this.permission = 'unknown'
    this.raw = 0
    this.zero = 0
    this.level = 0
    this.lastTime = 0
    this.calibrated = false
    this._onOrientation = e => this._handle(e)
    this._onResize = () => { this.zero = this.raw; this.calibrated = false }
  }

  attach() {
    if (this._attached) return
    this._attached = true
    if (typeof window !== 'undefined') {
      window.addEventListener('deviceorientation', this._onOrientation, true)
      window.addEventListener('resize', this._onResize, {passive: true})
    }
    if (typeof window !== 'undefined' && typeof screen !== 'undefined' && screen.orientation?.addEventListener) {
      screen.orientation.addEventListener('change', this._onResize)
    }
  }

  detach() {
    if (!this._attached) return
    this._attached = false
    if (typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this._onOrientation, true)
      window.removeEventListener('resize', this._onResize)
    }
    if (typeof window !== 'undefined' && typeof screen !== 'undefined' && screen.orientation?.removeEventListener) {
      screen.orientation.removeEventListener('change', this._onResize)
    }
  }

  async requestPermission() {
    this.attach()
    if (typeof window !== 'undefined' && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission()
        this.permission = res
        if (res !== 'granted') return false
      } catch {
        this.permission = 'denied'
        return false
      }
    } else {
      this.permission = 'granted'
    }
    return true
  }

  async enable() {
    const ok = await this.requestPermission()
    if (!ok) return false
    this.enabled = true
    this.attach()
    this.zero = this.raw
    this.calibrated = this.available
    return true
  }

  disable() {
    this.enabled = false
    this.level = 0
  }

  calibrate() {
    this.zero = this.raw
    this.calibrated = true
  }

  _handle(e) {
    const gamma = e.gamma ?? 0
    const beta = e.beta ?? 0
    const angle = screenAngle()
    const val = tiltFromOrientation(beta, gamma, angle)
    this.raw = val
    this.available = true
    if (!this.calibrated) {
      this.zero = val
      this.calibrated = true
    }
  }

  read(dt = 1 / 60, prefs = {}) {
    if (!this.enabled || !this.available) {
      this.level = Math.exp(-dt * 18) * this.level
      if (Math.abs(this.level) < 0.001) this.level = 0
      return this.level
    }
    const sens = [0.76, 1.0, 1.32][prefs.gyroSensitivity ?? 1] ?? 1.0
    const target = shapeGyro(this.raw, this.zero, {sensitivity: sens})
    const k = 1 - Math.exp(-dt * 16)
    this.level += (target - this.level) * k
    if (Math.abs(this.level) < 0.0005 && target === 0) this.level = 0
    return clamp(this.level, -1, 1)
  }
}
