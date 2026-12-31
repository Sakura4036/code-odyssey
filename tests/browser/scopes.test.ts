import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Page } from 'playwright'
import { analyze } from '../../src/analysis/facts.js'
import { mirrorCandidates, proposedGroups } from '../../src/analysis/mirrors.js'
import type { Source } from '../../src/collect/run.js'
import { writeReports } from '../../src/output/files.js'
import { renderHtml } from '../../src/report/bundle.js'
import { createReport, type Report } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'
import { offline } from './support.js'

function twoScopes() {
  const { session } = profile('full')
  const cutoff = '2026-04-30T15:59:59Z'
  const at = '2026-03-05T05:00:00Z'
  function source(index: number, fullName: string, first: number, count: number): Source {
    const { platform, id: userId } = session.accounts[index === 0 ? 0 : 1]
    const repoId = String(900 + index)
    const event = { platform, repoId, number: 1, userId, at }
    const commits = Array.from({ length: count }, (_, i) => {
      const n = first + i
      const sha = n.toString(16).padStart(40, '0')
      const authoredAt = n < 40 ? new Date(Date.UTC(2026, 0, n, 18)).toISOString() : at
      return {
        sha, authoredAt, authorId: userId, parentCount: 1, url: 'https://' + platform + '.com/' + fullName + '/commit/' + sha,
        title: n < 40 ? '北岸保密航标' : '晴空灯塔',
        stats: { additions: n >= 40 && n < 50 ? (index ? 19 : 9) : 1, deletions: 1 },
      }
    })
    return {
      repo: { platform, id: repoId, defaultBranch: 'main', fullName, language: index ? 'Python' : 'NorthLight' },
      commits, issues: index === 2 ? [] : [event],
      pulls: index === 1 ? [] : [{ platform, repoId, number: 1, authorId: userId, state: 'merged', createdAt: at }],
      merges: index === 1 ? [] : [event], reviews: [], comments: [],
    }
  }
  const north = source(0, 'north-vault/lights', 0, 50)
  const mirror = source(1, 'south/lights', 40, 10)
  const local = source(2, 'south/harbor', 50, 12)
  local.issues!.push({ platform: 'gitee', repoId: '902', number: 'XZ1', userId: '702', at: '2026-04-30T16:00:00Z' })
  const scopes = [[north, mirror, local], [mirror, local]]
  return scopes.map(sources => {
    const accounts = session.accounts.filter(a => sources.some(s => s.repo.platform === a.platform))
    const subset = { ...session, cutoff, accounts, platforms: accounts.map(a => a.platform) }
    const { groups } = proposedGroups(mirrorCandidates(sources))
    return createReport(analyze(sources, subset, groups), subset)
  })
}

async function verifyDownload(page: Page, report: Report) {
  await page.locator('#download:enabled').waitFor()
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()])
  const png = await readFile(await download.path())
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  const result = await page.locator('#poster').evaluate(async (element, data) => {
    const poster = element as HTMLCanvasElement
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), char => char.charCodeAt(0))]))
    const copy = document.createElement('canvas')
    copy.width = bitmap.width
    copy.height = bitmap.height
    const context = copy.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    const pixels = context.getImageData(0, 0, copy.width, copy.height).data
    const preview = poster.getContext('2d')!.getImageData(0, 0, poster.width, poster.height).data
    const same = pixels.length === preview.length && pixels.every((v, i) => v === preview[i])
    return { same, width: copy.width, height: copy.height,
      ink: (window as Window & typeof globalThis & { ink: string[] }).ink }
  }, png.toString('base64'))
  assert.deepEqual([result.same, result.width, result.height], [true, 1080, 1440])
  assert.ok(result.ink.includes(report.primary.name))
  assert.ok(result.ink.includes(report.nickname))
  for (const [key, n] of [['贡献度', report.facts.contributions], ['提交', report.facts.commits],
    ['活跃天数', report.facts.activeDays], ['贡献仓库', report.facts.repositories.length]] as const) {
    assert.equal(result.ink[result.ink.indexOf(key) - 1], String(n), key)
  }
  return png
}

