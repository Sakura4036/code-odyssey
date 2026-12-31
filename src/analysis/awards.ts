import { content, type AwardRule, type Condition } from '../content/index.js'
import { rarities } from '../content/types.js'
import type { Facts } from './facts.js'
import { meets, metrics } from './metrics.js'

export interface Achievement {
  id: string
  name: string
  description: string
  clue: string
  rarity: AwardRule['rarity']
  unlocked: boolean
}

export interface HiddenPersona {
  id: string
  name: string
  description: string
  quip: string
  quality: 'hidden'
}

export interface AwardProof extends Condition {
  value: number
}

export function selectRepresentative(
  achievements: readonly Achievement[], rules: readonly AwardRule[] = content.awards,
): Achievement[] {
  const metricsById = new Map(rules.map(rule => [rule.id, rule.gates[0].metric]))
  const seen = new Set<string>()
  const selected: Achievement[] = []
  for (const rarity of rarities) {
    const tier = achievements.filter(a => a.unlocked && a.rarity === rarity)
      .sort((a, b) => a.id.localeCompare(b.id, 'en'))
    const repeats: Achievement[] = []
    for (const badge of tier) {
      const metric = metricsById.get(badge.id) ?? badge.id
      if (seen.has(metric)) repeats.push(badge)
      else selected.push(badge)
      seen.add(metric)
    }
    selected.push(...repeats)
    if (selected.length >= 6) break
  }
  return selected.slice(0, 6)
}

export function awards(facts: Facts) {
  const values = metrics(facts)
  const proofs: Record<string, AwardProof[]> = {}
  const achievements: Achievement[] = []
  const hidden: HiddenPersona[] = []
  for (const rule of content.awards) {
    const { id, name, description, rarity, clue, gates } = rule
    const unlocked = meets(values, gates)
    if (unlocked) proofs[id] = gates.map(gate => ({ ...gate, value: values[gate.metric]! }))
    if (rule.kind === 'hidden') {
      if (unlocked) hidden.push({ id, name, description, quip: rule.quip!, quality: 'hidden' })
      continue
    }
    const secret = rarity === 'hidden' && !unlocked
    achievements.push({
      id, name: secret ? '???' : name, description: secret ? '' : description, clue, rarity, unlocked,
    })
  }
  const representative = selectRepresentative(achievements)
  return { achievements, hidden, representative, proofs }
}
