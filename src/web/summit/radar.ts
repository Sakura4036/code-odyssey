import type { Report } from '../../report/model.js'
import { el } from '../dom.js'

export const axes = ['活跃', '持久', '探索', '协作', '专注', '夜行'] as const

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  return node
}

function point(i: number, radius: number) {
  const angle = i * Math.PI / 3
  return [141 + Math.sin(angle) * radius, 121 - Math.cos(angle) * radius]
}

export function radar({ radar: scores, facts }: Report) {
  const root = el('div', 'habit-chart')
  root.dataset.local = ''
  const tip = el('div', 'habit-tip')
  tip.hidden = true
  const chart = svg('svg', { id: 'radar', viewBox: '0 0 282 242', role: 'group', 'aria-label': '六维开发习惯' })
  const defs = svg('defs', {})
  const gradient = svg('linearGradient', { id: 'radar-fade', x1: '.1', x2: '.9', y1: '.2', y2: '.9' })
  gradient.append(svg('stop', { 'stop-color': '#ffe9a1', 'stop-opacity': .53 }),
    svg('stop', { offset: 1, 'stop-color': '#ff9260', 'stop-opacity': .18 }))
  defs.append(gradient)
  chart.append(defs)
  for (let ring = 1; ring <= 5; ring++) {
    chart.append(svg('polygon', { class: 'web', points: axes.map((_, i) => point(i, 81 * ring / 5).join(',')).join(' ') }))
  }
  const marks = svg('g', { class: 'radar-marks' })
  const points = scores.map((score, i) => score === null ? null : point(i, 81 * score / 100))
  const complete = !points.includes(null)
  if (complete) marks.append(svg('polygon', { points: points.join(' '), fill: 'url(#radar-fade)' }))
  for (const [i, p] of points.entries()) {
    chart.append(svg('path', { class: 'web', d: 'M141 121L' + point(i, 81).join(' ') }))
    const next = points[(i + 1) % points.length]
    if (p && next) {
      if (!complete) marks.append(svg('polygon', { points: '141,121 ' + p + ' ' + next, fill: 'url(#radar-fade)' }))
      marks.append(svg('path', { d: 'M' + p + 'L' + next, stroke: '#ffcf7b', 'stroke-width': 2.5 }))
    }
  }
  chart.append(marks)
  const night = facts.hours.slice(0, 5).reduce((sum, n) => sum + n, 0)
  const most = Math.max(0, ...facts.repositories.map(row => row.commits ?? 0))
  const details = [
    facts.activeDays === undefined ? '' : `活跃 ${facts.activeDays} 天`,
    facts.streak === undefined ? '' : `最长连续 ${facts.streak} 天`,
    `走过 ${facts.repositories.length} 个仓库`,
    [facts.pulls === undefined ? '' : `发起 ${facts.pulls} 个 PR`,
      facts.reviewedPulls === undefined ? '' : `参与审查 ${facts.reviewedPulls} 个 PR`].filter(Boolean).join('，'),
    `单仓最多 ${most} 次提交`, `凌晨 0–5 点提交 ${night} 次`,
  ]
  axes.forEach((label, i) => {
    const p = points[i]
    const [x, y] = point(i, 105)
    const value = scores[i] ?? '—'
    const hint = p ? details[i] || label + ' ' + value : label + '暂无数据'
    const axis = svg('g', { 'data-axis': i, tabindex: 0, role: 'img', 'aria-label': label + ' ' + value + '，' + hint })
    if (p) axis.append(svg('circle', { cx: p[0], cy: p[1], r: 3.7, fill: '#ffe6a6', stroke: '#865040' }))
    const text = svg('text', { x, y: y + 5, 'text-anchor': 'middle' })
    const number = svg('tspan', {})
    number.textContent = String(value)
    text.append(label + ' ', number)
    axis.append(svg('rect', { x: x - 42, y: y - 16, width: 84, height: 32, fill: 'transparent' }), text)
    const show = () => {
      tip.textContent = hint
      tip.hidden = false
    }
    const hide = () => { tip.hidden = true }
    axis.addEventListener('focus', show)
    axis.addEventListener('pointerenter', show)
    axis.addEventListener('blur', hide)
    axis.addEventListener('pointerleave', hide)
    axis.addEventListener('keydown', event => { if (event.key === 'Escape') hide() })
    chart.append(axis)
  })
  root.append(chart, tip)
  return root
}
