import { Unzip, UnzipInflate, UnzipPassThrough, type UnzipFile } from "fflate"
import { strengthSetsFromFit, type StrengthSet } from "./fitStrength"

const MAX_JSON_BYTES = 40_000_000
const MAX_FIT_BYTES = 8_000_000
const MAX_UNMATCHED_FIT_BYTES = 400_000

type ZipEntry = {
  name: string
  size: number | null
  compression: number
}

export async function jsonFilesFromZip(
  file: Blob,
): Promise<{ name: string; text: string }[]> {
  return collectJson(file)
}

export async function strengthSetsFromZip(
  file: Blob,
  activityIds: { id: string; strength: boolean }[],
): Promise<StrengthSet[]> {
  const index = await collectFitIndex(file)
  const strengthIds = activityIds.filter((item) => item.strength).map((item) => item.id)
  const names = new Set(fitNamesToRead(index, activityIds))
  if (!names.size) return []
  const files = await collectFitBytes(file, names)
  const seen = new Set<string>()
  const sets: StrengthSet[] = []
  for (const fit of files) {
    const activityId = activityIdInName(fit.name, strengthIds)
    if (activityId && seen.has(activityId)) continue
    if (activityId) seen.add(activityId)
    sets.push(...strengthSetsFromFit(fit.bytes, activityId))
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

async function collectJson(file: Blob): Promise<{ name: string; text: string }[]> {
  const kept: { name: string; chunks: Uint8Array[] }[] = []
  await walk(file, (entry) => {
    const lower = entry.name.toLowerCase()
    const keep =
      lower.endsWith(".json") &&
      !lower.includes("__macosx") &&
      (entry.compression === 0 || entry.compression === 8) &&
      (entry.originalSize == null || entry.originalSize <= MAX_JSON_BYTES)
    if (!keep) return discard
    const bucket = { name: entry.name, chunks: [] as Uint8Array[] }
    kept.push(bucket)
    return (chunk) => {
      if (chunk.length) bucket.chunks.push(chunk.slice())
    }
  })
  return kept.map(decodeText)
}

async function collectFitIndex(file: Blob): Promise<ZipEntry[]> {
  const entries: ZipEntry[] = []
  await walk(file, (entry) => {
    if (isFitName(entry.name)) {
      entries.push({
        name: entry.name,
        size: entry.originalSize ?? null,
        compression: entry.compression,
      })
    }
    return discard
  })
  return entries
}

async function collectFitBytes(
  file: Blob,
  names: Set<string>,
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const kept: { name: string; chunks: Uint8Array[] }[] = []
  await walk(file, (entry) => {
    if (!names.has(entry.name)) return discard
    const bucket = { name: entry.name, chunks: [] as Uint8Array[] }
    kept.push(bucket)
    return (chunk) => {
      if (chunk.length) bucket.chunks.push(chunk.slice())
    }
  })
  return kept.map((bucket) => ({ name: bucket.name, bytes: concat(bucket.chunks) }))
}

function discard(): void {}

function decodeText(bucket: { name: string; chunks: Uint8Array[] }): {
  name: string
  text: string
} {
  return { name: bucket.name, text: new TextDecoder().decode(concat(bucket.chunks)) }
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0)
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

async function walk(
  file: Blob,
  take: (entry: UnzipFile) => (chunk: Uint8Array) => void,
): Promise<void> {
  const reader = file.stream().getReader()
  let failed: Error | null = null
  const unzipper = new Unzip()
  unzipper.register(UnzipPassThrough)
  unzipper.register(UnzipInflate)
  unzipper.onfile = (entry) => {
    const push = take(entry)
    entry.ondata = (err, data) => {
      if (err) {
        failed =
          err instanceof Error ? err : new Error("That zip could not be read.")
        return
      }
      if (data?.length) push(data)
    }
    try {
      entry.start()
    } catch (err) {
      failed =
        err instanceof Error ? err : new Error("That zip could not be read.")
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      unzipper.push(value ?? new Uint8Array(), !!done)
      if (done) break
    }
  } catch {
    throw new Error("That doesn't look like a Garmin export zip.")
  }
  if (failed) throw new Error("That doesn't look like a Garmin export zip.")
}
