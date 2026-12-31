import { content, type Metric, type PersonaRule, type Quality } from '../content/index.js'
import type { Facts } from './facts.js'
import { meets, metrics, type Values } from './metrics.js'

function scale(count: number, target: number) {
  return 1 - Math.exp(-count / target)
}

function portion(numerator?: number, denominator?: number) {
  if (numerator === undefined || !denominator) return undefined
  return Math.min(1, numerator / denominator)
}

function strength(metric: Metric, v: Values, facts: Facts) {
  const n = v[metric]!
  const absolute = (amount: number, target: number, ratio?: number, sample = amount) => {
    const volume = scale(amount, target)
    const confidence = Math.sqrt(sample / (sample + 5))
    const score = 100 * confidence * (ratio === undefined ? volume : 0.55 * volume + 0.45 * ratio)
    return { score: Math.round(score * 100) / 100, amount, ratio, confidence }
  }
  const total = facts.complete.commits ? v.commits : undefined
  const participation = facts.complete.pulls && facts.complete.reviews && facts.complete.comments &&
    v.pulls !== undefined && v.reviewedPulls !== undefined
    ? v.pulls + v.reviewedPulls : undefined
  switch (metric) {
    case 'nightDays': return absolute(n, 16, v.nightRatio)
    case 'morningDays': return absolute(n, 16, portion(v.morningCommits, total))
    case 'weekendDays': return absolute(n, 24, portion(v.weekendCommits, total))
    case 'activeDays': {
      const elapsed = 1 + (Date.parse(facts.display.asOf) - Date.UTC(facts.display.year, 0, 1)) / 86400000
      return absolute(n, 80, portion(n, elapsed))
    }
    case 'activeMonths': return absolute(n, 12, portion(n, 12))
    case 'contributions': return absolute(n, 180, undefined, 1)
    case 'focusRatio': return absolute(v.commits!, 200, n, new Set(facts.commits.map(c => c.date)).size)
    case 'streak': return absolute(n, 60, portion(n, v.activeDays))
    case 'peakDayCommits': return absolute(n, 25, portion(n, total))
    case 'commitRepos': return absolute(n, 5, v.focusRatio === undefined ? undefined : 1 - v.focusRatio, v.commits)
    case 'languages': return absolute(n, 6, portion(n, v.commitRepos))
    case 'pulls': return absolute(n, 42, portion(n, participation))
    case 'merged': return absolute(n, 18, facts.complete.pulls ? portion(n, v.pulls) : undefined)
    case 'reviewedPulls': return absolute(n, 15, portion(n, participation))
    case 'comments': {
      const events = facts.complete.reviews && facts.complete.comments && v.reviews !== undefined ? n + v.reviews : undefined
      return absolute(n, 48, portion(n, events), v.reviewedPulls)
    }
    case 'fixCommits':
    case 'featCommits':
    case 'refactorCommits':
    case 'testCommits':
    case 'docsCommits':
      return absolute(n, 45, portion(n, total))
    default: return absolute(n, 40)
  }
}

function radar(v: Values, complete: Facts['complete']) {
  function axis(...observations: (number | undefined)[]) {
    const known = observations.filter(value => value !== undefined)
    if (!known.length) return null
    return Math.round(100 * known.reduce((total, value) => total + value, 0) / known.length)
  }
  function magnitude(count: number | undefined, target: number) {
    return count === undefined ? undefined : scale(count, target)
  }
  return [
    complete.contributions ? axis(magnitude(v.activeDays, 80), magnitude(v.contributions, 200)) : null,
    axis(magnitude(v.streak, 20), magnitude(v.activeMonths, 6)),
    axis(magnitude(v.repositories, 5), magnitude(v.languages, 4)),
    axis(magnitude(v.pulls, 16), magnitude(v.reviewedPulls, 20), magnitude(v.reviews, 25), magnitude(v.comments, 40)),
    axis(v.focusRatio === undefined ? undefined : v.focusRatio * scale(v.commits!, 15)),
    axis(v.nightRatio === undefined ? undefined : v.nightRatio * scale(v.nightDays!, 12)),
  ]
}

function quality(rule: PersonaRule, values: Values): Exclude<Quality, 'hidden'> {
  if (meets(values, rule.tiers.legendary)) return 'legendary'
  if (meets(values, rule.tiers.epic)) return 'epic'
  return 'rare'
}

export function personality(facts: Facts, rules: PersonaRule[] = content.personas) {
  const values = metrics(facts)
  const ranked = rules.map(rule => {
    const eligible = meets(values, rule.gates)
    const evidence = rule.gates.map(gate => ({ ...gate, value: values[gate.metric] }))
    const result = eligible ? strength(rule.gates[0].metric, values, facts) : { score: 0 }
    return { rule, id: rule.id, eligible, evidence, ...result }
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, 'en'))
  const qualified = ranked.filter(r => r.eligible)
  if (!qualified.length) throw new Error('没有可用于人格评选的贡献记录。')
  const { rule } = qualified[0]
  const { id, name, description, quip } = rule
  const primary = { id, name, description, quip, quality: quality(rule, values) }
  const traits = [...new Set(qualified.map(item => item.rule.description))].slice(0, 5)
  const scores = ranked.map(({ rule: _, ...entry }) => entry)
  return { primary, traits, radar: radar(values, facts.complete), scores }
}
