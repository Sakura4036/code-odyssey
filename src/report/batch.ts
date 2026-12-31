import type { Report } from './model.js'

export function nextBatch(report: Report): Report {
  const { stories, reserve } = report
  if (!reserve.length) return report
  const rotated = [...reserve, ...stories]
  return { ...report, stories: rotated.slice(0, stories.length), reserve: rotated.slice(stories.length) }
}
