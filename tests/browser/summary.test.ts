import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { analyze } from '../../src/analysis/facts.js'
import { createReport } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'
import { offline, sample } from './support.js'

async function show(page: Page) {
  await page.locator('#menu').click()
  await page.locator('[data-target=dawn]').click()
  await page.getByRole('button', { name: '年度汇总', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '年度汇总' })
  await dialog.waitFor()
  return dialog
}

test('精简年报按去重后的非合并提交显示全局、平台和仓库的行数覆盖率', async t => {
  const { session, sources: [github, gitee] } = profile('full')
  const [a, b, m] = github.commits!
  github.commits = [{ ...a, stats: { additions: 2, deletions: 8 } }, { ...m, parentCount: 2 }]
  gitee.commits = [a, b].map(c => ({ ...c, authorId: '702', stats: undefined }))
  const fast = { ...session, fast: true }
  const report = createReport(analyze([github, gitee], fast), fast)
  const { page, errors, requests } = await offline(t, report, { viewport: { width: 360, height: 640 }, isMobile: true })
  const dialog = await show(page)
  const code = dialog.locator('section', { hasText: '代码变更' })
  assert.match(await code.innerText(), /行数覆盖率 50%（1\/2）/)
  assert.match(await code.innerText(), /仅统计已核实/)
  assert.equal(await code.locator('dt', { hasText: '净增行数' }).evaluate(node => node.nextElementSibling!.textContent), '-6')
  assert.match(await dialog.innerText(), /Gitee 动态.*独立审查.*常规模式/)
  for (const name of ['平台', '贡献仓库']) {
    const table = dialog.getByRole('table', { name })
    assert.match(await table.innerText(), /100%（1\/1）/)
    assert.match(await table.innerText(), /0%（0\/2）/)
  }
  assert.equal(await dialog.locator('.summary-content').evaluate(node => node.scrollWidth <= node.clientWidth), true)
  assert.deepEqual([errors, requests], [[], []])
})

test('精简年报缺少其余仓库提交列表时仍解释已采集提交的零覆盖率', async t => {
  const { session, sources: [github, gitee] } = profile('full')
  github.commits = undefined
  gitee.commits = [{ ...gitee.commits![0], stats: undefined }]
  const fast = { ...session, fast: true }
  const { page } = await offline(t, createReport(analyze([github, gitee], fast), fast))
  const dialog = await show(page)
  const code = dialog.locator('section', { hasText: '代码变更' })
  assert.equal(await code.count(), 1)
  assert.match(await code.innerText(), /行数覆盖率 0%（0\/1）.*暂无已核实/)
  assert.doesNotMatch(await code.innerText(), /新增行数|净增行数|删除行数/)
  assert.equal(await dialog.getByRole('button', { name: '变更行数' }).count(), 0)
})

test('§3.3 deduplicated annual metrics, platform overlap and replay are consistent', async t => {
  const { session, sources } = profile('full')
  const [github, gitee] = sources
  const [a, b] = github.commits!
  a.authoredAt = '2025-12-31T16:00:00Z'
  b.authoredAt = '2026-01-02T02:00:00Z'
  a.stats = { additions: 10, deletions: 3 }
  b.stats = { additions: 2, deletions: 8 }
  const merge = { ...github.commits![2], parentCount: 2, authoredAt: '2026-01-03T02:00:00Z' }
  github.commits = [a, b, merge, merge]
  const event = { platform: github.repo.platform, repoId: github.repo.id, userId: '701', number: 1 }
  github.issues = [{ ...event, at: '2026-01-03T02:00:00Z' }]
  github.pulls = [{ ...github.pulls![0], state: 'merged', createdAt: '2026-01-04T02:00:00Z' }]
  github.merges = [{ ...event, at: '2026-01-05T02:00:00Z' }]
  github.reviews = [{ ...event, kind: 'review', id: '1', number: 2, at: '2026-01-06T02:00:00Z' }]
  github.comments = []
  gitee.pulls = []
  gitee.issues = []
  gitee.merges = []
  gitee.comments = []
  gitee.reviews = []
  gitee.commits = [{ ...a, authorId: '702' }]
  const report = createReport(analyze([github, gitee], session, [['github:801', 'gitee:802']]), session)
  const { page, errors, requests } = await offline(t, report)
  assert.equal(await page.locator('.summary-trigger').count(), 0)
  const dialog = await show(page)
  const metrics = await dialog.locator('dl dt').evaluateAll(nodes => Object.fromEntries(
    nodes.map(n => [n.textContent, n.nextElementSibling!.textContent])))
  for (const [key, value] of Object.entries({
    贡献度: '6', 提交: '3', 创建任务: '1', '发起 PR': '1', '执行合并 PR': '1', 合并提交: '1',
    贡献仓库: '1', 活跃天数: '5', 最长连续天数: '5', 变更行数: '23', 净增行数: '1',
  })) assert.equal(metrics[key], value, key)
  assert.equal(await dialog.locator('.summary-months li').first().getAttribute('aria-label'), '1月 6 次贡献')
  assert.deepEqual(await dialog.locator('.summary-months li span').allTextContents(), report.facts.months.map(String))
  assert.equal(await dialog.getByRole('table', { name: '贡献仓库' }).locator('tbody tr').count(), 1)
  assert.deepEqual(await dialog.getByRole('table', { name: '平台' }).locator('tbody td:first-of-type').allTextContents(), ['6', '1'])
  const original = await dialog.innerText()
  assert.match(original, /分项可能重叠/)
  assert.match(original, /任一远端分支/)
  assert.match(original, /两端共有 1 次相同提交，去重后共 3 次/)
  assert.match(original, /贡献度 = 提交数 \+ 创建任务数 \+ 发起 PR 数 \+ 执行合并 PR 数/)
  assert.match(original, /创建任务/)
  assert.match(original, /执行合并/)
  assert.doesNotMatch(original, /%|提交时钟|贡献日历/)
  await page.keyboard.press('Escape')
  await page.getByText('再走一次', { exact: true }).click()
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'cover')
  assert.equal(await (await show(page)).innerText(), original)
  assert.deepEqual([errors, requests], [[], []])
})

