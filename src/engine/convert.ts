import {
  ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output,
  Quality, WebMOutputFormat, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from 'mediabunny'

/**
 * Small digital cameras save AVI files holding a JPEG per frame and raw sound.
 * Browsers can't export from those, so they're turned into an MP4 when added.
 */
type Sound = { channels: number; rate: number; bits: number; chunks: Uint8Array[] }
type Avi = { width: number; height: number; fps: number; frames: Uint8Array[]; sound: Sound | null }

export async function isAvi(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const text = String.fromCharCode(...head)
  return text.startsWith('RIFF') && text.endsWith('AVI ')
}

/** Throws when the export engine wouldn't be able to read this video. */
export async function checkExportable(file: Blob) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new Error('cannot decode')
  } finally {
    input.dispose()
  }
}

function readAvi(buffer: ArrayBuffer): Avi {
  const view = new DataView(buffer)
  const tag = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4))
  const avi: Avi = { width: 0, height: 0, fps: 30, frames: [], sound: null }
  let stream = -1
  let kind = ''
  let videoAt = -1
  let soundAt = -1

  const walk = (from: number, to: number) => {
    for (let at = from; at + 8 <= to; ) {
      const id = tag(at)
      const body = at + 8
      // A camera that lost power leaves the last size wrong.
      const end = Math.min(to, body + view.getUint32(at + 4, true))
      if (id === 'RIFF' || id === 'LIST') walk(body + 4, end)
      else if (id === 'strh') {
        stream++
        kind = tag(body)
        if (kind === 'vids' && videoAt < 0) {
          videoAt = stream
          avi.fps = view.getUint32(body + 24, true) / (view.getUint32(body + 20, true) || 1) || 30
        }
      } else if (id === 'strf' && stream === videoAt) {
        if (!/^(mjpg|jpeg|dmb1)$/i.test(tag(body + 16))) throw new Error('not motion JPEG')
        avi.width = view.getInt32(body + 4, true)
        avi.height = Math.abs(view.getInt32(body + 8, true))
      } else if (id === 'strf' && kind === 'auds' && soundAt < 0 && view.getUint16(body, true) === 1) {
        soundAt = stream
        avi.sound = {
          channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true),
          bits: view.getUint16(body + 14, true), chunks: [],
        }
      } else if (/^\d\d(dc|db|wb)$/.test(id)) {
        const from = Number(id.slice(0, 2))
        const data = new Uint8Array(buffer, body, end - body)
        if (from === videoAt) avi.frames.push(data)
        else if (from === soundAt) avi.sound!.chunks.push(data)
      }
      // Chunks are padded to an even length.
      at = end + ((end - body) % 2)
    }
  }
  walk(0, buffer.byteLength)
  if (!avi.width || !avi.frames.some((f) => f.length)) throw new Error('no picture')
  return avi
}

function toAudioBuffer({ channels, rate, bits, chunks }: Sound) {
  const bytes = bits / 8
  const size = chunks.reduce((n, c) => n + c.length, 0)
  const length = Math.floor(size / (bytes * channels))
  if ((bits !== 8 && bits !== 16) || !channels || channels > 2 || !length) return null
  const all = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    all.set(chunk, at)
    at += chunk.length
  }
  const view = new DataView(all.buffer)
  const buffer = new AudioBuffer({ numberOfChannels: channels, length, sampleRate: rate })
  for (let c = 0; c < channels; c++) {
    const out = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) {
      const p = (i * channels + c) * bytes
      out[i] = bits === 16 ? view.getInt16(p, true) / 32768 : (all[p] - 128) / 128
    }
  }
  return buffer
}

/** The encoders want common sample rates, and cameras often record at 8 or 11 kHz. */
async function resample(buffer: AudioBuffer) {
  const mix = new OfflineAudioContext(2, Math.ceil(buffer.duration * 48000), 48000)
  const node = mix.createBufferSource()
  node.buffer = buffer
  node.connect(mix.destination)
  node.start()
  return mix.startRendering()
}

export async function convertAvi(file: Blob, onProgress: (done: number) => void): Promise<Blob> {
  const avi = readAvi(await file.arrayBuffer())
  const width = avi.width & ~1
  const height = avi.height & ~1
  const quality = new Quality({ bitrate: Math.round(width * height * avi.fps * 0.25), bitrateMode: 'variable' })
  let format: Mp4OutputFormat | WebMOutputFormat = new Mp4OutputFormat({ fastStart: 'in-memory' })
  let codec = await getFirstEncodableVideoCodec(['avc'], { width, height, quality })
  if (!codec) {
    format = new WebMOutputFormat()
    codec = await getFirstEncodableVideoCodec(['vp9', 'vp8'], { width, height, quality })
  }
  if (!codec) throw new Error('cannot encode')

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const output = new Output({ format, target: new BufferTarget() })
  const picture = new CanvasSource(canvas, { codec, quality, keyFrameInterval: 0.5 })
  output.addVideoTrack(picture)

  const raw = avi.sound && toAudioBuffer(avi.sound)
  const audioCodec = raw && (await getFirstEncodableAudioCodec(
    format instanceof Mp4OutputFormat ? ['aac', 'opus'] : ['opus'], { numberOfChannels: 2, sampleRate: 48000 },
  ))
  const sound = audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: new Quality('high') }) : null
  if (sound) output.addAudioTrack(sound)

  try {
    await output.start()
    if (sound && raw) {
      await sound.add(await resample(raw))
      sound.close()
    }
    for (const [i, frame] of avi.frames.entries()) {
      // An empty chunk means the camera dropped a frame, so the last picture stays.
      if (frame.length) {
        const image = await createImageBitmap(new Blob([frame as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })).catch(() => null)
        if (image) ctx.drawImage(image, 0, 0)
        image?.close()
      }
      await picture.add(i / avi.fps, 1 / avi.fps)
      if (i % 8 === 0) onProgress(i / avi.frames.length)
    }
    await output.finalize()
  } catch (e) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {})
    throw e
  }
  return new Blob([output.target.buffer!], { type: format.mimeType.split(';')[0] })
}
