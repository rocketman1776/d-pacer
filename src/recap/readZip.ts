import { inflateSync } from "fflate"
import { strengthSetsFromFit, type StrengthSet } from "./fitStrength"

const MAX_JSON_BYTES = 40_000_000
const MAX_FIT_BYTES = 8_000_000
const MAX_UNMATCHED_FIT_BYTES = 400_000
/** Garmin tucks uploaded .fit files into zips inside the export zip; open those too. */
const MAX_NESTED_ZIP_BYTES = 400_000_000
const MAX_NESTING = 2

const NOT_AN_EXPORT = "That doesn't look like a Garmin export zip."

type ZipEntry = {
  name: string
  size: number | null
  compression: number
}

/** One file in the export, from a zip (at any depth) or from a picked folder. */
export type SourceFile = ZipEntry & {
  read: () => Promise<Uint8Array>
}

export async function jsonFilesFromZip(
  file: Blob,
): Promise<{ name: string; text: string }[]> {
  return jsonFilesFrom(await filesInZip(file))
}

export async function strengthSetsFromZip(
  file: Blob,
  activityIds: { id: string; strength: boolean }[],
): Promise<StrengthSet[]> {
  return strengthSetsFrom(await filesInZip(file), activityIds)
}

/** Lists an export's files: a zip's entries (opening zips inside it), or an unzipped folder's files. */
export async function exportFiles(picked: File[]): Promise<SourceFile[]> {
  if (picked.length === 1 && isZipName(picked[0].name)) return filesInZip(picked[0])
  const files: SourceFile[] = []
  for (const file of picked) {
    const name = file.webkitRelativePath || file.name
    if (isZipName(name)) {
      if (file.size <= MAX_NESTED_ZIP_BYTES) {
        const inner = await filesInZip(file, 1).catch(() => [])
        files.push(...inner.map((entry) => ({ ...entry, name: `${name}/${entry.name}` })))
      }
      continue
    }
    files.push({
      name,
      size: file.size,
      compression: 0,
      read: async () => new Uint8Array(await file.arrayBuffer()),
    })
  }
  return files
}

export async function jsonFilesFrom(
  files: SourceFile[],
): Promise<{ name: string; text: string }[]> {
  const kept: { name: string; text: string }[] = []
  for (const entry of files) {
    const lower = entry.name.toLowerCase()
    if (!lower.endsWith(".json") || lower.includes("__macosx")) continue
    if (entry.compression !== 0 && entry.compression !== 8) continue
    if (entry.size != null && entry.size > MAX_JSON_BYTES) continue
    kept.push({ name: entry.name, text: new TextDecoder().decode(await entry.read()) })
  }
  return kept
}

export async function strengthSetsFrom(
  files: SourceFile[],
  activityIds: { id: string; strength: boolean }[],
): Promise<StrengthSet[]> {
  const strengthIds = activityIds.filter((item) => item.strength).map((item) => item.id)
  const names = new Set(fitNamesToRead(files, activityIds))
  if (!names.size) return []
  const seen = new Set<string>()
  const sets: StrengthSet[] = []
  for (const fit of files) {
    if (!names.has(fit.name)) continue
    const activityId = activityIdInName(fit.name, strengthIds)
    if (activityId && seen.has(activityId)) continue
    if (activityId) seen.add(activityId)
    let bytes: Uint8Array
    try {
      bytes = await fit.read()
    } catch {
      continue
    }
    sets.push(...strengthSetsFromFit(bytes, activityId))
  }
  return sets
}

export function fitNamesToRead(
  entries: ZipEntry[],
  activityIds: { id: string; strength: boolean }[],
): string[] {
  const strengthIds = activityIds
    .filter((item) => item.strength && /^\d{4,}$/.test(item.id))
    .map((item) => item.id)
  const otherIds = activityIds
    .filter((item) => !item.strength && /^\d{4,}$/.test(item.id))
    .map((item) => item.id)
  const names: string[] = []
  for (const entry of entries) {
    if (!isFitName(entry.name)) continue
    if (entry.size != null && entry.size > MAX_FIT_BYTES) continue
    if (entry.compression !== 0 && entry.compression !== 8) continue
    if (strengthIds.some((id) => nameHasId(entry.name, id))) {
      names.push(entry.name)
      continue
    }
    if (otherIds.some((id) => nameHasId(entry.name, id))) continue
    const lower = entry.name.toLowerCase()
    if (/sleep|monitor|metrics|wellness|hrv|weightscale/.test(lower)) continue
    const small = entry.size == null || entry.size <= MAX_UNMATCHED_FIT_BYTES
    if (small && /uploaded|fitness|activity/.test(lower)) names.push(entry.name)
  }
  return names
}

function activityIdInName(name: string, ids: string[]): string | null {
  return ids.find((id) => nameHasId(name, id)) ?? null
}

function nameHasId(name: string, id: string): boolean {
  const stem = name.split("/").pop()?.replace(/\.fit$/i, "") ?? ""
  return new RegExp(`(?:^|[^0-9])${id}(?:[^0-9]|$)`).test(stem)
}

function isFitName(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.endsWith(".fit") && !lower.includes("__macosx")
}

function isZipName(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.endsWith(".zip") && !lower.includes("__macosx")
}

