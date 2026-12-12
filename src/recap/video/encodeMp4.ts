import { ArrayBufferTarget, Muxer } from "mp4-muxer"

const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42001f"]
const MAX_QUEUE = 8

export type EncodeOptions = {
  width: number
  height: number
  fps: number
  totalFrames: number
  /** Paint frame `index` (0-based) onto ctx; ctx is a width x height canvas context. */
  drawFrame: (index: number, ctx: CanvasRenderingContext2D) => Promise<void>
  onProgress?: (framesDone: number) => void
  signal?: AbortSignal
}

function bitrateFor(width: number, height: number, fps: number): number {
  const scale = (width * height * fps) / (1080 * 1920 * 30)
  return Math.max(500_000, Math.round(8_000_000 * scale))
}

async function pickCodec(
  width: number,
  height: number,
  fps = 30,
): Promise<string | null> {
  if (typeof VideoEncoder === "undefined") return null
  const bitrate = bitrateFor(width, height, fps)
  for (const codec of CODECS) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      })
      if (res?.supported) return codec
    } catch {
      // try the next codec
    }
  }
  return null
}

export async function canEncodeMp4(
  width: number,
  height: number,
): Promise<boolean> {
  return (await pickCodec(width, height)) !== null
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError")
}

export async function encodeMp4(options: EncodeOptions): Promise<Blob> {
  const { width, height, fps, totalFrames, drawFrame, onProgress, signal } =
    options
  if (width % 2 !== 0 || height % 2 !== 0) {
    throw new RangeError("Video width and height must be even numbers")
  }
  if (signal?.aborted) throw abortError()

  const codec = await pickCodec(width, height, fps)
  if (!codec) throw new Error("H.264 encoding is not supported in this browser")

  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement("canvas"), { width, height })
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | null
  if (!ctx) throw new Error("Could not create a canvas context")

  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width, height },
    fastStart: "in-memory",
  })

  let encoderError: unknown = null
  let wake: (() => void) | null = null
  const notify = () => {
    const w = wake
    wake = null
    w?.()
  }

  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, withPlayerColor(meta)),
    error: (e) => {
      encoderError = e
      notify()
    },
  })
  encoder.addEventListener?.("dequeue", notify)
  const onAbort = () => notify()
  signal?.addEventListener("abort", onAbort)

  const closeEncoder = () => {
    try {
      if (encoder.state !== "closed") encoder.close()
    } catch {
      // already closed
    }
  }
  const check = () => {
    if (encoderError) throw encoderError
    if (signal?.aborted) throw abortError()
  }

  try {
    encoder.configure({
      codec,
      width,
      height,
      bitrate: bitrateFor(width, height, fps),
      framerate: fps,
      avc: { format: "avc" },
    } as VideoEncoderConfig)

    const frameDuration = Math.round(1_000_000 / fps)
    const keyInterval = Math.max(1, Math.round(fps * 2))

    for (let i = 0; i < totalFrames; i++) {
      check()
      await drawFrame(i, ctx)
      check()

      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1_000_000) / fps),
        duration: frameDuration,
      })
      try {
        encoder.encode(frame, { keyFrame: i % keyInterval === 0 })
      } finally {
        frame.close()
      }

      while (encoder.encodeQueueSize > MAX_QUEUE) {
        check()
        await new Promise<void>((resolve) => {
          wake = resolve
          setTimeout(notify, 20)
        })
      }
      check()
      onProgress?.(i + 1)
    }

    await encoder.flush()
    check()
    muxer.finalize()
    return new Blob([target.buffer], { type: "video/mp4" })
  } catch (e) {
    closeEncoder()
    throw e
  } finally {
    signal?.removeEventListener("abort", onAbort)
    closeEncoder()
  }
}

/**
 * Chrome labels canvas frames with the sRGB transfer curve, which phones, QuickTime and social apps
 * often read differently from desktop Chrome. Label the file plain BT.709 (the standard for HD video)
 * so every player shows the colors the same way.
 */
function withPlayerColor(meta: EncodedVideoChunkMetadata | undefined): EncodedVideoChunkMetadata | undefined {
  if (!meta?.decoderConfig) return meta
  return {
    ...meta,
    decoderConfig: {
      ...meta.decoderConfig,
      colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false },
    },
  }
}
