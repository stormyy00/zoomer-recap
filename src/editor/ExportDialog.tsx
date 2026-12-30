import { useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { frameSize, type Aspect } from '../engine/types'
import type { ExportResult } from '../engine/export'
import { patchSettings, pause, useEditor } from './store'

const SHAPES: Record<Aspect, string> = {
  '9:16': 'Fills the screen on TikTok, Reels and Shorts.',
  '4:5': 'A tall post in the Instagram feed.',
  '1:1': 'A square post.',
  '4:3': 'The classic photo shape.',
  '16:9': 'Widescreen, for YouTube and TVs.',
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const job = useRef<AbortController | null>(null)
  const { doc, total } = useEditor()
  const s = doc.settings
  const size = frameSize(s)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<(ExportResult & { url: string }) | null>(null)

  useEffect(() => {
    pause()
    ref.current?.showModal()
    return () => job.current?.abort()
  }, [])
  useEffect(() => () => { if (done) URL.revokeObjectURL(done.url) }, [done])

  const run = async () => {
    const control = new AbortController()
    job.current = control
    setError(null)
    setDone(null)
    setProgress(0)
    try {
      const { exportVideo } = await import('../engine/export')
      const result = await exportVideo(doc, useEditor.getState().assets, setProgress, control.signal)
      setDone({ ...result, url: URL.createObjectURL(result.blob) })
    } catch (e) {
      if (!control.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    }
    setProgress(null)
  }

  return (
    <dialog ref={ref} className="export" aria-labelledby="export-title" onClose={onClose}
      onCancel={(e) => { if (progress !== null) { e.preventDefault(); job.current?.abort() } }}>
      <h2 id="export-title">{done ? 'Your video is ready' : 'Export video'}</h2>
      {done ? (
        <>
          <video src={done.url} controls playsInline />
          {done.warnings.map((w) => <p key={w} className="hint">{w}</p>)}
          <div className="row">
            <a className="download" href={done.url} download={`2026-recap${done.extension}`}>
              Download {done.extension.slice(1).toUpperCase()}, {(done.blob.size / 1e6).toFixed(1)} MB
            </a>
            <Button label="Close" variant="ghost" onClick={() => ref.current?.close()} />
          </div>
        </>
      ) : progress !== null ? (
        <>
          <ProgressBar label="Exporting" value={progress * 100} hasValueLabel />
          <div className="row"><Button label="Cancel" onClick={() => job.current?.abort()} /></div>
        </>
      ) : (
        <>
          <div className="field"><span>Shape</span>
            <SegmentedControl label="Shape" layout="fill" value={s.aspect} onChange={(v) => patchSettings({ aspect: v as Aspect })}>
              {(['9:16', '4:5', '1:1', '4:3', '16:9'] as const).map((a) => <SegmentedControlItem key={a} value={a} label={a} />)}
            </SegmentedControl>
            <p className="hint">{SHAPES[s.aspect]}</p>
          </div>
          <div className="field"><span>Quality</span>
            <SegmentedControl label="Quality" layout="fill" value={String(s.resolution)} onChange={(v) => patchSettings({ resolution: Number(v) as 1080 | 720 })}>
              <SegmentedControlItem value="1080" label="1080p" />
              <SegmentedControlItem value="720" label="720p" />
            </SegmentedControl>
          </div>
          <div className="field"><span>Frame rate</span>
            <SegmentedControl label="Frame rate" layout="fill" value={String(s.fps)} onChange={(v) => patchSettings({ fps: Number(v) as 24 | 30 })}>
              <SegmentedControlItem value="24" label="24 fps" />
              <SegmentedControlItem value="30" label="30 fps" />
            </SegmentedControl>
          </div>
          <p className="hint">{size.width} × {size.height}, {(total / s.fps).toFixed(1)} seconds. It’s made on this computer and nothing is uploaded.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <Button label="Export video" variant="primary" onClick={() => void run()} />
            <Button label="Close" variant="ghost" onClick={() => ref.current?.close()} />
          </div>
        </>
      )}
    </dialog>
  )
}
