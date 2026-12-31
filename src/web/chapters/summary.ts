import type { DisplayFacts } from '../../analysis/facts.js'
import type { Report } from '../../report/model.js'
import { button, el } from '../dom.js'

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
    item.setAttribute('aria-label', (i + 1) + '月 ' + number(count) + ' 次提交')
    chart.append(item)
  }
  return chart
}

const columns = [
  ['commits', '提交'], ['activeDays', '活跃天数'], ['changes', '变更行数'],
  ['pulls', '发起 PR'], ['reviewedPulls', '参与审查的 PR'], ['comments', '行评'],
] as const
type Column = typeof columns[number][0]

function breakdown(facts: DisplayFacts, repositories: boolean) {
  const rows = repositories ? facts.repositories : facts.platforms
  const available = columns.filter(([key]) => rows.some(row => row[key] !== undefined)
    && (key !== 'activeDays' || facts.commits))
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
        return el('td', '', count === undefined ? '—' : number(count))
      }))
    }))
    scroll.scrollTop = 0
  }

  for (const [column, title] of available) {
    const th = el('th')
    th.scope = 'col'
    if (repositories && ['commits', 'activeDays', 'changes'].includes(column)) {
      th.append(button(title, () => draw(column)))
      controls.set(column, th)
    } else th.append(title)
    heading.append(th)
  }
  draw(repositories && controls.has('commits') ? 'commits' : undefined)
  return scroll
}

function details(facts: DisplayFacts) {
  const content = el('div', 'summary-content')
  content.tabIndex = 0
  const section = (title: string, ...nodes: HTMLElement[]) => {
    content.append(el('section', '', el('h3', '', title), ...nodes))
  }
  content.append(numbers(['贡献仓库', facts.repositories.length], ['提交', facts.commits],
    ['活跃天数', facts.activeDays], ['最长连续天数', facts.streak],
    ['新增行数', facts.additions], ['删除行数', facts.deletions], ['变更行数', facts.changes], ['净增行数', facts.net]))
  if (facts.months.length) section('每月提交', monthly(facts.months))
  if (facts.languages.length) {
    section('仓库主语言 · ' + facts.languages.length + ' 种', el('div', 'summary-tags',
      ...facts.languages.map(language => el('span', '', language))))
  }
  const work = numbers(['发起 PR', facts.pulls], ['已合并', facts.merged], ['已关闭', facts.closed], ['进行中', facts.open],
    ['参与审查的 PR', facts.reviewedPulls], ['正式审查', facts.reviews], ['行内评论', facts.comments])
  if (work.childElementCount) section('协作', work)
  section('仓库明细', breakdown(facts, true))
  const platforms: HTMLElement[] = [breakdown(facts, false)]
  if (facts.platformOverlap !== undefined && facts.commits) {
    platforms.push(el('p', '', '两端共有 ', number(facts.platformOverlap), ' 次相同提交，去重后共 ', number(facts.commits), ' 次。'))
  }
  if (facts.platforms.some(row => row.platform === 'gitee')) {
    platforms.push(el('p', '', 'Gitee 贡献度还包括创建任务、发起 PR 和合并 PR。这里的提交数只计代码提交。'))
  }
  section('平台分项', ...platforms)
  const notes = [
    '仓库按确认的分组统计。提交按完整 SHA 去重，仓库和平台分项可能重叠，相加可能高于全年总量。',
    '仅统计从所选仓库默认分支可追溯、作者已关联当前账号的提交。按作者时间归年，排除有多个父节点的合并提交。',
    '变更为新增与删除之和，净增为两者之差。',
    '主语言只统计有提交且归属明确的种类。',
    '「已合并」统计你发起且已合并的 PR，无论由谁执行合并。同一 PR 的多次审查和行评只计一次参与。',
  ]
  section('统计口径', ...notes.map(note => el('p', '', note)))
  return content
}
