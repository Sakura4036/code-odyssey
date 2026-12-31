import assert from 'node:assert/strict'
import { test } from 'node:test'
import { offline } from './support.js'

test('雪岭标出代表成就稀有度，图鉴按稀有度从高到低排列', async t => {
  const { page, report } = await offline(t, 'full', { viewport: { width: 742, height: 738 } })
  await page.locator('#menu').click()
  await page.locator('[data-target=summit]').click()
  const labels = { hidden: '隐藏', legendary: '传说', epic: '史诗', rare: '稀有', common: '普通' }
  const medals = page.locator('.summit-medal')
  assert.deepEqual(await medals.locator('.medal-rarity').allTextContents(),
    report.representative.slice(0, 3).map(a => labels[a.rarity]))
  await page.locator('.album-open').click()
  const tiers = page.locator('.album-tier')
  assert.deepEqual(await tiers.evaluateAll(rows => rows.map(row => row.getAttribute('data-rarity'))), Object.keys(labels))
  assert.equal(await tiers.locator('.locked ~ .earned').count(), 0)
  await page.getByRole('button', { name: '已解锁', exact: true }).click()
  assert.deepEqual(await tiers.evaluateAll(rows => rows.map(row => row.getAttribute('data-rarity'))),
    Object.keys(labels).filter(key => report.achievements.some(a => a.rarity === key && a.unlocked)))
})
