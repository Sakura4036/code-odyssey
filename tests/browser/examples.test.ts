import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium } from 'playwright'

for (const [name, title] of Object.entries({ night: '凌晨扛把子', ranger: '仓库分身王', guard: '审码神探' })) {
  test(name + ' · 断网打开示例，进入趣事和雪岭，下载对应角色卡', async t => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
    t.after(() => browser.close())
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' })
    page.setDefaultTimeout(7000)
    const issues: string[] = []
    page.on('pageerror', error => issues.push(error.message))
    page.on('console', msg => { if (msg.type() === 'error') issues.push(msg.text()) })
    page.on('request', req => { if (/^https?:/.test(req.url())) issues.push(req.url()) })
    await page.goto(new URL('../../examples/' + name + '.html', import.meta.url).href)
    await page.locator('#launch').click()
    await page.locator('#menu').click()
    await page.locator('#directory [data-target=stories]').click()
    await page.locator('.forest-anecdote').first().waitFor()
    assert.ok(await page.locator('.forest-anecdote').count() > 1)
    await page.locator('#menu').click()
    await page.locator('#directory [data-target=summit]').click()
    assert.equal(await page.locator('#identity h2').textContent(), title)
    await page.locator('#homeward').click()
    assert.equal(await page.locator('#card-title option:checked').textContent(), title)
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download:enabled').click()])
    assert.match(download.suggestedFilename(), /\.png$/)
    const png = await readFile(await download.path())
    await download.delete()
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1440])
    const preview = await page.locator('#poster').evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL().split(',')[1])
    assert.ok(png.equals(Buffer.from(preview, 'base64')))
    assert.deepEqual(issues, [])
  })
}
