import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze, formatCoverage } from '../../src/analysis/facts.js'
import type { Session } from '../../src/cli/session.js'
import type { Commit } from '../../src/collect/commits.js'
import type { Source } from '../../src/collect/run.js'

const session: Session = {
  mode: 'generate', year: 2026, timezone: 'Asia/Shanghai', cutoff: '2027-01-01T00:00:00Z',
  platforms: ['github', 'gitee'], accounts: [{ platform: 'github', id: '1', login: 'leaf' }, { platform: 'gitee', id: '2', login: 'star' }],
  repos: [], orgs: [], exclude: [], noOpen: true, exportJson: false, refresh: false, output: '.',
}
const A: Commit = {
  sha: 'a'.repeat(40), authorId: '1', authoredAt: '2025-12-31T16:00:00Z', parentCount: 0,
  title: 'private subject', url: 'https://example.invalid/private', stats: { additions: 10, deletions: 3 },
}
const B = { ...A, sha: 'b'.repeat(40), authoredAt: '2026-01-02T01:00:00Z', stats: { additions: 2, deletions: 8 } }
const github: Source = {
  repo: { platform: 'github', id: '10', fullName: 'team/alpha', defaultBranch: 'main', language: 'TypeScript' },
  commits: [A, B], issues: [], pulls: [], merges: [], reviews: [], comments: [],
}
const gitee: Source = {
  repo: { platform: 'gitee', id: '8', fullName: 'lab/alpha', defaultBranch: 'master', language: 'Python' },
  commits: [{ ...A, authorId: '2', stats: { additions: 12, deletions: 5 } }], issues: [], pulls: [], merges: [], reviews: [], comments: [],
}
const group = [['github:10', 'gitee:8']]

test('§3.3 global counts, calendar and independent platform and group projections', () => {
  const source = { ...github, commits: [
    B, A, A, { ...A, sha: 'c'.repeat(40), authoredAt: '2026-12-31T16:00:00Z' },
    { ...B, sha: 'e'.repeat(40), authorId: '2' },
  ] }
  const facts = analyze([source, gitee], session)
  assert.deepEqual(facts, analyze([gitee, source], session))
  const d = facts.display
  assert.deepEqual([d.commits, d.activeDays, d.streak, d.additions, d.deletions, d.changes, d.net], [2, 2, 2, 12, 11, 23, 1])
  assert.deepEqual(d.days.slice(0, 2), [
    { date: '2026-01-01', contributions: 1, commits: 1, repositories: 2 }, { date: '2026-01-02', contributions: 1, commits: 1, repositories: 1 },
  ])
  assert.deepEqual([d.hours[0], d.hours[9], d.months[0]], [1, 1, 2])
  assert.deepEqual([d.peakDay, d.peakHour, d.peakMonth], ['2026-01-01', 0, 1])
  assert.equal(d.days.length, 365)
  assert.deepEqual(d.languages, ['TypeScript'])
  assert.deepEqual(facts.commits.map(c => c.language), ['其他', 'TypeScript'])
  assert.deepEqual(d.platforms.map(p => [p.platform, p.commits, p.additions]), [['github', 2, 12], ['gitee', 1, 12]])
  assert.deepEqual(d.repositories.map(row => row.commits), [2, 1])
  const merged = analyze([source, gitee], session, group)
  assert.equal(d.platformOverlap, 1)
  assert.equal(merged.display.platformOverlap, 1)
  assert.equal(analyze([source], session).display.platformOverlap, undefined)
  assert.equal(analyze([source, { ...gitee, commits: undefined }], session).display.platformOverlap, undefined)
  assert.equal(merged.display.commits, 2)
  assert.equal(merged.display.repositories.length, 1)
  assert.equal(merged.display.days[0].repositories, 1)
  assert.deepEqual(merged.display.repositories[0].mainLanguages, ['Python', 'TypeScript'])
  assert.deepEqual(merged.commits[0].repoKeys, group[0])
  assert.deepEqual(merged.commits[0].groupKeys, ['github:10'])
  assert.doesNotMatch(JSON.stringify(d), /private|authorId|sha|groupKeys|complete|github:10|gitee:8/)
})

