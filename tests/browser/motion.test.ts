import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { offline, sample } from './support.js'

function chapter(page: Page) {
  return page.locator('#stage').getAttribute('data-chapter')
}

async function jump(page: Page, id: string) {
  await page.locator('#menu').click()
  await page.locator('#directory [data-target=' + id + ']').click()
  assert.equal(await chapter(page), id)
}

test('rapid clicks and arrows cannot stack changes during an animated scene transition', async t => {
  const { page, errors } = await offline(t, 'full', { reducedMotion: 'no-preference' })
  await page.locator('#next').click({ clickCount: 3 })
  await page.keyboard.press('ArrowDown')
  assert.equal(await chapter(page), 'calendar')
  await page.waitForTimeout(1100)
  await page.keyboard.press('Enter')
  assert.equal(await chapter(page), 'clock')
  await page.waitForTimeout(520)
  await page.locator('#prev').dblclick()
  assert.equal(await chapter(page), 'calendar')
  assert.equal(await page.locator('#directory [aria-current]').getAttribute('data-target'), 'calendar')
  assert.deepEqual(errors, [])
})

test('a wheel gesture beginning inside a list never changes chapter at its lower bound', async t => {
  const report = sample('full')
  for (const row of report.facts.repositories) row.name = 'forest/' + '很长的仓库名'.repeat(100)
  const { page } = await offline(t, report)
  await jump(page, 'repos')
  await page.waitForTimeout(250)
  const details = page.locator('.rail-details')
  assert.ok(await details.evaluate(node => node.scrollHeight > node.clientHeight))
  await details.hover()
  await page.mouse.wheel(0, 1200)
  await page.waitForFunction(() => {
    const node = document.querySelector('.rail-details')!
    return node.scrollHeight <= node.clientHeight + node.scrollTop + 1
  })
  await page.mouse.wheel(0, 200)
  await page.waitForTimeout(60)
  assert.equal(await chapter(page), 'repos')
  await page.mouse.move(1100, 150)
  await page.waitForTimeout(250)
  await page.mouse.wheel(0, 120)
  await page.waitForSelector('#stage[data-chapter="lines"]')
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 90)
    await page.waitForTimeout(45)
  }
  assert.equal(await chapter(page), 'lines')
})

test('reduced motion renders directly, allows immediate backtracking and respects focus', async t => {
  const { page, errors, requests } = await offline(t, 'full')
  assert.deepEqual(await page.locator('#directory [data-target]').evaluateAll(items => items.map(el => el.getAttribute('data-target'))),
    ['cover', 'calendar', 'clock', 'repos', 'lines', 'collaboration', 'stories', 'summit', 'dawn'])
  await page.locator('#launch').click()
  await page.locator('#stage .primary').click()
  assert.equal(await chapter(page), 'clock')
  await page.locator('#prev').click()
  assert.equal(await chapter(page), 'calendar')
  await page.locator('#next').dblclick()
  assert.equal(await chapter(page), 'clock')
  assert.equal(await page.locator('#stage').evaluate(node => node.getAnimations({ subtree: true }).length), 0)
  await page.locator('[data-hr="8"]').focus()
  await page.waitForTimeout(220)
  await page.keyboard.press('ArrowRight')
  assert.equal(await chapter(page), 'clock')
  await page.locator('#menu').click()
  await page.keyboard.press('ArrowDown')
  assert.equal(await chapter(page), 'clock')
  await page.keyboard.press('Escape')
  await jump(page, 'stories')
  await jump(page, 'summit')
  assert.equal(await page.locator('#app').getAttribute('data-scene'), '4')
  await jump(page, 'dawn')
  assert.equal(await page.locator('#next').isDisabled(), true)
  await page.getByRole('button', { name: '再走一次' }).click()
  assert.equal(await chapter(page), 'cover')
  assert.equal(await page.locator('#prev').isDisabled(), true)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
})

test('mobile swipe advances and returns, local inputs consume keys without changing chapters', async t => {
  const { page, context, errors } = await offline(t, 'full', {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  })
  const cdp = await context.newCDPSession(page)
  async function swipe(from: number, to: number) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y: 510 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to, y: 510 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe(321, 80)
  await page.waitForSelector('#stage[data-chapter=calendar]')
  await swipe(80, 321)
  await page.waitForSelector('#stage[data-chapter=cover]')
  await page.evaluate(() => {
    const input = document.createElement('input')
    document.querySelector('#stage')!.append(input)
    input.focus()
  })
  await page.waitForTimeout(230)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  assert.equal(await chapter(page), 'cover')
  assert.deepEqual(errors, [])
})
