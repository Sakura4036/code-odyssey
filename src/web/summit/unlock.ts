import type { Report } from '../../report/model.js'

const progress = new WeakMap<Report, { selected: string, revealed: number }>()

export function getUnlocks(report: Report) {
  let state = progress.get(report)
  if (!state) {
    state = { selected: report.primary.id, revealed: 0 }
    progress.set(report, state)
  }
  return state
}

export function availableTitles(report: Report) {
  return [report.primary, ...report.hidden.slice(0, getUnlocks(report).revealed)]
}
