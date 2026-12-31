import type { Platform } from '../cli/args.js'
import type { Session } from '../cli/session.js'
import type { ContributionEvent, Pull, ReviewEvent } from '../collect/collaboration.js'
import type { Commit } from '../collect/commits.js'
import type { Source } from '../collect/run.js'
import { inYear } from '../collect/window.js'

export interface Totals {
  contributions?: number
  issues?: number
  merges?: number
  mergeCommits?: number
  commits?: number
  activeDays?: number
  additions?: number
  deletions?: number
  changes?: number
  net?: number
  lineCoverage?: { known: number, eligible: number }
  pulls?: number
  merged?: number
  closed?: number
  open?: number
  reviewedPulls?: number
  reviews?: number
  comments?: number
  languages: string[]
}

export function formatCoverage({ known, eligible }: NonNullable<Totals['lineCoverage']>) {
  if (!eligible) return '无非合并提交'
  const rate = Math.round(1000 * known / eligible) / 10
  const percent = rate === 0 && known ? '<0.1%' : rate === 100 && known < eligible ? '>99.9%' : rate + '%'
  return `${percent}（${known.toLocaleString('zh-CN')}/${eligible.toLocaleString('zh-CN')}）`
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
  days: { date: string, contributions: number, commits: number, repositories: number }[]
  months: number[]
  monthlyLines?: { additions: number, deletions: number }[]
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
  issues: ContributionEvent[]
  merges: ContributionEvent[]
  pulls: Pull[]
  reviews: ReviewEvent[]
  comments: ReviewEvent[]
  complete: Record<'contributions' | 'issues' | 'merges' | 'commits' | 'lines' | 'pulls' | 'reviews' | 'comments', boolean>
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
  const valid = (item: Pull | ContributionEvent) => item.platform === repo.platform && item.repoId === repo.id
  const actions = (rows?: ContributionEvent[]) => rows?.filter(e =>
    valid(e) && e.userId === account.id && inYear(e.at, session))
  const pulls = source.pulls?.filter(p => valid(p) && p.authorId === account.id && inYear(p.createdAt, session))
  const mine = new Set(source.pulls?.filter(p => valid(p) && p.authorId === account.id).map(p => p.number))
  const events = (rows: ReviewEvent[] | undefined, kind: ReviewEvent['kind']) => rows?.filter(e =>
    valid(e) && e.kind === kind && e.userId === account.id && !mine.has(e.number) && inYear(e.at, session))
  const commits = source.commits?.filter(c =>
    c.authorId === account.id && inYear(c.authoredAt, session))
  return { repo, commits, pulls, issues: actions(source.issues), merges: actions(source.merges),
    reviews: events(source.reviews, 'review'), comments: events(source.comments, 'comment') }
}

function itemKey(event: Pull | ContributionEvent) {
  return [event.platform, event.repoId, event.number].join(':')
}

function unique<T>(items: T[], id: (item: T) => string) {
  return [...new Map(items.map(item => [id(item), item])).values()]
}

function confirmed(count: number, complete: boolean) {
  return count || complete ? count : undefined
}

