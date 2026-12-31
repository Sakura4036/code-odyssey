import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { offline } from './support.js'

async function summit(page: Page) {
  await page.locator('#menu').click()
  await page.locator('#directory [data-target=summit]').click()
}

test('非夜行主角也能在雷达上看到独立的夜行等级和依据', async t => {
  const { page, report } = await offline(t, 'full', { viewport: { width: 360, height: 640 }, hasTouch: true })
  await summit(page)
  assert.notEqual(report.primary.id, 'night-watch')
  for (let i = 0; i < 5; i++) {
    await page.locator('[data-axis="' + i + '"]').focus()
    const tip = await page.locator('.habit-tip').innerText()
    assert.ok(tip.includes(report.radar[i] + ' 分'))
    assert.ok(report.radarDetails[i].length >= 2)
    for (const text of report.radarDetails[i]) assert.ok(tip.includes(text))
  }
  const axis = page.locator('[data-axis="5"]')
  await axis.focus()
  assert.equal(await axis.locator('tspan').textContent(), String(report.radar[5]))
  assert.equal(await page.locator('.habit-tip').innerText(), '夜行 100 分 · 传说\n151 个凌晨有提交\n凌晨提交占 20.8%')
})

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
  assert.ok(await page.locator('#discovery').evaluate(node =>
    node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth))
  await page.getByRole('button', { name: '换上称号' }).click()
  const heading = page.locator('#identity h2')
  assert.equal(await heading.textContent(), report.hidden[0].name)
  await page.locator('.see-traits').click()
  assert.equal(await page.locator('#discovery p').first().textContent(), report.hidden[0].description)
  await page.keyboard.press('Escape')
  await page.locator('#homeward').click()
  await summit(page)
  assert.equal(await heading.textContent(), report.hidden[0].name)
  assert.ok(await page.locator('#magic').isHidden())
  await page.locator('#constellation button').first().click()
  assert.equal(await heading.textContent(), report.primary.name)
  assert.deepEqual(errors, [])
})

test('多项只需开启一次，确认接续揭晓，重复触发或快速连点不会跳项', async t => {
  const { page, report, errors, requests } = await offline(t, 'full')
  await summit(page)
  const stars = page.locator('#constellation button')
  assert.ok(report.hidden.length > 1)
  assert.equal(await stars.count(), 0)
  await page.locator('#magic').click()
  const portraits = new Set<string>()
  for (const [i, title] of report.hidden.entries()) {
    await page.evaluate(() => {
      for (let n = 0; n < 8; n++) document.dispatchEvent(new Event('odyssey:open-chest'))
    })
    assert.equal(await page.locator('#discovery h3').textContent(), title.name)
    assert.equal(await page.locator('#discovery .persona-quip').textContent(), title.quip)
    assert.equal(await page.locator('#discovery .persona-reason').textContent(), title.description)
    const art = page.locator('#discovery canvas[role=img]')
    assert.equal(await art.count(), 1)
    assert.equal(await art.getAttribute('aria-label'), title.name + '立绘')
    portraits.add(await art.evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL()))
    assert.equal(portraits.size, i + 1)
    assert.equal(await page.locator('.reward-slide').evaluate(node => node.getAnimations({ subtree: true }).length), 0)
    assert.equal(await stars.count(), i + 2)
    assert.equal(await page.locator('#discovery .reward-slide').evaluate(node =>
      getComputedStyle(node).animationName), 'none')
    await page.getByRole('button', { name: i + 1 === report.hidden.length ? '收下称号' : '收下，继续开' }).click()
    await page.evaluate(() => {
      for (let n = 0; n < 8; n++) document.querySelector<HTMLButtonElement>('#discovery[open] .primary')?.click()
    })
    assert.equal(await page.locator('#identity h2').textContent(), report.primary.name)
  }
  assert.ok(await page.locator('#magic').isHidden())
  await page.evaluate(() => document.dispatchEvent(new Event('odyssey:open-chest')))
  assert.ok(await page.locator('#discovery').isHidden())
  for (const [i, title] of report.hidden.entries()) {
    await stars.nth(i + 1).click()
    assert.equal(await page.locator('#identity h2').textContent(), title.name)
    assert.equal(await page.locator('#identity .persona-quip').textContent(), title.quip)
    assert.equal(await page.locator('#identity .persona-reason').textContent(), title.description)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
})

test('每项独立播放动画，键盘确认可接续，暂停、返回及重播不丢称号', async t => {
  const { page, report, errors } = await offline(t, 'full', { reducedMotion: 'no-preference' })
  assert.ok(report.hidden.length >= 4)
  await summit(page)
  const modal = page.locator('#discovery')
  const collect = modal.locator('.primary')
  const magic = page.locator('#magic')
  const stars = page.locator('#constellation button')
  await magic.press('Enter')
  for (const i of [0, 1, 2, 3]) {
    assert.equal(await modal.locator('h3').textContent(), report.hidden[i].name)
    assert.equal(await stars.count(), i + 2)
    assert.equal(await modal.locator('.reward-slide').evaluate(node => getComputedStyle(node).animationName), 'discovery-in')
    assert.equal(await modal.locator('canvas').evaluate(node => getComputedStyle(node).animationName), 'summon')
    await modal.locator('.primary:enabled').waitFor()
    assert.ok(await collect.evaluate(node => node === document.activeElement))
    if (i === 0) {
      await page.keyboard.press('Enter')
    } else if (i === 1) {
      await modal.getByText('换上称号').click()
    } else if (i === 2) {
      await modal.getByText('稍后继续').click()
      await page.locator('#homeward').click()
      await page.getByText('再走一次', { exact: true }).click()
      await summit(page)
      assert.equal(await stars.count(), 4)
      assert.equal(await page.locator('#identity h2').textContent(), report.hidden[1].name)
      await magic.click()
    } else {
      await page.keyboard.press('Escape')
      assert.ok(await modal.isHidden())
      assert.equal(await stars.count(), 5)
    }
  }
  assert.deepEqual(errors, [])
})
