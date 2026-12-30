import { createVideo } from '../engine/media'
import { renderFrame } from '../engine/render'
import { sceneAt, sourceTime } from '../engine/timeline'
import { useEditor } from './store'

type Reel = { el: HTMLVideoElement; still: HTMLCanvasElement; hasStill: boolean }

/** Keeps the preview canvas, video elements and music in step with the editor. */
export function startPlayer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  const reels = new Map<string, Reel>()
  const music = new Audio()
  let raf = 0
  let queued = 0
  let startedAt = 0
  let startFrame = 0

  const redraw = () => {
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw() })
  }

  function reelFor(id: string, url: string) {
    let reel = reels.get(id)
    if (!reel) {
      const el = createVideo(url)
      reel = { el, still: document.createElement('canvas'), hasStill: false }
      el.addEventListener('seeked', redraw)
      el.addEventListener('loadeddata', () => { sync(); redraw() })
      reels.set(id, reel)
    }
    return reel
  }

  function release(id: string, { el }: Reel) {
    el.pause()
    el.removeAttribute('src')
    el.load()
    reels.delete(id)
  }

  function sync() {
    const { scenes, frame, playing, doc, assets } = useEditor.getState()
    const s = doc.settings
    const current = sceneAt(scenes, frame)
    const wanted = new Set<string>()
    // One scene ahead is loaded early so it starts without a gap.
    for (let i = Math.max(0, current - s.depth); i <= Math.min(scenes.length - 1, current + 1); i++) {
      const scene = scenes[i]
      if (scene.asset.kind !== 'video') continue
      wanted.add(scene.clip.id)
      const { el } = reelFor(scene.clip.id, scene.asset.url)
      if (el.readyState < 1) continue
      const target = sourceTime(scene, frame, s.fps)
      const moving = playing && i <= current && sourceTime(scene, frame + 1, s.fps) !== target
      const audible = moving && i === current && scene.clip.volume > 0
      el.muted = !audible
      el.volume = scene.clip.volume
      const off = Math.abs(el.currentTime - target)
      if (moving) {
        if (off > 0.25) el.currentTime = target
        if (el.paused) el.play().catch(() => {})
      } else {
        if (!el.paused) el.pause()
        if (off > 0.4 / s.fps && !el.seeking) el.currentTime = target
      }
    }
    for (const [id, reel] of reels) if (!wanted.has(id)) release(id, reel)

    const track = s.musicId ? assets.get(s.musicId) : null
    if (track && music.src !== track.url) music.src = track.url
    if (track && playing) {
      const target = s.musicStart + frame / s.fps
      music.volume = s.musicVolume
      if (target >= track.duration) music.pause()
      else {
        if (Math.abs(music.currentTime - target) > 0.25) music.currentTime = target
        if (music.paused) music.play().catch(() => {})
      }
    } else if (!music.paused) music.pause()
  }

  function draw() {
    const { scenes, frame, doc } = useEditor.getState()
    renderFrame(ctx, scenes, doc.settings, frame, (i) => {
      const reel = reels.get(scenes[i].clip.id)
      if (!reel) return null
      const { el, still } = reel
      if (el.readyState >= 2 && !el.seeking) {
        // Kept so scrubbing shows the last picture instead of flashing black.
        const k = Math.min(1, 720 / el.videoWidth)
        const w = Math.round(el.videoWidth * k)
        const h = Math.round(el.videoHeight * k)
        if (still.width !== w || still.height !== h) { still.width = w; still.height = h }
        still.getContext('2d')!.drawImage(el, 0, 0, w, h)
        reel.hasStill = true
        return el
      }
      return reel.hasStill ? still : null
    })
  }

  function tick(now: number) {
    const { playing, total, doc } = useEditor.getState()
    if (!playing) return
    const frame = startFrame + Math.floor(((now - startedAt) / 1000) * doc.settings.fps)
    if (frame >= total) useEditor.setState({ playing: false, frame: Math.max(0, total - 1) })
    else {
      if (frame !== useEditor.getState().frame) useEditor.setState({ frame: Math.max(0, frame) })
      raf = requestAnimationFrame(tick)
    }
  }

  const unsubscribe = useEditor.subscribe((state, before) => {
    if (state.playing && !before.playing) {
      startedAt = performance.now()
      startFrame = state.frame
      raf = requestAnimationFrame(tick)
    } else if (state.playing && state.doc !== before.doc) {
      startedAt = performance.now()
      startFrame = state.frame
    }
    if (state.frame !== before.frame || state.playing !== before.playing || state.scenes !== before.scenes) {
      sync()
      redraw()
    }
  })
  document.fonts.addEventListener('loadingdone', redraw)
  sync()
  redraw()

  return {
    redraw,
    stop() {
      unsubscribe()
      document.fonts.removeEventListener('loadingdone', redraw)
      cancelAnimationFrame(raf)
      cancelAnimationFrame(queued)
      music.pause()
      for (const [id, reel] of reels) release(id, reel)
    },
  }
}