function aggregate(sources: Source[], membership: Map<string, string>, local: ReturnType<typeof localClock>, showCoverage: boolean) {
  const bySha = new Map<string, FactCommit>()
  for (const source of sources) {
    const repoKey = key(source)
    const groupKey = membership.get(repoKey)!
    const language = source.repo.language?.trim() || ''
    for (const commit of source.commits ?? []) {
      const sha = commit.sha.toLowerCase()
      const pair = commit.parentCount > 1 ? undefined : commit.stats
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
        if (existing.parentCount <= 1 && !existing.stats && stats) {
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
  const issues = unique(sources.flatMap(s => s.issues ?? []), itemKey)
  const merges = unique(sources.flatMap(s => s.merges ?? []), itemKey)
  const pulls = unique(sources.flatMap(s => s.pulls ?? []), itemKey)
  const events = (type: 'reviews' | 'comments') =>
    unique(sources.flatMap(s => s[type] ?? []), event => itemKey(event) + ':' + event.id)
  const reviews = events('reviews')
  const comments = events('comments')
  const reviewed = new Set([...reviews, ...comments].map(itemKey))
  const lines = commits.flatMap(c => c.stats ? [c.stats] : [])
  const mergeCommits = commits.filter(c => c.parentCount > 1).length
  const allCommits = sources.every(s => s.commits !== undefined)
  const allIssues = sources.every(s => s.issues !== undefined)
  const allMerges = sources.every(s => s.merges !== undefined)
  const allPulls = sources.every(s => s.pulls !== undefined)
  const complete = {
    contributions: allCommits && allIssues && allMerges && allPulls,
    commits: allCommits, issues: allIssues, merges: allMerges, pulls: allPulls,
    reviews: sources.every(s => s.reviews !== undefined),
    comments: sources.every(s => s.comments !== undefined),
    lines: allCommits && lines.length === commits.length - mergeCommits,
  }
  const dates = new Map<string, { contributions: number, commits: number, groups: Set<string> }>()
  function mark(date: string, groups: string[], commit: boolean) {
    const entry = dates.get(date) ?? { contributions: 0, commits: 0, groups: new Set<string>() }
    entry.contributions++
    if (commit) entry.commits++
    for (const group of groups) entry.groups.add(group)
    dates.set(date, entry)
  }
  for (const c of commits) mark(c.date, c.groupKeys, true)
  for (const e of [...issues, ...pulls, ...merges]) {
    const date = local('createdAt' in e ? e.createdAt : e.at).date
    mark(date, [membership.get(e.platform + ':' + e.repoId)!], false)
  }
  const totals: Totals = {
    contributions: confirmed(commits.length + issues.length + pulls.length + merges.length, complete.contributions),
    issues: confirmed(issues.length, complete.issues),
    merges: confirmed(merges.length, complete.merges),
    mergeCommits: confirmed(mergeCommits, complete.commits),
    commits: confirmed(commits.length, complete.commits),
    activeDays: confirmed(dates.size, complete.contributions),
    languages,
    pulls: confirmed(pulls.length, complete.pulls),
    merged: confirmed(pulls.filter(p => p.state === 'merged').length, complete.pulls),
    closed: confirmed(pulls.filter(p => p.state === 'closed').length, complete.pulls),
    open: confirmed(pulls.filter(p => p.state === 'open').length, complete.pulls),
    reviewedPulls: confirmed(reviewed.size, complete.reviews && complete.comments),
    reviews: confirmed(reviews.length, complete.reviews),
    comments: confirmed(comments.length, complete.comments),
  }
  if (showCoverage) totals.lineCoverage = { known: lines.length, eligible: commits.length - mergeCommits }
  if (lines.length) {
    const additions = lines.reduce((sum, pair) => sum + pair.additions, 0)
    const deletions = lines.reduce((sum, pair) => sum + pair.deletions, 0)
    Object.assign(totals, { additions, deletions, net: additions - deletions, changes: additions + deletions })
  }
  return { totals, dates, commits, issues, merges, pulls, reviews, comments, complete }
}

export function monthlyLines(commits: FactCommit[], asOf: string) {
  const months = Array.from({ length: Number(asOf.slice(5, 7)) }, () => ({ additions: 0, deletions: 0 }))
  for (const { date, stats } of commits) {
    if (!stats) continue
    const month = months[Number(date.slice(5, 7)) - 1]
    month.additions += stats.additions
    month.deletions += stats.deletions
  }
  return months
}

function clock({ commits, complete }: Pick<Facts, 'commits' | 'complete'>) {
  if (!complete.commits || !commits.length) return { hours: [] }
  const hours = Array<number>(24).fill(0)
  for (const c of commits) hours[c.hour]++
  return { hours, peakHour: hours.indexOf(Math.max(...hours)) }
}

function calendar(dates: ReturnType<typeof aggregate>['dates'], complete: boolean, year: number, asOf: string) {
  if (!complete || !dates.size) return { days: [], months: [] }
  const months = Array<number>(Number(asOf.slice(5, 7))).fill(0)
  let streak = 0
  let current = 0
  let peak = 0
  let peakDay: string | undefined
  const days = []
  const end = Date.parse(asOf)
  for (let ms = Date.UTC(year, 0, 1); ms <= end; ms += 86400000) {
    const date = new Date(ms).toISOString().slice(0, 10)
    const entry = dates.get(date)
    const count = entry?.contributions ?? 0
    months[Number(date.slice(5, 7)) - 1] += count
    days.push({ date, contributions: count, commits: entry?.commits ?? 0, repositories: entry?.groups.size ?? 0 })
    current = count ? current + 1 : 0
    streak = Math.max(streak, current)
    if (count > peak) {
      peakDay = date
      peak = count
    }
  }
  return {
    days, months, streak, peakDay,
    peakMonth: months.indexOf(Math.max(...months)) + 1,
  }
}

export function analyze(sources: Source[], session: Session, groups: string[][] = []): Facts {
  const normalized = sources.map(s => normalize(s, session)).sort(order)
  const grouped = groupSources(normalized, groups)
  const membership = new Map<string, string>()
  for (const members of grouped) for (const source of members) membership.set(key(source), key(members[0]))
  const local = localClock(session)
  const showCoverage = !!session.fast && normalized.some(s => s.repo.platform === 'gitee')
  const summarize = (members: Source[]) => aggregate(members, membership, local, showCoverage)
  const { year, timezone } = session
  const cutoff = local(session.cutoff).date
  const asOf = cutoff.slice(0, 4) > String(year) ? `${year}-12-31` : cutoff
  const { totals, dates, ...events } = summarize(normalized)
  events.commits.sort((a, b) => Date.parse(a.authoredAt) - Date.parse(b.authoredAt) || a.sha.localeCompare(b.sha, 'en'))
  const repositories = grouped.flatMap(members => {
    const { totals } = summarize(members)
    if (!totals.contributions && !totals.reviewedPulls) return []
    return [{
      ...totals,
      name: members.map(s => s.repo.fullName).join(' / '),
      platforms: [...new Set(members.map(s => s.repo.platform))],
      mainLanguages: [...new Set(members.flatMap(s => s.repo.language?.trim() ? [s.repo.language.trim()] : []))].sort(),
    }]
  })
  repositories.sort((a, b) => (b.contributions ?? -1) - (a.contributions ?? -1))
  const platforms = [...new Set(normalized.map(s => s.repo.platform))].map(platform => {
    const members = normalized.filter(s => s.repo.platform === platform)
    return { platform, ...summarize(members).totals }
  })
  const platformOverlap = platforms.length === 2 && events.complete.commits
    ? platforms.reduce((sum, row) => sum + row.commits!, 0) - events.commits.length
    : undefined
  return {
    ...events,
    groups: grouped.map(members => members.map(key)),
    repoNames: Object.fromEntries(normalized.map(s => [key(s), s.repo.fullName])),
    display: { year, timezone, asOf, ...totals, ...clock(events),
      monthlyLines: events.complete.lines && totals.changes !== undefined ? monthlyLines(events.commits, asOf) : undefined,
      ...calendar(dates, events.complete.contributions, year, asOf), repositories, platforms, platformOverlap },
  }
}
