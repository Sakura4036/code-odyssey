import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { analyze } from '../../src/analysis/facts.js'
import { readSnapshot } from '../../src/cache/details.js'
import type { Session } from '../../src/cli/session.js'
import { collectDetails } from '../../src/collect/queue.js'
import { collectScheduled } from '../../src/collect/run.js'
import { localStats } from '../../src/providers/local-git.js'
import { type api, ApiError } from '../../src/providers/process.js'

const repo = { platform: 'gitee', fullName: 'owl/night.sky', defaultBranch: 'main', id: '2' } as const

function fixture(t: TestContext, init: string[] = []) {
  const root = mkdtempSync(join(tmpdir(), '奇旅 git '))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }))
  const cwd = join(root, repo.fullName)
  mkdirSync(cwd, { recursive: true })
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd, encoding: 'utf8', env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: root, XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Owl', GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Owl', GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim()
  git('init', '-q', '-b', 'main', '--template=', ...init)
  git('remote', 'add', 'origin', 'git@gitee.com:owl/night.sky.git')
  function commit(body?: string | Buffer, path = 'text') {
    if (body !== undefined) writeFileSync(join(cwd, path), body)
    git('add', '.')
    git('commit', '--allow-empty', '-qm', 'fixture')
    return git('rev-parse', 'HEAD')
  }
  return { root, cwd, git, commit }
}

test('only returns the requested root and non-merge commits, tolerating missing objects in a batch', async t => {
  const { root, git, commit } = fixture(t)
  const initial = commit('a\nb\nc\n')
  const deletion = commit('a\n')
  const empty = commit()
  const binary = commit(Buffer.from([0, 1, 2]), 'binary')
  git('checkout', '-qb', 'topic')
  commit('unrequested\n', 'other')
  git('checkout', '-q', 'main')
  git('merge', '--no-ff', '-qm', 'merge', 'topic')
  const merge = git('rev-parse', 'HEAD')
  const shas = [initial, 'f'.repeat(40), deletion, initial, empty, binary, merge]
  assert.deepEqual(await localStats([root], repo, shas), new Map([
    [initial, { additions: 3, deletions: 0 }], [deletion, { additions: 0, deletions: 2 }],
    [empty, { additions: 0, deletions: 0 }], [binary, { additions: 0, deletions: 0 }],
  ]))
})

function useHome(t: TestContext, root: string) {
  const home = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const previous = process.env[home]
  process.env[home] = root
  t.after(() => {
    if (previous === undefined) delete process.env[home]
    else process.env[home] = previous
  })
}

test('local results fill only selected SHAs and cannot become authoritative platform cache hits', async t => {
  const { root, commit } = fixture(t)
  useHome(t, root)
  const account = { platform: repo.platform, id: '9', login: 'owl' }
  const session: Session = {
    mode: 'generate', platforms: [repo.platform], accounts: [account], timezone: 'UTC', year: 2026,
    cutoff: '2026-12-29T00:00:00Z', repos: [], orgs: [], exclude: [], output: root,
    exportJson: false, noOpen: true, refresh: false,
  }
  const known = commit('one\ntwo\n')
  commit('unselected\n')
  const missing = 'f'.repeat(40)
  const commits = [known, missing].map(sha => ({
    sha, authorId: account.id, authoredAt: session.cutoff, title: 'test', url: '', parentCount: 1,
  }))
  const queries: string[] = []
  const request: typeof api = async <T>(platform: string, path: string) => {
    assert.equal(platform, 'gitee')
    const sha = path.split('/').at(-1)!
    queries.push(sha)
    return { sha, stats: { additions: 7, deletions: 5 } } as T
  }
  const fast = await collectDetails(repo, account, { ...session, fast: true, gitRoots: [root] }, commits, request)
  assert.deepEqual(queries, [missing])
  assert.deepEqual(fast.commits.map(c => c.stats), [{ additions: 2, deletions: 0 }, { additions: 7, deletions: 5 }])
  const full = await collectDetails(repo, account, session, commits, request)
  assert.deepEqual(queries, [missing, known])
  assert.equal(full.hits, 1)
  assert.deepEqual(full.commits[0].stats, { additions: 7, deletions: 5 })
})

