import type { Condition, Metric } from '../content/types.js'
import type { DisplayFacts, Facts } from './facts.js'
import { classifyTitle } from './stories/title.js'

export type Values = Partial<Record<Metric, number>>

export function describePersona(template: string, values: Values, complete?: Facts['complete']) {
  return template.replace(/( ?)\{(\w+)\}/g, (_, space: string, key: Metric) => {
    const value = values[key]!
    if (key === 'nightRatio' || key === 'focusRatio') {
      return space + value.toLocaleString('zh-CN', { style: 'percent', maximumFractionDigits: 1, roundingMode: 'floor' })
    }
    const count = value.toLocaleString('zh-CN')
    if (!complete) return space + count
    const exact = key === 'reviewedPulls' ? complete.reviews && complete.comments
      : key === 'comments' ? complete.comments
      : key === 'pulls' || key === 'merged' ? complete.pulls
      : key === 'activeDays' || key === 'contributions' ? complete.contributions
      : complete.commits
    return exact ? space + count : '至少 ' + count
  })
}

export function meets(values: Values, gates: Condition[]) {
  return gates.every(({ metric, min, max }) => {
    const value = values[metric]
    return value !== undefined && Number.isFinite(value) &&
      (min === undefined || value >= min) && (max === undefined || value <= max)
  })
}

export function commitPeaks(commits: Facts['commits']) {
  const days = new Map<string, { date: string, commits: number, groups: Set<string> }>()
  for (const { date, groupKeys } of commits) {
    const day = days.get(date) ?? { date, commits: 0, groups: new Set<string>() }
    day.commits++
    for (const key of groupKeys) day.groups.add(key)
    days.set(date, day)
  }
  if (!days.size) return undefined
  const rows = [...days.values()]
  return {
    busiest: rows.reduce((a, b) => a.commits >= b.commits ? a : b),
    widest: rows.reduce((a, b) => a.groups.size >= b.groups.size ? a : b),
  }
}

export function displayMetrics(d: DisplayFacts): Values {
  const peak = (numbers: number[]) => numbers.length ? Math.max(...numbers) : undefined
  return {
    repositories: d.repositories.length, contributions: d.contributions,
    commits: d.commits, activeDays: d.activeDays, streak: d.streak,
    issues: d.issues, merges: d.merges, mergeCommits: d.mergeCommits,
    pulls: d.pulls, merged: d.merged, reviewedPulls: d.reviewedPulls, reviews: d.reviews, comments: d.comments,
    additions: d.additions, deletions: d.deletions, changes: d.changes,
    monthlyFloor: d.months.length === 12 ? Math.min(...d.months) : undefined,
    peakMonthContributions: peak(d.months),
    peakDayContributions: peak(d.days.map(day => day.contributions)),
    peakDayGroups: peak(d.days.map(day => day.repositories)),
    peakRepoContributions: peak(d.repositories.flatMap(repo => repo.contributions ?? [])),
    distinctHours: d.hours.length ? d.hours.filter(Boolean).length : undefined,
  }
}

export function metrics({ display: d, commits, complete }: Facts): Values {
  const values: Values = {
    ...displayMetrics(d),
    activeMonths: complete.contributions ? d.months.filter(Boolean).length : undefined,
  }
  if (complete.lines && d.deletions !== undefined) values.zeroDeletions = Number(d.deletions === 0)
  if (d.commits === undefined) return values

  const observed = (n: number) => n || complete.commits ? n : undefined
  const night = commits.filter(c => c.hour < 5)
  const morning = commits.filter(c => c.hour >= 5 && c.hour < 9)
  const weekend = commits.filter(c => [0, 6].includes(new Date(c.date).getUTCDay()))
  const days = (items: typeof commits) => observed(new Set(items.map(c => c.date)).size)
  const titles = commits.map(c => classifyTitle(c.title))
  const count = (kind: typeof titles[number]) => observed(titles.filter(title => title === kind).length)
  const groups = d.repositories.flatMap(repo => repo.commits ? [repo.commits] : [])
  const exact = complete.commits && d.commits > 0
  const peaks = exact ? commitPeaks(commits) : undefined
  return {
    ...values,
    languages: complete.commits ? d.languages.length : undefined,
    commitRepos: observed(groups.length),
    nightCommits: observed(night.length), nightDays: days(night),
    morningCommits: observed(morning.length), morningDays: days(morning),
    weekendCommits: observed(weekend.length), weekendDays: days(weekend),
    distinctHours: observed(new Set(commits.map(c => c.hour)).size),
    peakDayCommits: peaks?.busiest.commits,
    maxDailyRepos: peaks?.widest.groups.size,
    focusRatio: exact ? Math.max(...groups) / d.commits : undefined,
    nightRatio: exact ? night.length / d.commits : undefined,
    fixCommits: count('fix'), featCommits: count('feat'), docsCommits: count('docs'),
    testCommits: count('test'), refactorCommits: count('refactor'),
  }
}
