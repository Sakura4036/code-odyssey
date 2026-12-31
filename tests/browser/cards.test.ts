import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { analyze } from '../../src/analysis/facts.js'
import { createReport, type Report } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'
import { offline, sample } from './support.js'

const dimensions = { portrait: [1080, 1440], square: [1080, 1080], wide: [1920, 1080] } as const
type Format = keyof typeof dimensions
const formats = Object.keys(dimensions) as Format[]
const sizes = Object.values(dimensions)
type Ink = { text: string, left: number, right: number, top: number, bottom: number }

async function captureText(page: Page) {
  await page.evaluate(sizes => {
    const ctx = CanvasRenderingContext2D.prototype
    const draw = ctx.fillText
    const logs = new WeakMap<HTMLCanvasElement, Ink[]>()
    const dots = new WeakMap<HTMLCanvasElement, number[][]>()
    const rect = ctx.fillRect
    ctx.fillRect = function (x, y, w, h) {
      if (w === 12 && h === 12 && this.fillStyle === '#ffefb6' && this.canvas.id !== 'world') {
        const points = dots.get(this.canvas) ?? []
        points.push([x + 6, y + 6])
        dots.set(this.canvas, points)
      }
      rect.call(this, x, y, w, h)
    }
    const copy = ctx.drawImage
    ctx.drawImage = function (source, ...args: number[]) {
      if (this.canvas.id === 'poster' && source instanceof HTMLCanvasElement) {
        Object.assign(window, { cardInk: logs.get(source), radarDots: dots.get(source) ?? [] })
      }
      Reflect.apply(copy, this, [source, ...args])
    }
    ctx.fillText = function (text, x, y, maxWidth) {
      const canvas = this.canvas
      if (canvas.id !== 'world' && sizes.some(([w, h]) => canvas.width === w && canvas.height === h)) {
        const m = this.measureText(text)
        const matrix = this.getTransform()
        const ratio = maxWidth && m.width > maxWidth ? maxWidth / m.width : 1
        const start = matrix.transformPoint({ x: x - m.actualBoundingBoxLeft * ratio, y: y - m.actualBoundingBoxAscent })
        const end = matrix.transformPoint({ x: x + m.actualBoundingBoxRight * ratio, y: y + m.actualBoundingBoxDescent })
        const ink = logs.get(canvas) ?? []
        logs.set(canvas, ink)
        ink.push({ text, left: start.x, top: start.y, right: end.x, bottom: end.y })
      }
      if (maxWidth === undefined) draw.call(this, text, x, y)
      else draw.call(this, text, x, y, maxWidth)
    }
  }, sizes)
}

async function visit(page: Page, report: Report) {
  await page.locator('#menu').click()
  await page.locator('[data-target=summit]').click()
  for (const [i, value] of report.radar.entries()) {
    assert.equal(await page.locator('[data-axis="' + i + '"] tspan').textContent(), String(value ?? '—'))
  }
  if (report.hidden.length) await page.locator('#magic').click()
  for (const title of report.hidden) {
    assert.equal(await page.locator('#discovery h3').textContent(), title.name)
    await page.getByRole('button', { name: /^收下/ }).click()
  }
  await captureText(page)
  await page.locator('#homeward').click()
  await page.locator('#download:enabled, #card-error:not(:empty)').waitFor()
  assert.equal(await page.locator('#card-error').textContent(), '')
  assert.equal(await page.locator('#nickname').inputValue(), report.nickname)
}

async function download(page: Page, format: Format) {
  const [event] = await Promise.all([page.waitForEvent('download'), page.locator('#download:enabled').click()])
  assert.match(event.suggestedFilename(), /\.png$/i)
  const png = await readFile(await event.path())
  await event.delete()
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], dimensions[format])
  const result = await page.locator('#poster').evaluate(async (element, encoded) => {
    const canvas = element as HTMLCanvasElement
    const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0))
    const decoded = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const { width, height } = decoded
    const copy = document.createElement('canvas')
    copy.width = width
    copy.height = height
    const ctx = copy.getContext('2d')!
    ctx.drawImage(decoded, 0, 0)
    decoded.close()
    const actual = new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer)
    const preview = new Uint32Array(canvas.getContext('2d')!.getImageData(0, 0, width, height).data.buffer)
    let mismatch = 0
    const colors = new Set<number>()
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] !== preview[i]) mismatch++
      if (colors.size < 32) colors.add(actual[i])
    }
    const ink = (window as Window & typeof globalThis & { cardInk: Ink[] }).cardInk
    const dots = (window as Window & typeof globalThis & { radarDots: number[][] }).radarDots
    return { width: canvas.width, height: canvas.height, mismatch, colors: colors.size, ink, dots }
  }, png.toString('base64'))
  assert.deepEqual([result.width, result.height], dimensions[format])
  assert.equal(result.mismatch, 0)
  assert.ok(result.colors >= 16)
  return { ...result, hash: createHash('sha256').update(png).digest('hex') }
}

