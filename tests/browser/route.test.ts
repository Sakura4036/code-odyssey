import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { analyze } from '../../src/analysis/facts.js'
import { createReport } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'
import { offline, sample } from './support.js'

async function jump(page: Page, id: string) {
  await page.locator('#menu').click()
  await page.locator('#directory [data-target=' + id + ']').click()
  await page.waitForSelector('#stage[data-chapter=' + id + ']')
}

function route(page: Page) {
  return page.locator('#directory [data-target]').evaluateAll(items =>
    items.map(item => item.getAttribute('data-target')).filter(id => ['repos', 'lines', 'collaboration', 'stories'].includes(id!)))
}

test('two platforms, selected project, line totals, PR statuses and story rotation stay consistent', async t => {
  const report = sample('full')
  report.reserve = report.reserve.slice(0, 1)
  const { page, errors, requests } = await offline(t, report)
  assert.deepEqual(await route(page), ['repos', 'lines', 'collaboration', 'stories'])
  await jump(page, 'repos')
  const stage = page.locator('#stage')
  assert.match(await stage.innerText(), /贡献度（次）\s+GitHub\s+533\s+\/\s+Gitee\s+533/)
  await page.getByRole('button', { name: '提交', exact: true }).click()
  assert.match(await stage.innerText(), /GitHub\s+512\s+\/\s+Gitee\s+512/)
  const last = page.locator('.rail-list button').last()
  await last.click()
  assert.equal(await last.getAttribute('aria-pressed'), 'true')
  const name = await last.locator('span').innerText()
  const row = report.facts.repositories.find(r => r.name.endsWith('/' + name))!
  const detail = await page.locator('.rail-details').innerText()
  assert.ok(detail.includes(row.name) && detail.includes('活跃 ' + row.activeDays + ' 天'))
  assert.equal(await page.locator('.route-scroll').isVisible(), true)
  const next = stage.locator('.primary')
  await next.click()
  const lines = await stage.innerText()
  assert.match(lines, /净增 39,894 行/)
  assert.match(lines, /\+80,900/)
  assert.match(lines, /−41,006/)
  assert.doesNotMatch(lines, /%|占比/)
  assert.deepEqual(await page.locator('.rail-labels span').allTextContents(), report.facts.languages)
  await next.click()
  const collab = await stage.innerText()
  assert.match(collab, /发起 42 个 PR/)
  assert.match(collab, /本人 PR 已合并 32/)
  assert.match(collab, /0 个\s*执行合并 PR/)
  assert.match(collab, /已关闭 6/)
  assert.match(collab, /进行中 4/)
  await next.click()
  const quote = report.stories.flatMap(story => story.quotes)[0]
  const link = stage.locator('a').first()
  assert.equal(await link.textContent(), quote.title)
  assert.equal(await link.getAttribute('href'), quote.url)
  assert.equal(await link.getAttribute('target'), '_blank')
  assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
  for (const item of await page.locator('.forest-anecdote').allTextContents()) {
    assert.ok((item.match(/\d{4}-\d{2}-\d{2}/g) ?? []).length <= 1)
  }
  await stage.getByText('换一批').click()
  assert.ok((await stage.innerText()).includes(report.reserve[0].text))
  assert.equal(await page.locator('.forest-anecdote').count(), report.stories.length)
  await jump(page, 'lines')
  assert.equal(await stage.innerText(), lines)
  assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
})

test('only inline reviews count towards participation without inventing formal reviews', async t => {
  const { page } = await offline(t, 'collab')
  assert.deepEqual(await route(page), ['repos', 'collaboration', 'stories'])
  await page.locator('#launch').click()
  const stage = page.locator('#stage')
  assert.match(await stage.innerText(), /参与审查的 PR 数/)
  await stage.locator('.primary').click()
  assert.match(await stage.innerText(), /参与审查 12 个 PR/)
  assert.match(await stage.innerText(), /12 条\s*行内评论/)
  assert.doesNotMatch(await stage.innerText(), /正式审查|已合并/)
  await stage.locator('.primary').click()
  assert.equal(await page.locator('.forest-heading button').count(), 0)
})

