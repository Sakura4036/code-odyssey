import type { Report } from '../../report/model.js'
import { button, chapterCaption, el } from '../dom.js'
import type { Chapter } from '../navigation.js'

const ramp = ['#30273b', '#6c403b', '#a55a39', '#d7893e', '#ffb951', '#ffec9c']
const count = (n: number) => n.toLocaleString('zh-CN')
const pad = (n: number) => String(n).padStart(2, '0')

function stats(...items: [string, string][]) {
  return el('div', 'port-stats', ...items.map(([value, label]) =>
    el('div', '', el('b', '', value), el('small', '', label))))
}

function move(event: KeyboardEvent, cells: HTMLButtonElement[], step: number) {
  const index = cells.findIndex(cell => cell === event.target)
  const keys: Record<string, number> = {
    ArrowLeft: index - step, ArrowRight: index + step, ArrowUp: index - 1, ArrowDown: index + 1,
    Home: 0, End: cells.length - 1,
  }
  if (Object.hasOwn(keys, event.key)) {
    event.preventDefault()
    cells[keys[event.key]]?.focus()
  }
}

const calendar: Chapter = {
  id: 'calendar', label: '贡献日历', scene: 1,
  render({ facts }, navigation) {
    const { days, year } = facts
    const offset = (new Date(Date.UTC(year, 0, 1)).getUTCDay() + 6) % 7
    const length = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000
    const weeks = Math.ceil((offset + length) / 7)
    const output = el('output')
    const key = el('span', 'cal-key', '少', ...ramp.map(color => {
      const swatch = el('i')
      swatch.style.background = color
      return swatch
    }), '多')
    key.setAttribute('aria-label', '颜色越亮，贡献越多')
    const grid = el('div', 'calendar')
    grid.setAttribute('role', 'group')
    grid.setAttribute('aria-label', year + ' 年贡献日历，方向键切换日期')
    grid.style.gridTemplateColumns = `repeat(${weeks}, minmax(0, 1fr))`
    const tip = el('div', 'daytip')
    tip.id = 'daytip'
    tip.hidden = true
    tip.setAttribute('aria-hidden', 'true')
    const labels = el('div', 'port-line', ...[1, 4, 7, 10, 12].map(month => el('span', '', pad(month) + ' 月')))
    const chart = el('div', 'chart port-calendar', el('div', 'port-line', output, key), grid, labels, tip)
    chart.dataset.local = ''
    const levels = [...new Set(days.map(day => day.contributions).filter(Boolean))].sort((a, b) => a - b)
    const cells = days.map(({ date, contributions }, i) => {
      const cell = el('button')
      cell.type = 'button'
      cell.tabIndex = -1
      cell.dataset.date = date
      cell.dataset.day = String(i)
      const level = contributions ? levels.length === 1 ? 5 : 1 + Math.round(4 * levels.indexOf(contributions) / (levels.length - 1)) : 0
      cell.style.backgroundColor = ramp[level]
      cell.style.setProperty('--delay', Math.floor((offset + i) / 7) * 8 + 'ms')
      cell.setAttribute('aria-label', `${year} 年 ${Number(date.slice(5, 7))} 月 ${Number(date.slice(8))} 日　${count(contributions)} 次贡献`)
      return cell
    })
    for (let i = 0; i < offset; i++) grid.append(el('i'))
    grid.append(...cells)
    for (let i = offset + days.length; i < weeks * 7; i++) grid.append(el('i'))
    let selected: HTMLButtonElement | undefined
    function select(cell: HTMLButtonElement, popup = true) {
      if (cell !== selected) {
        if (selected) {
          selected.tabIndex = -1
          selected.setAttribute('aria-pressed', 'false')
        }
        selected = cell
        cell.tabIndex = 0
        cell.setAttribute('aria-pressed', 'true')
        output.value = cell.getAttribute('aria-label')!
      }
      tip.hidden = !popup
      if (!popup) return
      tip.textContent = output.value
      const box = cell.getBoundingClientRect()
      const container = chart.getBoundingClientRect()
      const center = box.left + box.width / 2
      const margin = tip.offsetWidth / 2 + 8
      const x = Math.min(innerWidth - margin, Math.max(margin, center))
      tip.style.left = (x - container.left) + 'px'
      tip.style.top = (box.top - container.top - 10) + 'px'
      tip.style.setProperty('--arrow', (center - x + tip.offsetWidth / 2) + 'px')
    }
    select(cells.find(cell => cell.dataset.date === facts.peakDay) ?? cells[0], false)
    grid.addEventListener('pointerover', event => {
      if (event.pointerType === 'mouse' && event.target instanceof HTMLButtonElement) select(event.target)
    })
    grid.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse') {
        event.preventDefault()
        grid.setPointerCapture(event.pointerId)
      }
      if (event.target instanceof HTMLButtonElement) select(event.target)
    })
    grid.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') return
      const hit = document.elementFromPoint(event.clientX, event.clientY)
      if (hit instanceof HTMLButtonElement && grid.contains(hit)) select(hit)
    })
    grid.addEventListener('focusin', event => {
      if (event.target instanceof HTMLButtonElement) select(event.target)
    })
    for (const name of ['pointerleave', 'pointercancel', 'focusout']) {
      grid.addEventListener(name, () => { tip.hidden = true })
    }
    grid.addEventListener('keydown', event => {
      if (event.key === 'Escape') tip.hidden = true
      move(event, cells, 7)
    })
    const summary = stats([`${facts.activeDays} 天`, '活跃天数'], [`${facts.streak} 天`, '最长连续'],
      [`${facts.peakMonth} 月`, '最忙月份'])
    return el('article', 'port', chapterCaption('calendar'),
      el('h2', '', '年度贡献度 ', el('strong', '', count(facts.contributions!)), ' 次'), chart, summary,
      button(hasClock(facts) ? '看提交时间' : '看仓库排行', navigation.next, 'primary'))
  },
}

