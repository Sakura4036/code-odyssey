import assert from 'node:assert/strict'
import { test } from 'node:test'
import { content } from '../../src/content/index.js'
import { offline } from './support.js'

test('offline font includes the license and covers the configured Chinese copy', async t => {
  const { page, html, errors, requests } = await offline(t, 'full')
  assert.ok(html.includes('SIL OPEN FONT LICENSE'))
  assert.ok(html.includes('data:font/woff2;base64,'))
  const text = [...new Set(JSON.stringify(content).match(/[\p{Script=Han}，。、：！“”]/gu))].join('')
  const loaded = await page.evaluate(async text => {
    const font = '400 24px "Fusion Pixel 12px Proportional SC"'
    const faces = await document.fonts.load(font, text)
    await document.fonts.ready
    const ranges = faces.flatMap(face => face.unicodeRange.split(',').map(range => {
      const [from, to = from] = range.trim().slice(2).split('-')
      return [parseInt(from, 16), parseInt(to, 16)]
    }))
    return {
      ready: faces.length > 0 && faces.every(face => face.status === 'loaded') && document.fonts.check(font, text),
      missing: [...text].filter(ch => !ranges.some(([a, b]) => ch.codePointAt(0)! >= a && ch.codePointAt(0)! <= b)),
    }
  }, text)
  assert.deepEqual(loaded, { ready: true, missing: [] })
  assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
})