test('unknown language and line totals do not create an empty stop', async t => {
  const { sources, session } = profile('sparse')
  sources[0].repo.language = undefined
  const { page } = await offline(t, createReport(analyze(sources, session), session))
  assert.deepEqual(await route(page), ['repos'])
})

for (const known of [0, 1, 2]) {
  test('精简模式的代码与语言、仓库变更量使用相同覆盖率 ' + known + '/2', async t => {
    const { sources: [, gitee], session } = profile('full')
    gitee.commits = gitee.commits!.slice(0, 2)
    gitee.commits.forEach((c, i) => { c.stats = i < known ? { additions: 500002, deletions: 500008 } : undefined })
    const fast = { ...session, fast: true }
    const { page, errors, requests } = await offline(t, createReport(analyze([gitee], fast), fast), {
      viewport: { width: 360, height: 640 }, isMobile: true,
    })
    const stage = page.locator('#stage')
    await jump(page, 'lines')
    const text = await stage.innerText()
    const rate = `行数覆盖率 ${known * 50}%（${known}/2）`
    assert.ok(text.includes(rate), text)
    if (known) {
      assert.match(text, /仅统计已核实/)
      assert.ok(text.includes(`净减 ${known * 6} 行`))
    } else {
      assert.match(text, /暂无已核实的增删行数/)
      assert.doesNotMatch(text, /净增|净减|\+0|−0/)
    }
    await jump(page, 'repos')
    const sort = page.getByRole('button', { name: '已核实变更量', exact: true })
    if (known) {
      await sort.click()
      assert.ok((await stage.locator('.rail-details').innerText()).includes(rate))
      const count = stage.locator('.rail-list button b')
      assert.equal(await count.innerText(), (known * 1000010).toLocaleString('en-US'))
      assert.equal(await count.evaluate(el => el.getClientRects().length === 1 &&
        el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))), true)
      assert.ok((await stage.locator('.rail-platforms').innerText()).includes(rate))
    } else assert.equal(await sort.count(), 0)
    assert.ok(await stage.evaluate(node => node.scrollWidth === node.clientWidth))
    assert.deepEqual([errors, requests], [[], []])
  })
}

test('conflicting main languages do not affect negative net lines', async t => {
  const { sources, session } = profile('sparse')
  sources[0].commits![0].stats = { additions: 2, deletions: 8 }
  const copy = structuredClone(sources[0])
  copy.repo.id = '999'
  copy.repo.language = 'Python'
  const { page } = await offline(t, createReport(analyze([...sources, copy], session, [['github:801', 'github:999']]), session))
  await jump(page, 'lines')
  const text = await page.locator('#stage').innerText()
  assert.match(text, /净减 6 行/)
  assert.doesNotMatch(text, /TypeScript|Python|主语言|%/)
})

test('narrow report renders long names and untrusted titles as text', async t => {
  const report = sample('full')
  const attack = '</script><img src=x onerror="alert(1)">' + 'Z'.repeat(400)
  report.facts.repositories[0].name = attack
  report.stories[0].quotes = [{ title: attack, url: 'javascript:alert(1)' }]
  const { page, errors, requests } = await offline(t, report, { viewport: { width: 360, height: 680 }, hasTouch: true })
  for (const id of ['repos', 'stories']) {
    await jump(page, id)
    const stage = page.locator('#stage')
    assert.ok((await stage.innerText()).includes(attack))
    assert.equal(await stage.locator('img, a[href^="javascript:"]').count(), 0)
    assert.ok(await stage.evaluate(node => node.scrollWidth === node.clientWidth))
    assert.equal(await page.locator('.route-scroll').isVisible(), true)
  }
  assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
})