const clock: Chapter = {
  id: 'clock', label: '提交时钟', scene: 1,
  render({ facts }, navigation) {
    const { hours, peakHour } = facts
    const output = el('output')
    const grid = el('div', 'clock')
    grid.setAttribute('role', 'group')
    grid.setAttribute('aria-label', '每小时提交次数，方向键切换时段')
    let selected = -1
    function select(hour: number) {
      if (hour === selected) return
      selected = hour
      for (const [index, cell] of cells.entries()) {
        cell.tabIndex = index === hour ? 0 : -1
        cell.setAttribute('aria-pressed', String(index === hour))
      }
      output.value = cells[hour].getAttribute('aria-label')!
      document.dispatchEvent(new CustomEvent('odyssey:hour', { detail: hour }))
    }
    const max = Math.max(...hours)
    const cells = hours.map((n, hour) => {
      const cell = button('', () => select(hour))
      cell.dataset.hr = String(hour)
      cell.setAttribute('aria-label', `${pad(hour)}:00 – ${pad(hour + 1)}:00　${count(n)} 次提交`)
      const bar = el('i')
      bar.style.height = (100 * n / max) + '%'
      cell.append(bar)
      cell.addEventListener('focus', () => select(hour))
      return cell
    })
    grid.append(...cells)
    grid.addEventListener('keydown', event => move(event, cells, 1))
    select(peakHour!)
    const ticks = el('div', 'port-line', ...[0, 4, 8, 12, 16, 20, 24].map(h => el('span', '', pad(h) + ':00')))
    const chart = el('div', 'chart port-clock', output, grid, ticks)
    chart.dataset.local = ''
    const total = (start: number, end: number) => hours.slice(start, end).reduce((sum, n) => sum + n, 0)
    const summary = stats([count(total(5, 9)) + ' 次', '清晨 05–09'], [count(total(9, 18)) + ' 次', '白天 09–18'],
      [count(total(18, 24) + total(0, 5)) + ' 次', '夜晚 18–05'])
    return el('article', 'port', chapterCaption('clock'),
      el('h2', '', '提交高峰 ', el('strong', '', pad(peakHour!) + ':00')), chart, summary,
      button('看仓库排行', navigation.next, 'primary'))
  },
}

function hasClock(facts: Report['facts']) {
  return !!facts.commits && facts.hours.length === 24 && facts.peakHour !== undefined
}

export function portChapters({ facts }: Report): Chapter[] {
  const chapters = []
  if (facts.contributions && facts.days.length && facts.activeDays && facts.streak && facts.peakMonth) chapters.push(calendar)
  if (hasClock(facts)) chapters.push(clock)
  return chapters
}
