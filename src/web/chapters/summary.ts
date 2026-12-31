import { formatCoverage, type DisplayFacts } from '../../analysis/facts.js'
import type { Report } from '../../report/model.js'
import { button, el } from '../dom.js'
import { lineNote } from './coverage.js'

const format = new Intl.NumberFormat('zh-CN')
const number = (value: number) => format.format(value)
const platformName = (id: string) => id === 'github' ? 'GitHub' : 'Gitee'

export function summary(report: Report): HTMLElement {
  const dialog = el('dialog', 'year-summary')
  dialog.setAttribute('aria-label', '年度汇总')
  const trigger = button('年度汇总', () => {
    if (!dialog.childElementCount) {
      const close = button('×', () => dialog.close(), 'summary-close')
      close.setAttribute('aria-label', '关闭年度汇总')
      const facts = report.facts
      dialog.append(el('div', 'summary-head',
        el('div', '', el('h2', '', facts.year, ' 年度汇总'), el('small', '', '截至 ', facts.asOf, ' · ', facts.timezone)),
        close), details(facts))
    }
    dialog.showModal()
  }, 'summary-trigger')
  trigger.setAttribute('aria-haspopup', 'dialog')
  return el('div', 'summary-wrapper', trigger, dialog)
}

type Item = [string, number | undefined]

function numbers(...items: Item[]) {
  const list = el('dl', 'summary-numbers')
  for (const [label, count] of items) {
    if (count !== undefined) list.append(el('div', '', el('dt', '', label), el('dd', '', number(count))))
  }
  return list
}

function monthly(months: number[]) {
  const chart = el('ol', 'summary-months')
  const peak = Math.max(...months, 1)
  for (const [i, count] of months.entries()) {
    const bar = el('i')
    bar.style.height = count ? Math.max(4, 100 * count / peak) + '%' : '0'
    bar.style.setProperty('--share', bar.style.height)
    const item = el('li', count === peak ? 'peak' : '', el('span', '', number(count)), el('div', '', bar), (i + 1) + '月')
    item.setAttribute('aria-label', (i + 1) + '月 ' + number(count) + ' 次贡献')
    chart.append(item)
  }
  return chart
}

const columns = [
  ['contributions', '贡献度'], ['commits', '提交'], ['issues', '创建任务'], ['pulls', '发起 PR'],
  ['merges', '执行合并 PR'], ['activeDays', '活跃天数'], ['changes', '变更行数'],
  ['merged', '本人 PR 已合并'], ['reviewedPulls', '参与审查的 PR'], ['comments', '行内评论'],
] as const
type Column = typeof columns[number][0]

function breakdown(facts: DisplayFacts, repositories: boolean) {
  const rows = repositories ? facts.repositories : facts.platforms
  const coverage = rows.some(row => row.lineCoverage?.eligible)
  const available = columns.filter(([key]) => (key === 'changes' && coverage) || rows.some(row => row[key] !== undefined))
  const label = repositories ? '贡献仓库' : '平台'
  const heading = el('tr', '', el('th', '', label))
  const body = el('tbody')
  const table = el('table', '', el('thead', '', heading), body)
  table.setAttribute('aria-label', label)
  const scroll = el('div', 'summary-scroll', table)
  scroll.tabIndex = 0
  scroll.setAttribute('aria-label', label + '数据')
  let selected: Column | undefined
  let descending = true
  const controls = new Map<Column, HTMLTableCellElement>()

  function draw(key?: Column) {
    descending = selected === key ? !descending : true
    selected = key
    const sorted = [...rows]
    if (key) {
      sorted.sort((a, b) => {
        const x = a[key], y = b[key]
        if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined)
        return descending ? y - x : x - y
      })
    }
    for (const [column, th] of controls) {
      if (column === key) th.setAttribute('aria-sort', descending ? 'descending' : 'ascending')
      else th.removeAttribute('aria-sort')
    }
    body.replaceChildren(...sorted.map(row => {
      const title = 'name' in row
        ? el('th', '', row.name, el('small', '', [...row.platforms.map(platformName), ...row.mainLanguages].join(' · ')))
        : el('th', '', platformName(row.platform))
      title.scope = 'row'
      return el('tr', '', title, ...available.map(([column]) => {
        const count = row[column]
        const cell = el('td', '', count === undefined ? '—' : number(count))
        if (column === 'changes' && row.lineCoverage?.eligible) cell.append(el('small', '', formatCoverage(row.lineCoverage)))
        return cell
      }))
    }))
    scroll.scrollTop = 0
  }

  for (const [column, title] of available) {
    const th = el('th')
    th.scope = 'col'
    if (repositories && ['contributions', 'commits', 'activeDays', 'changes'].includes(column) &&
        rows.some(row => row[column] !== undefined)) {
      th.append(button(title, () => draw(column)))
      controls.set(column, th)
    } else th.append(title)
    if (column === 'changes' && coverage) th.append(el('small', '', '行数覆盖率'))
    heading.append(th)
  }
  draw(repositories && controls.has('contributions') ? 'contributions' : undefined)
  return scroll
}

