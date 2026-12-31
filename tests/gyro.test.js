import test from 'node:test'
import assert from 'node:assert/strict'
import {tiltFromOrientation, shapeGyro, screenAngle, GyroSteer} from '../src/gyro.js'

test('Gyroscope steering projects left/right tilt identically in both landscape phone orientations', () => {
  // Landscape-left (screen.orientation.angle = 90): tilt right side down -> beta positive
  const landscapeLeft = tiltFromOrientation(20, 0, 90)
  assert(landscapeLeft > 0.25, 'expected steer right in landscape-left, got ' + landscapeLeft)
  // Landscape-right (angle = -90): tilt right side down -> beta negative
  const landscapeRight = tiltFromOrientation(-20, 0, -90)
  assert(landscapeRight > 0.25, 'expected steer right in landscape-right, got ' + landscapeRight)
  // Opposite tilt steers left
  assert(tiltFromOrientation(-20, 0, 90) < -0.25)
  assert(tiltFromOrientation(20, 0, -90) < -0.25)
  // Portrait (angle = 0): gamma positive = right edge down
  assert(tiltFromOrientation(0, 25, 0) > 0.25)
  assert(tiltFromOrientation(0, -25, 0) < -0.25)
  // Malformed sensor readings never leak NaN
  assert.equal(tiltFromOrientation(undefined, 10, 0), 0)
  assert.equal(tiltFromOrientation(NaN, NaN, 90), 0)
  assert.equal(shapeGyro(0.02, 0), 0)
  assert(shapeGyro(0.35, 0) > 0.5)
  assert(shapeGyro(-0.35, 0) < -0.5)
  assert(typeof screenAngle() === 'number')
})

test('GyroSteer calibrates neutral, smooths tilt, scales sensitivity and relaxes on disable', async () => {
  const gyro = new GyroSteer()
  assert.equal(gyro.enabled, false)
  assert.equal(await gyro.enable(), true)
  assert.equal(gyro.enabled, true)
  // Simulate first sensor reading at current resting angle -> neutral zero.
  gyro.raw = 0.12
  gyro.available = true
  gyro.calibrate()
  // Still at resting angle -> zero steering despite deadzone boundaries.
  assert.equal(gyro.read(1 / 60, {gyroSensitivity: 1}), 0)
  // Tilt right from neutral (0.12 + 0.35) and smooth toward lock.
  gyro.raw = 0.47
  let right = 0
  for (let i = 0; i < 60; i++) right = gyro.read(1 / 60, {gyroSensitivity: 1})
  assert(right > 0.5, 'expected right tilt to register, got ' + right)
  assert(right <= 1)
  // Opposite tilt mirrors steering.
  gyro.raw = 0.12 - 0.35
  let left = 0
  for (let i = 0; i < 60; i++) left = gyro.read(1 / 60, {gyroSensitivity: 1})
  assert(left < -0.5, 'expected left tilt to register, got ' + left)
  assert(left >= -1)
  // Higher sensitivity reaches steering lock with less tilt.
  const slow = new GyroSteer()
  slow.enabled = slow.available = slow.calibrated = true
  slow.zero = 0
  slow.raw = 0.085
  const low = slow.read(0.5, {gyroSensitivity: 0})
  slow.level = 0
  const high = slow.read(0.5, {gyroSensitivity: 2})
  assert(high > low && Number.isFinite(high))
  // Turning gyro off decays steering smoothly back to centre.
  gyro.disable()
  let settled = left
  for (let i = 0; i < 90; i++) settled = gyro.read(1 / 30, {gyroSensitivity: 1})
  assert.equal(settled, 0)
})
