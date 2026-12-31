import type { Asset } from './types'

const MAX_SIDE = 2560

/** Reads a picked file into something the renderer can draw or play. */
export async function loadAsset(
  file: Blob, name: string, id: string = crypto.randomUUID(), onConvert: (done: number) => void = () => {},
): Promise<Asset> {
  const type = file.type
  if (/\.avi$/i.test(name) || /avi|msvideo/.test(type)) {
    const { convertAvi, isAvi } = await import('./convert')
    if (await isAvi(file)) return loadVideo(await convertAvi(file, onConvert), name, id)
  }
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
    // A browser can play some files that it can't export. Better to say so now than at the end.
    await (await import('./convert')).checkExportable(file)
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

type Pen = CanvasRenderingContext2D
const block = (g: Pen, color: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}
const disc = (g: Pen, color: string, x: number, y: number, r: number) => {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fill()
}
const shape = (g: Pen, color: string, points: number[][]) => {
  g.fillStyle = color
  g.beginPath()
  points.forEach(([x, y]) => g.lineTo(x, y))
  g.fill()
}

/** A year in eight pictures. The middle of each holds up when it's cropped wide. */
const SCENES: ((g: Pen) => void)[] = [
  // Snowy peaks
  (g) => {
    block(g, '#bcd3ff', 0, 0, 1080, 1350)
    disc(g, '#ffffff', 800, 420, 80)
    shape(g, '#2f5bea', [[-60, 1350], [360, 450], [780, 1350]])
    shape(g, '#ffffff', [[262, 660], [360, 450], [458, 660], [400, 620], [350, 690], [310, 630]])
    shape(g, '#0b2fb0', [[380, 1350], [800, 640], [1240, 1350]])
    shape(g, '#ffffff', [[711, 790], [800, 640], [893, 790], [840, 750], [795, 810], [755, 760]])
  },
  // Birthday cake
  (g) => {
    block(g, '#f6a9c8', 0, 0, 1080, 1350)
    disc(g, '#ffffff', 540, 700, 330)
    disc(g, '#e2467f', 540, 700, 235)
    disc(g, '#ffd9e6', 540, 700, 190)
    shape(g, '#ffffff', [[540, 700], [790, 560], [830, 740]])
    for (let i = 0; i < 9; i++) disc(g, '#e2467f', 540 + Math.cos(i * 0.6 + 0.6) * 140, 700 + Math.sin(i * 0.6 + 0.6) * 140, 17)
  },
  // Forest
  (g) => {
    block(g, '#bfe6d2', 0, 0, 1080, 1350)
    ;[[150, 480, '#3fa37c'], [560, 400, '#3fa37c'], [930, 500, '#3fa37c'], [350, 620, '#0d6b52'], [760, 600, '#0d6b52']].forEach(([x, y, c]) => {
      const cx = x as number
      const top = y as number
      block(g, '#083f31', cx - 16, top + 400, 32, 900)
      shape(g, c as string, [[cx - 170, top + 440], [cx, top], [cx + 170, top + 440]])
    })
    block(g, '#083f31', 0, 1130, 1080, 220)
  },
  // Road trip
  (g) => {
    block(g, '#8fcbff', 0, 0, 1080, 620)
    disc(g, '#fff3b0', 250, 440, 85)
    block(g, '#f5b829', 0, 620, 1080, 730)
    shape(g, '#1d2440', [[500, 620], [580, 620], [980, 1350], [100, 1350]])
    ;[[660, 14, 50], [750, 20, 80], [880, 30, 120], [1070, 44, 180]].forEach(([y, w, h]) => block(g, '#ffffff', 540 - w / 2, y, w, h))
  },
  // Sea at sunset
  (g) => {
    block(g, '#ff7d4f', 0, 0, 1080, 1350)
    disc(g, '#ffe08a', 540, 690, 230)
    block(g, '#16307f', 0, 740, 1080, 610)
    ;[[790, 380], [850, 300], [910, 220], [970, 130]].forEach(([y, w]) => block(g, '#ffe08a', 540 - w / 2, y, w, 18))
    shape(g, '#ffffff', [[800, 735], [800, 560], [905, 735]])
    shape(g, '#0a1a4a', [[755, 745], [925, 745], [890, 785], [785, 785]])
  },
  // Balloons
  (g) => {
    block(g, '#a58bff', 0, 0, 1080, 1350)
    ;[[300, 560, 130, '#ffffff'], [560, 440, 150, '#ffd23f'], [800, 640, 125, '#ff5f8f'], [520, 800, 110, '#2f5bea']].forEach(([x, y, r, c]) => {
      const [cx, cy, rad] = [x as number, y as number, r as number]
      g.strokeStyle = '#4a2fb8'
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(cx, cy + rad)
      g.quadraticCurveTo(cx, 1050, 560, 1350)
      g.stroke()
      disc(g, c as string, cx, cy, rad)
      disc(g, 'rgba(255,255,255,.45)', cx - rad * 0.35, cy - rad * 0.35, rad * 0.2)
    })
  },
  // City at night
  (g) => {
    block(g, '#0a1a4a', 0, 0, 1080, 1350)
    disc(g, '#fff3b0', 820, 420, 75)
    ;[[0, 620, 210], [210, 480, 190], [400, 700, 160], [560, 560, 220], [780, 660, 150], [930, 540, 150]].forEach(([x, y, w], b) => {
      block(g, b % 2 ? '#2f5bea' : '#1b3da8', x, y, w, 900)
      for (let r = 0; r < 9; r++) for (let c = 0; c * 48 < w - 60; c++) if ((r * 5 + c * 3 + b) % 4) block(g, '#ffd23f', x + 28 + c * 48, y + 40 + r * 66, 24, 34)
    })
  },
  // Midnight fireworks
  (g) => {
    block(g, '#101c5c', 0, 0, 1080, 1350)
    ;[[540, 620, 270, '#ffffff', 16], [230, 480, 150, '#ff7d9f', 12], [850, 830, 170, '#ffd23f', 12], [260, 890, 120, '#7cc4ff', 10]].forEach(([x, y, r, c, n]) => {
      const [cx, cy, rad, count] = [x as number, y as number, r as number, n as number]
      g.strokeStyle = c as string
      g.lineCap = 'round'
      g.lineWidth = rad * 0.06
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2
        g.beginPath()
        g.moveTo(cx + Math.cos(a) * rad * 0.35, cy + Math.sin(a) * rad * 0.35)
        g.lineTo(cx + Math.cos(a) * rad * 0.8, cy + Math.sin(a) * rad * 0.8)
        g.stroke()
        disc(g, c as string, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, rad * 0.045)
      }
    })
  },
]

/** Illustrated pictures, for the home page and for trying the editor without your own. */
export async function sampleFiles() {
  return Promise.all(SCENES.map(async (paint, i) => {
    const c = document.createElement('canvas')
    c.width = 1080
    c.height = 1350
    paint(c.getContext('2d')!)
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
    return new File([blob], `sample ${i + 1}.png`, { type: 'image/png' })
  }))
}
