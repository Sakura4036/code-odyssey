import { fontFamily } from './font.js'

type Context = CanvasRenderingContext2D
const punctuation = /[。，、！：；？）》」,.!?:;]/
const segments = new Intl.Segmenter('zh', { granularity: 'grapheme' })

export function lettering(c: Context, text: string, x: number, y: number, width: number, height: number,
  size: number, color: string, align: CanvasTextAlign = 'left', maxLines = 1, error = '卡面文字过长，无法完整排版。') {
  if (!text) return 0
  const chars = [...segments.segment(text)].map(s => s.segment)
  c.textAlign = align
  c.fillStyle = color
  c.textBaseline = 'alphabetic'
  for (; size >= 12; size--) {
    c.font = '400 ' + size + 'px ' + fontFamily
    const lines: string[] = []
    let start = 0
    const gap = Math.round(size * 1.28)
    while (start < chars.length && lines.length < maxLines) {
      let end = start
      while (end < chars.length && c.measureText(chars.slice(start, end + 1).join('')).width <= width) end++
      if (end === start) break
      while (end > start + 1 && punctuation.test(chars[end] ?? '')) end--
      lines.push(chars.slice(start, end).join(''))
      start = end
    }
    if (start < chars.length || size + gap * (lines.length - 1) > height) continue
    for (let i = lines.length - 1; i > 0; i--) {
      const pair = lines[i - 1] + lines[i]
      const glyphs = [...segments.segment(pair)].map(s => s.segment)
      let best = Infinity
      for (let n = 1; n < glyphs.length; n++) {
        if (punctuation.test(glyphs[n])) continue
        const left = glyphs.slice(0, n).join(''), right = glyphs.slice(n).join('')
        const a = c.measureText(left).width, b = c.measureText(right).width
        if (Math.max(a, b) > width) continue
        const penalty = /[a-zA-Z0-9]/.test(glyphs[n - 1]) && /[a-zA-Z0-9]/.test(glyphs[n]) ? 4 : 0
        const cost = Math.abs(a - b) / size + penalty - (/[。，、！？]/.test(glyphs[n - 1]) ? 8 : 0)
        if (cost < best) {
          best = cost
          lines[i - 1] = left
          lines[i] = right
        }
      }
    }
    const sample = c.measureText('年度')
    const baseline = y + (sample.actualBoundingBoxAscent - sample.actualBoundingBoxDescent - gap * (lines.length - 1)) / 2
    lines.forEach((line, i) => c.fillText(line.trim(), Math.round(x), Math.round(baseline + i * gap)))
    return size + gap * (lines.length - 1)
  }
  throw new Error(error)
}

export function habits(c: Context, scores: (number | null)[], axes: readonly string[], cx: number, cy: number, r: number) {
  type Point = [number, number]
  const point = (i: number, radius: number): Point =>
    [cx + Math.sin(i * Math.PI / 3) * radius, cy - Math.cos(i * Math.PI / 3) * radius]
  function path(points: Point[]) {
    c.beginPath()
    points.forEach(p => c.lineTo(...p))
    if (points.length > 2) c.closePath()
  }
  c.strokeStyle = '#e8cfff66'
  c.lineWidth = 2
  for (let ring = 1; ring <= 5; ring++) {
    path(axes.map((_, i) => point(i, r * ring / 5)))
    c.stroke()
  }
  axes.forEach((_, i) => {
    path([[cx, cy], point(i, r)])
    c.stroke()
  })
  const marks = scores.map((s, i) => s === null ? null : point(i, r * s / 100))
  const glow = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
  glow.addColorStop(0, '#ffe9a187')
  glow.addColorStop(1, '#ff92602e')
  c.fillStyle = glow
  c.strokeStyle = '#ffcf7b'
  c.lineWidth = 5
  if (marks.every(p => p !== null)) {
    path(marks)
    c.fill()
    c.stroke()
  } else {
    marks.forEach((p, i) => {
      const q = marks[(i + 1) % marks.length]
      if (!p || !q) return
      path([[cx, cy], p, q])
      c.fill()
      path([p, q])
      c.stroke()
    })
  }
  c.fillStyle = '#ffefb6'
  for (const p of marks) if (p) c.fillRect(p[0] - 6, p[1] - 6, 12, 12)
  axes.forEach((axis, i) => {
    const [x, y] = point(i, r + (i % 3 ? 37 : 28))
    const side = i % 3 !== 0
    const align = side ? (x > cx ? 'left' : 'right') : 'center'
    lettering(c, axis + ' ' + (scores[i] ?? '—'), x, y, 110, 34, 26, '#ffefdc', align)
  })
}
