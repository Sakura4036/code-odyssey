import type { DisplayFacts as Data } from '../../analysis/facts.js'

export function hasCalendar(facts: Data) {
  return !!(facts.contributions && facts.days.length && facts.activeDays && facts.streak && facts.peakMonth)
}

export function hasClock(facts: Data) {
  return !!facts.commits && facts.hours.length === 24 && facts.peakHour !== undefined
}

export function calendarGrid({ year, days }: Data) {
  const offset = (new Date(Date.UTC(year, 0, 1)).getUTCDay() + 6) % 7
  const levels = [...new Set(days.map(day => day.contributions).filter(Boolean))].sort((a, b) => a - b)
  const intensity = days.map(({ contributions }) =>
    !contributions ? 0 : levels.length === 1 ? 5 : 1 + Math.round(4 * levels.indexOf(contributions) / (levels.length - 1)))
  return { offset, intensity }
}

export function periods(hours: number[]): [string, string][] {
  const total = (start: number, end: number) => hours.slice(start, end).reduce((sum, n) => sum + n, 0)
  const count = (n: number) => n.toLocaleString('zh-CN') + ' 次'
  return [[count(total(5, 9)), '清晨 05–09'], [count(total(9, 18)), '白天 09–18'],
    [count(total(18, 24) + total(0, 5)), '夜晚 18–05']]
}

export function defaultRanking(data: Data) {
  return !data.contributions && data.reviewedPulls ? 'reviewedPulls' : 'contributions'
}

export function rankedRepositories(data: Data, field: 'contributions' | 'commits' | 'activeDays' | 'changes' | 'reviewedPulls') {
  return [...data.repositories].sort((a, b) => (b[field] ?? -1) - (a[field] ?? -1))
}

export function hasCollaboration(data: Data) {
  return !!(data.pulls || data.issues || data.merges || data.reviewedPulls)
}