test('after a local Git hit only a bounded whole-scope remainder is filled with platform-verified pairs', async t => {
  const { root, commit } = fixture(t)
  useHome(t, root)
  const account = { platform: repo.platform, id: '9', login: 'owl' }
  const session: Session = {
    mode: 'generate', platforms: [repo.platform], accounts: [account], timezone: 'UTC', year: 2026,
    cutoff: '2026-12-29T00:00:00Z', repos: [], orgs: [], exclude: [], output: root,
    exportJson: false, noOpen: true, refresh: false, fast: true, gitRoots: [root], auto: true,
  }
  const local = commit('one\ntwo\n')
  const repos = [repo, { ...repo, fullName: 'owl/east', id: '3' }, { ...repo, fullName: 'owl/west', id: '4' }]
  const paths: string[] = []
  const prompt = { signal: new AbortController().signal, ask: async () => assert.fail(), write: () => {} }
  let second = 65
  let denied = false
  const request: typeof api = async <T>(_: string, path: string) => {
    const index = repos.findIndex(r => path.startsWith('/repos/' + r.fullName + '/'))
    assert.ok(index >= 0)
    const count = index === 0 ? 1 : index === 1 ? 64 : second
    const sha = (n: number) => index === 0 ? local : (index * 1000 + n).toString(16).padStart(40, '0')
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(count) } }] as T
    if (path.includes('/commits?')) return Array.from({ length: count }, (_, i) => ({
      sha: sha(count - i), parents: i === count - 1 ? [] : [{ sha: sha(count - i - 1) }],
      author: { id: 9 }, commit: { message: 'fixture', author: { date: session.cutoff } },
    })) as T
    if (path.includes('/commits/')) {
      paths.push(path)
      if (denied) throw new ApiError('blocked')
      return { sha: path.split('/').at(-1), stats: { additions: 1, deletions: 1 } } as T
    }
    if (path.includes('/issues?') || path.includes('/pulls?')) return [] as T
    return assert.fail(path)
  }
  async function run(scope = repos) {
    paths.length = 0
    return analyze(await collectScheduled(session, scope, prompt, request), session).display
  }
  assert.deepEqual((await run()).lineCoverage, { known: 1, eligible: 130 })
  assert.equal(paths.length, 0)
  second = 64
  assert.deepEqual((await run(repos.slice(1))).lineCoverage, { known: 0, eligible: 128 })
  assert.equal(paths.length, 0)
  const full = await run()
  assert.deepEqual(full.lineCoverage, { known: 129, eligible: 129 })
  assert.equal(full.additions, 130)
  assert.equal(new Set(paths).size, 128)
  assert.ok(paths.every(path => !path.endsWith(local)))
  assert.deepEqual(await run(), full)
  assert.equal(paths.length, 0)
  const before = await readSnapshot(repos[1], account, session.year, session.timezone)
  const next = await readSnapshot(repos[2], account, session.year, session.timezone)
  assert.ok(before && next)
  session.refresh = true
  session.cutoff = '2026-12-30T00:00:00Z'
  denied = true
  await assert.rejects(run(), { code: 'incomplete' })
  assert.ok(paths.every(p => p.includes('/east/')))
  assert.deepEqual(await readSnapshot(repos[1], account, session.year, session.timezone), before)
  assert.deepEqual(await readSnapshot(repos[2], account, session.year, session.timezone), next)
})

test('uses the complete object ID even for a SHA-256 repository', async t => {
  const { root, commit } = fixture(t, ['--object-format=sha256'])
  const sha = commit('a\nb\n')
  assert.equal(sha.length, 64)
  assert.deepEqual(await localStats([root], repo, [sha, sha.slice(0, 40)]), new Map([
    [sha, { additions: 2, deletions: 0 }],
  ]))
})

test('a shallow boundary is not counted as a root or allowed to mask its complete child', async t => {
  const { root, cwd, commit, git } = fixture(t)
  commit('a\nb\n')
  const boundary = commit('a\nb\nc\n')
  const complete = commit('a\nb\nc\nd\n')
  const clone = join(root, 'shallow')
  git('clone', '-q', '--template=', '--no-checkout', '--depth=2', pathToFileURL(cwd).href, clone)
  git('-C', clone, 'remote', 'set-url', 'origin', 'https://gitee.com/portal/other')
  git('-C', clone, 'remote', 'add', 'verified', 'https://gitee.com/owl/night.sky')
  assert.deepEqual(await localStats([clone], repo, [boundary, complete]), new Map([
    [complete, { additions: 1, deletions: 0 }],
  ]))
})

test('uses explicitly selected submodule metadata but never follows a worktree pointer', async t => {
  const { root, cwd, commit, git } = fixture(t)
  const sha = commit('one\ntwo\n')
  const parent = join(root, 'super')
  const metadata = join(parent, '.git', 'modules', 'docs', 'api')
  const worktree = join(parent, 'docs', 'api')
  mkdirSync(dirname(metadata), { recursive: true })
  git('clone', '-q', '--template=', '--no-checkout', '--separate-git-dir', metadata, cwd, worktree)
  git('-C', worktree, 'remote', 'set-url', 'origin', 'git@gitee.com:owl/night.sky.git')
  assert.equal((await localStats([worktree, parent, dirname(metadata)], repo, [sha])).size, 0)
  assert.deepEqual(await localStats([metadata], repo, [sha]), new Map([[sha, { additions: 2, deletions: 0 }]]))
})

