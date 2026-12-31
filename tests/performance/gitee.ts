import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { EventEmitter } from 'node:events'
import { writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
import { mock } from 'node:test'
import timers from 'node:timers/promises'

const me = { id: 7, login: 'cedar' }
const other = { id: 8, login: 'spruce' }
const end = '2026-11-14T23:59:59Z'
const earlier = '2025-08-29T04:35:22Z'
const sequence = <T>(length: number, create: (n: number) => T) => Array.from({ length }, (_, i) => create(i + 1))
const date = (n: number, count: number) =>
  new Date(Date.UTC(2026, 0, 1) + Math.floor(318 * 86400 * (n - 1) / count) * 1000).toISOString()

function project(id: number) {
  const active = id <= 19
  const imported = id === 20
  const count = id === 1 ? 6392 : id === 2 ? 701 : active ? 90 : imported ? 27200 : 1
  const merges = id === 1 ? 1000 : id === 2 ? 114 : 0
  const updated = imported ? '2026-04-10T10:07:00Z' : active ? end : earlier
  const repo = {
    id, full_name: 'forest/project-' + id, default_branch: 'main', language: 'TypeScript',
    created_at: imported ? '2026-04-10T10:00:00Z' : '2023-01-01T00:00:00Z',
    pushed_at: updated, updated_at: updated, open_issues_count: id <= 2 ? 1 : 0,
  }
  const sha = (n: number) => (id * 1_000_000 + n).toString(16).padStart(40, '0')
  const own = id === 1 ? 380 : 109
  const approved = id === 1 ? 179 : 34
  const self = id === 1 ? 340 : 67
  const merged = id === 1 ? 538 : 101
  const prNumber = (k: number) => k <= self ? k : own + k - self
  const details = new Map<string, { additions: number, deletions: number }>()
  function commit(n: number, parents: number[], author: typeof me, message: string, at: string) {
    if (author === me && parents.length < 2) {
      details.set(sha(n), { additions: n % 137 === 0 ? 18000 : n % 90, deletions: n % 73 })
    }
    const who = { name: author.login, email: author.login + '@example.test', date: at }
    return {
      sha: sha(n), author, parents: parents.map(p => ({ sha: sha(p) })),
      commit: { author: who, committer: who, message: message + '\nPRIVATE_BODY' },
    }
  }
  const main = sequence(count, n => {
    const merger = n % 6 === 0 && n <= merges * 6
    const side = n % 6 === 5 && n <= merges * 6
    const parents = merger ? [n - 2, n - 1] : n === 1 ? [] : [n - (side ? 2 : 1)]
    const title = merger ? n <= merged * 6 ? '!' + prNumber(n / 6) + ' Merge topic' : 'Merge branch'
      : (n % 3 ? 'feat: trail ' : 'fix: summit ') + n
    const at = imported ? new Date(Date.UTC(2023, 0, 1) + n * 3_000_000).toISOString() : active ? date(n, count) : earlier
    return commit(n, parents, active ? me : other, title, at)
  }).reverse()
  function branch(name: string, { sha, commit }: typeof main[number]) {
    return { name, commit: { sha, commit } }
  }
  const branches = [branch('main', main[0])]
  const histories = new Map([[main[0].sha, { extra: [] as typeof main, offset: 0 }]])
  const topics = imported ? 864 : id === 1 ? 101 : id === 2 ? 89 : id <= 6 ? 45 : 0
  for (let i = 1; i <= topics; i++) {
    const base = count > 120 ? 6 * (20 + 37 * i % (Math.floor(count / 6) - 19)) : count - i % 60
    const mine = id === 1 && i <= 8
    const extra = sequence(imported && i <= 3 ? 12 : mine && i > 4 ? 2 : 1, j => {
      const n = count + 20 * i + j
      const at = imported ? '2025-11-30T12:00:00Z' : end
      return commit(n, [j === 1 ? base : n - 1], mine && j === 1 ? me : other, 'test: side ' + n, at)
    }).reverse()
    branches.push(branch('topic/' + i, extra[0]))
    histories.set(extra[0].sha, { extra, offset: count - base })
  }
  const releases = id === 1 ? 159 : id === 2 ? 72 : id <= 6 ? 18 : 0
  for (let i = 1; i <= releases; i++) {
    const n = 6 * Math.ceil(i * Math.floor(count / 6) / (releases + 1))
    branches.push(branch('release/' + i, main[count - n]))
    histories.set(sha(n), { extra: [], offset: count - n })
  }
  const issues = sequence(id === 1 ? 200 : id === 2 ? 75 : 0, number =>
    ({ number: 'I' + number, user: me, created_at: date(number, 200), updated_at: end }))
  const logs = new Map<number, { id: number, user: typeof me, action_type: string, created_at: string }[]>()
  const pulls = sequence(id === 1 ? 2201 : id === 2 ? 626 : 0, number => {
    const mine = number <= own
    const closed = mine && number > own - (id === 1 ? 22 : 7)
    const k = mine ? number : number - own + self
    const byMe = mine ? number <= self : k <= merged
    const reviewed = !mine && number <= own + approved
    const at = byMe ? date(k * 6, count) : date(number + 1, id === 1 ? 2202 : 627)
    const created = new Date(Date.parse(at) - 60_000).toISOString()
    const events = sequence(reviewed ? id === 1 && number <= own + 3 ? 2 : 1 : 0, i =>
      ({ id: 10 * number + i, user: me, action_type: 'check_pass', created_at: created }))
    if (!closed) events.push({ id: 10 * number + 3, user: byMe ? me : other, action_type: 'merged_pr', created_at: at })
    logs.set(number, events)
    return {
      number, id: id * 10000 + number, user: mine ? me : other, created_at: created, updated_at: at,
      state: closed ? number === own ? 'open' : 'closed' : 'merged', merged_at: closed ? null : at,
      assignees: !mine && (reviewed || number % 19 === 0) ? [{ ...me, accept: reviewed }] : [],
      testers: [], head: { sha: sha(byMe ? k * 6 - 1 : number), ref: 'topic/' + number },
    }
  }).reverse()
  return { repo, branches, main, histories, details, issues, pulls, logs }
}

function activity(projects: ReturnType<typeof project>[]) {
  const events: { type: string, created_at: string, repo: { id: number, full_name: string }, payload: unknown }[] = []
  for (const { repo: { id, full_name }, pulls, logs } of projects) {
    const repo = { id, full_name }
    for (const pr of pulls) {
      if (pr.user === me) {
        events.push({ repo, type: 'PullRequestEvent', created_at: pr.created_at, payload: { ...pr, action: 'opened' } })
      }
      const merge = logs.get(pr.number)!.find(e => e.action_type === 'merged_pr' && e.user === me)
      if (merge) {
        const event = { repo, type: 'PullRequestEvent', created_at: merge.created_at, payload: { ...pr, action: 'merged' } }
        events.push(event)
        if (pr.number % 31 === 0) events.push({ ...event })
      }
      if (pr.user !== me && pr.number % 191 === 0) {
        const comment = { id: pr.id, line: null, created_at: pr.updated_at, user: me, commit_id: null }
        events.push({ repo, type: 'PullRequestCommentEvent', created_at: comment.created_at,
          payload: { pull_request: pr, comment } })
      }
    }
  }
  const authored = projects.flatMap(({ repo: { id, full_name }, main }) =>
    main.filter(c => c.author === me && c.parents.length === 1).map(c => ({ repo: { id, full_name }, c })))
  for (let i = 0; i < 4400; i++) {
    const { repo, c } = authored[Math.floor(i * authored.length / 4400)]
    const { name, email, date } = c.commit.author
    events.push({
      repo, type: 'PushEvent', created_at: date, payload: {
        ref: 'refs/heads/main', before: c.parents[0].sha, after: c.sha, size: 1,
        commits: [{ sha: c.sha, author: { name, email } }],
      },
    })
  }
  return events.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((event, i) => ({ ...event, actor: me, id: String(9007199254740993000n - BigInt(i)) }))
}

function install() {
  const home = homedir()
  assert.equal(home, process.env.ODYSSEY_FIXTURE_HOME)
  const nowMs = Date.UTC(2027, 0, 1) + Number(process.env.ODYSSEY_FIXTURE_MINUTES) * 60_000
  mock.timers.enable({ apis: ['Date'], now: nowMs })
  const repos = sequence(62, project)
  const events = activity(repos)
  const calls: Record<string, number> = {}
  const rows = { history: 0, importedPages: 0, events: 0 }
  const reply = (key: string, data: unknown) => {
    calls[key] = (calls[key] ?? 0) + 1
    return data
  }
  function respond(path: string) {
    const { pathname, searchParams } = new URL(path, 'https://example.test')
    const limit = Number(searchParams.get('per_page') ?? 100)
    const page = Number(searchParams.get('page') ?? 1)
    const slice = <T>(rows: T[]) => rows.slice((page - 1) * limit, page * limit)
    if (pathname === '/user') return reply('identity', me)
    if (pathname === '/emails') return reply('emails', [{ email: 'cedar@example.test', state: 'confirmed' }])
    if (pathname === '/user/repos') return reply('discovery', slice(repos.map(r => r.repo)))
    if (pathname === '/users/cedar/events') {
      const prev = searchParams.get('prev_id')
      const start = prev ? events.findIndex(e => e.id === prev) + 1 : 0
      assert.ok(!prev || start, 'Invalid event cursor')
      const data = events.slice(start, start + Number(searchParams.get('limit') ?? 20))
      rows.events += data.length
      return reply('events', data)
    }
    const match = pathname.match(/^\/repos\/forest\/project-(\d+)(.*)$/)
    assert.ok(match, path)
    const { repo, branches, main, histories, issues, pulls, logs, details } = repos[Number(match[1]) - 1]
    const suffix = match[2]
    if (!suffix) return reply('verify', repo)
    if (suffix === '/branches') return reply('branches', slice(branches))
    const author = searchParams.get('author') ?? searchParams.get('creator')
    const authored = <T extends { user: typeof me }>(rows: T[]) =>
      slice(author ? rows.filter(r => r.user.login === author) : rows)
    if (suffix === '/issues') return reply('issues', authored(issues))
    if (suffix === '/pulls') return reply('pulls', authored(pulls))
    if (suffix === '/contributors') {
      const counts = new Map<string, { name: string, email: string, commits_count: number }>()
      for (const { commit } of main) {
        const { name, email } = commit.author
        const entry = counts.get(email) ?? { name, email, commits_count: 0 }
        entry.commits_count++
        counts.set(email, entry)
      }
      return reply('contributors', slice([...counts.values()]))
    }
    if (suffix.endsWith('/operate_logs')) return reply('logs', logs.get(Number(suffix.split('/')[2])))
    if (suffix.endsWith('/comments')) return reply('comments', [])
    if (suffix === '/commits') {
      const tip = searchParams.get('sha') ?? main[0].sha
      const history = histories.get(tip)
      assert.ok(history, path)
      const { extra, offset } = history
      const all = [...extra, ...main.slice(offset, author ? undefined : offset + page * limit)]
      const since = searchParams.has('since') ? Date.parse(searchParams.get('since')!) : -Infinity
      const until = searchParams.has('until') ? Date.parse(searchParams.get('until')!) : Infinity
      const data = slice(author ? all.filter(c => {
        const time = Date.parse(c.commit.committer.date)
        return c.commit.author.email === author && time >= since && time <= until
      }) : all)
      rows.history += data.length
      if (repo.id === 20) rows.importedPages++
      return reply('history', data)
    }
    const sha = suffix.split('/')[2]
    assert.ok(suffix.startsWith('/commits/') && details.has(sha), path)
    return reply('details', { sha, stats: details.get(sha), files: [{ patch: 'PRIVATE_PATCH' }] })
  }

  let skipped = 0
  const now = performance.now.bind(performance)
  Object.defineProperty(performance, 'now', { value: () => now() + skipped })
  Object.assign(timers, { setTimeout: async (ms: number) => {
    assert.ok(ms > 0 && ms <= 334, 'Unexpected retry or backoff')
    skipped += ms
  } })
  const spawn = childProcess.spawn
  Object.assign(childProcess, { spawn(command: string, args: string[], options: { shell?: boolean }) {
    if (['esbuild', 'esbuild.exe'].includes(basename(command))) return spawn(command, args, options)
    assert.equal(command, 'gitee')
    assert.ok(!options.shell)
    assert.deepEqual(args.slice(0, 3), ['api', '-X', 'GET'])
    const stdout = Readable.from([Buffer.from(JSON.stringify(respond(args[3])))])
    const child = Object.assign(new EventEmitter(), { stdout, stderr: Readable.from([]) })
    stdout.once('end', () => child.emit('close', 0))
    return child
  } })
  syncBuiltinESMExports()
  process.on('exit', () => writeFileSync(join(home, 'calls.json'), JSON.stringify({ calls, rows })))
}

if (basename(process.argv[1] ?? '') === 'index.ts') install()
