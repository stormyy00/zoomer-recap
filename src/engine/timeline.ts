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
// Timing, sizes and paths match my2026inpictures.com step for step at the defaults.

const REST_ZOOM = 1.12
const MARGIN = 0.03
/** How far the paths stray from a straight line at wobble 1. */
const STRAY = 0.4

/** Card centres while shrinking, before being aimed at the landing spot. Used in turn. */
const CARD_PATHS = [
  [[0.5, 0.53], [0.56, 0.46], [0.53, 0.4], [0.62, 0.39], [0.64, 0.31], [0.72, 0.29], [0.74, 0.21], [0.8, 0.18]],
  [[0.48, 0.5], [0.53, 0.44], [0.6, 0.46], [0.61, 0.36], [0.69, 0.35], [0.7, 0.26], [0.77, 0.24], [0.79, 0.17]],
  [[0.52, 0.51], [0.5, 0.43], [0.58, 0.39], [0.65, 0.42], [0.66, 0.32], [0.74, 0.3], [0.73, 0.22], [0.81, 0.19]],
]
/** The point the background zooms out from. Used in turn, mirrored by FLIPS. */
const ZOOM_PATHS = [
  [[0.7, 0.42], [0.66, 0.47], [0.68, 0.52], [0.61, 0.49], [0.6, 0.55], [0.54, 0.51], [0.55, 0.46], [0.5, 0.5]],
  [[0.72, 0.38], [0.69, 0.45], [0.64, 0.42], [0.63, 0.5], [0.57, 0.47], [0.58, 0.54], [0.52, 0.5], [0.5, 0.47]],
  [[0.68, 0.44], [0.7, 0.5], [0.63, 0.53], [0.62, 0.46], [0.56, 0.48], [0.55, 0.55], [0.5, 0.52], [0.52, 0.48]],
]
const FLIPS = [[false, false], [true, true], [false, true], [true, false]]

/** Splits a path into its ends and its distance from the straight line at t (0 to 1). */
function along(path: number[][], t: number) {
  const last = path.length - 1
  const at = t * last
  const i = Math.min(last - 1, Math.floor(at))
  const mix = (axis: number) => path[i][axis] + (path[i + 1][axis] - path[i][axis]) * (at - i)
  const [x0, y0] = path[0]
  const [x1, y1] = path[last]
  return { x0, y0, x1, y1, dx: mix(0) - (x0 + (x1 - x0) * t), dy: mix(1) - (y0 + (y1 - y0) * t) }
}

function halton(n: number, base: number) {
  let f = 1
  let r = 0
  for (; n > 0; n = Math.floor(n / base)) {
    f /= base
    r += (n % base) * f
  }
  return r
}

const spots: Point[] = [{ x: 0.8, y: 0.18 }]
let tried = 1

/** Default landing spots: off-centre, away from the previous one and spread over the frame. */
export function defaultLand(index: number): Point {
  while (spots.length <= index) {
    let gap = 0.09
    for (let tries = 1; ; tries++) {
      const p = { x: 0.13 + halton(tried, 2) * 0.74, y: 0.13 + halton(tried, 3) * 0.74 }
      tried++
      const clear = (q: Point, d: number) => Math.hypot(q.x - p.x, q.y - p.y) >= d
      if (clear({ x: 0.5, y: 0.5 }, 0.22) && clear(spots[spots.length - 1], 0.3) && spots.every((q) => clear(q, gap))) {
        spots.push(p)
        break
      }
      if (tries % 200 === 0) gap *= 0.8
    }
  }
  return spots[index]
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
  const { x0, y0, x1, y1, dx, dy } = along(CARD_PATHS[index % CARD_PATHS.length], t)
  // Turn the path's stray from its own direction to the direction of the landing spot.
  const far = Math.hypot(x1 - x0, y1 - y0)
  const ux = (x1 - x0) / far
  const uy = (y1 - y0) / far
  const forward = dx * ux + dy * uy
  const sideways = -dx * uy + dy * ux
  const reach = Math.hypot(land.x - x0, land.y - y0) || 1
  const vx = (land.x - x0) / reach
  const vy = (land.y - y0) / reach
  const stray = STRAY * s.wobble
  const keep = (n: number) => Math.min(1 - size / 2 - MARGIN, Math.max(size / 2 + MARGIN, n))
  return {
    x: keep(x0 + (land.x - x0) * t + (forward * vx - sideways * vy) * stray),
    y: keep(y0 + (land.y - y0) * t + (forward * vy + sideways * vx) * stray),
    size,
  }
}

/** Zoom of the full-screen picture behind the card, and the point it's centred on. */
export function backdropAt(index: number, step: number, s: Settings) {
  const t = progress(step, s)
  const zoom = s.startZoom * (REST_ZOOM / s.startZoom) ** t
  const { x0, y0, x1, y1, dx, dy } = along(ZOOM_PATHS[(index - 1) % ZOOM_PATHS.length], t)
  const [flipX, flipY] = FLIPS[(index - 1) % FLIPS.length]
  const stray = STRAY * s.wobble
  const x = x0 + (x1 - x0) * t + dx * stray
  const y = y0 + (y1 - y0) * t + dy * stray
  const half = 1 / (2 * zoom)
  const keep = (n: number) => Math.min(1 - half, Math.max(half, n))
  return { zoom, x: keep(flipX ? 1 - x : x), y: keep(flipY ? 1 - y : y) }
}
