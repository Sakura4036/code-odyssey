import type { DisplayFacts } from '../../analysis/facts.js'
import { lineRate } from '../chapters/coverage.js'
import { calendarGrid, defaultRanking, hasCalendar, hasClock, hasCollaboration, periods, rankedRepositories } from '../charts/series.js'
import { horizon, island, landscape, voyage } from '../scenes/art.js'
import { wardrobe } from '../scenes/outfits.js'
import { fontFamily } from './font.js'
import { drawCard } from './render.js'
import type { CardInput } from './types.js'

type Context = CanvasRenderingContext2D
const gold = '#ffda91', light = '#fff0d5', lilac = '#cabeec', mint = '#7be8d4', coral = '#ff998b'
const count = (n: number) => n.toLocaleString('zh-CN')
const pad = (n: number) => String(n).padStart(2, '0')

function panorama(c: Context, scene: number, dawn: boolean, background: string) {
  const strip = document.createElement('canvas')
  strip.width = 900
  strip.height = 260
  const ctx = strip.getContext('2d')!
  if (scene === 3) island(ctx, landscape(900, 260, false, scene), 2, Infinity, 0, 0, true, wardrobe('voyager')[0])
  else voyage(ctx, horizon(900, 260, false, scene, dawn ? 'twilight' : 'night'), 2, Infinity, 0, 0, true, wardrobe('voyager')[0])
  c.imageSmoothingEnabled = false
  c.drawImage(strip, 0, 18, 900, 211, 0, 0, 1080, 253)
  const fade = c.createLinearGradient(0, 0, 0, 253)
  fade.addColorStop(0, background)
  fade.addColorStop(.26, background + '00')
  fade.addColorStop(.71, background + '00')
  fade.addColorStop(1, background)
  c.fillStyle = fade
  c.fillRect(0, 0, 1080, 253)
}

function wrapName(c: Context, name: string) {
  const lines: string[] = []
  let line = ''
  for (const { segment } of new Intl.Segmenter('zh').segment(name)) {
    if (line && c.measureText(line + segment).width > 520) {
      lines.push(line)
      line = ''
    }
    line += segment
  }
  return [...lines, line]
}