test('仓库按贡献度降序，可切换提交、活跃和变更量，未知排最后，选中项保持', async t => {
  const report = sample('collab')
  const values = [
    { contributions: 5, commits: 3, activeDays: 4, changes: 8 },
    { contributions: 6, commits: 0, activeDays: 2, changes: undefined },
    { contributions: 4, commits: 4, activeDays: 3, changes: 0 },
  ]
  Object.assign(report.facts, { contributions: 15, commits: 7, changes: 8 })
  report.facts.repositories.forEach((row, i) => Object.assign(row, values[i]))
  const { page, errors } = await offline(t, report, { viewport: { width: 360, height: 640 }, isMobile: true })
  await jump(page, 'repos')
  const list = page.locator('.rail-list button')
  assert.deepEqual(await list.locator('b').allTextContents(), ['6', '5', '4'])
  const first = await list.first().getAttribute('title')
  for (const [label, expected] of [['提交', ['4', '3', '0']], ['活跃天数', ['4', '3', '2']],
    ['变更量', ['8', '0', '—']], ['贡献度', ['6', '5', '4']]] as const) {
    await page.getByRole('button', { name: label, exact: true }).click()
    assert.deepEqual(await list.locator('b').allTextContents(), expected)
    assert.equal(await page.locator('.rail-list [aria-pressed=true]').getAttribute('title'), first)
    assert.ok(await page.locator('#stage').evaluate(node => node.scrollWidth === node.clientWidth))
  }
  assert.deepEqual(errors, [])
})

for (const kind of ['issues', 'merges'] as const) {
  test(kind + ' 是唯一贡献，在手机上显示贡献日历和协作，跳过时钟与代码量', async t => {
    const { session, sources: [source] } = profile('sparse')
    source.commits = []
    source[kind] = [{ platform: source.repo.platform, repoId: source.repo.id, userId: '701', number: 1,
      at: '2026-10-01T10:00:00+08:00' }]
    const { page, errors } = await offline(t, createReport(analyze([source], session), session), {
      viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true,
    })
    const stage = page.locator('#stage')
    assert.equal(await page.locator('[data-target=clock], [data-target=lines]').count(), 0)
    await page.locator('#launch').tap()
    assert.equal(await stage.getAttribute('data-chapter'), 'calendar')
    assert.match(await stage.locator('output').innerText(), /10 月 1 日\s+1 次贡献/)
    await stage.getByText('换乘列车').tap()
    assert.equal(await stage.getAttribute('data-chapter'), 'repos')
    await stage.locator('.primary').tap()
    assert.equal(await stage.getAttribute('data-chapter'), 'collaboration')
    assert.match(await stage.locator('h2').innerText(), kind === 'issues' ? /创建 1 个任务/ : /执行合并 1 个 PR/)
    assert.doesNotMatch(await stage.innerText(), /提交高峰|本人 PR 已合并|undefined/)
    assert.deepEqual(errors, [])
  })
}

test('Gitee 单平台按本地任务和 PR 重新排行，缺执行合并不补零', async t => {
  const { session, sources } = profile('full')
  session.platforms = ['gitee']
  session.accounts = session.accounts.filter(account => account.platform === 'gitee')
  const [source] = sources.filter(row => row.repo.platform === 'gitee')
  source.issues = [{ platform: 'gitee', repoId: source.repo.id, number: 'IABC', userId: '702', at: '2026-10-02T10:00:00+08:00' }]
  source.merges = undefined
  const { page, errors } = await offline(t, createReport(analyze([source], session), session))
  await jump(page, 'repos')
  const stage = page.locator('#stage')
  assert.match(await stage.innerText(), /贡献度（次）\s+Gitee\s+109/)
  assert.doesNotMatch(await stage.innerText(), /GitHub|sky-pier/)
  await jump(page, 'collaboration')
  assert.match(await stage.innerText(), /1 个\s*创建任务/)
  assert.doesNotMatch(await stage.innerText(), /执行合并|undefined/)
  assert.deepEqual(errors, [])
})
