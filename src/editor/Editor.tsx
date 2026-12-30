import { useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Theme } from '@astryxdesign/core/theme'
import { Plus, Redo2, Undo2, X } from 'lucide-react'
import { sampleFiles } from '../engine/media'
import { recapTheme } from '../theme'
import { ExportDialog } from './ExportDialog'
import { Inspector } from './Inspector'
import { Stage } from './Stage'
import { Timeline } from './Timeline'
import { addFiles, dismissNotice, redo, removeClip, restore, seek, togglePlay, undo, useEditor } from './store'

export function Editor() {
  const { doc, past, future, loading, notice, ready } = useEditor()
  const picker = useRef<HTMLInputElement>(null)
  const [isExporting, setExporting] = useState(false)
  const [isOver, setOver] = useState(false)
  const hasClips = doc.clips.length > 0
  const pick = () => picker.current?.click()

  useEffect(() => { void restore() }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('dialog, input:not([type=range]), textarea, [role=listbox], [role=combobox]')) return
      const state = useEditor.getState()
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (e.key === ' ' && !el.closest('button:not(.clip-body), [role=radio], [role=switch]')) {
        e.preventDefault()
        togglePlay()
      } else if (el.closest('[role=slider], input, [role=radio]')) return
      else if (e.key === 'ArrowLeft') seek(state.frame - (e.shiftKey ? 10 : 1))
      else if (e.key === 'ArrowRight') seek(state.frame + (e.shiftKey ? 10 : 1))
      else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected) removeClip(state.selected)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Theme theme={recapTheme}>
      <div
        className="app"
        data-over={isOver || undefined}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles([...e.dataTransfer.files]) }}
      >
        <header className="topbar">
          <h1>recap</h1>
          <IconButton label="Undo" icon={<Undo2 size={16} />} variant="ghost" onClick={undo} isDisabled={!past.length} />
          <IconButton label="Redo" icon={<Redo2 size={16} />} variant="ghost" onClick={redo} isDisabled={!future.length} />
          <span className="spacer" />
          <Button label="Add media" icon={<Plus size={16} />} onClick={pick} isLoading={!!loading} />
          <Button label="Export" variant="primary" onClick={() => setExporting(true)} isDisabled={!hasClips} />
          {/* Never list .heic here: Safari then converts every JPG to HEIC. */}
          <input ref={picker} hidden type="file" multiple aria-label="Photos and videos"
            accept="image/*,video/*"
            onChange={(e) => { if (e.target.files?.length) void addFiles([...e.target.files]); e.target.value = '' }} />
        </header>

        {notice && (
          <div className="notice" role="alert">
            <p>{notice}</p>
            <IconButton label="Dismiss" size="sm" variant="ghost" icon={<X size={14} />} onClick={dismissNotice} />
          </div>
        )}

        {hasClips ? (
          <>
            <Stage />
            <Inspector />
            <Timeline />
          </>
        ) : (
          <main className="empty">
            {ready && (
              <div>
                <h2>Drop your photos and videos here</h2>
                <p>Each one shrinks onto the next. You choose where it lands.</p>
                <div className="row">
                  <Button label="Choose files" variant="primary" size="lg" onClick={pick} isLoading={!!loading} />
                  <Button label="Try it with samples" variant="ghost" size="lg" onClick={() => void sampleFiles().then(addFiles)} />
                </div>
              </div>
            )}
          </main>
        )}
        {loading && <p className="loading" role="status">Loading {loading.done} of {loading.of}</p>}
      </div>
      {isExporting && <ExportDialog onClose={() => setExporting(false)} />}
    </Theme>
  )
}
