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
  assert.match(collab, /已合并 32/)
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
