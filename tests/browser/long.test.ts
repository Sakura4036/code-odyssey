import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { offline, sample } from './support.js'

async function enter(page: Page) {
  await page.locator('#menu').click()
  await page.locator('[data-target=dawn]').click()
  await page.locator('#download:enabled').waitFor()
  await page.evaluate(() => {
    const lines: string[] = []
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (s, x, y, w) {
      if (this.canvas.width === 1080 && this.canvas.height > 1440) lines.push(s)
      fill.call(this, s, x, y, w)
    }
    Object.assign(window, { lines })
  })
}

async function preview(page: Page) {
  await page.getByRole('button', { name: '预览长图' }).click()
  return page.locator('dialog[open] #long-poster').evaluate((el: HTMLCanvasElement) => ({
    width: el.width, height: el.height, lines: (window as Window & { lines?: string[] }).lines!,
    png: el.toDataURL().split(',')[1],
  }))
}

test('年度长图预览与下载一致，画幅只影响独立角色卡', async t => {
  const { page, report, errors, requests } = await offline(t, 'ranger', { viewport: { width: 390, height: 844 } })
  await enter(page)
  await page.locator('#nickname').fill('月台')
  await page.locator('[data-theme=dawn]').click()
  await page.locator('#download:enabled').waitFor()
  const portrait = await page.locator('#poster').evaluate((el: HTMLCanvasElement) => el.toDataURL())
  await page.locator('[data-format=wide]').click()
  const { width, height, lines, png } = await preview(page)
  assert.equal(width, 1080)
  assert.ok(height >= 4800 && height <= 5600, String(height))
  const top = await page.locator('#long-poster').evaluate((el: HTMLCanvasElement) => {
    const copy = document.createElement('canvas')
    copy.width = 1080
    copy.height = 1440
    copy.getContext('2d')!.drawImage(el, 0, 0)
    return copy.toDataURL()
  })
  assert.ok(top === portrait)
  for (const title of ['贡献日历', '提交时钟', '仓库足迹', '协作记录']) assert.ok(lines.includes(title), title)
  const text = lines.join('')
  for (const [i, repo] of report.facts.repositories.entries()) assert.equal(text.includes(repo.name), i < 5, repo.name)
  assert.doesNotMatch(text, /年度趣事|undefined|null|https?:/)
  for (const story of report.stories) assert.ok(!text.includes(story.text))
  await page.keyboard.press('Escape')
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#download-long').click()])
  assert.ok((await readFile(await file.path())).equals(Buffer.from(png, 'base64')))
  assert.ok(await page.getByRole('button', { name: '下载角色卡', exact: true }).isVisible())
  await page.getByRole('button', { name: '查看年度人格' }).click()
  await page.locator('#stage[data-chapter=summit]').waitFor()
  assert.deepEqual([...errors, ...requests], [])
})

test('仅审查时按参与的 PR 排序，省去没有依据的章节', async t => {
  const report = sample('collab')
  const repos = report.facts.repositories
  repos[0].reviewedPulls = 1
  repos[2].reviewedPulls = 7
  const { page } = await offline(t, report)
  await enter(page)
  const { lines, height } = await preview(page)
  assert.ok(height > 1440 && height < 3600)
  assert.ok(lines.includes('协作记录'))
  assert.deepEqual(lines.filter(s => s.startsWith('odyssey-fiction/')), [repos[2].name, repos[1].name, repos[0].name])
  assert.doesNotMatch(lines.join(''), /贡献日历|提交时钟|代码变更|正式审查|undefined/)
})

test('增删量不全时只展示核实值，长仓库组名完整换行', async t => {
  const report = sample('guard')
  const facts = report.facts
  facts.monthlyLines = undefined
  facts.lineCoverage = { known: 1, eligible: 2 }
  facts.net = -100
  facts.additions = 0
  facts.deletions = 100
  const name = 'odyssey-fiction/really-long-project-name / odyssey-fiction/another-mirror-of-the-project'
  facts.repositories[0].name = name
  const { page } = await offline(t, report)
  await enter(page)
  const { lines } = await preview(page)
  const text = lines.join('')
  assert.match(text, /已核实代码变更/)
  assert.match(text, /净减 100 行/)
  assert.match(text, /行数覆盖率 50%/)
  assert.doesNotMatch(text, /每月代码变更/)
  assert.ok(text.includes(name))
})
