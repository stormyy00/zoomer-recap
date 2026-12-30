export type Point = { x: number; y: number }

/** What a video does once it has become the card on the next item. */
export type CardMotion = 'play' | 'loop' | 'freeze'

export type Clip = {
  id: string
  assetId: string
  /** Seconds on screen as the main picture. null follows the project default. */
  length: number | null
  /** Card centre, 0 to 1, once this clip has landed on the next one. null uses the default spot. */
  land: Point | null
  /** Card size once landed, as a fraction of the frame. null follows the project default. */
  landSize: number | null
  /** Which part of the media stays in view when it is cropped, 0 to 1. */
  focus: Point
  /** Extra zoom on top of the motion. 1 is the normal framing. */
  zoom: number
  /** Video only: where playback starts in the source, in seconds. */
  start: number
  cardMotion: CardMotion
  /** Video only, 0 to 1. */
  volume: number
}

export type Aspect = '4:3' | '16:9' | '9:16' | '1:1' | '4:5'
export type CaptionFont = 'grotesk' | 'serif' | 'mono'

export type Settings = {
  aspect: Aspect
  resolution: 1080 | 720
  fps: 24 | 30
  photoLength: number
  /** How many poses the card moves through while shrinking. */
  steps: number
  /** Frames each pose is held for. */
  stepFrames: number
  landSize: number
  /** Zoom a new picture arrives at before it settles. */
  startZoom: number
  /** 0 is a straight path, 1 the original wobble. */
  wobble: number
  /** How many earlier pictures stay visible inside each other. */
  depth: number
  leftText: string
  rightText: string
  captionColor: string
  captionSize: number
  captionY: number
  captionFont: CaptionFont
  musicId: string | null
  musicStart: number
  musicVolume: number
}

export type Doc = { settings: Settings; clips: Clip[] }

export type Asset = {
  id: string
  kind: 'image' | 'video' | 'audio'
  name: string
  file: Blob
  url: string
  width: number
  height: number
  duration: number
  /** Images only: full size first, then successive halves for clean downscaling. */
  levels: ImageBitmap[]
  thumb: string
}

export const DEFAULT_SETTINGS: Settings = {
  aspect: '4:3',
  resolution: 1080,
  fps: 24,
  photoLength: 1.4,
  steps: 8,
  stepFrames: 4,
  landSize: 0.175,
  startZoom: 2.6,
  wobble: 1,
  depth: 3,
  leftText: 'my 2026',
  rightText: 'in pictures',
  captionColor: '#ffffff',
  captionSize: 0.054,
  captionY: 0.5,
  captionFont: 'grotesk',
  musicId: null,
  musicStart: 0,
  musicVolume: 0.8,
}

export function frameSize(s: Settings) {
  const even = (n: number) => Math.round(n / 2) * 2
  const r = s.resolution
  const [w, h] = {
    '4:3': [(r * 4) / 3, r],
    '16:9': [(r * 16) / 9, r],
    '9:16': [r, (r * 16) / 9],
    '1:1': [r, r],
    '4:5': [r, (r * 5) / 4],
  }[s.aspect]
  return { width: even(w), height: even(h) }
}
