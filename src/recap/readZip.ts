import { Unzip, UnzipInflate, UnzipPassThrough } from "fflate"

const MAX_JSON_BYTES = 40_000_000

export async function jsonFilesFromZip(
  file: Blob,
): Promise<{ name: string; text: string }[]> {
  const reader = file.stream().getReader()
  const kept: { name: string; chunks: Uint8Array[] }[] = []
  let failed: Error | null = null
  const unzipper = new Unzip()
  unzipper.register(UnzipPassThrough)
  unzipper.register(UnzipInflate)
  unzipper.onfile = (entry) => {
    const lower = entry.name.toLowerCase()
    const keep =
      lower.endsWith(".json") &&
      !lower.includes("__macosx") &&
      (entry.compression === 0 || entry.compression === 8) &&
      (entry.originalSize == null || entry.originalSize <= MAX_JSON_BYTES)
    const bucket = keep
      ? { name: entry.name, chunks: [] as Uint8Array[] }
      : null
    if (bucket) kept.push(bucket)
    entry.ondata = (err, data) => {
      if (err) {
        failed =
          err instanceof Error ? err : new Error("That zip could not be read.")
        return
      }
      if (bucket && data?.length) bucket.chunks.push(data.slice())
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

  return kept.map((bucket) => {
    const size = bucket.chunks.reduce((total, chunk) => total + chunk.length, 0)
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of bucket.chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    return { name: bucket.name, text: new TextDecoder().decode(bytes) }
  })
}
