// Run with node_modules/.bin/tsx --test tests/accessibility.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  contrasts, defaultAppearance, fonts, readDisplay, readingStyle, scales, type Scale,
} from '../app/reading-display'

const defaults = {
  ...defaultAppearance, colors: true, phrases: true, onlineContext: true, inlineTranslations: false, continuous: false,
}

test('a fresh reader uses DM Sans and keeps previous settings for existing readers', () => {
  assert.equal(defaults.font, 'dm')
  assert.equal(defaults.size, 21)
  assert.deepEqual(readDisplay(null), defaults)
  assert.deepEqual(readDisplay('{"serif":false,"colors":false}'), defaults)
  const legacy = { serif: true, size: 23, highlightVersion: 2, colors: false, phrases: false, onlineContext: false }
  assert.deepEqual(readDisplay(JSON.stringify(legacy)), {
    ...defaults, font: 'lora', size: 23, colors: false, phrases: false, onlineContext: false,
  })
})

test('ignore malformed entries and validate each field independently', () => {
  for (const raw of ['[]', 'null', 'true', 'broken JSON']) assert.deepEqual(readDisplay(raw), defaults)
  const invalid = {
    font: '__proto__', contrast: 'toString', size: -4, answerSize: '22', bold: 'yes',
    line: 0, letter: 12, word: -1, paragraph: null, onlineContext: false,
  }
  assert.deepEqual(readDisplay(JSON.stringify(invalid)), { ...defaults, onlineContext: false })
  assert.equal(readDisplay('{"word":0.2999999999}').word, 0.3)
})

test('each font, contrast and slider setting round-trips with privacy and highlights intact', () => {
  const saved = { ...defaults, bold: true, highlightVersion: 2, colors: false, onlineContext: false }
  for (const font of Object.keys(fonts)) {
    for (const contrast of Object.keys(contrasts)) {
      const current = readDisplay(JSON.stringify({ ...saved, font, contrast, serif: true }))
      assert.equal(current.font, font)
      assert.equal(current.contrast, contrast)
      assert.equal(current.bold, true)
      assert.equal(current.colors, false)
      assert.equal(current.onlineContext, false)
    }
  }
  for (const key of Object.keys(scales) as Scale[]) {
    const { min, max, step } = scales[key]
    for (let i = 0; i <= Math.round((max - min) / step); i++) {
      const value = Number((min + step * i).toFixed(2))
      const current = readDisplay(JSON.stringify({ ...saved, [key]: value }))
      assert.equal(current[key], value)
    }
  }
})

test('reading and translation sizes scale with browser zoom and use independent sizes', () => {
  const style = readingStyle({
    ...defaultAppearance, font: 'plex', bold: true, size: 48, answerSize: 24,
    line: 2.5, letter: 0.12, word: 0.25, paragraph: 2,
  })
  assert.deepEqual(style, {
    '--reading-font': fonts.plex.family, '--reading-weight': '700',
    '--reading-size': '3rem', '--answer-size': '1.5rem', '--reading-line': '2.5',
    '--reading-letter': '0.12em', '--reading-word': '0.25em', '--reading-paragraph': '2em',
  })
})

function luminance(hex: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  }, 0)
}
function ratio(a: string, b: string) {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

test('light and dark high contrast retain readable text over every rating and selection', () => {
  const css = readFileSync(new URL('../app/accessibility.css', import.meta.url), 'utf8')
  const palettes = [...css.matchAll(/\[data-contrast='high'\]\s*\{([^}]+)\}/g)]
  assert.equal(palettes.length, 2)
  for (const [, body] of palettes) {
    const colors = Object.fromEntries([...body.matchAll(/--reading-(\w+): (#[\da-f]{6});/g)]
      .map(([, name, value]) => [name, value]))
    for (const key of ['paper', 'choice', 'blue', 'green', 'yellow', 'pink']) {
      assert.ok(ratio(colors.ink, colors[key]) >= 7, key)
      assert.ok(ratio(colors.accent, colors[key]) >= 3, 'focus and phrase markings on ' + key)
    }
  }
})

test('inline translations are opt-in and independent of appearance and online lookup', () => {
  assert.equal(readDisplay(null).inlineTranslations, false)
  assert.equal(readDisplay('{"inlineTranslations":"true"}').inlineTranslations, false)
  const pref = readDisplay('{"inlineTranslations":true,"onlineContext":false,"size":30}')
  const reset = readDisplay(JSON.stringify({ ...pref, ...defaultAppearance }))
  assert.equal(reset.inlineTranslations, true)
  assert.equal(reset.onlineContext, false)
  assert.equal(reset.size, 21)
})
