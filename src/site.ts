/** Set by VITE_SITE_URL, or picked up from Vercel and Netlify at build time. No trailing slash. */
export const SITE_URL: string = __SITE_URL__

export const SITE_NAME = 'Recap'
export const TITLE = '2026 Recap Video Maker: Free, No Upload | Recap'
export const DESCRIPTION =
  'Turn your 2026 photos and videos into a recap video for TikTok, Reels or Shorts. Export an MP4 right away or edit it first. Free, no account, no watermark.'

export const STEPS = [
  { title: 'Add your year', text: 'Drop in photos and videos. 10 to 15 works well, and you can drag them into order.' },
  { title: 'Export or edit', text: 'Export right away with the default motion, or open the editor to move cards, trim clips and add music.' },
  { title: 'Post it', text: 'Download an MP4 in the right shape for TikTok, Reels, Shorts or your feed.' },
]

export const FAQ = [
  {
    q: 'Is the 2026 recap maker free?',
    a: 'Yes. There is no account, no watermark and no limit on how many videos you make.',
  },
  {
    q: 'Are my photos uploaded anywhere?',
    a: 'No. The video is made in your browser, so your photos and videos stay on your device.',
  },
  {
    q: 'Can I use videos as well as photos?',
    a: 'Yes, you can mix them. Videos keep playing while they shrink onto the next picture, and you can trim them or turn their sound down.',
  },
  {
    q: 'How long will my recap be?',
    a: 'Each photo or video gets 1.4 seconds, so 12 of them make a recap of about 16 seconds. You can change the timing in the editor.',
  },
  {
    q: 'What size should I pick for TikTok or Instagram Reels?',
    a: 'Choose 9:16 when you export. It fills the phone screen on TikTok, Reels and YouTube Shorts.',
  },
  {
    q: 'Which browsers does it work in?',
    a: 'Recent versions of Chrome, Edge and Safari. iPhone HEIC photos open in Safari. In other browsers, save them as JPG first.',
  },
]