test('月度增删按报告时区分月，跨平台去重，排除合并并保留中间空月', () => {
  const march = { ...B, authoredAt: '2026-02-28T16:00:00Z' }
  const merge = { ...B, sha: 'c'.repeat(40), parentCount: 2 }
  const d = analyze([{ ...github, commits: [A, march, merge] }, gitee],
    { ...session, cutoff: '2026-03-08T00:00:00Z' }).display
  assert.deepEqual(d.monthlyLines, [A.stats, { additions: 0, deletions: 0 }, B.stats])
  assert.equal(d.monthlyLines!.reduce((sum, m) => sum + m.additions + m.deletions, 0), d.changes)
  assert.equal(analyze([{ ...github, commits: [merge] }], session).display.monthlyLines, undefined)
})

test('D5 whole pairs prefer complete values then numeric stable IDs, never excluded sources', () => {
  const missing = { ...github, commits: [{ ...A, stats: undefined }] }
  const smallId = { ...github, repo: { ...github.repo, id: '2' }, commits: [{ ...A, stats: { additions: 0, deletions: 9 } }] }
  for (const inputs of [[missing, gitee], [gitee, missing], [gitee]]) {
    const d = analyze(inputs, session).display
    assert.deepEqual([d.additions, d.deletions], [12, 5])
  }
  const result = analyze([gitee, github, smallId], session)
  assert.deepEqual(result.commits[0].stats, { additions: 0, deletions: 9 })
  assert.equal(result.display.net, -15)
  assert.equal(result.display.platforms[1].net, 7)
  assert.equal(analyze([missing], session).display.additions, undefined)
  const partial = analyze([{ ...github, commits: [A, { ...B, stats: undefined }] }], session)
  assert.equal(partial.display.commits, 2)
  assert.equal(partial.display.net, 7)
  assert.equal(partial.complete.lines, false)
  assert.equal(partial.display.monthlyLines, undefined)
  const known = analyze([{ ...github, commits: [{ ...A, stats: { additions: 0, deletions: 0 } }] }], session)
  assert.equal(known.display.net, 0)
  assert.equal(known.complete.lines, true)
})

test('D2 unrelated languages cannot be inferred from conflicting or wholly unknown sources', () => {
  const onlyA = { ...github, commits: [A] }
  const unnamed = { ...gitee, repo: { ...gitee.repo, language: undefined } }
  assert.deepEqual(analyze([onlyA, gitee], session).display.languages, [])
  assert.deepEqual(analyze([onlyA, unnamed], session).display.languages, ['TypeScript'])
  const unknown = analyze([unnamed], session)
  assert.equal(unknown.commits[0].language, '其他')
  assert.deepEqual(unknown.display.languages, [])
})

test('leap day, midnight, cutoff, streak, peaks and negative net use the same local clock', () => {
  const commits = ['2024-02-28T15:00Z', '2024-02-28T16:00Z', '2024-02-29T16:00Z',
    '2024-02-29T16:01Z', '2024-02-29T16:02Z'].map((authoredAt, i) => ({ ...B, sha: String(i).repeat(40), authoredAt }))
  const d = analyze([{ ...github, commits }], { ...session, year: 2024, cutoff: '2024-02-29T16:01Z' }).display
  assert.equal(d.asOf, '2024-03-01')
  assert.equal(d.days.length, 61)
  assert.equal(d.days[59].date, '2024-02-29')
  assert.deepEqual([d.commits, d.net, d.streak, d.peakDay, d.peakMonth, d.peakHour], [4, -24, 3, '2024-03-01', 2, 0])
  assert.deepEqual(d.months, [0, 2, 2])
})

