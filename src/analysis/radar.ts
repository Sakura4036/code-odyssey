import type { Facts } from './facts.js'

function scale(value: number, target: number) {
  return 1 - Math.exp(-value / target)
}

function projectHabits({ commits, complete }: Facts) {
  if (!complete.commits || !commits.length) return
  const groups = new Map<string, { count: number, dates: Set<string>, languages: Set<string> }>()
  for (const commit of commits) {
    for (const key of commit.groupKeys) {
      const group = groups.get(key) ?? { count: 0, dates: new Set<string>(), languages: new Set<string>() }
      group.count++
      group.dates.add(commit.date)
      if (commit.language && commit.language !== '其他') group.languages.add(commit.language)
      groups.set(key, group)
    }
  }
  let best: { score: number, days: number, share: number } | undefined
  const languages = new Set<string>()
  for (const { count, dates, languages: names } of groups.values()) {
    if (dates.size >= 2) for (const name of names) languages.add(name)
    const share = count / commits.length
    const score = scale(dates.size, 30) * Math.sqrt(share)
    if (!best || score > best.score) best = { score, days: dates.size, share }
  }
  return { best, languages: languages.size }
}

export function habits(facts: Facts, night?: { score: number, detail: { description: string } }) {
  const { display: d, complete } = facts
  const radar: (number | null)[] = []
  const radarDetails: string[][] = []
  function axis(value: number | undefined, ...lines: string[]) {
    radar.push(value === undefined ? null : Math.round(100 * value))
    radarDetails.push(value === undefined ? [] : lines)
  }

  if (complete.contributions && d.activeDays !== undefined && d.contributions !== undefined) {
    const weeks = new Set(d.days.flatMap((day, i) => day.contributions ? [Math.floor(i / 7)] : [])).size
    const months = d.months.filter(Boolean).length
    const streak = d.streak ?? 0
    axis(scale(d.activeDays, 75) * (0.75 + 0.25 * scale(d.contributions, 300)),
      '活跃 ' + d.activeDays + ' 天', '贡献 ' + d.contributions.toLocaleString('zh-CN') + ' 次')
    axis(0.6 * weeks / 53 + 0.2 * months / 12 + 0.2 * Math.min(streak / 30, 1),
      '活跃 ' + months + ' 个月，' + weeks + ' 周', '最长连续 ' + streak + ' 天')
  } else {
    axis(undefined)
    axis(undefined)
  }

  const repos = d.repositories.length
  const repeated = d.repositories.filter(r => (r.activeDays ?? 0) >= 2 || (r.reviewedPulls ?? 0) >= 2).length
  const breadth = 0.25 * Math.max(0, repos - 1) + 0.75 * Math.max(0, repeated - 1)
  const projects = projectHabits(facts)
  const languages = projects?.languages ?? 0
  const knownRepos = complete.contributions && complete.reviews && complete.comments
  const exploration = scale(breadth + 0.75 * Math.max(0, languages - 1), 6)
  axis(knownRepos || exploration > 0 ? exploration : undefined,
    (knownRepos ? '' : '至少') + '参与 ' + repos + ' 个仓库', (knownRepos ? '' : '至少') + '多次参与 ' + repeated + ' 个',
    ...(languages > 1 ? ['跨天提交涉及 ' + languages + ' 种主语言'] : []))

  const prs = new Set<string>()
  for (const events of [facts.pulls, facts.merges, facts.reviews, facts.comments]) {
    for (const event of events) prs.add([event.platform, event.repoId, event.number].join(':'))
  }
  const knownPRs = complete.pulls && complete.reviews && complete.comments && complete.merges
  const actions: string[] = []
  function action(label: string, count: number | undefined, exact: boolean) {
    if (count !== undefined) actions.push(label + (exact ? ' ' : '至少 ') + count + ' 个 PR')
  }
  action('发起', d.pulls, complete.pulls)
  action('参与审查', d.reviewedPulls, complete.reviews && complete.comments)
  action('合并', d.merges, complete.merges)
  axis(knownPRs || prs.size ? scale(prs.size, 50) : undefined, ...actions)

  const top = projects?.best
  if (top) {
    const percent = top.share.toLocaleString('zh-CN', { style: 'percent', maximumFractionDigits: 1 })
    axis(top.score, '同一仓库提交 ' + top.days + ' 天', '占全年提交 ' + percent)
  } else axis(undefined)
  axis(night?.score, ...(night?.detail.description.split('，') ?? []))
  return { radar, radarDetails }
}
