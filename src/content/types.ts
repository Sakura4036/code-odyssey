import type { storyKeys } from './story-keys.js'
import type { metricKeys } from './metric-keys.js'

export type Metric = typeof metricKeys[number]
export interface Condition {
  metric: Metric
  min?: number
  max?: number
}
export interface StoryRule {
  id: keyof typeof storyKeys
  group: string
  weight: number
  variants: string[]
  min?: number
  max?: number
  tone?: string
  affinity?: string
}

interface Reward {
  id: string
  name: string
  description: string
  gates: Condition[]
}

export interface PersonaRule extends Reward {
  quip: string
  tiers: { epic: Condition[], legendary: Condition[] }
}

export const rarities = ['hidden', 'legendary', 'epic', 'rare', 'common'] as const

export interface AwardRule extends Reward {
  kind: 'hidden' | 'achievement'
  clue: string
  quip?: string
  rarity: typeof rarities[number]
}

export type Quality = 'rare' | 'epic' | 'legendary' | 'hidden'
export interface Decor {
  border: 'single' | 'double' | 'prism'
  trim: 'silver' | 'violet' | 'gold' | 'aurora'
  decoration: 'star' | 'crystal' | 'crown' | 'comet'
}

export interface Content {
  decor: Record<Quality, Decor>
  version: string
  stories: StoryRule[]
  personas: PersonaRule[]
  awards: AwardRule[]
}
