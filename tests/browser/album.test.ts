import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { offline, sample } from './support.js'

async function summit(page: Page) {
  await page.locator('#menu').click()
  await page.locator('#directory [data-target=summit]').click()
}

test('代表勋章直达对应大图，筛选、返回和开箱共用解锁总数', async t => {
  const { page, report, errors, requests } = await offline(t, 'full')
  await summit(page)
  const album = page.locator('#album')
  const medals = page.locator('#medals .summit-medal')
  const items = report.achievements
  const earned = items.filter(a => a.unlocked)
  const total = earned.length + ' / ' + items.length
  assert.deepEqual(await medals.locator('b').allTextContents(), report.representative.slice(0, 3).map(a => a.name))
  await medals.nth(1).click()
  assert.equal(await album.locator('h3').textContent(), report.representative[1].name)
  assert.equal(await album.locator('.album-copy strong').textContent(), report.representative[1].quip)
  assert.equal(await album.locator('.album-detail p').textContent(), report.representative[1].description)
  assert.equal(await album.locator('.album-tier').count(), 5)
  assert.equal(await album.locator('.album-slot').count(), items.length)
  assert.equal(await album.locator('.album-header small').textContent(), total)
  for (const rarity of ['史诗', '传说']) {
    const icons = album.locator('.album-tier').filter({ hasText: rarity }).locator('canvas')
    const distinct = await icons.evaluateAll(nodes => new Set(nodes.map(canvas => (canvas as HTMLCanvasElement).toDataURL())).size)
    assert.equal(distinct, rarity === '史诗' ? 16 : 12)
  }
  const silhouettes = await album.locator('.album-tier').evaluateAll(rows => rows.map(row => {
    const canvas = row.querySelector('canvas')!
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, 64, 64).data
    return pixels.filter((_, i) => i % 4 === 3).join(',')
  }))
  assert.equal(new Set(silhouettes).size, 5)
  for (const [filter, count] of [
    ['已解锁', earned.length], ['未解锁', items.length - earned.length],
    ['隐藏', items.filter(a => a.rarity === 'hidden').length], ['全部', items.length],
  ] as const) {
    await album.locator('.album-tabs').getByText(filter, { exact: true }).click()
    assert.equal(await album.locator('.album-slot').count(), count)
    assert.equal(await album.locator('.album-header small').textContent(), total)
  }
  await page.keyboard.press('Escape')
  assert.ok(await album.isHidden())
  await page.locator('#magic').click()
  await page.getByText('稍后继续').click()
  await page.locator('.album-open').click()
  assert.equal(await album.locator('.album-header small').textContent(), total)
  await album.getByText('返回雪岭').click()
  assert.equal(await page.locator('#constellation button').count(), 2)
  await page.locator('.album-open').click()
  await album.getByText('查看角色卡').click()
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'dawn')
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
})

test('未揭晓的隐藏成就只显示问号和线索，未获成就时仍可浏览', async t => {
  const report = sample('sparse')
  const secret = report.achievements.find(a => !a.unlocked && a.rarity === 'hidden')!
  secret.quip = '不能显示的短句'
  secret.name = '不能显示的名字'
  secret.description = '不能显示的详情'
  report.representative = []
  report.achievements.forEach(a => { a.unlocked = false })
  const { page } = await offline(t, report)
  await summit(page)
  await page.locator('.album-open').click()
  const album = page.locator('#album')
  await album.locator('.album-tabs').getByText('已解锁').click()
  assert.equal(await album.locator('.album-slot, h3').count(), 0)
  assert.ok(await album.locator('.album-empty').isVisible())
  await album.locator('.album-tabs').getByText('隐藏').click()
  await album.locator('.album-slot').first().click()
  assert.doesNotMatch(await album.innerHTML(), /不能显示/)
  assert.equal(await album.locator('h3').textContent(), '？？？')
  assert.ok((await album.locator('.album-detail p').innerText()).includes(secret.clue))
  assert.equal(await album.locator('.album-lock').count(), await album.locator('.album-slot').count())
})

test('窄屏横向浏览与键盘选择不触发切章，减少动态时徽章静止', async t => {
  const { page, errors } = await offline(t, 'full', { viewport: { width: 360, height: 640 }, hasTouch: true })
  await summit(page)
  await page.locator('.album-open').tap()
  const album = page.locator('#album')
  const row = album.locator('[data-rarity=rare].album-tier')
  const rack = row.locator('.album-rack')
  const slots = rack.locator('.album-slot')
  assert.ok(await album.evaluate(node => node.scrollWidth === node.clientWidth))
  assert.ok(await rack.evaluate(node => node.scrollWidth > node.clientWidth))
  await row.locator('.album-page.right').tap()
  await row.locator('.album-page.left').waitFor({ state: 'visible' })
  await slots.nth(4).tap()
  await page.keyboard.press('ArrowRight')
  assert.equal(await slots.nth(5).getAttribute('aria-pressed'), 'true')
  assert.equal(await album.locator('h3').textContent(), await slots.nth(5).innerText())
  await page.keyboard.press('ArrowUp')
  assert.equal(await album.locator('.album-tier[data-rarity=epic] [aria-pressed=true]').count(), 1)
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'summit')
  assert.equal(await album.evaluate(node => node.getAnimations({ subtree: true }).length), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.ok(await album.evaluate(node => node.getAnimations({ subtree: true }).length > 0))
  assert.deepEqual(errors, [])
})