type Title = Report['primary'] | Report['hidden'][number]
type Decoded = Awaited<ReturnType<typeof download>>

function checkLayout(image: Decoded, report: Report, title: Title, nickname: string) {
  const { ink, width, height } = image
  const lines = ink.map(row => row.text)
  const text = lines.join('').replace(/\s+/g, '')
  for (const expected of [String(report.facts.year), title.name, title.quip, title.description, nickname]) {
    assert.ok(text.includes(expected.replace(/\s+/g, '')), JSON.stringify({ expected, lines }))
  }
  assert.doesNotMatch(text, /undefined|null|□|�|odyssey-fiction|https?:/)
  const quality = { rare: '稀有', epic: '史诗', legendary: '传说', hidden: '隐藏' }
  assert.ok(lines.includes(quality[title.quality]))
  const stats = report.facts
  const pairs: [string, number | undefined][] = stats.contributions === 0 ? [
    ['贡献度', 0], ['提交', stats.commits], ['审查 PR', stats.reviewedPulls], ['行内评论', stats.comments],
  ] : [
    ['贡献度', stats.contributions], ['提交', stats.commits], ['活跃天数', stats.activeDays],
    ['贡献仓库', stats.repositories.length],
  ]
  const labels = pairs.map(([label]) => label)
  assert.deepEqual(lines.filter(line => labels.includes(line)), labels)
  for (const [label, count] of pairs) {
    assert.equal(lines[lines.indexOf(label) - 1], count!.toLocaleString('en-US'), label)
  }
  const medals = report.representative.slice(0, 3)
  assert.deepEqual(report.achievements.filter(a => lines.includes(a.name)).map(a => a.id).sort(), medals.map(a => a.id).sort())
  for (const medal of medals) assert.ok(text.includes(medal.description.replace(/\s+/g, '')))
  const [cx, cy, radius] = width === 1920 ? [365, 773, 165] : height === 1080 ? [288, 762, 94] : [313, 1050, 136]
  const axes = ['活跃', '持久', '探索', '协作', '专注', '夜行']
  assert.equal(image.dots.length, report.radar.filter(v => v !== null).length)
  for (const [index, score] of report.radar.entries()) {
    if (score !== null) {
      const angle = index * Math.PI / 3
      const x = cx + radius * Math.sin(angle) * score / 100
      const y = cy - radius * Math.cos(angle) * score / 100
      assert.ok(image.dots.some(([a, b]) => Math.hypot(a - x, b - y) < 1), axes[index])
    }
    assert.ok(lines.includes(axes[index] + ' ' + (score ?? '—')), JSON.stringify(lines))
  }
  for (const [index, box] of ink.entries()) {
    for (const prior of ink.slice(0, index)) {
      const x = Math.min(box.right, prior.right) - Math.max(box.left, prior.left)
      const y = Math.min(box.bottom, prior.bottom) - Math.max(box.top, prior.top)
      assert.ok(x <= 1 || y <= 1, 'overlapping text ' + JSON.stringify({ box, prior }))
    }
    assert.ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height,
      'text outside image ' + JSON.stringify(box))
  }
}

for (const name of ['full', 'sparse', 'collab', 'night', 'ranger', 'guard', 'heavy'] as const) {
  test(name + ' downloads every earned title in both themes and all three formats', async t => {
    const { page, report, requests, errors } = await offline(t, name)
    await visit(page, report)
    const titles = [report.primary, ...report.hidden]
    assert.deepEqual(await page.locator('#card-title option').evaluateAll(nodes => nodes.map(el => el.getAttribute('value'))),
      titles.map(title => title.id))
    const hashes = new Set<string>()
    for (const title of titles) {
      await page.locator('#card-title').selectOption(title.id)
      for (const theme of ['night', 'dawn']) {
        await page.locator('[data-theme=' + theme + ']').click()
        for (const format of formats) {
          await page.locator('[data-format=' + format + ']').click()
          const image = await download(page, format)
          checkLayout(image, report, title, report.nickname)
          assert.ok(!hashes.has(image.hash), [title.id, theme, format].join('/'))
          hashes.add(image.hash)
        }
      }
    }
    assert.equal(hashes.size, titles.length * 6)
    assert.deepEqual([errors, requests], [[], []])
  })
}