function details(facts: DisplayFacts) {
  const content = el('div', 'summary-content')
  content.tabIndex = 0
  const section = (title: string, ...nodes: HTMLElement[]) => {
    content.append(el('section', '', el('h3', '', title), ...nodes))
  }
  content.append(numbers(['贡献度', facts.contributions], ['贡献仓库', facts.repositories.length],
    ['活跃天数', facts.activeDays], ['最长连续天数', facts.streak]))
  section('年度贡献', el('p', 'summary-formula', '贡献度 = 提交数 + 创建任务数 + 发起 PR 数 + 执行合并 PR 数'),
    numbers(['提交', facts.commits], ['创建任务', facts.issues], ['发起 PR', facts.pulls], ['执行合并 PR', facts.merges]))
  if (facts.months.length) section('每月贡献', monthly(facts.months))
  const code = numbers(['合并提交', facts.mergeCommits], ['新增行数', facts.additions], ['删除行数', facts.deletions],
    ['变更行数', facts.changes], ['净增行数', facts.net])
  const note = lineNote(facts)
  const changes: HTMLElement[] = note ? [el('p', 'summary-formula', note)] : []
  if (facts.commits && code.childElementCount) changes.push(code)
  if (changes.length) section('代码变更', ...changes)
  if (facts.languages.length) {
    section('仓库主语言 · ' + facts.languages.length + ' 种', el('div', 'summary-tags',
      ...facts.languages.map(language => el('span', '', language))))
  }
  const work = numbers(['本人 PR 已合并', facts.merged], ['本人 PR 已关闭', facts.closed], ['本人 PR 进行中', facts.open],
    ['参与审查的 PR', facts.reviewedPulls], ['正式审查', facts.reviews], ['行内评论', facts.comments])
  if (work.childElementCount) section('协作', work)
  section('仓库明细', breakdown(facts, true))
  const platforms: HTMLElement[] = [breakdown(facts, false)]
  if (facts.platformOverlap !== undefined && facts.commits) {
    platforms.push(el('p', '', '两端共有 ', number(facts.platformOverlap), ' 次相同提交，去重后共 ', number(facts.commits), ' 次。'))
  }
  section('平台分项', ...platforms)
  const notes = [
    '只统计已核实的记录，两个平台算法相同。仓库按你确认的分组统计。仓库和平台分项可能重叠，加起来可能比全年总数多。',
    '选中仓库的任一远端分支里，作者关联到你账号的提交都算。年份看作者时间。完整 SHA 相同的提交只算一次，跨平台也一样。',
    '任务和 PR 按平台、仓库、操作和编号去重。你发起 PR 算一次，亲手合并再算一次。两次操作分别按发生时间计入对应年份。',
    '「本人 PR 已合并」看的是你今年发起的 PR 里，采集时已有多少个合并了，谁合的都算。',
    '审查和行内评论不加贡献度。同一个 PR 即使你审了好几轮，参与审查的 PR 数也只加一。',
  ]
  if (facts.changes !== undefined) notes.push('新增和删除相加得到变更行数，新增减去删除得到净增行数。合并提交算提交次数，不算增删。')
  if (facts.languages.length) notes.push('只统计有你提交且能确定主语言的仓库。仓库主语言不代表你具体写了哪种语言。')
  if (note) notes.unshift('行数覆盖率表示采集到的非合并提交里，有多少能同时查到新增和删除行数。只有这些提交参与行数统计。')
  if (facts.lineCoverage) notes.unshift('精简模式会参考 Gitee 动态，可能漏掉独立审查和部分提交。需要完整核对时，请用常规模式重新生成。')
  section('这些数字怎么算', ...notes.map(note => el('p', '', note)))
  return content
}
