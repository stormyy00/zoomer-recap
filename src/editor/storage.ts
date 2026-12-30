import type { Doc } from '../engine/types'

/** The project lives in this browser only. Nothing is uploaded. */
type StoredFile = { id: string; name: string; file: Blob }
/** Bytes rather than a Blob, which Safari can't store in a private window. */
type Row = { id: string; name: string; type?: string; bytes?: ArrayBuffer; file?: Blob }

let opening: Promise<IDBDatabase> | null = null
function db() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('recap-editor', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('files', { keyPath: 'id' })
      req.result.createObjectStore('project')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opening
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const tx = (await db()).transaction(store, mode)
  const req = fn(tx.objectStore(store))
  return new Promise<T>((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
  })
}

export async function saveFile({ id, name, file }: StoredFile) {
  const row: Row = { id, name, type: file.type, bytes: await file.arrayBuffer() }
  await run('files', 'readwrite', (s) => s.put(row))
}
export const deleteFile = (id: string) => run('files', 'readwrite', (s) => s.delete(id))
export async function readFiles(): Promise<StoredFile[]> {
  const rows = await run<Row[]>('files', 'readonly', (s) => s.getAll())
  return rows.map((r) => ({ id: r.id, name: r.name, file: r.file ?? new Blob([r.bytes!], { type: r.type }) }))
}
type StoredDoc = Doc & { version?: number }
export const saveDoc = (doc: Doc) => run('project', 'readwrite', (s) => s.put({ ...doc, version: 2 }, 'current'))
export async function readDoc(): Promise<Doc | undefined> {
  const doc = await run<StoredDoc | undefined>('project', 'readonly', (s) => s.get('current'))
  if (!doc || doc.version === 2) return doc
  // Version 1 had 3 frames per step, and measured zoom from the resting zoom of 1.12.
  return {
    settings: { ...doc.settings, stepFrames: doc.settings.stepFrames === 3 ? 4 : doc.settings.stepFrames },
    clips: doc.clips.map((c) => ({ ...c, zoom: Math.max(1, c.zoom / 1.12) })),
  }
}