async function verifyPage(page: Page, report: Report) {
  const embedded = JSON.parse(await page.locator('#report-data').innerText())
  assert.deepEqual(embedded, JSON.parse(JSON.stringify(report)))
  await page.evaluate(() => {
    const ink: string[] = []
    Object.assign(window, { ink })
    const ctx = CanvasRenderingContext2D.prototype
    const original = ctx.fillText
    ctx.fillText = function (...args) {
      if (this.canvas.width === 1080 && this.canvas.height === 1440) ink.push(args[0])
      original.apply(this, args)
    }
  })
  await page.locator('#menu').click()
  await page.locator('[data-target=dawn]').click()
  await page.getByRole('button', { name: '年度汇总', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '年度汇总' })
  const values = await dialog.locator('dl dt').evaluateAll(nodes => Object.fromEntries(
    nodes.map(node => [node.textContent, node.nextElementSibling!.textContent])))
  const d = report.facts
  for (const [key, n] of Object.entries({
    贡献度: d.contributions, 提交: d.commits, 创建任务: d.issues, '发起 PR': d.pulls,
    '执行合并 PR': d.merges, 活跃天数: d.activeDays, 变更行数: d.changes,
  })) assert.equal(values[key], String(n), key)
  const ranked = await dialog.getByRole('table', { name: '贡献仓库' }).locator('tbody tr').evaluateAll(rows =>
    rows.map(row => [row.querySelector('th')!.firstChild!.textContent, row.querySelector('td')!.textContent]))
  assert.deepEqual(ranked, d.repositories.map(row => [row.name, String(row.contributions)]))
  assert.equal(await dialog.getByRole('table', { name: '平台' }).locator('tbody tr').count(), d.platforms.length)
  await page.keyboard.press('Escape')
  return verifyDownload(page, report)
}

test('A15 reanalyzes each scope at one cutoff, preserving both offline reports and their own downloaded cards', async t => {
  const [both, single] = twoScopes()
  const counts = ({ facts: d }: Report) => [d.asOf, d.contributions, d.commits, d.issues, d.pulls, d.merges, d.activeDays, d.changes]
  assert.deepEqual(counts(both), ['2026-04-30', 68, 62, 2, 2, 2, 41, 204])
  assert.deepEqual(counts(single), ['2026-04-30', 25, 22, 1, 1, 1, 1, 224])
  assert.equal(both.facts.platformOverlap, 10)
  assert.equal(single.facts.platformOverlap, undefined)
  const ranking = (r: Report) => r.facts.repositories.map(row => [row.name, row.contributions])
  assert.deepEqual(ranking(both), [['north-vault/lights / south/lights', 54], ['south/harbor', 14]])
  assert.deepEqual(ranking(single), [['south/harbor', 14], ['south/lights', 11]])
  assert.deepEqual([both.primary.id, single.primary.id], ['night-watch', 'sprinter'])
  assert.ok(both.hidden.some(title => title.id === 'secret-night-atlas'))
  assert.deepEqual(single.hidden, [])
  assert.equal(both.achievements.find(a => a.id === 'badge-13')?.unlocked, true)
  assert.equal(single.achievements.find(a => a.id === 'badge-13')?.unlocked, false)
  assert.ok([...both.stories, ...both.reserve].some(s => s.quotes.some(q => q.title === '北岸保密航标')))
  assert.equal(single.radar[5], 0)
  assert.ok(both.radar[5]! > 0)
  assert.deepEqual([both.nickname, single.nickname], ['灯塔小满', '松林信使'])
  assert.doesNotMatch(JSON.stringify(single), /github|north-vault|NorthLight|北岸保密航标|灯塔小满|night-watch|secret-night-atlas/i)
  const { page, dir, html, requests, errors } = await offline(t, both)
  const second = await writeReports(dir, single.facts.year, { html: await renderHtml(single) })
  assert.equal(second.html, join(dir, 'code-odyssey-2026-2.html'))
  assert.equal(await readFile(join(dir, 'code-odyssey-2026.html'), 'utf8'), html)
  assert.doesNotMatch(await readFile(second.html!, 'utf8'), /north-vault|NorthLight|北岸保密航标|灯塔小满/)
  const firstCard = await verifyPage(page, both)
  await page.goto(pathToFileURL(second.html!).href)
  const secondCard = await verifyPage(page, single)
  assert.ok(!firstCard.equals(secondCard))
  assert.deepEqual([requests, errors], [[], []])
})
