import type { Asset, CaptionFont, Clip, Settings } from './types'
import { backdropAt, cardAt, sceneAt, stepAt, type Scene } from './timeline'

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
/** Returns the current picture of a video scene, or null while it is loading. */
export type VideoFrames = (sceneIndex: number) => CanvasImageSource | null

export const CAPTION_FONTS: Record<CaptionFont, string> = {
  grotesk: '"Schibsted Grotesk Variable", "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"SF Mono", Menlo, Consolas, monospace',
}

/** Draws one frame of the project. Preview and export both go through here. */
export function renderFrame(
  ctx: Ctx,
  scenes: Scene[],
  settings: Settings,
  frame: number,
  videos: VideoFrames,
) {
  const { width, height } = ctx.canvas
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, width, height)
  if (!scenes.length) return
  const index = sceneAt(scenes, frame)
  const step = stepAt(scenes[index], frame, settings)
  drawScene(ctx, scenes, settings, index, step, 0, videos)
  drawCaptions(ctx, settings)
}

function drawScene(
  ctx: Ctx,
  scenes: Scene[],
  s: Settings,
  index: number,
  step: number,
  depth: number,
  videos: VideoFrames,
) {
  const { width: w, height: h } = ctx.canvas
  const { clip, asset } = scenes[index]
  ctx.save()
  // The opening picture has nothing landing on it, so it stays still.
  if (index > 0) {
    const view = backdropAt(index, step, s)
    ctx.translate(w / 2, h / 2)
    ctx.scale(view.zoom, view.zoom)
    ctx.translate(-view.x * w, -view.y * h)
  }
  drawMedia(ctx, clip, asset, w, h, videos(index))
  ctx.restore()
  if (index === 0 || depth >= s.depth) return

  const card = cardAt(scenes[index - 1].clip, index - 1, step, s)
  ctx.save()
  // Whole pixels, or the card shimmers between poses.
  ctx.translate(
    Math.round(card.x * w - (w * card.size) / 2),
    Math.round(card.y * h - (h * card.size) / 2),
  )
  ctx.scale(card.size, card.size)
  ctx.beginPath()
  ctx.rect(0, 0, w, h)
  ctx.clip()
  // Inside the card is the previous scene as it stood when it finished.
  drawScene(ctx, scenes, s, index - 1, s.steps - 1, depth + 1, videos)
  ctx.restore()
}

function drawMedia(
  ctx: Ctx,
  clip: Clip,
  asset: Asset,
  w: number,
  h: number,
  frame: CanvasImageSource | null,
) {
  if (!asset.width || !asset.height) return
  const scale = Math.max(w / asset.width, h / asset.height) * clip.zoom
  const dw = asset.width * scale
  const dh = asset.height * scale
  const x = (w - dw) * clip.focus.x
  const y = (h - dh) * clip.focus.y

  if (asset.kind === 'video') {
    if (frame) ctx.drawImage(frame, x, y, dw, dh)
    else {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, w, h)
    }
    return
  }
  // Use the smallest copy that is still sharp at this size.
  const m = ctx.getTransform()
  const onScreen = dw * Math.hypot(m.a, m.b)
  let source = asset.levels[0]
  for (const level of asset.levels) {
    if (level.width < onScreen) break
    source = level
  }
  if (source) ctx.drawImage(source, x, y, dw, dh)
}

function drawCaptions(ctx: Ctx, s: Settings) {
  const left = s.leftText.trim()
  const right = s.rightText.trim()
  if (!left && !right) return
  const { width: w, height: h } = ctx.canvas
  const size = Math.round(Math.min(w, h) * s.captionSize)
  const pad = w * 0.075
  const y = h * s.captionY + size * 0.35
  const room = w / 2 - pad * 1.5
  ctx.save()
  ctx.font = `400 ${size}px ${CAPTION_FONTS[s.captionFont]}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = s.captionColor
  ctx.shadowColor = 'rgba(0,0,0,0.25)'
  ctx.shadowBlur = size * 0.25
  if (left) {
    ctx.textAlign = 'left'
    ctx.fillText(left, pad, y, room)
  }
  if (right) {
    ctx.textAlign = 'right'
    ctx.fillText(right, w - pad, y, room)
  }
  ctx.restore()
}
