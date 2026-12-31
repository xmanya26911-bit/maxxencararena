import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  hash2, mulberry32, noise2, fbm2, ridged2
} from '../src/openworld/noise.js'
import {
  roadAltitude, terrainHeight, sampleBiome, roadStructures, hubAt, BIOME
} from '../src/openworld/biomes.js'
import {
  OPEN_CHUNK, openRoadPoint, roadFrame, openTerrainHeight, chunkRoadHalfWidth
} from '../src/openworld/roadnet.js'
import {buildChunkData} from '../src/openworld/world-worker.js'
import {FloatingOrigin} from '../src/openworld/floating-origin.js'
import {evaluateDayNight, DayNightCycle} from '../src/daynight.js'
import {tiltFromOrientation, shapeGyro, screenAngle} from '../src/gyro.js'
import {MOD_CARS, MOD_CAR_LINEUP, MOD_CAR_SETUPS} from '../src/mod-cars.js'

test('Open-world noise and terrain are deterministic for the same seed and differ for another seed', () => {
  assert.equal(hash2(42, 10, -20), hash2(42, 10, -20))
  assert.notEqual(hash2(42, 10, -20), hash2(43, 10, -20))
  const r1 = mulberry32(1234), r2 = mulberry32(1234)
  for (let i = 0; i < 20; i++) assert.equal(r1(), r2())
  assert(Number.isFinite(fbm2(1337, 12.3, -45.6, 4)))
  assert(ridged2(1337, 3.2, 9.4, 4) >= 0 && ridged2(1337, 3.2, 9.4, 4) <= 1)
  for (const s of [-500, 0, 2500, 48000, 140000]) {
    for (const l of [-120, -20, 0, 35, 180]) {
      const a = terrainHeight(20261231, s, l)
      const b = terrainHeight(20261231, s, l)
      const c = terrainHeight(99999999, s + 317, l)
      assert.equal(a, b)
      assert(Number.isFinite(a))
      assert(Number.isFinite(c))
    }
  }
  // Returning to previous coordinates reproduces exact environment
  const snapA = [terrainHeight(7, 12345, -30), terrainHeight(7, 12345, 42), sampleBiome(7, 12345, 20).biome]
  terrainHeight(7, 99999, 50)
  const snapB = [terrainHeight(7, 12345, -30), terrainHeight(7, 12345, 42), sampleBiome(7, 12345, 20).biome]
  assert.deepEqual(snapA, snapB)
})

test('Infinite open-world road and floating origin remain continuous and precise beyond 100 km', () => {
  const seed = 20261231
  const origin = new FloatingOrigin(2000)
  origin.reset(0, 0, 0, 0)
  assert.equal(origin.maybeRecenter(500, 0, 300, 500), null)
  const shift = origin.maybeRecenter(2500, 20, -1200, 2500)
  assert(shift && shift.x === 2500 && origin.shifts === 1)
  assert(Math.abs(origin.toLocal(2510, 25, -1195).x - 10) < 1e-9)

  let prev = openRoadPoint(seed, 100000, 0, 0, 100000)
  for (let s = 100002; s <= 100200; s += 2) {
    const cur = openRoadPoint(seed, s, 0, 0, 100000)
    const step = Math.hypot(cur.x - prev.x, cur.z - prev.z)
    assert(step > 0.5 && step < 3.2, 'continuous road step ' + step)
    assert(Number.isFinite(cur.y) && Number.isFinite(cur.x))
    prev = cur
  }
  assert.equal(chunkRoadHalfWidth(seed, 100), chunkRoadHalfWidth(seed, 100))
  assert(chunkRoadHalfWidth(seed, 100) >= 4.3 && chunkRoadHalfWidth(seed, 100) <= 6.5)
})

test('Biome distribution covers forests, tropical, mountains, snow, desert, coastal, grassland and settlements', () => {
  const seed = 42069
  const seen = new Set()
  for (let s = -5000; s < 180000; s += 800) {
    for (const l of [-80, -24, 0, 22, 70, 140]) {
      const h = terrainHeight(seed, s, l)
      const info = sampleBiome(seed, s, l, h)
      seen.add(info.biome)
    }
  }
  assert(seen.size >= 8, 'Expected varied biomes, saw ' + [...seen].join(','))
  assert(seen.has(BIOME.DENSE_FOREST) || seen.has(BIOME.TROPICAL_FOREST) || seen.has(BIOME.GRASSLAND))
})

test('Open-world worker builds deterministic chunk terrain, roads, bridges/tunnels and vegetation', () => {
  const seed = 20261231
  const c0 = buildChunkData(seed, 12, 0)
  const c1 = buildChunkData(seed, 12, 0)
  assert.deepEqual(Array.from(c0.terrain.pos.slice(0, 60)), Array.from(c1.terrain.pos.slice(0, 60)))
  assert.deepEqual(Array.from(c0.terrain.idx), Array.from(c1.terrain.idx))
  assert(c0.structures && c0.structures.pos.length > 0 && c0.structures.idx.length > 0)
  assert.equal(c0.terrain.norm.length, c0.terrain.pos.length)
  assert.equal(c0.terrain.meta.length, r1Count(c0.terrain.pos) * 4)
  function r1Count(a) { return a.length / 3 }
  // Lower LOD has fewer vertices
  const far = buildChunkData(seed, 12, 2)
  assert(far.terrain.pos.length < c0.terrain.pos.length)

  // Verify bridges/tunnels/overpasses/roundabouts appear deterministically across seeds
  let bridges = 0, tunnels = 0, overpasses = 0, roundabouts = 0
  for (let c = -200; c < 2000; c++) {
    const st = roadStructures(seed, c)
    if (st.isBridge) bridges++
    if (st.isTunnel) tunnels++
    if (st.isOverpass) overpasses++
    if (st.isRoundabout) roundabouts++
  }
  assert(bridges > 5 || tunnels > 5, 'expected bridges or tunnels along long route')
  assert(overpasses > 10, 'expected overpasses along long route')
  assert(roadFrame(seed, 5000, 5000).x === 0)
})

