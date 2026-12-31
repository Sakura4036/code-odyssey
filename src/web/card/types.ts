import type { Achievement } from '../../analysis/awards.js'
import type { Decor } from '../../content/types.js'
import type { Report } from '../../report/model.js'

export interface CardInput {
  year: number
  nickname: string
  title: Report['primary'] | Report['hidden'][number]
  decor: Decor
  stats: { label: string, value: number }[]
  radar: (number | null)[]
  medals: Achievement[]
  theme: 'night' | 'dawn'
  format: 'portrait' | 'square' | 'wide'
}
