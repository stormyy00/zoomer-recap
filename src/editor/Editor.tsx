import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Theme } from '@astryxdesign/core/theme'
import { Plus, Redo2, Undo2, X } from 'lucide-react'
import { sampleFiles } from '../engine/media'
import { recapTheme } from '../theme/recap.js'
import { Choose, Landing, Tray } from './Start'
import { addFiles, dismissNotice, redo, removeClip, restore, seek, startOver, togglePlay, undo, useEditor } from './store'

const Workspace = lazy(() => import('./Workspace'))
const ExportDialog = lazy(() => import('./ExportDialog').then((m) => ({ default: m.ExportDialog })))

export function Editor() {
  const { doc, past, future, loading, opening, notice, screen } = useEditor()
  const picker = useRef<HTMLInputElement>(null)
  const [isExporting, setExporting] = useState(false)
  const [isOver, setOver] = useState(false)
  const hasClips = doc.clips.length > 0
  const view = opening ? 'opening' : hasClips ? screen : 'landing'
  const pick = () => picker.current?.click()

  useEffect(() => { void restore() }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('dialog, input:not([type=range]), textarea, [role=listbox], [role=combobox]')) return
      const state = useEditor.getState()
      if (state.screen !== 'edit' || !state.doc.clips.length) return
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
    <Theme theme={recapTheme} mode="light">
      <div
        className={view === 'edit' ? 'app' : 'start'}
        data-over={isOver || undefined}
        onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer.types.includes('Files')) setOver(true) }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.types.includes('Files')) void addFiles([...e.dataTransfer.files]) }}
      >
        <header className="topbar">
          <p className="wordmark">recap</p>
          {view === 'edit' && (
            <>
              <IconButton label="Undo" icon={<Undo2 size={16} />} variant="ghost" onClick={undo} isDisabled={!past.length} />
              <IconButton label="Redo" icon={<Redo2 size={16} />} variant="ghost" onClick={redo} isDisabled={!future.length} />
            </>
          )}
          <span className="spacer" />
          {hasClips && !opening && (
            <Button label="Start over" variant="ghost" onClick={() => { if (confirm('Remove all your pictures and start over?')) startOver() }} />
          )}
          {view === 'edit' && (
            <>
              <Button label="Add" tooltip="Add photos, videos or music" icon={<Plus size={16} />} onClick={pick} isLoading={!!loading} />
              <Button label="Export" variant="primary" onClick={() => setExporting(true)} />
            </>
          )}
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

        {view === 'opening' && <main className="opening"><p role="status">Opening your recap</p></main>}
        {view === 'landing' && <Landing onPick={pick} onSamples={() => void sampleFiles().then(addFiles)} />}
        {view === 'add' && <Tray onPick={pick} />}
        {view === 'choose' && <Choose onExport={() => setExporting(true)} />}
        {view === 'edit' && <Suspense fallback={null}><Workspace /></Suspense>}
        {loading && !opening && <p className="loading" role="status">{loading.converting === undefined
          ? `Loading ${loading.done} of ${loading.of}`
          : `Converting AVI, ${Math.round(loading.converting * 100)}%`}</p>}
      </div>
      {isExporting && <Suspense fallback={null}><ExportDialog onClose={() => setExporting(false)} /></Suspense>}
    </Theme>
  )
}