test('Day/night cycle transitions smoothly through sunrise, midday, golden hour, blue hour and night', () => {
  const noon = evaluateDayNight(13)
  const night = evaluateDayNight(0)
  const golden = evaluateDayNight(17)
  const blue = evaluateDayNight(19.8)
  assert(noon.elevation > 0.7 && noon.night < 0.01)
  assert(night.elevation < 0 && night.night > 0.9 && night.streetLamps > 0.8)
  assert(golden.dusk > 0.5 && blue.dusk > night.dusk * 0.7)
  const cycle = new DayNightCycle()
  const startHour = cycle.hour
  cycle.update(1, 6, 1)
  assert(cycle.hour > startHour || cycle.hour < startHour)
  cycle.strike(1)
  assert(cycle.lightning === 1)
  cycle.update(0.5, 6, 1)
  assert(cycle.lightning < 0.6)
})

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
  // Deadzone returns zero
  assert.equal(shapeGyro(0.02, 0), 0)
  assert(shapeGyro(0.35, 0) > 0.5)
  assert(shapeGyro(-0.35, 0) < -0.5)
  assert(typeof screenAngle() === 'number')
})

test('All 7 D:\\MODELS cars are packed into GLB assets with 4 wheel nodes, catalog specs and setup configs', () => {
  assert.equal(MOD_CARS.length, 7)
  assert.equal(MOD_CAR_LINEUP.length, 7)
  assert.equal(MOD_CAR_SETUPS.length, 7)
  for (const c of MOD_CARS) {
    assert(fs.existsSync('./public' + c.lod0.replace('./', '/')))
    assert(fs.existsSync('./public' + c.lod1.replace('./', '/')))
    assert(c.power > 500 && c.weight > 700 && c.speed > 280)
  }
  const catalog = JSON.parse(fs.readFileSync('./public/models/cars/catalog.json', 'utf8'))
  assert.equal(catalog.length, 7)
  for (const entry of catalog) {
    assert(entry.wheelbase < 0, 'front wheel (-Z) should precede rear (+Z)')
    assert(entry.length > 3.5 && entry.length < 6.5)
    assert(entry.width > 1.7 && entry.width < 2.3)
    const buf = fs.readFileSync('./public' + entry.lod0.replace('./', '/'))
    const jl = buf.readUInt32LE(12)
    const json = JSON.parse(buf.toString('utf8', 20, 20 + jl))
    const nodeNames = (json.nodes || []).map(n => n.name)
    for (const w of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
      assert(nodeNames.includes(w), `${entry.id} missing ${w}`)
    }
    assert(nodeNames.includes('Body'))
    // Wheel geometry centered on ground contact and symmetric across axles
    for (const [k, w] of Object.entries(entry.wheels)) {
      assert(Math.abs(w.y - w.radius) < 0.025, `${entry.id} ${k} wheel not grounded: y=${w.y} r=${w.radius}`)
      assert(Math.abs(w.x) < entry.width * 0.55, `${entry.id} ${k} wheel too wide x=${w.x}`)
      assert(Math.abs(w.z) < entry.length * 0.55, `${entry.id} ${k} wheel out of length z=${w.z}`)
    }
    assert(Math.abs(Math.abs(entry.wheels.FL.x) - Math.abs(entry.wheels.FR.x)) < 0.025, `${entry.id} front track asymmetric`)
    assert(Math.abs(Math.abs(entry.wheels.RL.x) - Math.abs(entry.wheels.RR.x)) < 0.025, `${entry.id} rear track asymmetric`)
    assert(Math.abs(entry.wheels.FL.z - entry.wheels.FR.z) < 0.025, `${entry.id} front axle skewed`)
    assert(Math.abs(entry.wheels.RL.z - entry.wheels.RR.z) < 0.025, `${entry.id} rear axle skewed`)
  }
})

test('MAXxEN brand logo assets, icons and loading markup are wired up', () => {
  const assets = ['maxxen-logo.png', 'maxxen-emblem.png', 'maxxen-wordmark.png', 'maxxen-lockup.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'favicon.png', 'apple-touch-icon.png']
  for (const f of assets) assert(fs.existsSync('./public/brand/' + f), `missing public/brand/${f}`)
  const html = fs.readFileSync('./index.html', 'utf8')
  assert(html.includes('./brand/maxxen-emblem.png'))
  assert(html.includes('./brand/maxxen-wordmark.png'))
  assert(html.includes('./brand/favicon.png'))
  const manifest = JSON.parse(fs.readFileSync('./public/manifest.webmanifest', 'utf8'))
  assert(manifest.icons.some(i => i.src.includes('icon-512.png')))
  const brandModule = fs.readFileSync('./src/icons.js', 'utf8')
  assert(brandModule.includes('brandEmblem') && brandModule.includes('maxxen-emblem.png'))
})