test('a bare repository requires direct selection, an exact remote and safe metadata', async t => {
  const { root, cwd, commit, git } = fixture(t)
  const sha = commit('line\n')
  const bare = join(root, 'isolated', repo.fullName)
  git('clone', '-q', '--template=', '--bare', cwd, bare)
  for (const url of ['https://gitee.com/other/night.sky', 'https://name:example@gitee.com/owl/night.sky']) {
    git('-C', bare, 'remote', 'set-url', 'origin', url)
    assert.equal((await localStats([bare], repo, [sha])).size, 0)
  }
  git('-C', bare, 'remote', 'set-url', 'origin', 'https://gitee.com/owl/night.sky.git')
  assert.equal((await localStats([dirname(bare), dirname(dirname(bare))], repo, [sha])).size, 0)
  assert.deepEqual(await localStats([bare], repo, [sha]), new Map([[sha, { additions: 1, deletions: 0 }]]))
  for (const name of ['HEAD', 'config']) {
    const target = join(bare, name)
    const other = join(root, name)
    renameSync(target, other)
    assert.equal((await localStats([bare], repo, [sha])).size, 0)
    linkSync(other, target)
    assert.equal((await localStats([bare], repo, [sha])).size, 0)
    unlinkSync(target)
    renameSync(other, target)
  }
  const objects = join(bare, 'objects')
  renameSync(objects, join(root, 'objects'))
  symlinkSync(join(root, 'objects'), objects, 'junction')
  assert.equal((await localStats([bare], repo, [sha])).size, 0)
})

test('only explicit roots and exact credential-free Gitee fetch URLs qualify', async t => {
  const { root, cwd, commit, git } = fixture(t)
  const sha = commit('a\n')
  const shas = [sha, 'HEAD', '--all', 'a'.repeat(7)]
  for (const remote of [
    'https://gitee.com/wrong/night.sky', 'https://gitee.com/owl/night-sky',
    'https://example.org/owl/night.sky.git', 'https://user:example@gitee.com/owl/night.sky',
    'git@other.example.org:owl/night.sky.git',
  ]) {
    git('remote', 'set-url', 'origin', remote)
    assert.equal((await localStats([cwd], repo, shas)).size, 0)
  }
  git('remote', 'set-url', 'origin', 'ssh://git@gitee.com/owl/night.sky.git')
  assert.equal((await localStats([], repo, shas)).size, 0)
  assert.equal((await localStats([root], { ...repo, platform: 'github' }, shas)).size, 0)
  assert.equal((await localStats([root], { ...repo, fullName: '../owl/night.sky' }, shas)).size, 0)
  assert.deepEqual(await localStats([join(root, 'missing'), join(root, 'x'.repeat(5000)), dirname(cwd)], repo, shas),
    new Map([[sha, { additions: 1, deletions: 0 }]]))
})

test('uses committed objects, ignoring replacements, worktree changes and local diff configuration', async t => {
  const { root, cwd, git, commit } = fixture(t)
  const sha = commit('a\nb\n')
  const alt = commit('a\n')
  git('replace', sha, alt)
  git('config', 'diff.external', 'exit 42')
  git('config', 'diff.untrusted.textconv', 'exit 43')
  writeFileSync(join(cwd, '.gitattributes'), '* diff=untrusted\n')
  writeFileSync(join(cwd, 'text'), 'modified\n')
  const before = git('status', '--porcelain')
  assert.deepEqual(await localStats([root], repo, [sha]), new Map([[sha, { additions: 2, deletions: 0 }]]))
  assert.equal(git('status', '--porcelain'), before)
  assert.equal(existsSync(join(cwd, '.git', 'index.lock')), false)
})

test('refuses linked repositories and external object stores', async t => {
  const { root, cwd, commit } = fixture(t)
  const sha = commit('line\n')
  const selected = join(root, 'selected')
  mkdirSync(selected)
  symlinkSync(cwd, join(selected, 'night.sky'), 'junction')
  assert.equal((await localStats([selected], repo, [sha])).size, 0)
  writeFileSync(join(cwd, '.git', 'objects', 'info', 'alternates'), join(root, 'other'))
  assert.equal((await localStats([cwd], repo, [sha])).size, 0)
})

test('does not follow linked loose object directories outside the selected clone', async t => {
  const { root, cwd, commit } = fixture(t)
  const sha = commit('line\n')
  const fanout = join(cwd, '.git', 'objects', sha.slice(0, 2))
  const outside = join(root, 'other')
  renameSync(fanout, outside)
  symlinkSync(outside, fanout, 'junction')
  assert.equal((await localStats([cwd], repo, [sha])).size, 0)
})

test('cancellation wins over cache misses and unavailable Git', async t => {
  const { root, commit } = fixture(t)
  const sha = commit('line\n')
  await assert.rejects(localStats([], repo, [], AbortSignal.abort()), { code: 'cancelled' })
  const controller = new AbortController()
  const reading = localStats([root], repo, [sha], controller.signal)
  controller.abort()
  await assert.rejects(reading, { code: 'cancelled' })
  const path = process.env.PATH
  try {
    process.env.PATH = root
    assert.equal((await localStats([root], repo, [sha])).size, 0)
  } finally {
    process.env.PATH = path
  }
})