test('all four repository sort keys work and scrolling stays inside the dialog', async t => {
  const { page, report, errors, requests } = await offline(t, 'full')
  const dialog = await show(page)
  const table = dialog.getByRole('table', { name: '贡献仓库' })
  assert.match(await table.locator('[aria-sort]').innerText(), /贡献度/)
  assert.equal(await table.locator('[aria-sort]').getAttribute('aria-sort'), 'descending')
  for (const [key, label] of [['activeDays', '活跃天数'], ['changes', '变更行数'], ['commits', '提交'], ['contributions', '贡献度']] as const) {
    const control = table.getByRole('button', { name: label })
    const expected = [...report.facts.repositories].sort((a, b) => b[key]! - a[key]!)
    await control.click()
    assert.deepEqual(await table.locator('tbody th').evaluateAll(nodes => nodes.map(n => n.firstChild!.textContent)),
      expected.map(r => r.name))
    await control.click()
    assert.equal(await table.locator('[aria-sort]').getAttribute('aria-sort'), 'ascending')
  }
  const scroller = dialog.locator('.summary-scroll').first()
  await scroller.hover()
  await page.mouse.wheel(0, 400)
  await page.waitForFunction(() => document.querySelector('.summary-scroll')!.scrollTop > 0)
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'dawn')
  await dialog.getByRole('button', { name: '关闭年度汇总' }).click()
  assert.equal(await dialog.isVisible(), false)
  assert.deepEqual([errors, requests], [[], []])
})

test('mobile collaboration omits unknown reviews and lines, shows verified zeros, and pins names', async t => {
  const report = sample('collab')
  report.facts.repositories[0].name = '字'.repeat(64) + '/<script>'
  const { page, errors, requests } = await offline(t, report, { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true })
  const dialog = await show(page)
  assert.ok(await dialog.locator('h2').evaluate(title => title.getBoundingClientRect().width > 100))
  assert.equal(await dialog.locator('.summary-months, .summary-tags').count(), 0)
  assert.doesNotMatch(await dialog.innerText(), /正式审查|新增行数|净增行数/)
  assert.equal(await dialog.getByText('贡献度', { exact: true }).locator('..').first().locator('dd').innerText(), '0')
  assert.equal(await dialog.locator('dt', { hasText: '发起 PR' }).evaluate(node => node.nextElementSibling!.textContent), '0')
  assert.equal(await dialog.locator('dt', { hasText: '参与审查的 PR' }).evaluate(node => node.nextElementSibling!.textContent), '12')
  assert.equal(await dialog.locator('.summary-content').evaluate(node => node.scrollWidth <= node.clientWidth), true)
  const scroller = dialog.locator('.summary-scroll').first()
  const delta = await scroller.evaluate(node => {
    const first = node.querySelector('tbody th')!
    const left = first.getBoundingClientRect().left
    node.scrollLeft = 400
    return [node.scrollLeft, first.getBoundingClientRect().left - left]
  })
  assert.ok(delta[0] > 0)
  assert.equal(delta[1], 0)
  assert.deepEqual([errors, requests], [[], []])
})

test('partial detail keeps a genuine zero and sorts missing values last at mobile width', async t => {
  const report = sample('sparse')
  const facts = report.facts
  for (const row of [facts, ...facts.repositories, ...facts.platforms]) {
    Object.assign(row, { additions: 0, deletions: 0, changes: 0, net: 0 })
  }
  facts.repositories.unshift({ ...facts.repositories[0], name: 'missing/details', changes: undefined,
    additions: undefined, deletions: undefined, net: undefined })
  const { page, requests, errors } = await offline(t, report, { viewport: { width: 360, height: 780 }, isMobile: true })
  const dialog = await show(page)
  assert.equal(await dialog.locator('dt', { hasText: '净增行数' }).evaluate(node => node.nextElementSibling!.textContent), '0')
  assert.equal(await dialog.locator('.summary-months').evaluate(node => node.scrollWidth <= node.clientWidth), true)
  const table = dialog.getByRole('table', { name: '贡献仓库' })
  for (let i = 0; i < 2; i++) {
    await table.getByRole('button', { name: '变更行数' }).click()
    const column = await table.locator('[aria-sort]').evaluate(node => (node as HTMLTableCellElement).cellIndex)
    assert.deepEqual(await table.locator('tbody tr td:nth-child(' + (column + 1) + ')').allTextContents(), ['0', '—'])
  }
  assert.deepEqual([errors, requests], [[], []])
})
