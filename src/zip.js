// Minimal dependency-free ZIP reader supporting stored (0) and deflate (8)
// entries via the browser's native DecompressionStream('deflate-raw').
// Used to load local D:\MODELS .zip car packs directly on the user's device.

const u16 = (v, o) => v.getUint16(o, true)
const u32 = (v, o) => v.getUint32(o, true)

export async function readZipEntries(arrayBuffer) {
  const view = new DataView(arrayBuffer)
  const bytes = new Uint8Array(arrayBuffer)
  // Locate End of Central Directory (EOCD)
  let eocd = -1
  const minPos = Math.max(0, bytes.length - 65557)
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (u32(view, i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('Invalid ZIP archive')
  const count = u16(view, eocd + 10)
  let offset = u32(view, eocd + 16)
  const entries = []
  const decoder = new TextDecoder()
  for (let i = 0; i < count; i++) {
    if (u32(view, offset) !== 0x02014b50) break
    const method = u16(view, offset + 10)
    const compSize = u32(view, offset + 20)
    const nameLen = u16(view, offset + 28)
    const extraLen = u16(view, offset + 30)
    const commentLen = u16(view, offset + 32)
    const localOffset = u32(view, offset + 42)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen))
    entries.push({ name, method, compSize, localOffset })
    offset += 46 + nameLen + extraLen + commentLen
  }
  return { bytes, view, entries }
}

export async function extractZipEntry(zip, entry) {
  const {bytes, view, entries} = zip
  const idx = typeof entry === 'string' ? entries.findIndex(e => e.name.toLowerCase() === entry.toLowerCase()) : entry
  if (idx < 0 || !entries[idx]) return null
  const item = entries[idx]
  const lo = item.localOffset
  if (u32(view, lo) !== 0x04034b50) throw new Error('Bad ZIP local header')
  const nameLen = u16(view, lo + 26)
  const extraLen = u16(view, lo + 28)
  const dataStart = lo + 30 + nameLen + extraLen
  const compressed = bytes.subarray(dataStart, dataStart + item.compSize)
  if (item.method === 0) return compressed.slice().buffer
  if (item.method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Deflate unsupported on this browser')
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return await new Response(stream).arrayBuffer()
  }
  throw new Error('Unsupported ZIP compression ' + item.method)
}

export async function findZipGLB(arrayBuffer) {
  const zip = await readZipEntries(arrayBuffer)
  const glb = zip.entries
    .filter(e => /\.glb$/i.test(e.name) && !e.name.startsWith('__MACOSX'))
    .sort((a, b) => b.compSize - a.compSize)[0]
  if (!glb) throw new Error('No .glb found inside ZIP')
  const buf = await extractZipEntry(zip, glb)
  return {name: glb.name, buffer: buf}
}
