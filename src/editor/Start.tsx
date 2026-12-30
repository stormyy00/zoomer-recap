import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ArrowLeft, Film, Plus, X } from 'lucide-react'
import { FAQ, STEPS } from '../site'
import { Prints } from '../hairline/Prints'
import { ScrollRecap } from './ScrollRecap'
import { goTo, moveClip, removeClip, seek, useEditor } from './store'

/** Home page. It's in the built HTML, so search engines can read all of it. */
export function Landing({ onPick, onSamples }: { onPick: () => void; onSamples: () => void }) {
  const loading = useEditor((s) => s.loading)
  return (
    <main className="landing">
      <section className="hero">
        <div>
          <h1>Make your 2026 recap video</h1>
          <p>Drop in your photos and videos. Each one shrinks onto the next, and you get an MP4 to post.</p>
          <div className="row">
            <Button label="Add photos and videos" variant="primary" size="lg" onClick={onPick} isLoading={!!loading} />
            <Button label="Try it with samples" variant="ghost" size="lg" onClick={onSamples} isDisabled={!!loading} />
          </div>
          <p className="hint">Free, with no account. Your files never leave your device.</p>
        </div>
        <Prints />
      </section>

      <ScrollRecap />

      <section className="how">
        <h2>How it works</h2>
        <ol>
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="faq">
        <h2>Questions</h2>
        <div>
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="closing">
        <h2>Your year, in about 16 seconds</h2>
        <Button label="Add photos and videos" size="lg" onClick={onPick} isLoading={!!loading} />
      </section>
    </main>
  )
}

/** Moves focus to the new screen's title, so keyboard and screen reader users follow along. */
function ScreenTitle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>
}

export function Tray({ onPick }: { onPick: () => void }) {
  const { scenes, total, loading } = useEditor()
  const fps = useEditor((s) => s.doc.settings.fps)
  const dragged = useRef<string | null>(null)
  return (
    <main className="tray">
      <header>
        <ScreenTitle>Is this everything?</ScreenTitle>
        <p>{scenes.length === 1 ? '1 file' : `${scenes.length} files`}, about {Math.max(1, Math.round(total / fps))} seconds. Drag to change the order.</p>
      </header>
      <ol className="tray-grid">
        {scenes.map(({ clip, asset }, i) => (
          <li
            key={clip.id}
            draggable
            tabIndex={0}
            aria-label={`${i + 1}, ${asset.name}. Arrow keys change the order, Delete removes it.`}
            onDragStart={(e) => { dragged.current = clip.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', asset.name) }}
            onDragEnter={() => { if (dragged.current && dragged.current !== clip.id) moveClip(dragged.current, i) }}
            onDragEnd={() => { dragged.current = null }}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return
              if (e.key === 'ArrowLeft') moveClip(clip.id, i - 1)
              else if (e.key === 'ArrowRight') moveClip(clip.id, i + 1)
              else if (e.key === 'Delete' || e.key === 'Backspace') removeClip(clip.id)
              else return
              e.preventDefault()
            }}
          >
            <img src={asset.thumb} alt="" draggable={false} />
            <span className="clip-number">{asset.kind === 'video' && <Film size={11} aria-hidden />}{i + 1}</span>
            <IconButton label={`Remove ${asset.name}`} size="sm" icon={<X size={14} />} onClick={() => removeClip(clip.id)} />
          </li>
        ))}
        <li className="tray-add">
          <button type="button" onClick={onPick} disabled={!!loading}><Plus size={22} aria-hidden />Add more</button>
        </li>
      </ol>
      <footer>
        <Button label="Next" variant="primary" size="lg" width="min(100%, 280px)" isDisabled={!!loading} onClick={() => goTo('choose')} />
      </footer>
    </main>
  )
}

export function Choose({ onExport }: { onExport: () => void }) {
  return (
    <main className="choose">
      <header>
        <IconButton label="Back to your files" icon={<ArrowLeft size={18} />} variant="ghost" onClick={() => goTo('add')} />
        <ScreenTitle>Export now, or edit first?</ScreenTitle>
      </header>
      <div className="orders">
        <button type="button" className="order order-now" onClick={onExport}>
          <span className="art-stack" aria-hidden><i><i><i /></i></i></span>
          <strong>Export now</strong>
          <span>Pick a shape and get your video. The motion is done for you.</span>
        </button>
        <button type="button" className="order" onClick={() => { goTo('edit'); seek(0) }}>
          <span className="art-poses" aria-hidden>{Array.from({ length: 8 }, (_, k) => <i key={k} style={{ height: `${0.175 ** (k / 8) * 100}%` }} />)}</span>
          <strong>Edit first</strong>
          <span>Move where each picture lands, trim clips, change captions and add music.</span>
        </button>
      </div>
    </main>
  )
}
