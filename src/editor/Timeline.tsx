import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Slider } from '@astryxdesign/core/Slider'
import { Film, Music, Pause, Play, SkipBack } from 'lucide-react'
import { cardAt, moveFrames, type Scene } from '../engine/timeline'
import type { Settings } from '../engine/types'
import { moveClip, patchClip, removeClip, seek, select, togglePlay, useEditor } from './store'

const clock = (frame: number, fps: number) => {
  const f = Math.max(0, frame)
  const sec = Math.floor(f / fps)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(sec / 60)}:${two(sec % 60)}:${two(f % fps)}`
}

export function Timeline() {
  const { scenes, total, frame, playing, selected, assets } = useEditor()
  const s = useEditor((e) => e.doc.settings)
  const [pxPerSecond, setZoom] = useState(90)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; dx: number; to: number } | null>(null)
  const px = pxPerSecond / s.fps
  const seconds = Math.ceil(total / s.fps)
  const every = pxPerSecond < 50 ? 5 : 1
  const music = s.musicId ? assets.get(s.musicId) : null

  // Follow the playhead when it runs out of view.
  useEffect(() => {
    const el = scroller.current
    if (!el || !playing) return
    const x = frame * px
    if (x > el.scrollLeft + el.clientWidth - 60 || x < el.scrollLeft) el.scrollLeft = x - 60
  }, [frame, playing, px])

  const scrub = (e: PointerEvent) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    seek(Math.floor((e.clientX - track.current!.getBoundingClientRect().left) / px))
  }

  /** Where a clip would drop, given the pointer's position on the track. */
  const slotAt = (clientX: number, id: string) => {
    const x = (clientX - track.current!.getBoundingClientRect().left) / px
    const others = scenes.filter((sc) => sc.clip.id !== id)
    return others.filter((sc) => sc.start + sc.frames / 2 < x).length
  }

  return (
    <section className="timeline" aria-label="Timeline">
      <div className="transport">
        <IconButton label="Back to start" icon={<SkipBack size={16} />} variant="ghost" onClick={() => seek(0)} isDisabled={!total} />
        <IconButton label={playing ? 'Pause' : 'Play'} icon={playing ? <Pause size={18} /> : <Play size={18} />} variant="primary" onClick={togglePlay} isDisabled={!total} />
        <output className="timecode">{clock(total ? frame : 0, s.fps)} <span>of {clock(total, s.fps)}</span></output>
        <div className="timeline-zoom">
          <Slider label="Timeline zoom" isLabelHidden min={25} max={320} value={pxPerSecond} onChange={(v: number) => setZoom(v)} valueDisplay="none" />
        </div>
      </div>
      <div className="scroller" ref={scroller}>
        <div className="track" ref={track} style={{ width: total * px + 80 }}>
          <div className="ruler" onPointerDown={scrub} onPointerMove={scrub}>
            {Array.from({ length: Math.floor(seconds / every) + 1 }, (_, i) => (
              <span key={i} style={{ left: i * every * pxPerSecond }}>{i * every}s</span>
            ))}
          </div>
          <ol className="clips">
            {scenes.map((scene, i) => (
              <TimelineClip
                key={scene.clip.id} scene={scene} index={i} scenes={scenes} settings={s} px={px}
                isSelected={selected === scene.clip.id}
                shift={drag?.id === scene.clip.id ? drag.dx : null}
                onDrag={(dx, x) => setDrag({ id: scene.clip.id, dx, to: slotAt(x, scene.clip.id) })}
                onDrop={() => { if (drag) moveClip(drag.id, drag.to); setDrag(null) }}
                onCancel={() => setDrag(null)}
              />
            ))}
            {drag && <DropMark scenes={scenes} drag={drag} px={px} />}
          </ol>
          {music && (
            <div className="music-strip" style={{ width: Math.min(total / s.fps, music.duration - s.musicStart) * pxPerSecond }}>
              <Music size={12} aria-hidden /> <span>{music.name}</span>
            </div>
          )}
          {total > 0 && <div className="playhead" style={{ transform: `translateX(${frame * px}px)` }} />}
        </div>
      </div>
    </section>
  )
}

function DropMark({ scenes, drag, px }: { scenes: Scene[]; drag: { id: string; to: number }; px: number }) {
  const others = scenes.filter((s) => s.clip.id !== drag.id)
  const next = others[drag.to]
  const last = others[others.length - 1]
  const at = next ? next.start : last ? last.start + last.frames : 0
  return <li className="drop-mark" aria-hidden style={{ left: at * px }} />
}

function TimelineClip({ scene, index, scenes, settings: s, px, isSelected, shift, onDrag, onDrop, onCancel }: {
  scene: Scene; index: number; scenes: Scene[]; settings: Settings; px: number; isSelected: boolean
  shift: number | null
  onDrag: (dx: number, clientX: number) => void; onDrop: () => void; onCancel: () => void
}) {
  const { clip, asset } = scene
  const from = useRef<number | null>(null)
  const edge = useRef<{ x: number; frames: number; start: number; side: 'start' | 'end' } | null>(null)

  const trimDown = (e: PointerEvent, side: 'start' | 'end') => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    select(clip.id)
    edge.current = { x: e.clientX, frames: scene.frames, start: clip.start, side }
  }
  const trimMove = (e: PointerEvent) => {
    const t = edge.current
    if (!t) return
    const least = index === 0 ? 1 : moveFrames(s)
    const by = Math.round((e.clientX - t.x) / px)
    if (t.side === 'end') {
      const most = asset.kind === 'video' ? Math.floor((asset.duration - clip.start) * s.fps) : 60 * s.fps
      patchClip(clip.id, { length: Math.max(least, Math.min(Math.max(least, most), t.frames + by)) / s.fps })
    } else {
      const start = Math.max(0, Math.min(t.start + (t.frames - least) / s.fps, t.start + by / s.fps))
      patchClip(clip.id, { start, length: t.frames / s.fps - (start - t.start) })
    }
  }
  const trimUp = () => { edge.current = null }

  return (
    <li
      className="clip"
      data-selected={isSelected || undefined}
      data-dragging={shift !== null || undefined}
      style={{ left: scene.start * px, width: scene.frames * px, transform: shift === null ? undefined : `translate(${shift}px, -6px)` }}
    >
      <button
        type="button"
        className="clip-body"
        aria-label={`${index + 1}, ${asset.name}. Alt and arrow keys move it, Delete removes it.`}
        aria-pressed={isSelected}
        style={{ backgroundImage: `url(${asset.thumb})` }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          from.current = e.clientX
          select(clip.id)
        }}
        onPointerMove={(e) => {
          if (from.current === null) return
          const dx = e.clientX - from.current
          if (shift !== null || Math.abs(dx) > 5) onDrag(dx, e.clientX)
        }}
        onPointerUp={() => {
          if (shift !== null) onDrop()
          else if (from.current !== null) seek(scene.start + (index ? (s.steps - 1) * s.stepFrames : 0))
          from.current = null
        }}
        onPointerCancel={() => { from.current = null; onCancel() }}
        onKeyDown={(e) => {
          if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault()
            e.stopPropagation()
            moveClip(clip.id, index + (e.key === 'ArrowLeft' ? -1 : 1))
          } else if (e.key === 'Enter') seek(scene.start)
          else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.stopPropagation()
            removeClip(clip.id)
          }
        }}
      >
        <span className="clip-number">{asset.kind === 'video' && <Film size={11} aria-hidden />}{index + 1}</span>
      </button>
      {/* One bar per pose, as tall as the card is at that moment. */}
      {index > 0 && (
        <div className="poses" aria-hidden>
          {Array.from({ length: s.steps }, (_, k) => (
            <i key={k} style={{ width: s.stepFrames * px, height: `${cardAt(scenes[index - 1].clip, index - 1, k, s).size * 100}%` }} />
          ))}
        </div>
      )}
      {asset.kind === 'video' && (
        <span className="trim trim-start" onPointerDown={(e) => trimDown(e, 'start')} onPointerMove={trimMove} onPointerUp={trimUp} onPointerCancel={trimUp} />
      )}
      <span className="trim trim-end" onPointerDown={(e) => trimDown(e, 'end')} onPointerMove={trimMove} onPointerUp={trimUp} onPointerCancel={trimUp} />
    </li>
  )
}
