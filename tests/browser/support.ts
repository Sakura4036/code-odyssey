import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium, type BrowserContextOptions } from 'playwright'
import { analyze } from '../../src/analysis/facts.js'
import { writeReports } from '../../src/output/files.js'
import { renderHtml } from '../../src/report/bundle.js'
import { createReport, type Report } from '../../src/report/model.js'
import { profile, type Profile } from '../fixtures/profiles/index.js'

export function sample(name: Profile) {
  const { sources, session } = profile(name)
  return createReport(analyze(sources, session), session)
}

export async function offline(t: TestContext, input: Profile | Report, options: BrowserContextOptions = {}) {
  const dir = await mkdtemp(join(tmpdir(), '年报 offline '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const report = typeof input === 'string' ? sample(input) : input
  const html = await renderHtml(report)
  const paths = await writeReports(dir, report.facts.year, { html })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  t.after(() => browser.close())
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', ...options,
    offline: true, serviceWorkers: 'block',
  })
  const requests: string[] = []
  const errors: string[] = []
  context.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()) })
  page.setDefaultTimeout(5000)
  await page.addInitScript(() => { Object.defineProperty(window, 'Worker', { value: undefined }) })
  await page.goto(pathToFileURL(paths.html!).href)
  return { page, context, report, errors, requests, dir, html }
}