test('D6 verifies line comments, deduplicates by PR and hides unknown metrics for pure collaboration', () => {
  const event = {
    platform: github.repo.platform, repoId: github.repo.id, number: 8,
    id: '9', kind: 'comment' as const, userId: '1', at: A.authoredAt,
  }
  const data: Source = { ...github, commits: undefined, reviews: undefined, comments: [event, event, { ...event, id: '10' }] }
  const unknown = analyze([data], session)
  assert.equal(unknown.complete.commits, false)
  assert.equal(unknown.complete.reviews, false)
  assert.equal(unknown.display.reviews, undefined)
  assert.equal(unknown.display.reviewedPulls, 1)
  assert.equal(unknown.display.comments, 2)
  assert.equal(unknown.display.commits, undefined)
  assert.equal(unknown.display.peakHour, undefined)
  assert.deepEqual(unknown.display.days, [])
  assert.deepEqual(unknown.display.languages, [])
  const known = analyze([{ ...data, commits: [], reviews: [] }], session)
  assert.equal(known.display.commits, 0)
  assert.equal(known.display.reviews, 0)
  assert.equal(known.display.repositories.length, 1)
  assert.equal(known.display.additions, undefined)
})

test('PR numbers and review events remain scoped by platform after merging', () => {
  const sources: Source[] = [github, gitee].map((source, i) => {
    const { platform, id: repoId } = source.repo
    const userId = String(i + 1)
    const pull = { platform, repoId, number: 1, authorId: userId, createdAt: A.authoredAt, state: 'merged' as const }
    const event = { platform, repoId, number: 2, userId, id: '20', at: A.authoredAt, kind: 'review' as const }
    return { ...source, pulls: [pull, pull], reviews: [event, event, { ...event, id: '21' }],
      comments: [{ ...event, kind: 'comment' }, { ...event, number: 1, kind: 'comment' }] }
  })
  const d = analyze(sources, session, group).display
  assert.deepEqual([d.pulls, d.merged, d.open, d.closed, d.reviewedPulls, d.reviews, d.comments], [2, 2, 0, 0, 2, 4, 2])
  assert.equal(d.repositories[0].reviewedPulls, 2)
})

test('D7 confirmed same-platform fork only changes group totals, non-contributing selections are not ranked', () => {
  const batch = (count: number, start = 0) => Array.from({ length: count }, (_, i) =>
    ({ ...A, sha: (i + start).toString(16).padStart(40, '0') }))
  const base = { ...github, commits: batch(500) }
  const fork = { ...base, repo: { ...github.repo, id: '11', parentId: '10', fullName: 'fork/alpha' } }
  const extra = { ...base, repo: { ...github.repo, id: '12', fullName: 'other/beta' }, commits: batch(200, 500) }
  const sources = [base, fork, extra, { ...gitee, commits: [] }]
  const separate = analyze(sources, session)
  const merged = analyze(sources, session, [['github:11', 'github:10']])
  assert.equal(merged.display.repositories.length, 2)
  assert.equal(separate.display.repositories.length, 3)
  assert.equal(merged.display.commits, 700)
  assert.equal(separate.display.commits, 700)
  assert.equal(separate.display.platformOverlap, 0)
  assert.equal(merged.display.days[0].repositories, 2)
  assert.equal(separate.display.days[0].repositories, 3)
  assert.throws(() => analyze(sources, session, [['github:10', 'github:11'], ['github:11', 'github:12']]))
})

test('1,000 / 850 overlap retains 1,050 unique commits, recovers details only inside each scope', () => {
  const rows = Array.from({ length: 1050 }, (_, i) => ({ ...A, sha: i.toString(16).padStart(40, '0') }))
  const primary = { ...github, commits: rows.slice(0, 1000).map((c, i) => i < 950 ? c : { ...c, stats: undefined }) }
  const mirror = { ...gitee, commits: rows.slice(200).map(c => ({ ...c, authorId: '2' })) }
  const alone = analyze([primary], session)
  assert.equal(alone.display.commits, 1000)
  assert.equal(alone.display.additions, 9500)
  assert.equal(alone.complete.lines, false)
  const both = analyze([primary, mirror], session, group)
  assert.equal(both.display.commits, 1050)
  assert.equal(both.display.platformOverlap, 800)
  assert.equal(both.display.repositories[0].commits, 1050)
  assert.equal(both.display.repositories[0].additions, 10500)
  assert.equal(both.complete.lines, true)
  assert.equal(both.display.platforms[0].additions, 9500)
  assert.equal(both.display.platforms[1].additions, 8500)
})

