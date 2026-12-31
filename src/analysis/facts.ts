import type { Platform } from '../cli/args.js'
import type { Session } from '../cli/session.js'
import type { Pull, ReviewEvent } from '../collect/collaboration.js'
import type { Commit } from '../collect/commits.js'
import type { Source } from '../collect/run.js'
import { inYear } from '../collect/window.js'

export interface Totals {
  commits?: number
  activeDays?: number
  additions?: number
  deletions?: number
  changes?: number
  net?: number
  pulls?: number
  merged?: number
  closed?: number
  open?: number
  reviewedPulls?: number
  reviews?: number
  comments?: number
  languages: string[]
}

export interface DisplayFacts extends Totals {
  platformOverlap?: number
  year: number
  timezone: string
  asOf: string
  streak?: number
  peakDay?: string
  peakMonth?: number
  peakHour?: number
  days: { date: string, commits: number, repositories: number }[]
  months: number[]
  hours: number[]
  repositories: (Totals & { name: string, platforms: Platform[], mainLanguages: string[] })[]
  platforms: (Totals & { platform: Platform })[]
}

export interface FactCommit extends Commit {
  date: string
  hour: number
  language: string
  repoKeys: string[]
  urlsByRepo: Record<string, string>
  statsRepoKey?: string
  groupKeys: string[]
}

export interface Facts {
  display: DisplayFacts
  commits: FactCommit[]
  pulls: Pull[]
  reviews: ReviewEvent[]
  comments: ReviewEvent[]
  complete: { commits: boolean, lines: boolean, pulls: boolean, reviews: boolean, comments: boolean }
  groups: string[][]
  repoNames: Record<string, string>
}

function key(source: Source) {
  return source.repo.platform + ':' + source.repo.id
}

function order(a: Source, b: Source) {
  if (a.repo.platform !== b.repo.platform) return a.repo.platform === 'github' ? -1 : 1
  return a.repo.id.length - b.repo.id.length || a.repo.id.localeCompare(b.repo.id, 'en')
}

function groupSources(sources: Source[], groups: string[][]) {
  const remaining = new Map(sources.map(s => [key(s), s]))
  if (remaining.size !== sources.length) throw new Error('重复仓库来源。')
  const grouped = groups.map(members => {
    if (members.length < 2) throw new Error('分组至少需要两个仓库。')
    return members.map(id => {
      const source = remaining.get(id)
      if (!source) throw new Error('分组包含重复或未保留的仓库。')
      remaining.delete(id)
      return source
    }).sort(order)
  })
  for (const source of remaining.values()) grouped.push([source])
  return grouped.sort((a, b) => order(a[0], b[0]))
}

function localClock(session: Session) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: session.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  })
  const cache = new Map<string, { date: string, hour: number }>()
  return (timestamp: string) => {
    const existing = cache.get(timestamp)
    if (existing) return existing
    const parts = Object.fromEntries(format.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]))
    const result = { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }
    cache.set(timestamp, result)
    return result
  }
}

function normalize(source: Source, session: Session): Source {
  const { repo } = source
  const account = session.accounts.find(a => a.platform === repo.platform)
  if (!account) throw new Error('缺少仓库对应的账号。')
  const valid = (item: Pull | ReviewEvent) => item.platform === repo.platform && item.repoId === repo.id
  const pulls = source.pulls?.filter(p => valid(p) && p.authorId === account.id && inYear(p.createdAt, session))
  const mine = new Set(pulls?.map(p => p.number))
  const events = (rows: ReviewEvent[] | undefined, kind: ReviewEvent['kind']) => rows?.filter(e =>
    valid(e) && e.kind === kind && e.userId === account.id && !mine.has(e.number) && inYear(e.at, session))
  const commits = source.commits?.filter(c =>
    c.authorId === account.id && c.parentCount <= 1 && inYear(c.authoredAt, session))
  return { repo, commits, pulls, reviews: events(source.reviews, 'review'), comments: events(source.comments, 'comment') }
}

function pullKey(event: Pull | ReviewEvent) {
  return [event.platform, event.repoId, event.number].join(':')
}

function unique<T>(items: T[], id: (item: T) => string) {
  return [...new Map(items.map(item => [id(item), item])).values()]
}

function confirmed(count: number, complete: boolean) {
  return count || complete ? count : undefined
}

