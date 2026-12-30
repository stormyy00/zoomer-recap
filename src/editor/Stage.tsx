import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { frameSize } from '../engine/types'
import { cardAt, landedFrame, sceneAt, stepAt } from '../engine/timeline'
import { patchClip, seek, select, useEditor } from './store'
import { startPlayer } from './player'

export function Stage() {
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const player = useRef<ReturnType<typeof startPlayer> | null>(null)
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const settings = useEditor((s) => s.doc.settings)
  const full = frameSize(settings)
  const fit = Math.min(room.w / full.width, room.h / full.height)
  const box = { width: Math.floor(full.width * fit), height: Math.floor(full.height * fit) }

  useLayoutEffect(() => {
    const el = area.current!
    const watch = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    player.current = startPlayer(canvas.current!)
    return () => player.current?.stop()
  }, [])

  // Preview at screen sharpness; export always uses the full size.
  const sharp = Math.min(1, fit * (globalThis.devicePixelRatio || 1)) || 0.1
  const width = Math.round(full.width * sharp)
  const height = Math.round(full.height * sharp)
  useEffect(() => player.current?.redraw(), [width, height])

  return (
    <div className="stage" ref={area}>
      <div className="stage-frame" style={box}>
        <canvas ref={canvas} width={width} height={height} aria-label="Video preview" />
        <CardHandle />
      </div>
    </div>
  )
}

/** Drag box over the card in the preview, plus the path it takes to get there. */
function CardHandle() {
  const { scenes, frame, playing } = useEditor()
  const s = useEditor((e) => e.doc.settings)
  const grab = useRef<{ x: number; y: number; mode: 'move' | 'size' } | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  const index = sceneAt(scenes, frame)
  if (playing || index === 0 || !scenes[index]) return null

  const { clip, asset } = scenes[index - 1]
  const card = cardAt(clip, index - 1, stepAt(scenes[index], frame, s), s)
  const landed = cardAt(clip, index - 1, s.steps - 1, s)
  const path = Array.from({ length: s.steps }, (_, k) => cardAt(clip, index - 1, k, s))

  const place = (x: number, y: number) =>
    patchClip(clip.id, { land: { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) } })

  const down = (e: PointerEvent, mode: 'move' | 'size') => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    select(clip.id)
    if (frame < landedFrame(scenes[index], s)) seek(landedFrame(scenes[index], s))
    const r = layer.current!.getBoundingClientRect()
    // Keeps the card under the pointer where it was picked up.
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    const scale = landed.size / card.size
    grab.current = { mode, x: (px - card.x) * scale, y: (py - card.y) * scale }
  }
  const move = (e: PointerEvent) => {
    if (!grab.current) return
    const r = layer.current!.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    if (grab.current.mode === 'move') place(px - grab.current.x, py - grab.current.y)
    else {
      const size = 2 * Math.max(Math.abs(px - landed.x), Math.abs(py - landed.y))
      patchClip(clip.id, { landSize: Math.max(0.05, Math.min(0.8, size)) })
    }
  }
  const up = () => { grab.current = null }

  return (
    <div className="card-layer" ref={layer}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={path.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')} />
      </svg>
      {path.map((p, k) => (
        <i key={k} className="path-dot" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} />
      ))}
      <div
        className="card-handle"
        role="button"
        tabIndex={0}
        aria-label={`Landing spot of ${asset.name}. Drag, or use the arrow keys.`}
        style={{
          left: `${(card.x - card.size / 2) * 100}%`,
          top: `${(card.y - card.size / 2) * 100}%`,
          width: `${card.size * 100}%`,
          height: `${card.size * 100}%`,
        }}
        onPointerDown={(e) => down(e, 'move')}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          const by = e.shiftKey ? 0.05 : 0.01
          const d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key]
          if (!d) return
          e.preventDefault()
          e.stopPropagation()
          select(clip.id)
          seek(landedFrame(scenes[index], s))
          place(landed.x + d[0], landed.y + d[1])
        }}
      >
        <span
          className="card-resize"
          onPointerDown={(e) => down(e, 'size')}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
      </div>
    </div>
  )
}
