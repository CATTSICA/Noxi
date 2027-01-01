import type { CSSProperties } from 'react'

export const fonts = {
  dm: { label: 'DM Sans', family: 'var(--sans)' },
  lora: { label: 'Lora', family: 'var(--serif)' },
  plex: { label: 'IBM Plex Sans', family: '"IBM Plex Sans", var(--sans)' },
  nunito: { label: 'Nunito', family: '"Nunito", var(--sans)' },
  system: { label: 'System sans', family: 'system-ui, sans-serif' },
  classic: { label: 'Classic serif', family: 'Georgia, "Times New Roman", serif' },
  mono: { label: 'Monospace', family: 'ui-monospace, Consolas, monospace' },
}
export const contrasts = { standard: 'Standard', soft: 'Soft', high: 'High' }
export const scales = {
  size: { label: 'Reading text', min: 14, max: 48, step: 1, unit: 'px' },
  answerSize: { label: 'Translation card', min: 14, max: 36, step: 1, unit: 'px' },
  line: { label: 'Line spacing', min: 1.5, max: 3, step: 0.02, unit: '×' },
  paragraph: { label: 'Paragraph spacing', min: 0.25, max: 3, step: 0.25, unit: 'em' },
  letter: { label: 'Letter spacing', min: 0, max: 0.2, step: 0.01, unit: 'em' },
  word: { label: 'Word spacing', min: 0, max: 0.6, step: 0.05, unit: 'em' },
}
export type Scale = keyof typeof scales
export type Appearance = Record<Scale, number> & {
  font: keyof typeof fonts
  bold: boolean
  contrast: keyof typeof contrasts
}
export type ReadingDisplay = Appearance & {
  colors: boolean
  phrases: boolean
  onlineContext: boolean
  continuous: boolean
  inlineTranslations: boolean
}
export const defaultAppearance: Appearance = {
  font: 'dm',
  bold: false,
  size: 21,
  answerSize: 18,
  line: 2.02,
  paragraph: 1,
  letter: 0,
  word: 0,
  contrast: 'standard',
}

export function readDisplay(raw: string | null): ReadingDisplay {
  let pref: Record<string, unknown> = {}
  try {
    const saved = JSON.parse(raw || '{}')
    if (saved && typeof saved === 'object') pref = saved
  } catch {
    // A broken storage entry should never prevent opening a book.
  }
  const appearance = { ...defaultAppearance }
  if (typeof pref.font === 'string' && Object.hasOwn(fonts, pref.font))
    appearance.font = pref.font as Appearance['font']
  else if (pref.serif === true) appearance.font = 'lora'
  if (typeof pref.contrast === 'string' && Object.hasOwn(contrasts, pref.contrast))
    appearance.contrast = pref.contrast as Appearance['contrast']
  appearance.bold = pref.bold === true
  for (const key of Object.keys(scales) as Scale[]) {
    const value = pref[key]
    const { min, max, step } = scales[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) continue
    appearance[key] = Number((min + Math.round((value - min) / step) * step).toFixed(2))
  }
  return {
    ...appearance,
    colors: pref.highlightVersion !== 2 || pref.colors !== false,
    phrases: pref.phrases !== false,
    onlineContext: pref.onlineContext !== false,
    continuous: pref.continuous === true,
    inlineTranslations: pref.inlineTranslations === true,
  }
}

// Use rem for sizes so browser font preferences still apply, and em for spacing
// so it grows with the text. Share the same variables with the live preview.
export function readingStyle(display: Appearance): CSSProperties & Record<`--${string}`, string> {
  return {
    '--reading-font': fonts[display.font].family,
    '--reading-weight': display.bold ? '700' : '400',
    '--reading-size': display.size / 16 + 'rem',
    '--answer-size': display.answerSize / 16 + 'rem',
    '--reading-line': String(display.line),
    '--reading-paragraph': display.paragraph + 'em',
    '--reading-letter': display.letter + 'em',
    '--reading-word': display.word + 'em',
  }
}
