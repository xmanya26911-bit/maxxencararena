// Floating origin manager for effectively infinite world coordinates.
// Persistent world coordinates are kept in 64-bit JS doubles while rendered
// coordinates stay within a small local window so WebGL float32 transforms
// keep sub-millimetre precision after thousands of kilometres.

export class FloatingOrigin {
  constructor(span = 2000) {
    this.span = span
    this.x = 0
    this.y = 0
    this.z = 0
    this.s = 0
    this.shifts = 0
  }

  reset(x = 0, y = 0, z = 0, s = 0) {
    this.x = x
    this.y = y
    this.z = z
    this.s = s
    this.shifts = 0
  }

  // Converts persistent world doubles into render-space local doubles.
  toLocal(wx, wy, wz) {
    return { x: wx - this.x, y: wy - this.y, z: wz - this.z }
  }

  // Checks whether the focus point has moved beyond the recenter threshold.
  // Returns a shift delta if recentered, otherwise null.
  maybeRecenter(wx, wy, wz, ws, force = false) {
    const dx = wx - this.x
    const dy = wy - this.y
    const dz = wz - this.z
    const dist = Math.hypot(dx, dz)
    if (!force && dist < this.span) return null
    this.x = wx
    this.y = wy
    this.z = wz
    this.s = ws
    this.shifts++
    return { dx: -dx, dy: -dy, dz: -dz, x: wx, y: wy, z: wz, s: ws }
  }
}
