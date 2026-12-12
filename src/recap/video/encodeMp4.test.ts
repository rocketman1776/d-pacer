import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const muxerState = vi.hoisted(() => ({
  chunks: [] as unknown[],
  finalized: false,
}))

vi.mock("mp4-muxer", () => ({
  ArrayBufferTarget: class {
    buffer = new ArrayBuffer(4)
  },
  Muxer: class {
    addVideoChunk(chunk: unknown) {
      muxerState.chunks.push(chunk)
    }
    finalize() {
      muxerState.finalized = true
    }
  },
}))

import { canEncodeMp4, encodeMp4 } from "./encodeMp4"

type Encoded = { frame: { timestamp: number }; keyFrame: boolean }

let encoded: Encoded[]
let closeCalls: number
let supportedCodecs: string[]
let checkedCodecs: string[]

class FakeEncoder {
  static isConfigSupported = vi.fn(async (cfg: { codec: string }) => {
    checkedCodecs.push(cfg.codec)
    return { supported: supportedCodecs.includes(cfg.codec), config: cfg }
  })
  state = "unconfigured"
  encodeQueueSize = 0
  private out: (chunk: unknown, meta?: unknown) => void
  constructor(init: { output: (c: unknown, m?: unknown) => void }) {
    this.out = init.output
  }
  addEventListener() {}
  configure() {
    this.state = "configured"
  }
  encode(frame: { timestamp: number }, opts: { keyFrame: boolean }) {
    encoded.push({ frame: { timestamp: frame.timestamp }, keyFrame: opts.keyFrame })
    this.out({ type: opts.keyFrame ? "key" : "delta" }, {})
  }
  async flush() {}
  close() {
    this.state = "closed"
    closeCalls++
  }
}

class FakeFrame {
  timestamp: number
  constructor(_src: unknown, init: { timestamp: number }) {
    this.timestamp = init.timestamp
  }
  close() {}
}

class FakeCanvas {
  getContext() {
    return {}
  }
}

beforeEach(() => {
  encoded = []
  closeCalls = 0
  supportedCodecs = ["avc1.640028", "avc1.4d0028", "avc1.42001f"]
  checkedCodecs = []
  muxerState.chunks = []
  muxerState.finalized = false
  vi.stubGlobal("VideoEncoder", FakeEncoder)
  vi.stubGlobal("VideoFrame", FakeFrame)
  vi.stubGlobal("OffscreenCanvas", FakeCanvas)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("canEncodeMp4", () => {
  it("is false without VideoEncoder", async () => {
    vi.stubGlobal("VideoEncoder", undefined)
    expect(await canEncodeMp4(1080, 1920)).toBe(false)
  })

  it("is true when the first codec is supported", async () => {
    expect(await canEncodeMp4(1080, 1920)).toBe(true)
    expect(checkedCodecs).toEqual(["avc1.640028"])
  })

  it("falls back to a later codec", async () => {
    supportedCodecs = ["avc1.42001f"]
    expect(await canEncodeMp4(1080, 1920)).toBe(true)
    expect(checkedCodecs).toEqual([
      "avc1.640028",
      "avc1.4d0028",
      "avc1.42001f",
    ])
  })

  it("is false when no codec is supported", async () => {
    supportedCodecs = []
    expect(await canEncodeMp4(1080, 1920)).toBe(false)
  })
})

describe("encodeMp4", () => {
  it("draws every frame in order, reports progress and returns an mp4 blob", async () => {
    const drawn: number[] = []
    const progress: number[] = []
    const blob = await encodeMp4({
      width: 100,
      height: 200,
      fps: 10,
      totalFrames: 5,
      drawFrame: async (i) => {
        drawn.push(i)
      },
      onProgress: (n) => progress.push(n),
    })
    expect(drawn).toEqual([0, 1, 2, 3, 4])
    expect(progress).toEqual([1, 2, 3, 4, 5])
    expect(blob.type).toBe("video/mp4")
    expect(muxerState.finalized).toBe(true)
    expect(muxerState.chunks).toHaveLength(5)
    expect(encoded.map((e) => e.frame.timestamp)).toEqual([
      0, 100_000, 200_000, 300_000, 400_000,
    ])
  })

  it("forces a keyframe every 2 seconds", async () => {
    await encodeMp4({
      width: 100,
      height: 100,
      fps: 2,
      totalFrames: 9,
      drawFrame: async () => {},
    })
    const keys = encoded.flatMap((e, i) => (e.keyFrame ? [i] : []))
    expect(keys).toEqual([0, 4, 8])
  })

  it("rejects odd dimensions", async () => {
    await expect(
      encodeMp4({
        width: 101,
        height: 200,
        fps: 30,
        totalFrames: 1,
        drawFrame: async () => {},
      }),
    ).rejects.toBeInstanceOf(RangeError)
  })

  it("rejects with AbortError and closes the encoder on abort", async () => {
    const ctrl = new AbortController()
    const p = encodeMp4({
      width: 100,
      height: 100,
      fps: 30,
      totalFrames: 10,
      signal: ctrl.signal,
      drawFrame: async (i) => {
        if (i === 2) ctrl.abort()
      },
    })
    await expect(p).rejects.toMatchObject({ name: "AbortError" })
    expect(closeCalls).toBeGreaterThan(0)
    expect(encoded).toHaveLength(2)
  })
})
