import { create } from 'zustand'
import { DEFAULT_SETTINGS, type Asset, type Clip, type Doc, type Settings } from '../engine/types'
import { loadAsset } from '../engine/media'
import { buildScenes, totalFrames, type Scene } from '../engine/timeline'
import * as storage from './storage'

/** add: gather files. choose: export now or edit. edit: the full editor. */
export type Screen = 'add' | 'choose' | 'edit'

type State = {
  screen: Screen
  doc: Doc
  assets: Map<string, Asset>
  scenes: Scene[]
  total: number
  selected: string | null
  frame: number
  playing: boolean
  past: Doc[]
  future: Doc[]
  loading: { done: number; of: number; converting?: number } | null
  /** A saved project is being read back. */
  opening: boolean
  notice: string | null
  ready: boolean
}

const empty: Doc = { settings: DEFAULT_SETTINGS, clips: [] }

export const useEditor = create<State>(() => ({
  screen: 'add',
  doc: empty, assets: new Map(), scenes: [], total: 0, selected: null, frame: 0, playing: false,
  past: [], future: [], loading: null, opening: false, notice: null, ready: false,
}))

const get = useEditor.getState
const set = useEditor.setState

function derive(doc: Doc, assets = get().assets) {
  const scenes = buildScenes(doc, assets)
  const total = totalFrames(scenes)
  return { doc, assets, scenes, total, frame: Math.min(get().frame, Math.max(0, total - 1)) }
}

let lastKey = ''
let lastTime = 0
let saveTimer = 0

function persist() {
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    storage.saveDoc(get().doc).catch(() => set({ notice: 'Couldn’t save this project in the browser. Export before you close the tab.' }))
  }, 300)
}

/** Every edit goes through here. Edits sharing a key in quick succession undo as one. */
function edit(key: string, change: (doc: Doc) => Doc) {
  const { doc, past } = get()
  const next = change(doc)
  if (next === doc) return
  const now = performance.now()
  const merge = key === lastKey && now - lastTime < 700
  lastKey = key
  lastTime = now
  set({ ...derive(next), past: merge ? past : [...past.slice(-99), doc], future: [] })
  persist()
}

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const state = get()
  const doc = state[from][state[from].length - 1]
  if (!doc) return
  lastKey = ''
  set({ ...derive(doc), [from]: state[from].slice(0, -1), [to]: [...state[to], state.doc] })
  persist()
}
export const undo = () => travel('past', 'future')
export const redo = () => travel('future', 'past')

export const patchSettings = (patch: Partial<Settings>) =>
  edit('s:' + Object.keys(patch).join(), (d) => ({ ...d, settings: { ...d.settings, ...patch } }))

export const patchClip = (id: string, patch: Partial<Clip>) =>
  edit(`c:${id}:${Object.keys(patch).join()}`, (d) => ({
    ...d,
    clips: d.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  }))

export function moveClip(id: string, to: number) {
  edit(`move:${performance.now()}`, (d) => {
    const from = d.clips.findIndex((c) => c.id === id)
    const target = Math.max(0, Math.min(d.clips.length - 1, to))
    if (from < 0 || from === target) return d
    const clips = [...d.clips]
    clips.splice(target, 0, ...clips.splice(from, 1))
    return { ...d, clips }
  })
}

export function removeClip(id: string) {
  const { clips } = get().doc
  const i = clips.findIndex((c) => c.id === id)
  edit(`remove:${id}`, (d) => ({ ...d, clips: d.clips.filter((c) => c.id !== id) }))
  set({ selected: (clips[i + 1] ?? clips[i - 1])?.id ?? null })
}

export function duplicateClip(id: string) {
  const copyId = crypto.randomUUID()
  edit(`copy:${copyId}`, (d) => {
    const i = d.clips.findIndex((c) => c.id === id)
    if (i < 0) return d
    const clips = [...d.clips]
    clips.splice(i + 1, 0, { ...clips[i], id: copyId })
    return { ...d, clips }
  })
  set({ selected: copyId })
}

export const goTo = (screen: Screen) => set({ screen, playing: false })

/** Clears the pictures but keeps captions, music and motion settings. */
export function startOver() {
  edit(`clear:${performance.now()}`, (d) => ({ ...d, clips: [] }))
  set({ screen: 'add', selected: null, playing: false, frame: 0 })
}

