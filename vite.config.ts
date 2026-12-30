import { defineConfig, type Plugin } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

const env = process.env
/** The public address, needed for canonical links, the share image and the sitemap. */
const siteUrl = (
  env.VITE_SITE_URL ||
  (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
  (env.NETLIFY && env.URL) ||
  ''
).replace(/\/+$/, '')

/** Writes robots.txt and sitemap.xml with the real address in them. */
function searchFiles(): Plugin {
  return {
    name: 'search-files',
    apply: 'build',
    generateBundle() {
      if (this.environment.name !== 'client') return
      if (!siteUrl) this.warn('VITE_SITE_URL is not set, so the canonical link and sitemap are left out and share images may not show.')
      const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source })
      emit('robots.txt', `User-agent: *\nAllow: /\n${siteUrl ? `\nSitemap: ${siteUrl}/sitemap.xml\n` : ''}`)
      if (siteUrl) {
        emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>\n</urlset>\n`)
      }
    },
  }
}

export default defineConfig({
  define: { __SITE_URL__: JSON.stringify(siteUrl) },
  resolve: { tsconfigPaths: true },
  plugins: [
    // Built to plain files, so any static host can serve dist/client.
    tanstackStart({ prerender: { enabled: true, crawlLinks: false }, pages: [{ path: '/' }] }),
    viteReact(),
    searchFiles(),
  ],
})
