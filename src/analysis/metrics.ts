import type { Condition, Metric } from '../content/types.js'
import type { Facts } from './facts.js'
import { classifyTitle } from './stories/title.js'

export type Values = Partial<Record<Metric, number>>

export function meets(values: Values, gates: Condition[]) {
  return gates.every(({ metric, min, max }) => {
    const value = values[metric]
    return value !== undefined && Number.isFinite(value) &&
      (min === undefined || value >= min) && (max === undefined || value <= max)
  })
}

export function metrics({ display: d, commits, complete }: Facts): Values {
  const values: Values = {
    repositories: d.repositories.length,
    commits: d.commits, activeDays: d.activeDays, streak: d.streak,
    pulls: d.pulls, merged: d.merged, reviewedPulls: d.reviewedPulls, reviews: d.reviews, comments: d.comments,
    additions: d.additions, deletions: d.deletions, changes: d.changes,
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
  return {
    ...values,
    languages: complete.commits ? d.languages.length : undefined,
    commitRepos: observed(groups.length),
    nightCommits: observed(night.length), nightDays: days(night),
    morningCommits: observed(morning.length), morningDays: days(morning),
    weekendCommits: observed(weekend.length), weekendDays: days(weekend),
    activeMonths: observed(new Set(commits.map(c => c.date.slice(0, 7))).size),
    distinctHours: observed(new Set(commits.map(c => c.hour)).size),
    peakDayCommits: exact ? Math.max(...d.days.map(day => day.commits)) : undefined,
    maxDailyRepos: exact ? Math.max(...d.days.map(day => day.repositories)) : undefined,
    focusRatio: exact ? Math.max(...groups) / d.commits : undefined,
    nightRatio: exact ? night.length / d.commits : undefined,
    fixCommits: count('fix'), featCommits: count('feat'), docsCommits: count('docs'),
    testCommits: count('test'), refactorCommits: count('refactor'),
  }
}
