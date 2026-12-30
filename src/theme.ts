import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

const face = '"Schibsted Grotesk Variable", "Helvetica Neue", Arial, sans-serif'

/** Blue on white, on top of Astryx's neutral theme. */
export const recapTheme = defineTheme({
  name: 'recap',
  extends: neutralTheme,
  tokens: {
    '--color-accent': '#0b46f5',
    '--color-accent-muted': '#e3eaff',
    '--color-on-accent': '#ffffff',
    '--color-text-accent': '#0b46f5',
    '--color-icon-accent': '#0b46f5',
    '--color-text-primary': '#0a1a4a',
    '--color-text-secondary': '#4d5a85',
    '--font-family-body': face,
    '--font-family-heading': face,
  },
})
