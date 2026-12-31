import { createHash } from 'node:crypto'
import type { Session } from '../../cli/session.js'
import { content } from '../../content/index.js'
import type { Facts } from '../facts.js'
import { type Hit, type Id, measure } from './events.js'
import { firstLine } from './title.js'

export interface Story {
  id: Id
  text: string
  date?: string
  quotes: { title: string, url: string }[]
}

export interface StoryEvidence {
  id: Id
  group: string
  value: number
  repoKey?: string
  shas: string[]
  score: number
  affinity: boolean
  reason: 'selected' | 'reserve' | 'conflict' | 'limit'
}

export function selectStories(facts: Facts, session: Session, personaId?: string) {
  const accounts = session.accounts.map(a => a.platform + ':' + a.id).sort()
  const seed = [content.version, session.year, ...accounts].join('/')
  const draw = (id: Id) => createHash('sha256').update(seed + '/' + id).digest().readUInt32BE()

  const rules = new Map(content.stories.map(rule => [rule.id, rule]))
  const hits = new Map<Id, Hit[]>()
  measure(facts, hit => {
    const rule = rules.get(hit.id)
    if (!rule || hit.value < (rule.min ?? 0) || hit.value > (rule.max ?? Infinity)) return
    const list = hits.get(hit.id) ?? []
    list.push(hit)
    hits.set(hit.id, list)
  })

  const ranked = [...hits].map(([id, options]) => {
    const rule = rules.get(id)!
    const affinity = !!personaId && rule.affinity === personaId
    const score = rule.weight + (affinity ? 2 : 0)
    return { rule, options, affinity, score, order: draw(id) }
  }).sort((a, b) => b.score - a.score || a.order - b.order || a.rule.id.localeCompare(b.rule.id))

  const chosen: Story[] = []
  const evidence: StoryEvidence[] = []
  const groups = new Set<string>()
  const used = new Set<string>()
  for (const { rule, options, score, affinity, order } of ranked) {
    options.sort((a, b) => b.value - a.value ||
      (a.events[0]?.sha ?? '').localeCompare(b.events[0]?.sha ?? '') || (a.repoKey ?? '').localeCompare(b.repoKey ?? ''))
    const match = !groups.has(rule.group) && options.find(hit => hit.events.every(c => !used.has(c.sha)))
    const hit = match || options[0]
    const shas = hit.events.map(c => c.sha)
    const reason = !match ? 'conflict' : chosen.length >= 12 ? 'limit' : chosen.length < 6 ? 'selected' : 'reserve'
    evidence.push({ id: rule.id, group: rule.group, value: hit.value, repoKey: hit.repoKey, shas, score, affinity, reason })
    if (!match || reason === 'limit') continue
    groups.add(rule.group)
    for (const sha of shas) used.add(sha)
    const template = rule.variants[order % rule.variants.length]
    const text = template.replace(/\{(\w+)\}/g, (_, key: string) => String(hit.fields[key]))
    const quotes = hit.events.map(c => ({
      title: firstLine(c.title), url: hit.repoKey ? c.urlsByRepo[hit.repoKey] : c.url,
    }))
    const date = hit.events[0]?.date ?? hit.fields.date
    chosen.push({ id: rule.id, text, quotes, ...(typeof date === 'string' ? { date } : {}) })
  }
  return { stories: chosen.slice(0, 6), reserve: chosen.slice(6), evidence }
}