/**
 * Reads the zip's central directory and opens each entry on demand. Streaming the
 * local headers instead breaks on Garmin's exports: entries carry data descriptors,
 * and a zip stored inside the zip exposes its own headers to the scan.
 */
async function filesInZip(zip: Blob, depth = 0): Promise<SourceFile[]> {
  const central = await centralDirectory(zip)
  const files: SourceFile[] = []
  for (const entry of central) {
    if (entry.name.endsWith("/")) continue
    const read = () => readEntry(zip, entry)
    if (isZipName(entry.name)) {
      if (depth >= MAX_NESTING || entry.size > MAX_NESTED_ZIP_BYTES) continue
      if (entry.compression !== 0 && entry.compression !== 8) continue
      const inner = await read()
        .then((bytes) => filesInZip(new Blob([bytes as BlobPart]), depth + 1))
        .catch(() => [] as SourceFile[])
      files.push(...inner.map((file) => ({ ...file, name: `${entry.name}/${file.name}` })))
      continue
    }
    files.push({ name: entry.name, size: entry.size, compression: entry.compression, read })
  }
  return files
}

type CentralEntry = {
  name: string
  size: number
  packedSize: number
  compression: number
  headerOffset: number
}

async function bytesAt(blob: Blob, start: number, end: number): Promise<DataView> {
  const buffer = await blob.slice(start, end).arrayBuffer()
  return new DataView(buffer)
}

function u64(view: DataView, at: number): number {
  return view.getUint32(at, true) + view.getUint32(at + 4, true) * 2 ** 32
}

async function centralDirectory(zip: Blob): Promise<CentralEntry[]> {
  const tailStart = Math.max(0, zip.size - 65_557)
  const tail = await bytesAt(zip, tailStart, zip.size)
  let eocd = -1
  for (let at = tail.byteLength - 22; at >= 0; at--) {
    if (tail.getUint32(at, true) === 0x06054b50) {
      eocd = at
      break
    }
  }
  if (eocd < 0) throw new Error(NOT_AN_EXPORT)
  let count = tail.getUint16(eocd + 10, true)
  let size = tail.getUint32(eocd + 12, true)
  let offset = tail.getUint32(eocd + 16, true)
  if (offset === 0xffffffff || size === 0xffffffff || count === 0xffff) {
    const locator = eocd - 20
    if (locator < 0 || tail.getUint32(locator, true) !== 0x07064b50)
      throw new Error(NOT_AN_EXPORT)
    const zip64At = u64(tail, locator + 8)
    const zip64 = await bytesAt(zip, zip64At, zip64At + 56)
    if (zip64.getUint32(0, true) !== 0x06064b50) throw new Error(NOT_AN_EXPORT)
    count = u64(zip64, 32)
    size = u64(zip64, 40)
    offset = u64(zip64, 48)
  }
  if (offset + size > zip.size) throw new Error(NOT_AN_EXPORT)
  const dir = await bytesAt(zip, offset, offset + size)
  const entries: CentralEntry[] = []
  let at = 0
  for (let index = 0; index < count && at + 46 <= dir.byteLength; index++) {
    if (dir.getUint32(at, true) !== 0x02014b50) throw new Error(NOT_AN_EXPORT)
    const flags = dir.getUint16(at + 8, true)
    const compression = dir.getUint16(at + 10, true)
    let packedSize = dir.getUint32(at + 20, true)
    let size32 = dir.getUint32(at + 24, true)
    const nameLength = dir.getUint16(at + 28, true)
    const extraLength = dir.getUint16(at + 30, true)
    const commentLength = dir.getUint16(at + 32, true)
    let headerOffset = dir.getUint32(at + 42, true)
    const nameBytes = new Uint8Array(dir.buffer, dir.byteOffset + at + 46, nameLength)
    const name = new TextDecoder(flags & 0x800 ? "utf-8" : "latin1").decode(nameBytes)
    let extra = at + 46 + nameLength
    const extraEnd = extra + extraLength
    while (extra + 4 <= extraEnd) {
      const id = dir.getUint16(extra, true)
      const length = dir.getUint16(extra + 2, true)
      if (id === 0x0001) {
        let field = extra + 4
        if (size32 === 0xffffffff) {
          size32 = u64(dir, field)
          field += 8
        }
        if (packedSize === 0xffffffff) {
          packedSize = u64(dir, field)
          field += 8
        }
        if (headerOffset === 0xffffffff) headerOffset = u64(dir, field)
      }
      extra += 4 + length
    }
    entries.push({ name, size: size32, packedSize, compression, headerOffset })
    at = extraEnd + commentLength
  }
  return entries
}

async function readEntry(zip: Blob, entry: CentralEntry): Promise<Uint8Array> {
  const header = await bytesAt(zip, entry.headerOffset, entry.headerOffset + 30)
  if (header.getUint32(0, true) !== 0x04034b50) throw new Error(NOT_AN_EXPORT)
  const start =
    entry.headerOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  const packed = new Uint8Array(
    await zip.slice(start, start + entry.packedSize).arrayBuffer(),
  )
  if (entry.compression === 0) return packed
  if (entry.compression === 8 && entry.size === 0) return new Uint8Array(0)
  if (entry.compression === 8) return inflateSync(packed, { out: new Uint8Array(entry.size) })
  throw new Error(NOT_AN_EXPORT)
}