export const select = (id: string | null) => set({ selected: id })
export const pause = () => set({ playing: false })
export const dismissNotice = () => set({ notice: null })

export function seek(frame: number) {
  const { total } = get()
  set({ playing: false, frame: Math.max(0, Math.min(total - 1, Math.round(frame))) })
}

export function togglePlay() {
  const { playing, frame, total } = get()
  if (!total) return
  set({ playing: !playing, frame: !playing && frame >= total - 1 ? 0 : frame })
}

const newClip = (asset: Asset): Clip => ({
  id: crypto.randomUUID(), assetId: asset.id, length: null, land: null, landSize: null,
  focus: { x: 0.5, y: 0.5 }, zoom: 1, start: 0, cardMotion: 'play', volume: 1,
})

export async function addFiles(files: Iterable<File>) {
  if (get().loading) return
  const list = [...files]
  if (!list.length) {
    set({ notice: 'No files came through. If you dragged from Photos, export them to a folder first, or use the Add button.' })
    return
  }
  const failed: string[] = []
  let unsaved = false
  const added: Asset[] = []
  set({ loading: { done: 0, of: list.length }, notice: null })
  for (const [i, file] of list.entries()) {
    try {
      const asset = await loadAsset(file, file.name, undefined, (converting) =>
        set({ loading: { done: i, of: list.length, converting } }))
      added.push(asset)
      // The asset's own file, which is an MP4 when the original had to be converted.
      await storage.saveFile({ id: asset.id, name: asset.name, file: asset.file }).catch(() => { unsaved = true })
    } catch {
      failed.push(file.name)
    }
    set({ loading: { done: i + 1, of: list.length } })
  }
  const assets = new Map(get().assets)
  added.forEach((a) => assets.set(a.id, a))
  set({ assets, loading: null })
  const clips = added.filter((a) => a.kind !== 'audio').map(newClip)
  const music = added.find((a) => a.kind === 'audio')
  if (added.length) {
    edit(`add:${performance.now()}`, (d) => ({
      settings: music ? { ...d.settings, musicId: music.id, musicStart: 0 } : d.settings,
      clips: [...d.clips, ...clips],
    }))
  }
  if (clips.length && get().doc.clips.length === clips.length) set({ screen: 'add', frame: 0 })
  if (clips.length && !get().selected) set({ selected: clips[0].id })
  if (failed.length)
    set({ notice: `This browser can’t read ${failed.join(', ')}. Convert photos to JPG and videos to H.264 MP4, then add them again.` })
  else if (unsaved)
    set({ notice: 'Couldn’t save some files in this browser, so they won’t be here after a refresh.' })
}

let restoring = false
/** Brings back the last project, and drops stored files it no longer uses. */
export async function restore() {
  if (restoring) return
  restoring = true
  try {
    const doc = await storage.readDoc()
    if (doc) {
      // Shown while files decode, and it keeps new files from being added halfway through.
      if (doc.clips.length) set({ opening: true, loading: { done: 0, of: doc.clips.length } })
      const used = new Set([...doc.clips.map((c) => c.assetId), doc.settings.musicId])
      const assets = new Map<string, Asset>()
      const files = await storage.readFiles()
      for (const f of files) {
        if (!used.has(f.id)) await storage.deleteFile(f.id)
        else {
          const asset = await loadAsset(f.file, f.name, f.id).catch(() => null)
          if (!asset) continue
          assets.set(f.id, asset)
          // Saved before AVIs were converted on the way in.
          if (asset.file !== f.file) await storage.saveFile({ id: f.id, name: f.name, file: asset.file })
        }
      }
      const clips = doc.clips.filter((c) => assets.has(c.assetId))
      const settings = { ...DEFAULT_SETTINGS, ...doc.settings }
      if (settings.musicId && !assets.has(settings.musicId)) settings.musicId = null
      set({ ...derive({ settings, clips }, assets), selected: clips[0]?.id ?? null, screen: clips.length ? 'edit' : 'add' })
    }
  } catch {
    set({ notice: 'Browser storage is unavailable, so this project won’t be saved.' })
  }
  set({ ready: true, opening: false, loading: null })
}
