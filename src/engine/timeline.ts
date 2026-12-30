import type { Asset, Clip, Doc, Point, Settings } from './types'

export type Scene = { clip: Clip; asset: Asset; start: number; frames: number }
export type Assets = ReadonlyMap<string, Asset>

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** Frames the shrink takes. A scene can't be shorter, or its card would never land. */
export const moveFrames = (s: Settings) => s.steps * s.stepFrames

/** Seconds a clip gets when its length hasn't been set by hand. */
export function defaultLength(clip: Clip, asset: Asset, s: Settings, index: number) {
  if (asset.kind === 'video') return clamp(asset.duration - clip.start, 0.1, 2.5)
  // The opening picture has no card to land, so it only gets one step.
  return index === 0 ? s.stepFrames / s.fps : s.photoLength
}

export function buildScenes(doc: Doc, assets: Assets): Scene[] {
  const scenes: Scene[] = []
  // Kept unrounded: 1.4s is 33.6 frames, and rounding each clip would drift off the beat.
  let exact = 0
  for (const clip of doc.clips) {
    const asset = assets.get(clip.assetId)
    if (!asset) continue
    const index = scenes.length
    const seconds = clip.length ?? defaultLength(clip, asset, doc.settings, index)
    const least = index === 0 ? 1 : moveFrames(doc.settings)
    const start = Math.ceil(exact - 1e-6)
    exact += Math.max(least, seconds * doc.settings.fps)
    scenes.push({ clip, asset, start, frames: Math.ceil(exact - 1e-6) - start })
  }
  const last = scenes[scenes.length - 1]
  if (last) last.frames = Math.max(1, Math.round(exact) - last.start)
  return scenes
}

export const totalFrames = (scenes: Scene[]) => {
  const last = scenes[scenes.length - 1]
  return last ? last.start + last.frames : 0
}

export function sceneAt(scenes: Scene[], frame: number) {
  for (let i = scenes.length - 1; i > 0; i--) if (frame >= scenes[i].start) return i
  return 0
}

/** The first frame on which the card in a scene has reached its landing spot. */
export const landedFrame = (scene: Scene, s: Settings) =>
  scene.start + (s.steps - 1) * s.stepFrames

export function stepAt(scene: Scene, frame: number, s: Settings) {
  return clamp(Math.floor((frame - scene.start) / s.stepFrames), 0, s.steps - 1)
}

/** Where a video is in its own source at a given project frame. */
export function sourceTime(scene: Scene, frame: number, fps: number) {
  const { clip, asset } = scene
  const end = Math.max(clip.start, asset.duration - 1 / 60)
  const elapsed = Math.max(0, frame - scene.start) / fps
  const own = scene.frames / fps
  if (frame >= scene.start + scene.frames) {
    if (clip.cardMotion === 'freeze')
      return Math.min(end, clip.start + (scene.frames - 1) / fps)
    if (clip.cardMotion === 'loop')
      return clip.start + (elapsed % Math.max(1 / fps, Math.min(own, end - clip.start)))
  }
  return Math.min(end, clip.start + elapsed)
}

// ---- Motion ---------------------------------------------------------------
// Everything here is worked out from the clip's place in the sequence, so a
// project looks the same every time it renders.

const REST_ZOOM = 1.12
/** Gap kept between a card and the edge of the frame. */
const MARGIN = 0.035
/** Turning by this much each time never settles into a repeating pattern. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const FIRST_ANGLE = -0.72

/** Repeatable noise from -1 to 1. */
function jitter(a: number, b: number) {
  let n = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 31 - 1
}

const angleOf = (index: number) => FIRST_ANGLE + index * GOLDEN_ANGLE

/** Default landing spots walk around the frame, so neighbours never land close together. */
export function defaultLand(index: number): Point {
  const reach = 0.36 + 0.05 * jitter(index, 3)
  return {
    x: 0.5 + Math.cos(angleOf(index)) * reach,
    y: 0.5 + Math.sin(angleOf(index)) * reach,
  }
}

export type Card = Point & { size: number }

const progress = (step: number, s: Settings) => (s.steps > 1 ? step / (s.steps - 1) : 1)

/** Card position while the clip at `index` shrinks onto the one after it. */
export function cardAt(clip: Clip, index: number, step: number, s: Settings): Card {
  const size = (clip.landSize ?? s.landSize) ** ((step + 1) / s.steps)
  const land = clip.land ?? defaultLand(index)
  // Hand-placed cards may hang off the edge once landed.
  if (clip.land && step >= s.steps - 1) return { ...land, size }

  const t = progress(step, s)
  const dx = land.x - 0.5
  const dy = land.y - 0.5
  const far = Math.hypot(dx, dy) || 1
  // Zigzag across the line to the landing spot, narrowing to nothing on arrival.
  const side = (step + index) % 2 ? 1 : -1
  const fade = Math.sqrt(1 - t) * s.wobble
  const across = side * (0.03 + 0.012 * jitter(index, step)) * fade
  const ahead = 0.018 * jitter(step, index + 40) * fade
  const keep = (n: number) => Math.min(1 - size / 2 - MARGIN, Math.max(size / 2 + MARGIN, n))
  return {
    x: keep(0.5 + dx * t + (dx * ahead - dy * across) / far),
    y: keep(0.5 + dy * t + (dy * ahead + dx * across) / far),
    size,
  }
}

/** Zoom of the full-screen picture behind the card, and the point it's centred on. */
export function backdropAt(index: number, step: number, s: Settings) {
  const t = progress(step, s)
  const zoom = s.startZoom * (REST_ZOOM / s.startZoom) ** t
  // Starts on the side the card is leaving, then settles back to the middle.
  const angle = angleOf(index - 1)
  const left = 1 - t
  const shake = 0.02 * Math.sqrt(left) * s.wobble
  const x = 0.5 - Math.cos(angle) * 0.2 * left + jitter(index + 80, step) * shake
  const y = 0.5 - Math.sin(angle) * 0.12 * left + jitter(step + 80, index) * shake
  const half = 1 / (2 * zoom)
  const keep = (n: number) => Math.min(1 - half, Math.max(half, n))
  return { zoom, x: keep(x), y: keep(y) }
}
