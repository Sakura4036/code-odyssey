import type { Report } from '../../report/model.js'
import { availableTitles, getUnlocks } from '../summit/unlock.js'
import type { CardInput } from './types.js'

export function cardInput(
  report: Report, nickname: string, theme: CardInput['theme'], format: CardInput['format'],
): CardInput {
  const { facts, radar, representative } = report
  const { selected } = getUnlocks(report)
  const title = availableTitles(report).find(p => p.id === selected) ?? report.primary
  const stats: CardInput['stats'] = []
  function add(label: string, value: number | undefined) {
    if (value !== undefined && stats.length < 4) stats.push({ label, value })
  }
  if (facts.commits) {
    add('提交', facts.commits)
    add('活跃天数', facts.activeDays)
  }
  add('贡献仓库', facts.repositories.length)
  if (facts.pulls) add('发起 PR', facts.pulls)
  if (facts.reviewedPulls) add('审查 PR', facts.reviewedPulls)
  if (facts.commits) add('连续天数', facts.streak)
  if (facts.reviews) add('正式审查', facts.reviews)
  if (facts.comments) add('行内评论', facts.comments)
  if (facts.pulls) add('已合并 PR', facts.merged)
  return {
    year: facts.year, nickname, title, decor: report.decor[title.quality], stats, radar,
    medals: representative.filter(a => a.unlocked).slice(0, 3), theme, format,
  }
}
