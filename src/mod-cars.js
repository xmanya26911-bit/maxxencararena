// Playable GLB vehicles packed from D:\MODELS (Porsche 911 GT1, Alpine A424,
// Audi R26 F1, Red Bull RB22 F1, McLaren Ultimate Vision GT, Thunder Master Mk II,
// Toyota Supra MK4) plus runtime import support for local device D:\MODELS files.
import {cachedFetch, putDeviceModel, getDeviceModel, listDeviceModels} from './device-store.js'

export const MOD_CARS = [
  {
    id: 'porsche-911-gt1', name: 'Porsche 911 GT1', year: '1996',
    type: 'Twin-turbo Flat-6 · GT1 Homologation',
    power: 600, weight: 1000, speed: 310, grip: 1.18, edge: 1.0, tint: 4,
    lod0: './models/cars/porsche-911-gt1-l0.glb', lod1: './models/cars/porsche-911-gt1-l1.glb',
    setup: { wb: 2.435, radius: .33, front: .45, height: .44, inertia: 1.42, drive: .38, nose: 2.30, tail: 2.30, redline: 8200, gears: [76, 118, 164, 210, 255, 294, 325], corner: 12.8, aero: .00023, delivery: .09, spring: 1.12, brakes: .62, lock: .46, boost: .99 }
  },
  {
    id: 'alpine-a424', name: 'Alpine A424', year: '2024',
    type: 'Twin-Turbo Hybrid V6 · LMH Hypercar',
    power: 680, weight: 1030, speed: 340, grip: 1.24, edge: 1.01, tint: 6,
    lod0: './models/cars/alpine-a424-l0.glb', lod1: './models/cars/alpine-a424-l1.glb',
    setup: { wb: 3.183, radius: .36, front: .44, height: .41, inertia: 1.56, drive: .44, nose: 2.57, tail: 2.57, redline: 8600, gears: [88, 132, 180, 228, 275, 318, 355], corner: 13.2, aero: .00027, delivery: .07, spring: 1.18, brakes: .64, lock: .44, boost: .985 }
  },
  {
    id: 'audi-r26', name: 'Audi R26 F1', year: '2026',
    type: '1.6L Turbo Hybrid V6 · Formula 1',
    power: 1000, weight: 798, speed: 360, grip: 1.34, edge: .96, tint: 5,
    lod0: './models/cars/audi-r26-l0.glb', lod1: './models/cars/audi-r26-l1.glb',
    setup: { wb: 3.373, radius: .355, front: .46, height: .36, inertia: 1.44, drive: .48, nose: 2.68, tail: 2.68, redline: 15000, gears: [92, 136, 184, 232, 282, 326, 365, 392], corner: 14.6, aero: .00042, delivery: .04, spring: 1.34, brakes: .68, lock: .41, boost: .995 }
  },
  {
    id: 'redbull-rb22', name: 'Red Bull RB22 F1', year: '2026',
    type: '1.6L Turbo Hybrid V6 · Formula 1',
    power: 1000, weight: 798, speed: 362, grip: 1.36, edge: .96, tint: 6,
    lod0: './models/cars/redbull-rb22-l0.glb', lod1: './models/cars/redbull-rb22-l1.glb',
    setup: { wb: 3.422, radius: .356, front: .46, height: .36, inertia: 1.42, drive: .48, nose: 2.71, tail: 2.71, redline: 15000, gears: [93, 137, 185, 233, 283, 327, 366, 394], corner: 14.8, aero: .00044, delivery: .04, spring: 1.36, brakes: .69, lock: .41, boost: .996 }
  },
  {
    id: 'mclaren-vision-gt', name: 'McLaren Ultimate Vision GT', year: '2026',
    type: 'Hybrid V8 Quad-Turbo · Concept Hypercar',
    power: 1150, weight: 1250, speed: 385, grip: 1.30, edge: 1.04, tint: 6,
    lod0: './models/cars/mclaren-vision-gt-l0.glb', lod1: './models/cars/mclaren-vision-gt-l1.glb',
    setup: { wb: 2.603, radius: .37, front: .45, height: .43, inertia: 1.54, drive: .46, nose: 2.21, tail: 2.20, redline: 9200, gears: [97, 146, 198, 250, 298, 346, 388], corner: 13.8, aero: .00032, delivery: .065, spring: 1.22, brakes: .66, lock: .43, boost: .992 }
  },
  {
    id: 'thunder-hypercar', name: 'Thunder Master Mk II', year: '2026',
    type: 'Quad-Turbo W16 · Custom Hypercar',
    power: 1450, weight: 1340, speed: 420, grip: 1.32, edge: 1.05, tint: 0,
    lod0: './models/cars/thunder-hypercar-l0.glb', lod1: './models/cars/thunder-hypercar-l1.glb',
    setup: { wb: 2.662, radius: .442, front: .44, height: .42, inertia: 1.60, drive: .42, nose: 2.05, tail: 2.05, redline: 8800, gears: [104, 156, 212, 268, 322, 374, 422], corner: 13.9, aero: .00036, delivery: .055, spring: 1.24, brakes: .67, lock: .44, boost: .994 }
  },
  {
    id: 'toyota-supra-mk4', name: 'Toyota Supra MK4 A80', year: '1998',
    type: 'Twin-Turbo 2JZ-GTE I6 · JDM Legend',
    power: 580, weight: 1420, speed: 305, grip: 1.12, edge: 1.01, tint: 1,
    lod0: './models/cars/toyota-supra-mk4-l0.glb', lod1: './models/cars/toyota-supra-mk4-l1.glb',
    setup: { wb: 2.543, radius: .352, front: .46, height: .48, inertia: 1.58, drive: .22, nose: 2.31, tail: 2.31, redline: 7400, gears: [82, 132, 188, 242, 288, 312], corner: 11.8, aero: .00015, delivery: .095, spring: 1.08, brakes: .61, lock: .48, boost: .98 }
  }
]

export const MOD_CAR_LINEUP = MOD_CARS.map(c => ({
  name: c.name, year: c.year, type: c.type, power: c.power, weight: c.weight,
  speed: c.speed, grip: c.grip, edge: c.edge, tint: c.tint, modCar: true,
  slug: c.id, lod0: c.lod0, lod1: c.lod1
}))

export const MOD_CAR_SETUPS = MOD_CARS.map(c => c.setup)

let catalogPromise = null
export async function fetchModCatalog() {
  if (catalogPromise) return catalogPromise
  catalogPromise = cachedFetch('./models/cars/catalog.json')
    .then(r => r.ok ? r.json() : [])
    .catch(() => [])
  return catalogPromise
}

export async function fetchModCarGLB(slug, lod = 0) {
  const def = MOD_CARS.find(c => c.id === slug)
  if (!def) throw new Error('Unknown mod car ' + slug)
  const url = lod === 0 ? def.lod0 : def.lod1
  const res = await cachedFetch(url)
  if (!res.ok) throw new Error('Could not load ' + url)
  return await res.arrayBuffer()
}

// Dynamically registered local device cars (D:\MODELS imported in browser)
const localCars = []
export function getLocalCars() { return localCars }
export function registerLocalCar(car) {
  if (!localCars.some(c => c.slug === car.slug)) localCars.push(car)
  return localCars.length
}
export async function restoreDeviceCars() {
  const saved = await listDeviceModels()
  for (const rec of saved) {
    if (!rec || !rec.slug || !rec.buffer) continue
    if (localCars.some(c => c.slug === rec.slug)) continue
    localCars.push(rec)
  }
  return localCars
}
export async function saveLocalCar(rec) {
  await putDeviceModel(rec)
  registerLocalCar(rec)
}
