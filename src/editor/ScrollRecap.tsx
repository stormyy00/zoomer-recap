import { useEffect, useRef } from 'react'
import { disposeAsset, loadAsset, sampleFiles } from '../engine/media'
import { renderFrame } from '../engine/render'
import { buildScenes, landedFrame } from '../engine/timeline'
import { DEFAULT_SETTINGS, type Asset, type Clip } from '../engine/types'

/** Full-screen recap that plays as you scroll. It's the real engine, not a recording. */
export function ScrollRecap() {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    const assets = new Map<string, Asset>()
    let scenes: ReturnType<typeof buildScenes> = []
    let raf = 0
    let last = -1
    let stopped = false

    const draw = () => {
      raf = 0
      if (!scenes.length) return
      const box = section.current!.getBoundingClientRect()
      const run = box.height - innerHeight
      const done = Math.max(0, Math.min(1, -box.top / run))
      const end = landedFrame(scenes[scenes.length - 1], DEFAULT_SETTINGS)
      const frame = Math.round(done * end)
      section.current!.toggleAttribute('data-started', done > 0.02)
      if (frame === last) return
      last = frame
      renderFrame(ctx, scenes, DEFAULT_SETTINGS, frame, () => null)
    }
    const queue = () => { raf ||= requestAnimationFrame(draw) }
    const resize = () => {
      const sharp = Math.min(devicePixelRatio || 1, 1920 / el.clientWidth, 2)
      el.width = Math.round(el.clientWidth * sharp)
      el.height = Math.round(el.clientHeight * sharp)
      last = -1
      queue()
    }
    const watch = new ResizeObserver(resize)
    watch.observe(el)
    addEventListener('scroll', queue, { passive: true })

    void (async () => {
      for (const file of await sampleFiles()) {
        const asset = await loadAsset(file, file.name)
        if (stopped) return disposeAsset(asset)
        assets.set(asset.id, asset)
      }
      const clips = [...assets.keys()].map((id): Clip => ({
        id, assetId: id, length: null, land: null, landSize: null, focus: { x: 0.5, y: 0.5 },
        zoom: 1, start: 0, cardMotion: 'play', volume: 0,
      }))
      scenes = buildScenes({ settings: DEFAULT_SETTINGS, clips }, assets)
      queue()
    })()

    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      watch.disconnect()
      removeEventListener('scroll', queue)
      assets.forEach(disposeAsset)
    }
  }, [])

  return (
    <section className="scroll-recap" ref={section} aria-label="Example recap">
      <div>
        <canvas ref={canvas} role="img" aria-label="Eight pictures, each one shrinking in steps and landing on the next as you scroll" />
        <p aria-hidden="true">Scroll to play it</p>
      </div>
    </section>
  )
}
