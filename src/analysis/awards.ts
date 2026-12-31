import { content, type AwardRule, type Condition } from '../content/index.js'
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

const rank = { common: 1, rare: 2, epic: 3, legendary: 4, hidden: 5 }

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
  const earned = achievements.filter(a => a.unlocked).sort((a, b) =>
    rank[b.rarity] - rank[a.rarity] || a.id.localeCompare(b.id, 'en'))
  const distinct = new Set<string>()
  const first = earned.filter(a => {
    const key = proofs[a.id][0].metric
    if (distinct.has(key)) return false
    distinct.add(key)
    return true
  })
  const representative = [...first, ...earned.filter(a => !first.includes(a))].slice(0, 6)
  return { achievements, hidden, representative, proofs }
}
