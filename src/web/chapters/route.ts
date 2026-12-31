import type { Report } from '../../report/model.js'
import { nextBatch } from '../../report/batch.js'
import { button, el, safeCommitURL } from '../dom.js'
import type { Chapter } from '../navigation.js'
import { lineNote, lineRate } from './coverage.js'

type Data = Report['facts']
const format = (n: number) => n.toLocaleString('en-US')
const platform = (name: string) => name === 'github' ? 'GitHub' : 'Gitee'
const headline = (label: string, count: number, unit: string) =>
  el('h2', '', label + ' ', el('strong', '', format(count)), ' ' + unit)

function showScrollPosition(list: HTMLElement, signal: AbortSignal) {
  const track = el('div', 'route-scroll')
  const thumb = el('i')
  track.append(thumb)
  const wrapper = el('div', 'route-window')
  list.replaceWith(wrapper)
  wrapper.append(list, track)
  function update() {
    track.hidden = list.scrollHeight <= list.clientHeight + 1
    if (track.hidden) return
    const height = Math.max(12, list.clientHeight ** 2 / list.scrollHeight)
    thumb.style.height = height + 'px'
    thumb.style.top = list.scrollTop * (list.clientHeight - height) / (list.scrollHeight - list.clientHeight) + 'px'
  }
  const observer = new ResizeObserver(update)
  observer.observe(list)
  const changes = new MutationObserver(update)
  changes.observe(list, { childList: true })
  list.addEventListener('scroll', update, { signal })
  signal.addEventListener('abort', () => {
    changes.disconnect()
    observer.disconnect()
  })
}

function repos(data: Data) {
  const labels = { contributions: '贡献度', commits: '提交', activeDays: '活跃天数',
    changes: data.lineCoverage ? '已核实变更量' : '变更量', reviewedPulls: '参与审查的 PR 数' }
  type Field = keyof typeof labels
  const fields: Field[] = ['contributions', 'commits', 'activeDays', 'changes']
  const units = { contributions: '次', commits: '次', activeDays: '天', changes: '行', reviewedPulls: '个' }
  const reviewOnly = !data.contributions && !!data.reviewedPulls
  if (reviewOnly) fields.unshift('reviewedPulls')
  const controls = el('div', 'rail-sort')
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', '按所选指标降序排列')
  const list = el('div', 'rail-list')
  const details = el('output', 'rail-details')
  const split = el('div', 'rail-platforms')
  let selected: Data['repositories'][number] | undefined

  function select(row: Data['repositories'][number], pick: HTMLButtonElement, field: Field) {
    selected = row
    for (const option of list.children) option.setAttribute('aria-pressed', String(option === pick))
    const facts = [row.platforms.map(platform).join(' / ')]
    if (field === 'changes' && row.lineCoverage?.eligible) facts.push(lineRate(row))
    if (row.activeDays) facts.push('活跃 ' + format(row.activeDays) + ' 天')
    if (row.commits) facts.push('提交 ' + format(row.commits) + ' 次')
    if (row.issues) facts.push('创建 ' + format(row.issues) + ' 个任务')
    if (row.pulls) facts.push('发起 ' + format(row.pulls) + ' 个 PR')
    if (row.merges) facts.push('执行合并 ' + format(row.merges) + ' 次')
    if (row.reviewedPulls) facts.push('审查 ' + format(row.reviewedPulls) + ' 个 PR')
    if (row.mainLanguages.length) facts.push(row.mainLanguages.join(' / '))
    details.replaceChildren(el('bdi', '', row.name), ...facts.map(text => el('span', '', ' · ' + text)))
    details.scrollTop = 0
  }

  const options = new Map<Field, HTMLButtonElement>()
  function sort(field: Field) {
    for (const [key, option] of options) option.setAttribute('aria-pressed', String(key === field))
    const rows = [...data.repositories].sort((a, b) => (b[field] ?? -1) - (a[field] ?? -1))
    selected ??= rows[0]
    const max = rows[0][field] || 1
    const verified = field === 'changes' && data.lineCoverage
    list.style.setProperty('--rail-value-width', verified ? format(max).length + 'ch' : '')
    const choices = rows.map(row => {
      const pick = button('', () => select(row, pick, field))
      pick.title = row.name
      const name = row.name.split(' / ')[0].split('/').at(-1)!
      const bar = el('i')
      const value = row[field]
      bar.style.width = (value ?? 0) / max * 100 + '%'
      pick.append(el('span', '', name), bar, el('b', '', value === undefined ? '—' : format(value)))
      const rate = field === 'changes' && lineRate(row)
      pick.setAttribute('aria-label', row.name + '，' + labels[field] + (value === undefined ? '未知' : value + units[field]) +
        (rate ? '，' + rate : ''))
      return pick
    })
    list.replaceChildren(...choices)
    list.scrollTop = 0
    select(selected, choices[rows.indexOf(selected)], field)
    if (verified) {
      split.replaceChildren(...data.platforms.map(p => {
        const count = p.changes === undefined ? '—' : format(p.changes) + ' 行'
        return el('div', '', [platform(p.platform), count, lineRate(p)].filter(Boolean).join(' · '))
      }))
      return
    }
    split.textContent = labels[field] + '（' + units[field] + '）　' + data.platforms.map(p =>
      platform(p.platform) + '　' + (p[field] === undefined ? '—' : format(p[field]))).join('　 /　 ')
  }
  for (const field of fields) {
    if (!data.repositories.some(row => row[field] !== undefined)) continue
    const option = button(labels[field], () => sort(field))
    options.set(field, option)
    controls.append(option)
  }
  sort(reviewOnly ? 'reviewedPulls' : 'contributions')
  return [headline('走过', data.repositories.length, '个仓库'), el('div', 'chart rail-board', controls, list, details), split]
}

