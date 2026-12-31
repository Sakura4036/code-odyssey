import type { StoryRule } from '../../content/types.js'
import type { FactCommit, Facts } from '../facts.js'
import { commitPeaks } from '../metrics.js'
import { classifyTitle, firstLine, similarity } from './title.js'

export type Id = StoryRule['id']
export interface Hit {
  id: Id
  value: number
  fields: Record<string, string | number>
  events: FactCommit[]
  repoKey?: string
}
type Emit = (hit: Hit) => void

const times = new Map<string, Id>([
  ['04:04', 'clock-404'], ['10:24', 'clock-1024'], ['11:11', 'clock-1111'], ['22:22', 'clock-2222'],
])

function lines(commit: FactCommit, emit: Emit) {
  if (!commit.stats) return
  const { additions, deletions } = commit.stats
  const total = additions + deletions
  const offer = (id: Id, count = total) => emit({ id, value: count, fields: { count }, events: [commit], repoKey: commit.statsRepoKey })
  if (total === 1) offer('one-line')
  if (total === 404) offer('lines-404')
  if (total === 1024) offer('lines-1024')
  if (additions === deletions && additions > 0) offer('balanced-lines', additions)
  if (total > 0) {
    offer('big-change')
    if (!additions) offer('pure-delete')
    if (!deletions) offer('pure-add')
  }
}

function timeline(repoKey: string, rows: FactCommit[], emit: Emit) {
  const previous = new Map<string, FactCommit>()
  const timestamp = (c: FactCommit) => Date.parse(c.authoredAt)
  let dayEnd = 0
  for (const [i, current] of rows.entries()) {
    const title = firstLine(current.title).trim()
    const kind = classifyTitle(title)
    function pair(id: Id, events: FactCommit[], value = 1) {
      emit({ id, value, events, fields: { count: value, minutes: value }, repoKey })
    }
    if (kind === 'revert') {
      const reference = /^(?:revert|回退|回滚|撤销提交)[:：\s]+(?:commit\s+)?([a-f0-9]{40}|[a-f0-9]{64})[。.]?$/i.exec(title)
      const original = reference && previous.get(reference[1].toLowerCase())
      if (original && timestamp(original) < timestamp(current)) pair('verified-revert', [original, current])
      else pair('title-revert', [current])
    }
    previous.set(current.sha, current)
    if (dayEnd <= i) {
      dayEnd = i + 1
      while (dayEnd < rows.length && rows[dayEnd].date === current.date) dayEnd++
    }
    if (/^(?:今天|今日)?收工(?:了|啦|咯)?[！!。~～]*$/.test(title)) {
      let later = i + 1
      while (later < dayEnd && timestamp(rows[later]) <= timestamp(current)) later++
      if (later < dayEnd) pair('after-hours', [current, rows[later]], dayEnd - later)
    }

    const before = rows[i - 1]
    if (!before) continue
    const gap = (timestamp(current) - timestamp(before)) / 60000
    if (gap <= 0 || gap > 1440) continue
    const events = [before, current]
    if (gap <= 60 && before.date !== current.date) pair('day-flip', events)
    if (Number.isInteger(gap)) pair('quick-pair', events, gap)
    const last = firstLine(before.title).trim()
    if (title && firstLine(before.title) === firstLine(current.title)) pair('duplicate-title', events)
    else {
      const score = similarity(last, title)
      if (score > 0) pair('similar-titles', events, score)
    }
    if (kind === 'test' && classifyTitle(last) === 'fix') pair('fix-test', events)
    if (kind === 'docs' && classifyTitle(last) === 'feat') pair('feat-docs', events)
  }
}

export function measure(facts: Facts, emit: Emit) {
  const { display: d, complete, commits } = facts
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: d.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const byRepo = new Map<string, FactCommit[]>()
  const counts = new Map<Id, number>()
  function increment(id: Id) {
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  function count(id: Id, value?: number, extra: Hit['fields'] = {}) {
    if (value) emit({ id, value, events: [], fields: { count: value, ...extra } })
  }

  for (const c of commits) {
    lines(c, emit)
    const instant = new Date(c.authoredAt)
    const id = times.get(clock.format(instant))
    if (id) emit({ id, value: 1, fields: {}, events: [c] })
    const kind = classifyTitle(c.title)
    if (kind !== 'other' && kind !== 'revert') increment(`title-${kind}`)
    if (c.hour < 5) increment('night-count')
    if (c.hour >= 5 && c.hour < 9) increment('morning-count')
    if ([0, 6].includes(new Date(c.date).getUTCDay())) increment('weekend-count')
    if (c.date.endsWith('-02-29')) increment('leap-day')
    if (c.date.endsWith('-01-01')) increment('new-year-day')
    if (c.repoKeys.length > 1) increment('mirror-count')
    for (const key of c.repoKeys) {
      const list = byRepo.get(key) ?? []
      list.push(c)
      byRepo.set(key, list)
    }
  }
  for (const [key, rows] of byRepo) timeline(key, rows, emit)
  const full = complete.contributions && complete.comments && complete.reviews
  if (complete.commits) {
    for (const [id, value] of counts) count(id, value)
    const peaks = commitPeaks(commits)
    if (peaks) {
      count('busy-day', peaks.busiest.commits, { date: peaks.busiest.date })
      count('project-day', peaks.widest.groups.size, { date: peaks.widest.date })
    }
    count('many-languages', d.languages.length)
    const anchor = d.repositories.reduce<typeof d.repositories[number] | undefined>(
      (max, row) => (row.commits ?? 0) > (max?.commits ?? 0) ? row : max, undefined)
    if (anchor) count('project-anchor', anchor.commits, { repo: anchor.name })
    if (d.commits === 404 || d.commits === 1024) count(`commit-${d.commits}`, d.commits)
    if (complete.lines && d.net === 0) count('year-net-zero', d.additions)
  }
  if (complete.contributions) {
    count('long-streak', d.streak)
    count('active-months', d.months.filter(Boolean).length)
  }
  if (full) {
    count('many-repos', d.repositories.length)
    count('only-collab', d.repositories.filter(row => row.commits === 0).length)
  }
  if (d.platforms.filter(p => p.contributions || p.reviewedPulls).length === 2) count('two-platforms', 2)
  if (complete.issues) count('issue-count', d.issues)
  if (complete.merges) count('merge-count', d.merges)
  if (complete.pulls) {
    count('pr-count', d.pulls)
    count('merged-count', d.merged)
  }
  if (complete.reviews && complete.comments) count('reviewed-count', d.reviewedPulls)
  if (complete.comments) count('line-comments', d.comments)
  if (complete.reviews) {
    const byPull = new Map<string, number>()
    for (const event of facts.reviews) {
      const key = `${event.platform}:${event.repoId}#${event.number}`
      byPull.set(key, (byPull.get(key) ?? 0) + 1)
    }
    for (const [repoKey, value] of byPull) emit({ id: 'review-return', value, fields: { count: value }, events: [], repoKey })
  }
}