test('editing, clearing and unsupported glyph recovery survive size and theme changes on mobile', async t => {
  const report = sample('guard')
  report.primary.name = '云端代码星图记录员'
  report.primary.quip = '四季的故事藏在星光和代码里没有标点也能读完这一段旅程'
  const { page, errors, requests } = await offline(t, report, { isMobile: true, hasTouch: true, viewport: { width: 375, height: 760 } })
  await visit(page, report)
  const nickname = page.locator('#nickname')
  await nickname.fill('一段很长的中文昵称没有标点'.repeat(3) + 'Code123')
  const long = await nickname.inputValue()
  await page.locator('#card-title').selectOption(report.hidden[0].id)
  await page.locator('[data-theme=dawn]').click()
  assert.equal(await nickname.inputValue(), long)
  await page.locator('#card-title').selectOption(report.primary.id)
  await page.locator('[data-theme=night]').click()
  for (const format of formats) {
    await page.locator('[data-format=' + format + ']').click()
    checkLayout(await download(page, format), report, report.primary, long)
  }
  await page.locator('#enlarge').click()
  assert.ok(await page.locator('#lightbox canvas').evaluate(node =>
    (node as HTMLCanvasElement).toDataURL() === document.querySelector<HTMLCanvasElement>('#poster')!.toDataURL()))
  await page.keyboard.press('Escape')
  await nickname.fill('星空🫠')
  await page.locator('#card-error:not(:empty)').waitFor()
  assert.match(await page.locator('#card-error').innerText(), /字体|字符|字形/)
  assert.ok(await page.locator('#download').isDisabled())
  await nickname.fill('')
  await page.locator('#card-title').selectOption(report.hidden[0].id)
  await page.locator('[data-theme=dawn]').click()
  await page.locator('[data-format=square]').click()
  assert.equal(await nickname.inputValue(), '')
  const image = await download(page, 'square')
  checkLayout(image, report, report.hidden[0], '')
  assert.ok(!image.ink.some(row => row.text.includes(report.nickname)))
  assert.deepEqual([errors, requests], [[], []])
})

test('the same title varies by quality and a comma-heavy quip remains intact', async t => {
  const base = sample('sparse')
  base.primary.quip = '清晨，午后，傍晚，夜深，月亮又升起来。'
  const hashes = new Set<string>()
  for (const quality of ['rare', 'epic', 'legendary'] as const) {
    const report = { ...base, primary: { ...base.primary, quality } }
    const { page, requests, errors } = await offline(t, report)
    await visit(page, report)
    const image = await download(page, 'portrait')
    checkLayout(image, report, report.primary, report.nickname)
    hashes.add(image.hash)
    assert.deepEqual([errors, requests], [[], []])
    await page.context().close()
  }
  assert.equal(hashes.size, 3)
})

test('Gitee-only partial coverage preserves verified contributions in the summary and downloaded PNG', async t => {
  const { session, sources } = profile('full')
  session.platforms = ['gitee']
  session.accounts = session.accounts.filter(a => a.platform === 'gitee')
  const source = sources[1]
  const event = {
    platform: source.repo.platform, repoId: source.repo.id, userId: session.accounts[0].id, at: '2026-01-05T02:00:00Z',
  }
  source.commits = undefined
  source.pulls = []
  source.reviews = []
  source.comments = []
  source.issues = [{ ...event, number: 'TASK7' }]
  source.merges = [{ ...event, number: 7 }]
  const report = createReport(analyze([source], session), session)
  const { page, requests, errors } = await offline(t, report, { viewport: { width: 360, height: 760 }, isMobile: true })
  await visit(page, report)
  const image = await download(page, 'portrait')
  const lines = image.ink.map(row => row.text)
  assert.equal(lines[lines.indexOf('贡献度') - 1], '2')
  assert.ok(!lines.includes('提交'))
  assert.ok(!lines.includes('灯塔小满'))
  assert.ok(lines.includes(session.accounts[0].login))
  await page.locator('.summary-trigger').click()
  const summary = page.locator('.year-summary')
  const numbers = await summary.locator('dt').evaluateAll(nodes => Object.fromEntries(
    nodes.map(n => [n.textContent, n.nextElementSibling!.textContent])))
  assert.equal(numbers['贡献度'], '2')
  assert.equal(numbers['提交'], undefined)
  assert.equal(numbers['创建任务'], '1')
  assert.equal(numbers['发起 PR'], '0')
  assert.equal(numbers['执行合并 PR'], '1')
  assert.equal(numbers['本人 PR 已合并'], '0')
  assert.equal(numbers['最长连续天数'], undefined)
  assert.equal(await summary.locator('.summary-months').count(), 0)
  assert.doesNotMatch(await summary.innerText(), /GitHub|缺失|未授权/)
  for (const table of await summary.locator('table').all()) {
    assert.deepEqual((await table.locator('tbody td').allTextContents()).slice(0, 4), ['2', '1', '0', '1'])
  }
  assert.deepEqual([errors, requests], [[], []])
})
