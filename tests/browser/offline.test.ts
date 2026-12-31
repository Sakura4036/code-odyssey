import assert from 'node:assert/strict'
import { test } from 'node:test'
import { safeCommitURL } from '../../src/web/dom.js'
import { offline, sample } from './support.js'

test('commit links only accept canonical platform HTTPS destinations', () => {
  const path = '/a/b/commit/' + 'c'.repeat(40)
  for (const host of ['github.com', 'gitee.com']) {
    const url = 'https://' + host + path
    assert.equal(safeCommitURL(url), url)
    for (const invalid of ['http://' + host + path, 'https://' + host + '.invalid' + path,
      'https://user@' + host + path, url + '?redirect=evil', url + '/file', 'javascript:alert(1)']) {
      assert.equal(safeCommitURL(invalid), undefined)
    }
  }
})

test('窄屏页眉只在点击后打开项目仓库', async t => {
  const { page, context, requests } = await offline(t, 'full', { viewport: { width: 320, height: 640 } })
  const project = page.getByRole('link', { name: /GitHub 查看代码奇旅项目/ })
  const url = 'https://github.com/Sakura4036/code-odyssey'
  await context.route(url, route => route.fulfill({ contentType: 'text/html', body: '' }))
  assert.deepEqual(requests, [])
  const [tab] = await Promise.all([context.waitForEvent('page'), project.click()])
  await tab.waitForURL(url)
  assert.equal(await tab.evaluate(() => window.opener), null)
  assert.equal(await tab.evaluate(() => document.referrer), '')
  assert.deepEqual(requests, [url])
})

for (const name of ['full', 'sparse', 'collab'] as const) {
  test('local report without network or workers · ' + name, async t => {
    const report = sample(name)
    const attack = '</script><img src="https://invalid.invalid" onerror="alert(1)"><script>'
    report.nickname = attack
    report.facts.repositories[0].name = '冬夜'.repeat(300) + attack
    for (const story of report.stories) {
      for (const quote of story.quotes) {
        quote.title = attack
        quote.url = 'javascript:alert(1)'
      }
    }
    const { page, errors, requests } = await offline(t, report)
    assert.deepEqual(JSON.parse(await page.locator('#report-data').textContent() ?? ''), JSON.parse(JSON.stringify(report)))
    const stage = page.locator('#stage')
    assert.equal(await stage.getAttribute('data-chapter'), 'cover', errors.join('\n'))
    assert.doesNotMatch(await stage.innerText(), /提交|称号|活跃|奖章|审查/)
    await page.locator('#menu').click()
    await page.locator('#directory [data-target="repos"]').click()
    await page.waitForSelector('#stage[data-chapter=repos]')
    assert.ok((await stage.innerText()).includes('冬夜'))
    if (await page.locator('#directory [data-target="stories"]').count()) {
      await page.locator('#menu').click()
      await page.locator('#directory [data-target="stories"]').click()
      await page.waitForSelector('#stage[data-chapter=stories]')
      assert.equal(await page.locator('a[href^="javascript:"]').count(), 0)
    }
    assert.equal(await page.locator('img[onerror]').count(), 0)
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
  })
}
