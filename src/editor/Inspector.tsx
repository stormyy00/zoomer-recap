import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Slider } from '@astryxdesign/core/Slider'
import { TextInput } from '@astryxdesign/core/TextInput'
import { DEFAULT_SETTINGS, type Aspect, type CaptionFont, type CardMotion } from '../engine/types'
import { cardAt, landedFrame, moveFrames } from '../engine/timeline'
import { addFiles, duplicateClip, patchClip, patchSettings, removeClip, seek, useEditor } from './store'

const pct = (n: number) => `${Math.round(n * 100)}%`
const sec = (n: number) => `${n.toFixed(2)}s`

function Range({ label, value, onChange, min = 0, max = 1, step = 0.01, format = pct }: {
  label: string; value: number; onChange: (n: number) => void
  min?: number; max?: number; step?: number; format?: (n: number) => string
}) {
  return (
    <Slider
      label={label} value={value} min={min} max={max} step={step} formatValue={format}
      valueDisplay="text" width="100%" onChange={(v: number) => onChange(v)}
    />
  )
}

const Group = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="group">
    <header><h2>{title}</h2>{action}</header>
    {children}
  </section>
)

export function Inspector() {
  const [tab, setTab] = useState('clip')
  return (
    <aside className="inspector" aria-label="Settings">
      <SegmentedControl label="What to edit" value={tab} onChange={setTab} layout="fill">
        <SegmentedControlItem value="clip" label="This clip" />
        <SegmentedControlItem value="video" label="Whole video" />
      </SegmentedControl>
      {tab === 'clip' ? <ClipPanel /> : <VideoPanel />}
    </aside>
  )
}

function ClipPanel() {
  const { scenes, selected } = useEditor()
  const s = useEditor((e) => e.doc.settings)
  const index = scenes.findIndex((sc) => sc.clip.id === selected)
  const scene = scenes[index]
  if (!scene) return <p className="hint">Select a clip in the timeline to edit it.</p>
  const { clip, asset } = scene
  const next = scenes[index + 1]
  const isVideo = asset.kind === 'video'
  const landed = cardAt(clip, index, s.steps - 1, s)
  const least = index === 0 ? 1 / s.fps : moveFrames(s) / s.fps
  const most = isVideo ? Math.max(least, asset.duration - clip.start) : Math.max(10, least)
  const patch = (p: Parameters<typeof patchClip>[1]) => patchClip(clip.id, p)
  const showLanding = () => next && seek(landedFrame(next, s))
  const land = (p: { x?: number; y?: number }) => {
    showLanding()
    patch({ land: { x: p.x ?? landed.x, y: p.y ?? landed.y } })
  }

  return (
    <>
      <p className="clip-name"><strong>{index + 1}</strong> {asset.name}</p>

      <Group
        title="Landing spot"
        action={(clip.land || clip.landSize !== null) && (
          <Button label="Use default" size="sm" variant="ghost" onClick={() => patch({ land: null, landSize: null })} />
        )}
      >
        {next ? (
          <>
            <p className="hint">Drag the card in the preview, or set it here. This is where it ends up on clip {index + 2}.</p>
            <Range label="Across" value={landed.x} onChange={(x) => land({ x })} />
            <Range label="Down" value={landed.y} onChange={(y) => land({ y })} />
            <Range label="Final size" min={0.05} max={0.8} step={0.005} value={clip.landSize ?? s.landSize}
              onChange={(landSize) => { showLanding(); patch({ landSize }) }} />
            <Button label="Show it landed" size="sm" onClick={showLanding} />
          </>
        ) : (
          <p className="hint">This is the last clip, so it stays full screen. Add another after it to give it a landing spot.</p>
        )}
      </Group>

      <Group
        title="Timing"
        action={clip.length !== null && <Button label="Use default" size="sm" variant="ghost" onClick={() => patch({ length: null })} />}
      >
        <Range label="Time on screen" min={least} max={most} step={1 / s.fps} format={sec}
          value={Math.min(most, scene.frames / s.fps)} onChange={(length) => patch({ length })} />
        {isVideo && (
          <Range label="Start from" max={Math.max(0.05, asset.duration - 0.1)} step={1 / s.fps} format={sec}
            value={clip.start} onChange={(start) => { seek(scene.start); patch({ start }) }} />
        )}
      </Group>

      {isVideo && (
        <Group title="Video">
          <div className="field">
            <span>Once it’s a card</span>
            <SegmentedControl label="Once it’s a card" value={clip.cardMotion} layout="fill" size="sm"
              onChange={(v) => patch({ cardMotion: v as CardMotion })}>
              <SegmentedControlItem value="play" label="Play on" />
              <SegmentedControlItem value="loop" label="Loop" />
              <SegmentedControlItem value="freeze" label="Freeze" />
            </SegmentedControl>
          </div>
          <Range label="Clip sound" value={clip.volume} onChange={(volume) => patch({ volume })} />
        </Group>
      )}

      <Group title="Framing">
        <Range label="Zoom" min={1} max={3} value={clip.zoom} onChange={(zoom) => patch({ zoom })} />
        <Range label="Left to right" value={clip.focus.x} onChange={(x) => patch({ focus: { ...clip.focus, x } })} />
        <Range label="Top to bottom" value={clip.focus.y} onChange={(y) => patch({ focus: { ...clip.focus, y } })} />
      </Group>

      <div className="row">
        <Button label="Duplicate" size="sm" onClick={() => duplicateClip(clip.id)} />
        <Button label="Remove" size="sm" variant="destructive" onClick={() => removeClip(clip.id)} />
      </div>
    </>
  )
}

