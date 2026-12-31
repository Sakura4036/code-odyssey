import { badge } from '../summit/badges.js'
import { axes } from '../summit/radar.js'
import { landscape } from './art.js'
import { ensureFont } from './font.js'
import { habits, lettering } from './layout.js'
import type { CardInput } from './types.js'

const trims = {
  silver: ['#a9dcff', '#5577b5', '#e2f8ff'],
  violet: ['#cba2ff', '#9872de', '#ead5ff'],
  gold: ['#ffc561', '#ce6938', '#fff0ac'],
  aurora: ['#90ffec', '#ab7bfe', '#fff5ad'],
}
const qualities = { rare: '稀有', epic: '史诗', legendary: '传说', hidden: '隐藏' }
const motifs = {
  star: ['...1...', '...2...', '..121..', '1223221', '..121..', '...2...', '...1...'],
  crystal: ['...3...', '..322..', '.32221.', '3222211', '.22211.', '..211..', '...1...'],
  crown: ['...3...', '3..2..3', '22.2.22', '2223222', '.21112.', '.33333.', '.11111.'],
  comet: ['.....23', '...223.', '.322...', '232..1.', '.2..1..', '1..1...', '.......'],
}

export async function drawCard(canvas: HTMLCanvasElement, input: CardInput): Promise<void> {
  await ensureFont(input)
  const { decor, title, stats, medals, format } = input
  const wide = format === 'wide', square = format === 'square'
  const w = canvas.width = wide ? 1920 : 1080
  const h = canvas.height = format === 'portrait' ? 1440 : 1080
  const c = canvas.getContext('2d')
  if (!c) throw new Error('浏览器无法绘制角色卡。')
  const floor = input.theme === 'night' ? '#101029' : '#27132f'
  const [rim, gem, pale] = trims[decor.trim]
  const margin = wide ? 95 : 72, right = wide ? 1090 : w - margin
  const width = right - margin
  const box = (x: number, y: number, width: number, height: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, width, height)
  }
  function ornament(x: number, y: number, scale: number) {
    motifs[decor.decoration].forEach((row, i) => {
      for (const [j, part] of [...row].entries()) {
        if (part !== '.') box(x + (j - 3.5) * scale, y + (i - 3.5) * scale, scale, scale, [gem, rim, pale][+part - 1])
      }
    })
  }
  c.imageSmoothingEnabled = false
  box(0, 0, w, h, floor)
  landscape(c, input, w, wide ? h : square ? 494 : 666)
  const top = wide ? 91 : 73
  lettering(c, 'CODE ODYSSEY  /  ' + input.year, margin, top, 464, 40, wide ? 34 : 28, '#fff2bc')
  box(w - margin - 237, top - 24, 250, 48, '#150f32aa')
  lettering(c, qualities[title.quality], w - margin, top, 85, 36, 32, pale, 'right')
  const tiers = { rare: 3, epic: 4, legendary: 5, hidden: 5 }
  for (let i = 0; i < tiers[title.quality]; i++) ornament(w - margin - 99 - i * 30, top, 3)

  const column = wide ? width : square ? 516 : 476
  lettering(c, title.quality === 'hidden' ? '隐藏称号' : '年度人格', margin, wide ? 161 : square ? 137 : 187,
    column, 40, wide ? 36 : 32, rim)
  c.save()
  c.shadowColor = '#632e51'
  c.shadowOffsetY = 6
  c.shadowOffsetX = 3
  lettering(c, title.name, margin, wide ? 248 : square ? 207 : 274, column, 124,
    wide ? 112 : square ? 80 : 92, '#ffebbc')
  c.restore()
  lettering(c, title.quip, margin, wide ? 330 : square ? 296 : 399, column,
    wide ? 50 : square ? 84 : 116, wide ? 44 : square ? 36 : 44, '#fff0df', 'left', 3)
  const reasonY = wide ? 380 : square ? 385 : 536
  const reasonHeight = lettering(c, title.description, margin + 20, reasonY, column - 20,
    wide ? 39 : square ? 76 : 116, wide ? 31 : square ? 28 : 32, '#bdedff', 'left', wide ? 1 : 3)
  box(margin, reasonY - Math.round(reasonHeight / 2), 5, reasonHeight, rim)

  const sy = wide ? 480 : square ? 503 : 713
  const half = square ? 67 : wide ? 75 : 82
  for (const y of [sy - half, sy + half]) box(margin, y, width, 2, rim + '66')
  const step = width / stats.length
  stats.forEach(({ value, label }, i) => {
    const x = margin + step * (i + .5)
    if (i) box(x - step / 2, sy - 38, 2, 76, rim + '55')
    lettering(c, value.toLocaleString('en-US'), x, sy - 19, step - 22, 60, square ? 48 : 58, '#ffdd94', 'center')
    lettering(c, label, x, sy + 34, step - 22, 34, 28, '#e3dced', 'center')
  })

  const cy = wide ? 773 : square ? 762 : 1050
  habits(c, input.radar, axes, wide ? 365 : square ? 288 : 313, cy, wide ? 165 : square ? 94 : 136)
  const spacing = square ? 112 : wide ? 130 : 150
  const size = square ? 88 : wide ? 96 : 112
  const left = wide ? 658 : square ? 533 : 583
  medals.forEach((medal, i) => {
    const y = cy + (i - (medals.length - 1) / 2) * spacing
    const x = left + size + 17
    c.drawImage(badge(medal), left, y - size / 2, size, size)
    lettering(c, medal.name, x, y - 24, right - x, 45, square ? 34 : 38, '#ffefda')
    lettering(c, medal.description, x, y + 27, right - x, square ? 54 : 64, 26, '#d9cfe6', 'left', 2)
  })

  const rule = square ? 942 : wide ? 989 : 1294
  box(margin, rule, width, 2, rim + '60')
  if (!wide) ornament(margin + width / 2, rule, 4)
  if (input.nickname) {
    lettering(c, input.nickname, margin + width / 2, (rule + h - 34) / 2, width - 12, h - rule - 40,
      wide ? 32 : 34, pale, 'center', 2, '昵称过长，请缩短后再下载。')
  }
  const prism = c.createLinearGradient(0, 0, w, h)
  ;[rim, pale, gem, rim, pale, gem, rim].forEach((color, i) => prism.addColorStop(i / 6, color))
  for (const inset of decor.border === 'single' ? [22] : [12, 22, 33]) {
    c.lineWidth = inset === 22 ? 5 : 2
    c.strokeStyle = inset === 22 ? decor.border === 'prism' ? prism : rim : inset === 12 ? gem : rim + '66'
    c.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset)
  }
  for (const x of [0, w]) for (const y of [0, h]) {
    c.save()
    c.translate(x, y)
    c.scale(x ? -1 : 1, y ? -1 : 1)
    box(13, 13, 44, 19, floor)
    box(13, 13, 19, 44, floor)
    box(20, 20, 88, 5, rim)
    box(20, 20, 5, 88, rim)
    box(35, 35, 35, 4, rim)
    box(35, 35, 4, 35, rim)
    ornament(24, 24, 5)
    ornament(49, 49, 2)
    box(110, 19, 7, 7, pale)
    box(19, 110, 7, 7, pale)
    c.restore()
  }
}
