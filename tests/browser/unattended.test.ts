import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { generateReports } from '../../src/cli/run.js'
import { profile } from '../fixtures/profiles/index.js'

test('--png publishes both images matching offline downloads for each scope', async t => {
  const output = await mkdtemp(join(tmpdir(), 'odyssey unattended '))
  t.after(() => rm(output, { recursive: true, force: true }))
  const { session, sources } = profile('full')
  const lines: string[] = []
  await generateReports({ ...session, output, auto: true, alsoGitee: true, png: true }, sources, {
    signal: new AbortController().signal, ask: async () => assert.fail('unexpected prompt'), write: line => lines.push(line),
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  for (const scope of ['GitHub + Gitee', 'Gitee']) {
    const base = join(output, scope, 'code-odyssey-2026')
    await page.goto(pathToFileURL(base + '.html').href)
    await page.locator('#menu').click()
    await page.locator('[data-target=dawn]').click()
    for (const [suffix, selector] of [['card', '#download'], ['long', '#download-long']]) {
      const path = base + '-' + suffix + '.png'
      assert.ok(lines.some(line => line.includes(path)), path)
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()])
      const png = await readFile(path)
      assert.ok(png.equals(await readFile(await download.path())), path)
    }
  }
})

test('--png reports a rendering error without publishing a partial report', async t => {
  const output = await mkdtemp(join(tmpdir(), 'odyssey unattended '))
  t.after(() => rm(output, { recursive: true, force: true }))
  const { session, sources } = profile('guard')
  session.accounts[0].login = '星空🫠'
  await assert.rejects(generateReports({ ...session, output, auto: true, png: true }, sources, {
    signal: new AbortController().signal, ask: async () => assert.fail('unexpected prompt'), write: () => {},
  }), { code: 'output', message: /角色卡绘制失败/ })
  assert.deepEqual(await readdir(output), [])
})
