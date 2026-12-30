import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource,
  Input, Mp4OutputFormat, Output, Quality, WebMOutputFormat, getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec, type WrappedCanvas,
} from 'mediabunny'
import type { Doc } from './types'
import { frameSize } from './types'
import { renderFrame, CAPTION_FONTS } from './render'
import { buildScenes, sceneAt, sourceTime, totalFrames, type Assets, type Scene } from './timeline'

const RATE = 48000

/** Yields to the page. Unlike setTimeout, this isn't slowed down in a background tab. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(0)
  })

export type ExportResult = { blob: Blob; extension: string; warnings: string[] }

export async function exportVideo(
  doc: Doc,
  assets: Assets,
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<ExportResult> {
  if (typeof VideoEncoder === 'undefined')
    throw new Error('This browser can’t encode video. Use a recent Chrome, Edge or Safari.')
  const { settings } = doc
  const scenes = buildScenes(doc, assets)
  const total = totalFrames(scenes)
  const { width, height } = frameSize(settings)
  const warnings: string[] = []

  await document.fonts.load(`400 40px ${CAPTION_FONTS[settings.captionFont]}`).catch(() => {})
  const audio = await mixAudio(doc, assets, scenes, total / settings.fps, warnings)
  signal.throwIfAborted()

  const quality = new Quality({ bitrate: Math.round(width * height * settings.fps * 0.3), bitrateMode: 'variable' })
  let format: Mp4OutputFormat | WebMOutputFormat = new Mp4OutputFormat({ fastStart: 'in-memory' })
  let codec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width, height, quality })
  if (!codec) {
    format = new WebMOutputFormat()
    codec = await getFirstEncodableVideoCodec(['vp9', 'vp8'], { width, height, quality })
  }
  if (!codec) throw new Error(`This browser can’t encode ${width}×${height}. Try 720p.`)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const output = new Output({ format, target: new BufferTarget() })
  const picture = new CanvasSource(canvas, { codec, quality, keyFrameInterval: 2, latencyMode: 'quality' })
  output.addVideoTrack(picture, { frameRate: settings.fps })

  let sound: AudioBufferSource | null = null
  if (audio) {
    const isMp4 = format instanceof Mp4OutputFormat
    const audioCodec = await getFirstEncodableAudioCodec(isMp4 ? ['aac', 'opus'] : ['opus'], {
      numberOfChannels: 2, sampleRate: RATE,
    })
    if (audioCodec) {
      sound = new AudioBufferSource({ codec: audioCodec, quality: new Quality('high') })
      output.addAudioTrack(sound)
    } else warnings.push('This browser can’t encode sound, so the video is silent.')
  }

  const readers = new Map<number, VideoReader>()
  try {
    await output.start()
    if (sound && audio) {
      await sound.add(audio)
      sound.close()
    }
    for (let frame = 0; frame < total; frame++) {
      signal.throwIfAborted()
      const current = sceneAt(scenes, frame)
      const oldest = Math.max(0, current - settings.depth)
      for (const [i, reader] of readers) {
        if (i < oldest) {
          await reader.close()
          readers.delete(i)
        }
      }
      const pictures = new Map<number, CanvasImageSource>()
      for (let i = oldest; i <= current; i++) {
        if (scenes[i].asset.kind !== 'video') continue
        let reader = readers.get(i)
        if (!reader) {
          const until = scenes[Math.min(scenes.length - 1, i + settings.depth)]
          reader = await openReader(scenes[i], frame, until.start + until.frames, settings.fps)
          readers.set(i, reader)
        }
        const shot = await reader.next()
        if (shot) pictures.set(i, shot)
      }
      renderFrame(ctx, scenes, settings, frame, (i) => pictures.get(i) ?? null)
      await picture.add(frame / settings.fps, 1 / settings.fps)
      if (frame % 4 === 0) {
        onProgress(frame / total)
        // Let the page repaint and the cancel button respond.
        await breathe()
      }
    }
    await output.finalize()
  } catch (e) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {})
    throw e
  } finally {
    for (const reader of readers.values()) await reader.close()
  }
  onProgress(1)
  return {
    blob: new Blob([output.target.buffer!], { type: format.mimeType }),
    extension: format.fileExtension,
    warnings,
  }
}

type VideoReader = { next(): Promise<CanvasImageSource | null>; close(): Promise<void> }

/** Decodes one video in step with the project, one picture per project frame. */
async function openReader(scene: Scene, from: number, to: number, fps: number): Promise<VideoReader> {
  const input = new Input({ source: new BlobSource(scene.asset.file), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track || !(await track.canDecode())) {
    input.dispose()
    throw new Error(`This browser can’t decode “${scene.asset.name}”. Convert it to an H.264 MP4 and add it again.`)
  }
  const first = await track.getFirstTimestamp()
  const sink = new CanvasSink(track, { poolSize: 3 })
  function* times() {
    for (let f = from; f < to; f++) yield Math.max(first, sourceTime(scene, f, fps))
  }
  const shots: AsyncGenerator<WrappedCanvas | null, void, unknown> = sink.canvasesAtTimestamps(times())
  let last: CanvasImageSource | null = null
  return {
    async next() {
      const { value } = await shots.next()
      if (value) last = value.canvas
      return last
    },
    async close() {
      await shots.return()
      input.dispose()
    },
  }
}

/** Mixes music with each clip's own sound. Returns null when there is nothing to hear. */
async function mixAudio(doc: Doc, assets: Assets, scenes: Scene[], seconds: number, warnings: string[]) {
  const { settings: s } = doc
  const mix = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * RATE)), RATE)
  let heard = false

  const music = s.musicId ? assets.get(s.musicId) : null
  if (music && s.musicVolume > 0) {
    try {
      const buffer = await mix.decodeAudioData(await music.file.arrayBuffer())
      const node = mix.createBufferSource()
      const gain = mix.createGain()
      node.buffer = buffer
      gain.gain.setValueAtTime(s.musicVolume, 0)
      gain.gain.setValueAtTime(s.musicVolume, Math.max(0, seconds - 0.8))
      gain.gain.linearRampToValueAtTime(0, seconds)
      node.connect(gain).connect(mix.destination)
      node.start(0, Math.min(s.musicStart, buffer.duration))
      heard = true
    } catch {
      warnings.push(`Couldn’t read the music file “${music.name}”, so it was left out.`)
    }
  }

  for (const scene of scenes) {
    const { clip, asset } = scene
    if (asset.kind !== 'video' || clip.volume <= 0) continue
    const input = new Input({ source: new BlobSource(asset.file), formats: ALL_FORMATS })
    try {
      const track = await input.getPrimaryAudioTrack()
      if (!track) continue
      if (!(await track.canDecode())) throw new Error('codec')
      const at = scene.start / s.fps
      const length = Math.min(scene.frames / s.fps, asset.duration - clip.start)
      const gain = mix.createGain()
      gain.gain.setValueAtTime(clip.volume, at)
      gain.gain.setValueAtTime(clip.volume, Math.max(at, at + length - 0.06))
      gain.gain.linearRampToValueAtTime(0, at + length)
      gain.connect(mix.destination)
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(clip.start, clip.start + length)) {
        const node = mix.createBufferSource()
        node.buffer = buffer
        node.connect(gain)
        const offset = timestamp - clip.start
        if (offset >= 0) node.start(at + offset)
        else if (-offset < buffer.duration) node.start(at, -offset)
        heard = true
      }
    } catch {
      warnings.push(`Couldn’t read the sound in “${asset.name}”, so it was left out.`)
    } finally {
      input.dispose()
    }
  }
  return heard ? mix.startRendering() : null
}
