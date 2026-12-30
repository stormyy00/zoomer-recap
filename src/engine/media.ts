import type { Asset } from './types'

const MAX_SIDE = 2560

/** Reads a picked file into something the renderer can draw or play. */
export async function loadAsset(file: Blob, name: string, id: string = crypto.randomUUID()): Promise<Asset> {
  const type = file.type
  if (type.startsWith('video/') || /\.(mov|mp4|m4v|webm|mkv)$/i.test(name)) return loadVideo(file, name, id)
  if (type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|flac)$/i.test(name)) return loadAudio(file, name, id)
  return loadImage(file, name, id)
}

async function loadImage(file: Blob, name: string, id: string): Promise<Asset> {
  const url = URL.createObjectURL(file)
  try {
    // Decoded by an <img>, because Safari's createImageBitmap crashes the page on HEIC files.
    const img = new Image()
    img.src = url
    await img.decode()
    const side = Math.max(img.naturalWidth, img.naturalHeight)
    const levels = [await toBitmap(img, img.naturalWidth, img.naturalHeight, Math.min(1, MAX_SIDE / side))]
    let last = levels[0]
    while (Math.max(last.width, last.height) > 320) {
      last = await toBitmap(last, last.width, last.height, 0.5)
      levels.push(last)
    }
    return {
      id, kind: 'image', name, file, url,
      width: levels[0].width, height: levels[0].height, duration: 0, levels,
      thumb: toThumb(last, last.width, last.height),
    }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

async function toBitmap(source: CanvasImageSource, w: number, h: number, by: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * by))
  c.height = Math.max(1, Math.round(h * by))
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, c.width, c.height)
  const bitmap = await createImageBitmap(c)
  c.width = c.height = 0
  return bitmap
}

async function loadVideo(file: Blob, name: string, id: string): Promise<Asset> {
  const url = URL.createObjectURL(file)
  try {
    const el = createVideo(url)
    await once(el, 'loadeddata')
    if (!Number.isFinite(el.duration)) {
      // Browser-recorded files carry no duration until they've been scanned.
      el.currentTime = 1e7
      await once(el, 'durationchange')
    }
    if (!el.videoWidth) throw new Error('no picture')
    el.currentTime = Math.min(0.1, el.duration / 2)
    await once(el, 'seeked')
    const asset: Asset = {
      id, kind: 'video', name, file, url,
      width: el.videoWidth, height: el.videoHeight, duration: el.duration,
      levels: [], thumb: toThumb(el, el.videoWidth, el.videoHeight),
    }
    el.removeAttribute('src')
    el.load()
    return asset
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

async function loadAudio(file: Blob, name: string, id: string): Promise<Asset> {
  const url = URL.createObjectURL(file)
  const el = new Audio(url)
  await once(el, 'loadedmetadata')
  return { id, kind: 'audio', name, file, url, width: 0, height: 0, duration: el.duration, levels: [], thumb: '' }
}

export function createVideo(url: string) {
  const el = document.createElement('video')
  el.muted = true
  el.playsInline = true
  el.preload = 'auto'
  el.src = url
  return el
}

function once(el: HTMLMediaElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), 20000)
    el.addEventListener(event, () => { clearTimeout(timer); resolve() }, { once: true })
    el.addEventListener('error', () => { clearTimeout(timer); reject(new Error('cannot read')) }, { once: true })
  })
}

function toThumb(source: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  const k = 160 / Math.min(w, h)
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

export function disposeAsset(a: Asset) {
  URL.revokeObjectURL(a.url)
  a.levels.forEach((l) => l.close())
}

/** Flat colour pictures, for trying out the motion before adding real ones. */
export async function sampleFiles() {
  const colors = ['#2f5bea', '#f2a7c3', '#0f8f7f', '#f7c933', '#8d6bf0', '#ff7a4d', '#7cc4f5', '#17307d']
  return Promise.all(colors.map(async (color, i) => {
    const c = document.createElement('canvas')
    c.width = 1080
    c.height = 1350
    const g = c.getContext('2d')!
    g.fillStyle = color
    g.fillRect(0, 0, 1080, 1350)
    g.fillStyle = 'rgba(255,255,255,.28)'
    g.beginPath()
    g.arc(300 + ((i * 170) % 520), 420 + ((i * 230) % 560), 210, 0, 7)
    g.fill()
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
    return new File([blob], `sample ${i + 1}.png`, { type: 'image/png' })
  }))
}