function VideoPanel() {
  const s = useEditor((e) => e.doc.settings)
  const music = useEditor((e) => (s.musicId ? e.assets.get(s.musicId) : null))
  const picker = useRef<HTMLInputElement>(null)
  const d = DEFAULT_SETTINGS
  return (
    <>
      <Group title="Shape">
        <Selector label="Aspect ratio" value={s.aspect} width="100%"
          onChange={(v: string | null) => v && patchSettings({ aspect: v as Aspect })}
          options={[
            { value: '4:3', label: 'Classic 4:3' },
            { value: '9:16', label: 'Vertical 9:16 for reels' },
            { value: '4:5', label: 'Portrait 4:5' },
            { value: '1:1', label: 'Square 1:1' },
            { value: '16:9', label: 'Landscape 16:9' },
          ]} />
      </Group>

      <Group title="Motion" action={
        <Button label="Reset" size="sm" variant="ghost" onClick={() => patchSettings({
          stepFrames: d.stepFrames, steps: d.steps, landSize: d.landSize, startZoom: d.startZoom,
          wobble: d.wobble, depth: d.depth, photoLength: d.photoLength,
        })} />
      }>
        <Range label="Frames per step" min={1} max={12} step={1} format={(n) => `${n}`} value={s.stepFrames} onChange={(stepFrames) => patchSettings({ stepFrames })} />
        <Range label="Steps to shrink" min={2} max={20} step={1} format={(n) => `${n}`} value={s.steps} onChange={(steps) => patchSettings({ steps })} />
        <Range label="Final card size" min={0.05} max={0.8} step={0.005} value={s.landSize} onChange={(landSize) => patchSettings({ landSize })} />
        <Range label="Path wobble" max={2} step={0.05} value={s.wobble} onChange={(wobble) => patchSettings({ wobble })} />
        <Range label="Arrival zoom" min={1} max={5} step={0.05} value={s.startZoom} onChange={(startZoom) => patchSettings({ startZoom })} />
        <Range label="Cards inside cards" min={1} max={5} step={1} format={(n) => `${n}`} value={s.depth} onChange={(depth) => patchSettings({ depth })} />
        <Range label="Time per photo" min={0.3} max={6} step={0.05} format={sec} value={s.photoLength} onChange={(photoLength) => patchSettings({ photoLength })} />
      </Group>

      <Group title="Captions">
        <TextInput label="Left" value={s.leftText} width="100%" onChange={(leftText) => patchSettings({ leftText })} />
        <TextInput label="Right" value={s.rightText} width="100%" onChange={(rightText) => patchSettings({ rightText })} />
        <Selector label="Font" value={s.captionFont} width="100%"
          onChange={(v: string | null) => v && patchSettings({ captionFont: v as CaptionFont })}
          options={[
            { value: 'grotesk', label: 'Schibsted Grotesk' },
            { value: 'serif', label: 'Georgia' },
            { value: 'mono', label: 'Monospace' },
          ]} />
        <Range label="Size" min={0.02} max={0.16} step={0.002} format={(n) => `${(n * 100).toFixed(1)}%`} value={s.captionSize} onChange={(captionSize) => patchSettings({ captionSize })} />
        <Range label="Height in frame" min={0.05} max={0.95} value={s.captionY} onChange={(captionY) => patchSettings({ captionY })} />
        <label className="field color-field">
          <span>Color</span>
          <input type="color" value={s.captionColor} onChange={(e) => patchSettings({ captionColor: e.target.value })} />
        </label>
      </Group>

      <Group title="Music" action={music && <Button label="Remove" size="sm" variant="ghost" onClick={() => patchSettings({ musicId: null })} />}>
        {music ? (
          <>
            <p className="clip-name">{music.name}</p>
            <Range label="Start from" max={Math.max(0.1, music.duration)} step={0.05} format={sec} value={s.musicStart} onChange={(musicStart) => patchSettings({ musicStart })} />
            <Range label="Volume" value={s.musicVolume} onChange={(musicVolume) => patchSettings({ musicVolume })} />
          </>
        ) : (
          <Button label="Choose a track" size="sm" onClick={() => picker.current?.click()} />
        )}
        <input ref={picker} hidden type="file" accept="audio/*" aria-label="Music file"
          onChange={(e) => { if (e.target.files?.length) void addFiles([...e.target.files]); e.target.value = '' }} />
      </Group>
    </>
  )
}