function lines(data: Data) {
  const result: HTMLElement[] = []
  const note = lineNote(data)
  const coverage = note && el('div', 'rail-platforms rail-coverage', note)
  if (data.net !== undefined && data.additions !== undefined && data.deletions !== undefined) {
    result.push(headline(data.net < 0 ? '净减' : '净增', Math.abs(data.net), '行'),
      el('div', 'rail-diff', el('span', 'added', '+' + format(data.additions)), el('span', 'removed', '−' + format(data.deletions))))
    if (coverage) result.push(coverage)
  }
  if (data.languages.length) {
    const labels = data.languages.map(name => el('span', '', name))
    if (result.length) result.push(el('div', 'chart', '仓库主语言 · ' + labels.length + ' 种', el('div', 'rail-labels', ...labels)))
    else result.push(headline('仓库主语言', labels.length, '种'), el('div', 'chart rail-labels', ...labels))
  }
  if (coverage && data.net === undefined) result.push(coverage)
  return result
}

function collaboration(data: Data) {
  const lead = data.pulls ? 'pulls' : data.issues ? 'issues' : data.merges ? 'merges' : 'reviewedPulls'
  const verb = { pulls: '发起', issues: '创建', merges: '执行合并', reviewedPulls: '参与审查' }
  const result = [headline(verb[lead], data[lead]!, lead === 'issues' ? '个任务' : '个 PR')]
  if (data.pulls) {
    const track = el('div', 'forest-track')
    const labels = el('div', 'forest-key')
    for (const [label, value, tone] of [['本人 PR 已合并', data.merged, 'added'], ['已关闭', data.closed, 'removed'], ['进行中', data.open, 'pending']] as const) {
      if (value === undefined) continue
      if (value > 0) {
        const section = el('i', tone)
        section.style.flexGrow = String(value)
        track.append(section)
      }
      labels.append(el('span', tone, label + ' ' + format(value)))
    }
    if (labels.childElementCount) result.push(el('div', 'chart', track, labels))
  }
  const stats = el('div', 'forest-stats')
  function stat(label: string, count: number | undefined, unit: string) {
    if (count !== undefined) stats.append(el('div', '', el('b', '', format(count) + ' ' + unit), label))
  }
  if (lead !== 'issues') stat('创建任务', data.issues, '个')
  if (lead !== 'merges') stat('执行合并 PR', data.merges, '个')
  if (lead !== 'reviewedPulls') stat('参与审查的 PR', data.reviewedPulls, '个')
  stat('正式审查', data.reviews, '次')
  stat('行内评论', data.comments, '条')
  if (stats.childElementCount) result.push(stats)
  return result
}

function anecdote(story: Report['stories'][number]) {
  const item = el('div', 'forest-anecdote', story.text)
  if (story.date && !story.text.includes(story.date)) item.prepend(el('time', '', story.date))
  for (const quote of story.quotes) {
    const url = safeCommitURL(quote.url)
    const title = quote.title || '查看原提交'
    if (url) {
      const link = el('a', '', title)
      link.href = url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      item.append(link)
    } else if (quote.title) item.append(el('span', '', quote.title))
  }
  return item
}

export function routeChapters(report: Report): Chapter[] {
  const data = report.facts
  const route: Chapter[] = []
  let current = report
  function add(id: string, label: string, scene: number, draw: (facts: Data) => HTMLElement[]) {
    const index = route.length
    route.push({ id, label, scene, render(_, nav) {
      const page = el('article', 'route', el('div', 'kicker', scene === 2 ? '山间列车' : '萤火森林'), ...draw(data))
      const list = page.querySelector<HTMLElement>('.rail-list, .forest-stories')
      if (list) {
        list.dataset.local = ''
        list.tabIndex = 0
        showScrollPosition(list, nav.signal)
      }
      const next = route[index + 1]?.id
      page.append(button(next === 'lines' ? '看代码' : next === 'collaboration' || (scene === 2 && next === 'stories')
        ? '进入森林' : next === 'stories' ? '追萤火虫' : '登雪岭', nav.next, 'primary'))
      return page
    } })
  }
  if (data.repositories.length) add('repos', '仓库足迹', 2, repos)
  if (data.net !== undefined || data.languages.length) add('lines', '代码与语言', 2, lines)
  if (data.pulls || data.issues || data.merges || data.reviewedPulls) add('collaboration', '协作记录', 3, collaboration)
  if (report.stories.length) add('stories', '年度趣事', 3, () => {
    const list = el('div', 'forest-stories', ...current.stories.map(anecdote))
    const header = el('div', 'forest-heading', el('h2', '', '年度趣事'))
    list.setAttribute('aria-live', 'polite')
    if (current.reserve.length) header.append(button('换一批', () => {
      current = nextBatch(current)
      list.replaceChildren(...current.stories.map(anecdote))
      list.scrollTop = 0
    }))
    return [header, list]
  })
  return route
}
