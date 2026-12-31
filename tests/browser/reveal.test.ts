import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { offline } from './support.js'

async function summit(page: Page) {
  await page.locator('#menu').click()
  await page.locator('#directory [data-target=summit]').click()
}

test('无资格不展示宝箱，协作雷达缺轴留空，特征来自报告', async t => {
  const { page, report, errors } = await offline(t, 'collab')
  await summit(page)
  assert.equal(report.hidden.length, 0)
  for (const id of ['#magic', '#chest', '#constellation']) assert.ok(await page.locator(id).isHidden())
  await page.evaluate(() => document.dispatchEvent(new Event('odyssey:open-chest')))
  assert.ok(await page.locator('#discovery').isHidden())
  assert.ok(report.radar.includes(null))
  for (const [i, value] of report.radar.entries()) {
    const axis = page.locator('[data-axis="' + i + '"]')
    assert.equal(await axis.locator('tspan').textContent(), value === null ? '—' : String(value))
    assert.equal(await axis.locator('circle').count(), value === null ? 0 : 1)
    await axis.focus()
    assert.ok(await page.locator('.habit-tip').isVisible())
  }
  await page.locator('.see-traits').click()
  assert.deepEqual(await page.locator('#discovery p').allTextContents(), report.traits)
  await page.keyboard.press('Escape')
  await page.locator('#homeward').click()
  assert.equal(await page.locator('#stage').getAttribute('data-chapter'), 'dawn')
  assert.deepEqual(errors, [])
})

test('单项资格可点场景宝箱换装，回看保留，允许切回主称号', async t => {
  const { page, report, errors } = await offline(t, 'guard', { viewport: { width: 360, height: 640 } })
  await summit(page)
  assert.equal(report.hidden.length, 1)
  await page.locator('#cat').click()
  await page.locator('#chest').click()
  await page.getByRole('button', { name: '换上称号' }).click()
  const heading = page.locator('#identity h2')
  assert.equal(await heading.textContent(), report.hidden[0].name)
  await page.locator('#homeward').click()
  await summit(page)
  assert.equal(await heading.textContent(), report.hidden[0].name)
  assert.ok(await page.locator('#magic').isHidden())
  await page.locator('#constellation button').first().click()
  assert.equal(await heading.textContent(), report.primary.name)
  assert.deepEqual(errors, [])
})

test('多项逐个收集，重复触发只奖励一次，回看继续，全部收集不再领奖', async t => {
  const { page, report, errors, requests } = await offline(t, 'full')
  await summit(page)
  const stars = page.locator('#constellation button')
  assert.ok(report.hidden.length > 1)
  assert.equal(await stars.count(), 0)
  for (const [i, title] of report.hidden.entries()) {
    await page.locator('#magic').click()
    await page.evaluate(() => {
      for (let n = 0; n < 8; n++) document.dispatchEvent(new Event('odyssey:open-chest'))
    })
    assert.equal(await page.locator('#discovery h3').textContent(), title.name)
    await page.getByRole('button', { name: '收进星空' }).click()
    if (i === 0) {
      await page.locator('#homeward').click()
      await summit(page)
    }
    assert.equal(await stars.count(), i + 2)
    assert.equal(await page.locator('#identity h2').textContent(), report.primary.name)
  }
  assert.ok(await page.locator('#magic').isHidden())
  await page.evaluate(() => document.dispatchEvent(new Event('odyssey:open-chest')))
  assert.ok(await page.locator('#discovery').isHidden())
  for (const [i, title] of report.hidden.entries()) {
    await stars.nth(i + 1).click()
    assert.equal(await page.locator('#identity h2').textContent(), title.name)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
})
