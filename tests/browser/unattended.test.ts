import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { renderPortrait } from '../../src/output/portrait.js'
import { offline } from './support.js'

test('unattended portrait equals the actual offline browser download', async t => {
  const { page, html } = await offline(t, 'full')
  const png = await renderPortrait(html, new AbortController().signal)
  await page.locator('#menu').click()
  await page.locator('[data-target=dawn]').click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download:enabled').click()])
  const saved = await readFile(await download.path())
  assert.ok(png.equals(saved))
})
