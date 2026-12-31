// Persistent on-device storage (IndexedDB + Cache Storage) so the complete
// game and car model pack stay cached on the user's device and local D:\MODELS
// files can be imported and retained across reloads.

const DB_NAME = 'maxxencararena-device-v1'
const DB_VERSION = 1
const STORE_MODELS = 'models'

let dbPromise = null
function openDB() {
  if (dbPromise) return dbPromise
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  dbPromise = new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_MODELS)) db.createObjectStore(STORE_MODELS, {keyPath: 'id'})
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
  return dbPromise
}

export async function putDeviceModel(record) {
  const db = await openDB()
  if (!db) return false
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_MODELS, 'readwrite')
      tx.objectStore(STORE_MODELS).put(record)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
    } catch { resolve(false) }
  })
}

export async function getDeviceModel(id) {
  const db = await openDB()
  if (!db) return null
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_MODELS, 'readonly')
      const req = tx.objectStore(STORE_MODELS).get(id)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
}

export async function listDeviceModels() {
  const db = await openDB()
  if (!db) return []
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_MODELS, 'readonly')
      const req = tx.objectStore(STORE_MODELS).getAll()
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => resolve([])
    } catch { resolve([]) }
  })
}

export async function deleteDeviceModel(id) {
  const db = await openDB()
  if (!db) return false
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_MODELS, 'readwrite')
      tx.objectStore(STORE_MODELS).delete(id)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
    } catch { resolve(false) }
  })
}

// Cache fetched GLB/asset bytes in Cache Storage when supported so the
// complete car load stays on the device after the first visit.
export async function cachedFetch(url) {
  if (typeof caches === 'undefined') return fetch(url)
  try {
    const cache = await caches.open('maxxencararena-models-v1')
    const hit = await cache.match(url)
    if (hit) return hit
    const res = await fetch(url)
    if (res.ok) cache.put(url, res.clone()).catch(() => {})
    return res
  } catch {
    return fetch(url)
  }
}

export function registerDeviceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}
