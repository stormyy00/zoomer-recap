import { createFileRoute } from '@tanstack/react-router'
import { Editor } from '../editor/Editor'
import { DESCRIPTION, FAQ, SITE_NAME, SITE_URL, TITLE } from '../site'

const image = `${SITE_URL}/og.png`
const imageAlt = 'Recap: make your 2026 recap video'

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: SITE_NAME,
      description: DESCRIPTION,
      ...(SITE_URL && { url: `${SITE_URL}/`, image }),
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any',
      browserRequirements: 'A recent version of Chrome, Edge or Safari',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQ.map(({ q, a }) => ({
        '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    },
  ],
}

export const Route = createFileRoute('/')({
  component: Editor,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: 'description', content: DESCRIPTION },
      { name: 'robots', content: 'index, follow, max-image-preview:large' },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: SITE_NAME },
      { property: 'og:title', content: 'Make your 2026 recap video' },
      { property: 'og:description', content: DESCRIPTION },
      { property: 'og:image', content: image },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: imageAlt },
      ...(SITE_URL ? [{ property: 'og:url', content: `${SITE_URL}/` }] : []),
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'Make your 2026 recap video' },
      { name: 'twitter:description', content: DESCRIPTION },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: imageAlt },
    ],
    links: SITE_URL ? [{ rel: 'canonical', href: `${SITE_URL}/` }] : [],
    scripts: [{ type: 'application/ld+json', children: JSON.stringify(structuredData) }],
  }),
})
