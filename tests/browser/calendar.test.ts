import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import { createReport } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'
import { offline } from './support.js'

function leap(complete: boolean) {
  const { session, sources } = profile('sparse')
  session.year = 2024
  session.cutoff = complete ? '2024-12-31T23:59:59+08:00' : '2024-03-02T12:00:00+08:00'
  const template = sources[0].commits![0]
  sources[0].commits = ['01-01', '02-28', '02-29', '03-01', '12-31'].flatMap((date, i) =>
    Array.from({ length: i + 1 }, (_, j) => ({
      ...template, sha: String(10 * i + j).padStart(40, '0'), authoredAt: `2024-${date}T02:0${j}:00+08:00`,
    })))
  return createReport(analyze(sources, session), session)
}

test('leap-year calendar reads all 366 days, descending to the last cell and moving across weeks', async t => {
  const { page, errors, requests } = await offline(t, leap(true))
  await page.locator('#launch').click()
  const days = page.locator('.calendar button')
  assert.equal(await days.count(), 366)
  assert.equal(await days.first().getAttribute('data-date'), '2024-01-01')
  assert.equal(await days.last().getAttribute('data-date'), '2024-12-31')
  assert.equal(await page.locator('.calendar > i').count(), 5)
  const colors = await Promise.all(['01-02', '01-01', '02-28', '02-29', '03-01', '12-31'].map(date =>
    page.locator(`[data-date="2024-${date}"]`).evaluate(node => getComputedStyle(node).backgroundColor)))
  assert.deepEqual(colors, ['rgb(48, 39, 59)', 'rgb(108, 64, 59)', 'rgb(165, 90, 57)',
    'rgb(215, 137, 62)', 'rgb(255, 185, 81)', 'rgb(255, 236, 156)'])
  const leapDay = page.locator('[data-date="2024-02-29"]')
  await leapDay.hover()
  const tip = page.locator('#daytip')
  assert.equal(await tip.isVisible(), true)
  assert.match(await tip.innerText(), /2024 年 2 月 29 日\s+3 次贡献/)
  await leapDay.focus()
  await page.keyboard.press('ArrowRight')
  assert.match(await tip.innerText(), /2024 年 3 月 7 日\s+0 次贡献/)
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowDown')
  assert.equal(await days.last().evaluate(el => el === document.activeElement), true)
  assert.match(await tip.innerText(), /2024 年 12 月 31 日\s+5 次贡献/)
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  assert.equal(await days.first().evaluate(el => el === document.activeElement), true)
  await page.keyboard.press('Escape')
  assert.equal(await tip.isVisible(), false)
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'calendar')
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
})

test('unfinished year leaves future cells blank and touch drag changes only the selected day', async t => {
  const { page, context, errors } = await offline(t, leap(false), {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  })
  await page.locator('#launch').tap()
  const days = page.locator('.calendar button')
  assert.equal(await days.count(), 62)
  assert.equal(await days.last().getAttribute('data-date'), '2024-03-02')
  assert.equal(await page.locator('.calendar [data-date="2024-03-03"]').count(), 0)
  assert.equal(await page.locator('.calendar > i').count(), 309)
  const cdp = await context.newCDPSession(page)
  const point = async (date: string) => {
    const box = await page.locator(`[data-date="2024-${date}"]`).boundingBox()
    assert.ok(box)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point('01-01')] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [await point('02-29')] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForSelector('[data-date="2024-02-29"][aria-pressed=true]')
  assert.match(await page.locator('.port-calendar output').textContent() ?? '', /2 月 29 日\s+3 次贡献/)
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'calendar')
  assert.deepEqual(errors, [])
})

test('clock selects the actual peak, reports zero hours and emits time changes without navigating', async t => {
  const { page, errors } = await offline(t, leap(true))
  await page.evaluate(() => {
    document.addEventListener('odyssey:hour', e => { document.body.dataset.hour = String((e as CustomEvent).detail) })
  })
  await page.locator('#launch').click()
  await page.locator('.port .primary').click()
  assert.equal(await page.locator('body').getAttribute('data-hour'), '2')
  assert.match(await page.locator('.port-clock output').innerText(), /02:00 – 03:00\s+15 次/)
  const sky = () => page.locator('#world').evaluate((canvas: HTMLCanvasElement) =>
    [...canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 10, 20, 20).data])
  const night = await sky()
  await page.locator('[data-hr="8"]').click()
  assert.notDeepEqual(await sky(), night)
  assert.equal(await page.locator('body').getAttribute('data-hour'), '8')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.locator('body').getAttribute('data-hour'), '9')
  assert.match(await page.locator('.port-clock output').innerText(), /09:00 – 10:00\s+0 次/)
  await page.keyboard.press('End')
  assert.match(await page.locator('.port-clock output').innerText(), /23:00 – 24:00/)
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'clock')
  assert.deepEqual(errors, [])
})

test('collaboration alone has no calendar or clock in the route', async t => {
  const { page, errors } = await offline(t, 'collab')
  assert.equal(await page.locator('[data-target=calendar], [data-target=clock]').count(), 0)
  await page.locator('#launch').click()
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'repos')
  assert.deepEqual(errors, [])
})

test('四类贡献点亮日历，同日合并和任务计两次，只有提交计入时钟', async t => {
  const { session, sources: [source] } = profile('sparse')
  const event = { platform: source.repo.platform, repoId: source.repo.id, userId: '701', number: 1 }
  const at = (day: number) => '2026-01-0' + day + 'T13:00:00+08:00'
  const commit = source.commits![0]
  source.commits = [1, 2, 3].map(day => ({
    ...commit, sha: String(day).repeat(40), authoredAt: at(day), parentCount: day === 3 ? 2 : 1,
  }))
  source.commits.push(source.commits[2])
  source.issues = [{ ...event, at: at(3) }]
  source.pulls = [{ platform: event.platform, repoId: event.repoId, number: 1, authorId: '701', createdAt: at(4), state: 'merged' }]
  source.merges = [{ ...event, at: at(5) }]
  source.reviews = [{ ...event, number: 2, at: at(6), id: '88', kind: 'review' }]
  const { page, errors } = await offline(t, createReport(analyze([source], session), session))
  await page.locator('#launch').click()
  const stage = page.locator('#stage')
  assert.match(await stage.locator('h2').innerText(), /年度贡献度\s+6 次/)
  assert.deepEqual(await stage.locator('.port-stats b').allTextContents(), ['5 天', '5 天', '1 月'])
  assert.match(await stage.locator('output').innerText(), /1 月 3 日\s+2 次贡献/)
  await page.locator('[data-date="2026-01-06"]').hover()
  assert.match(await page.locator('#daytip').innerText(), /0 次贡献/)
  await stage.locator('.primary').click()
  assert.match(await stage.locator('output').innerText(), /13:00 – 14:00\s+3 次提交/)
  assert.deepEqual(errors, [])
})

test('缺失任务列表时无贡献日历但仍有完整的提交时钟', async t => {
  const { session, sources } = profile('sparse')
  sources[0].issues = undefined
  sources[0].merges = []
  const { page, errors } = await offline(t, createReport(analyze(sources, session), session))
  assert.equal(await page.locator('[data-target=calendar]').count(), 0)
  await page.locator('#launch').click()
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'clock')
  assert.deepEqual(errors, [])
})