test('D4 incomplete commit enumeration cannot establish zero dates, peaks or streaks across repositories', () => {
  const partial: Source = {
    ...gitee, commits: undefined,
    pulls: [{ platform: 'gitee', repoId: gitee.repo.id, number: 5, authorId: '2', createdAt: A.authoredAt, state: 'open' }],
  }
  const { display, commits, complete } = analyze([github, partial], session)
  assert.equal(complete.commits, false)
  assert.equal(display.commits, 2)
  assert.equal(display.activeDays, 2)
  assert.equal(display.pulls, 1)
  assert.equal(display.repositories.length, 2)
  assert.deepEqual(commits.map(c => c.date), ['2026-01-01', '2026-01-02'])
  assert.deepEqual(display.days, [])
  assert.deepEqual(display.months, [])
  assert.deepEqual(display.hours, [])
  assert.equal(display.streak, undefined)
  assert.equal(display.peakDay, undefined)
  assert.equal(display.peakMonth, undefined)
  assert.equal(display.peakHour, undefined)
})

test('D5 keeps the selected counts and their original URL together across sources', () => {
  const mirror = { ...gitee, commits: [{ ...gitee.commits![0], url: 'https://gitee.com/lab/alpha/commit/' + A.sha }] }
  const incomplete = { ...github, commits: [{ ...A, stats: undefined }] }
  for (const [primary, selected] of [[incomplete, 'gitee:8'], [github, 'github:10']] as const) {
    const facts = analyze([mirror, primary], session, group)
    const first = facts.commits[0]
    assert.equal(first.statsRepoKey, selected)
    assert.deepEqual(first.urlsByRepo, { 'github:10': A.url, 'gitee:8': mirror.commits[0].url })
    assert.doesNotMatch(JSON.stringify(facts.display), /urlsByRepo|statsRepoKey|commit\//)
  }
})

const action = { platform: 'github' as const, repoId: '10', number: 7, userId: '1', at: '2026-01-03T01:00:00Z' }
const mergeCommit = { ...A, sha: 'd'.repeat(40), parentCount: 2, authoredAt: action.at }

test('快速采集按各自范围核实非合并提交的行数覆盖率，零值计入分子', () => {
  const fast = { ...session, fast: true }
  const primary = { ...github, commits: [A, A, mergeCommit, { ...B, stats: undefined }] }
  const mirror = { ...gitee, commits: [{ ...A, authorId: '2', stats: undefined }] }
  const combined = analyze([mirror, primary], fast, group)
  const d = combined.display
  assert.deepEqual(d.lineCoverage, { known: 1, eligible: 2 })
  assert.deepEqual(d.repositories[0].lineCoverage, d.lineCoverage)
  assert.deepEqual(d.platforms.map(p => p.lineCoverage), [{ known: 1, eligible: 2 }, { known: 0, eligible: 1 }])
  assert.deepEqual([d.net, d.changes, d.platforms[1].net, combined.complete.lines], [7, 13, undefined, false])
  const inconsistent = { ...mirror, commits: [{ ...mergeCommit, authorId: '2', parentCount: 1 }] }
  const merge = analyze([inconsistent, { ...primary, commits: [mergeCommit] }], fast).display
  assert.deepEqual(merge.lineCoverage, { known: 0, eligible: 0 })
  assert.equal(merge.changes, undefined)
  const zero = { ...B, authorId: '2', stats: { additions: 0, deletions: 0 } }
  const complete = analyze([primary, { ...mirror, commits: [zero] }], fast)
  assert.deepEqual(complete.display.lineCoverage, { known: 2, eligible: 2 })
  assert.equal(complete.display.platforms[1].changes, 0)
  assert.equal(complete.complete.lines, true)
  assert.equal(analyze([primary], fast).display.lineCoverage, undefined)
  assert.equal(analyze([primary, mirror], session).display.lineCoverage, undefined)
})

test('行数覆盖率只在确实全缺或全有时显示 0% 和 100%', () => {
  assert.equal(formatCoverage({ known: 0, eligible: 0 }), '无非合并提交')
  const rate = (known: number) => formatCoverage({ known, eligible: 7517 })
  assert.equal(rate(0), '0%（0/7,517）')
  assert.equal(rate(1), '<0.1%（1/7,517）')
  assert.equal(rate(7450), '99.1%（7,450/7,517）')
  assert.equal(rate(7516), '>99.9%（7,516/7,517）')
  assert.equal(rate(7517), '100%（7,517/7,517）')
})

test('R3 §3.3 counts merging, authoring and creating independently, never adds reviews or merge lines', () => {
  const pull = { ...action, authorId: '1', createdAt: '2026-01-04T01:00:00Z', state: 'merged' as const }
  const merge = { ...action, at: '2026-01-05T01:00:00Z' }
  const review = { ...action, id: '9', number: 8, at: '2026-01-06T01:00:00Z', kind: 'review' as const }
  const data = { ...github, commits: [B, A, mergeCommit, mergeCommit], issues: [action, action],
    pulls: [pull, pull], merges: [merge, merge], reviews: [review] }
  const facts = analyze([data, gitee], session)
  assert.deepEqual(facts, analyze([gitee, data], session))
  const d = facts.display
  assert.deepEqual([d.contributions, d.commits, d.mergeCommits, d.issues, d.pulls, d.merges, d.merged, d.reviews], [6, 3, 1, 1, 1, 1, 1, 1])
  assert.deepEqual([d.activeDays, d.streak, d.peakDay, d.peakMonth, d.changes, d.net], [5, 5, '2026-01-03', 1, 23, 1])
  assert.deepEqual(d.days.slice(0, 6).map(row => [row.contributions, row.commits, row.repositories]),
    [[1, 1, 2], [1, 1, 1], [2, 1, 1], [1, 0, 1], [1, 0, 1], [0, 0, 0]])
  assert.equal(d.months.reduce((n, x) => n + x), 6)
  assert.equal(d.hours.reduce((n, x) => n + x), 3)
  assert.equal(facts.complete.lines, true)
  assert.equal(facts.commits.at(-1)?.stats, undefined)
  assert.deepEqual(d.platforms.map(row => [row.contributions, row.activeDays]), [[6, 5], [1, 1]])
  const grouped = analyze([gitee, data], session, group).display
  assert.equal(grouped.repositories[0].contributions, 6)
  assert.equal(grouped.days[0].repositories, 1)
  assert.equal(grouped.contributions, d.contributions)
})

test('only issues, or executing a prior-year PR merge, need no commits or review coverage', () => {
  const issue = { ...action, platform: 'gitee' as const, repoId: '8', userId: '2', number: 'H74X', at: A.authoredAt }
  const source = { ...gitee, commits: [], issues: [issue, issue, { ...issue, at: '2025-12-31T15:59Z', number: 'A' },
    { ...issue, at: '2026-12-31T16:00Z', number: 'B' }, { ...issue, userId: '3', number: 'C' }], reviews: undefined }
  const onlyIssues = analyze([source], session)
  assert.equal(onlyIssues.complete.contributions, true)
  assert.deepEqual([onlyIssues.display.contributions, onlyIssues.display.peakDay, onlyIssues.display.streak], [1, '2026-01-01', 1])
  assert.deepEqual(onlyIssues.display.hours, [])
  assert.equal(onlyIssues.display.peakHour, undefined)
  const other = { ...github, commits: [], merges: [action, { ...action, repoId: '11' }, { ...action, platform: 'gitee' as const }],
    pulls: [{ ...action, authorId: '1', createdAt: '2025-03-03T00:00:00Z', state: 'merged' as const }] }
  const d = analyze([source, other], session).display
  assert.deepEqual([d.contributions, d.merges, d.pulls, d.merged, d.streak, d.commits], [2, 1, 0, 0, 1, 0])
  assert.equal(d.repositories.length, 2)
  assert.equal(d.repositories[0].name, other.repo.fullName)
})

test('unknown contribution categories hide inferred peaks but preserve complete commit clock and known lower bounds', () => {
  for (const field of ['issues', 'merges', 'pulls'] as const) {
    const partial = analyze([{ ...github, [field]: undefined }], session)
    assert.equal(partial.complete.contributions, false)
    const d = partial.display
    assert.equal(d[field], undefined)
    assert.deepEqual([d.contributions, d.activeDays, d.streak, d.peakDay, d.peakMonth, d.peakHour], [2, 2, undefined, undefined, undefined, 0])
    assert.deepEqual([d.days, d.months], [[], []])
    assert.equal(d.hours.reduce((a, b) => a + b), 2)
    const empty = analyze([{ ...github, [field]: undefined, commits: [] }], session).display
    assert.equal(empty.contributions, undefined)
    assert.equal(empty.activeDays, undefined)
  }
})

test('repository ranking and platform totals use independent event identities across grouped sources', () => {
  const issue = { ...action, platform: 'gitee' as const, repoId: '8', userId: '2' }
  const data = { ...gitee, issues: [issue, { ...issue, number: '7' }, { ...issue, number: 'X' }], merges: [issue] }
  const other = { ...github, issues: [action] }
  const d = analyze([other, data], session).display
  assert.deepEqual(d.repositories.map(r => [r.name, r.contributions]), [['lab/alpha', 4], ['team/alpha', 3]])
  const grouped = analyze([other, data], session, group).display
  assert.deepEqual([grouped.issues, grouped.merges, grouped.contributions, grouped.repositories[0].contributions], [3, 1, 6, 6])
  const only = analyze([data], session).display
  assert.equal(only.contributions, 4)
  assert.doesNotMatch(JSON.stringify(only), /github|team\/alpha|userId|repoId/)
})

test('a merge SHA alone gives a complete clock and no lines, and is independent of PR status or merge actor', () => {
  const data = { ...github, commits: [mergeCommit, { ...mergeCommit, stats: undefined }] }
  const { display: d, complete } = analyze([data], session)
  assert.deepEqual([d.contributions, d.commits, d.mergeCommits, d.pulls, d.merges, d.merged], [1, 1, 1, 0, 0, 0])
  assert.deepEqual([d.changes, d.additions, d.deletions, d.net], [undefined, undefined, undefined, undefined])
  assert.equal(complete.lines, true)
  assert.equal(d.hours[9], 1)
  const pull = { ...action, authorId: '1', createdAt: action.at, state: 'merged' as const }
  const issued = analyze([{ ...github, commits: [], pulls: [pull], merges: [
    { ...action, userId: '2' }, { ...action, at: '2026-12-31T16:00:00Z' },
  ] }], session).display
  assert.deepEqual([issued.contributions, issued.merged, issued.merges, issued.mergeCommits], [1, 1, 0, 0])
})

test('only reviews are valid collaboration but do not create contribution dates or commit activity', () => {
  const review = { ...action, id: '9', kind: 'review' as const }
  const { display: d } = analyze([{ ...github, commits: [], reviews: [review] }], session)
  assert.deepEqual([d.contributions, d.activeDays, d.reviewedPulls, d.repositories.length], [0, 0, 1, 1])
  assert.deepEqual([d.days, d.months, d.hours], [[], [], []])
  assert.deepEqual([d.peakDay, d.peakMonth, d.peakHour], [undefined, undefined, undefined])
})