function aggregate(sources: Source[], membership: Map<string, string>, local: ReturnType<typeof localClock>) {
  const bySha = new Map<string, FactCommit>()
  for (const source of sources) {
    const repoKey = key(source)
    const groupKey = membership.get(repoKey)!
    const language = source.repo.language?.trim() || ''
    for (const commit of source.commits ?? []) {
      const sha = commit.sha.toLowerCase()
      const pair = commit.stats
      const stats = pair && Number.isSafeInteger(pair.additions) && pair.additions >= 0 &&
        Number.isSafeInteger(pair.deletions) && pair.deletions >= 0 ? pair : undefined
      const existing = bySha.get(sha)
      if (!existing) {
        bySha.set(sha, {
          ...commit, sha, stats, ...local(commit.authoredAt), language,
          repoKeys: [repoKey], groupKeys: [groupKey], urlsByRepo: { [repoKey]: commit.url },
          statsRepoKey: stats ? repoKey : undefined,
        })
      } else {
        existing.urlsByRepo[repoKey] ??= commit.url
        if (!existing.stats && stats) {
          existing.stats = stats
          existing.statsRepoKey = repoKey
        }
        if (!existing.repoKeys.includes(repoKey)) existing.repoKeys.push(repoKey)
        if (!existing.groupKeys.includes(groupKey)) existing.groupKeys.push(groupKey)
        if (!existing.language) existing.language = language
        else if (language && existing.language !== language) existing.language = '其他'
      }
    }
  }
  const commits = [...bySha.values()]
  for (const commit of commits) if (!commit.language) commit.language = '其他'
  const languages = [...new Set(commits.map(c => c.language).filter(name => name !== '其他'))].sort()
  const pulls = unique(sources.flatMap(s => s.pulls ?? []), pullKey)
  const events = (type: 'reviews' | 'comments') =>
    unique(sources.flatMap(s => s[type] ?? []), event => pullKey(event) + ':' + event.id)
  const reviews = events('reviews')
  const comments = events('comments')
  const reviewed = new Set([...reviews, ...comments].map(pullKey))
  const lines = commits.flatMap(c => c.stats ? [c.stats] : [])
  const complete = {
    commits: sources.every(s => s.commits !== undefined),
    pulls: sources.every(s => s.pulls !== undefined),
    reviews: sources.every(s => s.reviews !== undefined),
    comments: sources.every(s => s.comments !== undefined),
    lines: sources.every(s => s.commits !== undefined) && lines.length === commits.length,
  }
  const totals: Totals = {
    commits: confirmed(commits.length, complete.commits),
    activeDays: confirmed(new Set(commits.map(c => c.date)).size, complete.commits),
    languages,
    pulls: confirmed(pulls.length, complete.pulls),
    merged: confirmed(pulls.filter(p => p.state === 'merged').length, complete.pulls),
    closed: confirmed(pulls.filter(p => p.state === 'closed').length, complete.pulls),
    open: confirmed(pulls.filter(p => p.state === 'open').length, complete.pulls),
    reviewedPulls: confirmed(reviewed.size, complete.reviews && complete.comments),
    reviews: confirmed(reviews.length, complete.reviews),
    comments: confirmed(comments.length, complete.comments),
  }
  if (lines.length) {
    const additions = lines.reduce((sum, pair) => sum + pair.additions, 0)
    const deletions = lines.reduce((sum, pair) => sum + pair.deletions, 0)
    Object.assign(totals, { additions, deletions, net: additions - deletions, changes: additions + deletions })
  }
  return { totals, commits, pulls, reviews, comments, complete }
}

function calendar({ commits, complete }: Pick<Facts, 'commits' | 'complete'>, year: number, asOf: string): Pick<DisplayFacts,
  'days' | 'months' | 'hours' | 'streak' | 'peakDay' | 'peakMonth' | 'peakHour'> {
  if (!complete.commits || !commits.length) return { days: [], months: [], hours: [] }
  const months = Array<number>(Number(asOf.slice(5, 7))).fill(0)
  const hours = Array<number>(24).fill(0)
  const dates = new Map<string, { count: number, groups: Set<string> }>()
  for (const c of commits) {
    const entry = dates.get(c.date) ?? { count: 0, groups: new Set<string>() }
    entry.count++
    for (const group of c.groupKeys) entry.groups.add(group)
    dates.set(c.date, entry)
    months[Number(c.date.slice(5, 7)) - 1]++
    hours[c.hour]++
  }
  let streak = 0
  let current = 0
  let peak = 0
  let peakDay: string | undefined
  const days = []
  const end = Date.parse(asOf)
  for (let ms = Date.UTC(year, 0, 1); ms <= end; ms += 86400000) {
    const date = new Date(ms).toISOString().slice(0, 10)
    const entry = dates.get(date)
    const count = entry?.count ?? 0
    days.push({ date, commits: count, repositories: entry?.groups.size ?? 0 })
    current = count ? current + 1 : 0
    streak = Math.max(streak, current)
    if (count > peak) {
      peakDay = date
      peak = count
    }
  }
  return {
    days, months, hours, streak, peakDay,
    peakMonth: months.indexOf(Math.max(...months)) + 1,
    peakHour: hours.indexOf(Math.max(...hours)),
  }
}

export function analyze(sources: Source[], session: Session, groups: string[][] = []): Facts {
  const normalized = sources.map(s => normalize(s, session)).sort(order)
  const grouped = groupSources(normalized, groups)
  const membership = new Map<string, string>()
  for (const members of grouped) for (const source of members) membership.set(key(source), key(members[0]))
  const local = localClock(session)
  const { year, timezone } = session
  const cutoff = local(session.cutoff).date
  const asOf = cutoff.slice(0, 4) > String(year) ? `${year}-12-31` : cutoff
  const { totals, ...events } = aggregate(normalized, membership, local)
  events.commits.sort((a, b) => Date.parse(a.authoredAt) - Date.parse(b.authoredAt) || a.sha.localeCompare(b.sha, 'en'))
  const repositories = grouped.flatMap(members => {
    const { totals } = aggregate(members, membership, local)
    if (!totals.commits && !totals.pulls && !totals.reviewedPulls) return []
    return [{
      ...totals,
      name: members.map(s => s.repo.fullName).join(' / '),
      platforms: [...new Set(members.map(s => s.repo.platform))],
      mainLanguages: [...new Set(members.flatMap(s => s.repo.language?.trim() ? [s.repo.language.trim()] : []))].sort(),
    }]
  })
  const platforms = [...new Set(normalized.map(s => s.repo.platform))].map(platform => {
    const members = normalized.filter(s => s.repo.platform === platform)
    return { platform, ...aggregate(members, membership, local).totals }
  })
  const platformOverlap = platforms.length === 2 && events.complete.commits
    ? platforms.reduce((sum, row) => sum + row.commits!, 0) - events.commits.length
    : undefined
  return {
    ...events,
    groups: grouped.map(members => members.map(key)),
    repoNames: Object.fromEntries(normalized.map(s => [key(s), s.repo.fullName])),
    display: { year, timezone, asOf, ...totals, ...calendar(events, year, asOf), repositories, platforms, platformOverlap },
  }
}