export async function drawLongPoster(input: CardInput, data: DisplayFacts) {
  const card = document.createElement('canvas')
  await drawCard(card, { ...input, format: 'portrait' })
  const output = document.createElement('canvas')
  const c = output.getContext('2d')
  if (!c) throw new Error('浏览器无法绘制年度长图。')
  const dawn = input.theme === 'dawn'
  const background = dawn ? '#27132f' : '#101029'
  const muted = dawn ? '#5a304c' : '#302957'
  const blocks: { height: number, paint: () => void }[] = []
  const text: string[] = []
  const block = (height: number, paint: () => void) => blocks.push({ height, paint })
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  const word = (s: string, x: number, y: number, size: number, color = light, align: CanvasTextAlign = 'left', width = 936) => {
    c.font = size + 'px ' + fontFamily
    c.textAlign = align
    c.fillStyle = color
    c.fillText(s, x, y, width)
  }
  let chapter = 0
  function heading(title: string, detail: string, scene?: number) {
    const number = pad(++chapter)
    text.push(title, detail)
    if (scene) block(253, () => panorama(c!, scene, dawn, background))
    else rule()
    block(136, () => {
      word(number, 72, 68, 40, gold)
      box(144, 50, 4, 36, gold)
      word(title, 178, 68, 54)
      word(detail, 1008, 68, 36, gold, 'right', 475)
    })
  }
  function rule() {
    block(44, () => box(72, 20, 936, 3, muted))
  }
  function stats(pairs: [string, string][]) {
    text.push(...pairs.flat())
    const width = 936 / pairs.length
    block(175, () => pairs.forEach(([value, label], i) => {
      if (i) box(72 + width * i, 39, 2, 89, muted)
      const x = 72 + width * (i + .5)
      word(value, x, 56, 51, gold, 'center', width - 20)
      word(label, x, 117, 34, lilac, 'center', width - 20)
    }))
  }

  const calendar = hasCalendar(data)
  if (calendar) {
    heading('贡献日历', count(data.contributions!) + ' 次贡献', 1)
    const { offset, intensity } = calendarGrid(data)
    const ramp = [muted, '#407781', '#4bb1ac', mint, '#aef9d3', gold]
    block(240, () => data.days.forEach(({ date }, i) => {
      const x = 84 + Math.floor((i + offset) / 7) * 17
      const month = Number(date.slice(5, 7))
      if (date.endsWith('-01') && month % 2) word(month + ' 月', x, 29, 29, lilac)
      box(x, 78 + (i + offset) % 7 * 18, 14, 15, ramp[intensity[i]])
    }))
    stats([[data.activeDays + ' 天', '活跃天数'], [data.streak + ' 天', '最长连续'], [data.peakMonth + ' 月', '最忙月份']])
  }
  if (hasClock(data)) {
    heading('提交时钟', '高峰 ' + pad(data.peakHour!) + ':00', calendar ? undefined : 1)
    const max = Math.max(...data.hours)
    block(294, () => data.hours.forEach((value, i) => {
      const x = 84 + i * 38.5
      const h = 180 * value / max
      box(x, 26, 26, 180, muted)
      box(x, 206 - h, 26, h, value === max ? gold : i < 5 || i >= 18 ? '#ae95ef' : mint)
      if (i % 3 === 0) word(pad(i), x + 13, 249, 30, lilac, 'center')
    }))
    stats(periods(data.hours))
  }

  const field = defaultRanking(data)
  const rows = rankedRepositories(data, field).slice(0, 5)
  if (rows.length) {
    heading('仓库足迹', count(data.repositories.length) + ' 个仓库', 2)
    const ranking = field === 'reviewedPulls' ? '参与审查的 PR' : '贡献度'
    text.push(ranking)
    await document.fonts.load('35px ' + fontFamily, rows.map(row => row.name).join(''))
    c.font = '35px ' + fontFamily
    block(82, () => {
      word(ranking + ' TOP ' + rows.length, 72, 37, 34, lilac)
      word(field === 'reviewedPulls' ? 'PR 数' : '贡献次数', 1008, 37, 32, lilac, 'right')
    })
    const max = rows[0][field] || 1
    for (const [i, row] of rows.entries()) {
      const value = row[field]
      const lines = wrapName(c, row.name)
      const height = 82 + (lines.length - 1) * 44
      const y = height / 2
      block(height, () => {
        word(pad(i + 1), 72, y, 32, gold)
        lines.forEach((line, index) => word(line, 148, 41 + index * 44, 35))
        box(690, y - 11, 204, 22, muted)
        box(690, y - 11, 204 * (value ?? 0) / max, 22, i === 0 ? gold : mint)
        word(value === undefined ? '—' : count(value), 1008, y, 36, light, 'right', 102)
      })
    }
    rule()
  }

  const { net, additions, deletions, monthlyLines, languages } = data
  if (net !== undefined && additions !== undefined && deletions !== undefined) {
    const trend = monthlyLines?.length ? '每月代码变更' : '已核实代码变更'
    const change = (net < 0 ? '净减 ' : '净增 ') + count(Math.abs(net)) + ' 行'
    const rate = lineRate(data)
    text.push(trend, change, rate, '新增删除')
    block(rate ? 232 : 178, () => {
      word(trend, 72, 49, 43)
      word(change, 1008, 49, 36, gold, 'right', 488)
      word('新增 +' + count(additions), 72, 128, 35, mint, 'left', 440)
      word('删除 −' + count(deletions), 540, 128, 35, coral, 'left', 468)
      if (rate) word(rate, 72, 192, 31, lilac)
    })
    if (monthlyLines?.length) {
      const peak = Math.max(1, ...monthlyLines.map(m => m.additions + m.deletions))
      block(306, () => monthlyLines.forEach((month, i) => {
        const x = 93 + 78 * i
        const removed = Math.round(month.deletions / peak * 206)
        const added = Math.round(month.additions / peak * 206)
        box(x, 30, 36, 206, muted)
        box(x, 236 - removed, 36, removed, coral)
        box(x, 236 - removed - added, 36, added, mint)
        word(String(i + 1), x + 18, 279, 31, lilac, 'center')
      }))
    }
  }
  if (languages.length) {
    text.push('主语言')
    await document.fonts.load('35px ' + fontFamily, languages.join(''))
    c.font = '35px ' + fontFamily
    const lines: string[] = []
    for (const language of languages) {
      const line = lines.at(-1)
      const next = line + ' / ' + language
      if (!line || c.measureText(next).width > 760) lines.push(language)
      else lines[lines.length - 1] = next
    }
    block(64 + 54 * lines.length, () => {
      word('主语言', 72, 59, 34, gold)
      lines.forEach((line, i) => word(line, 248, 59 + i * 54, 35, light, 'left', 760))
    })
  }
  if (hasCollaboration(data)) {
    heading('协作记录', '', 3)
    const metrics: [string, string][] = []
    function add(value: number | undefined, label: string) {
      if (value !== undefined) metrics.push([count(value), label])
    }
    add(data.pulls, '发起 PR')
    add(data.merged, '本人 PR 已合并')
    add(data.merges, '执行合并 PR')
    add(data.reviewedPulls, '参与审查的 PR')
    add(data.comments, '行内评论')
    add(data.issues, '创建任务')
    for (let i = 0; i < metrics.length; i += 3) stats(metrics.slice(i, i + 3))
  }
  rule()
  block(111, () => word('代码奇旅    /    CODE ODYSSEY    ·    ' + data.year, 540, 46, 33, gold, 'center'))
  await document.fonts.load('36px ' + fontFamily, text.join('') + '代码奇旅贡献次数−')
  output.width = card.width
  output.height = card.height + blocks.reduce((height, block) => height + block.height, 0)
  box(0, 0, output.width, output.height, background)
  c.drawImage(card, 0, 0)
  c.translate(0, card.height)
  c.textBaseline = 'middle'
  for (const { height, paint } of blocks) {
    paint()
    c.translate(0, height)
  }
  return output
}
