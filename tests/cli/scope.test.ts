import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'

const posix = { skip: process.platform === 'win32' }

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'odyssey scope '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of ['gh', 'gitee']) {
    writeFileSync(join(dir, name), `#!${process.execPath}
const path = process.argv.slice(2).find(arg => arg.startsWith('/') || arg === 'graphql')
const { HOME, USER_ID, ROUND } = process.env
require('node:fs').appendFileSync(HOME + '/calls', '${name} ' + path + '\\n')
const output = value => console.log(JSON.stringify(value))
const names = ['team/active', 'team/recent', 'lab/archive', 'team/new', 'lab/review']
function repoId(name) {
  if (ROUND === 'renamed' && name === 'team/moved') return 1
  if (ROUND === 'renamed' && name === 'team/recent') return 92
  if (ROUND === 'reused' && name === 'lab/archive') return 93
  return names.indexOf(name)+1
}
const repo = full_name => ({ id: repoId(full_name), full_name, default_branch: 'main',
  fork: ROUND.startsWith('fork') && full_name.startsWith('team/')
})
const contribution = nameWithOwner => ({ repository: {
  databaseId: repo(nameWithOwner).id, nameWithOwner, defaultBranchRef: { name: 'main' }
}})
if (path === '/user') output({ id: Number(USER_ID), login: 'alice' })
else if (path === 'graphql') {
  if (ROUND === 'broken') process.exit(1)
  output({data:{viewer:{contributionsCollection:{
    commitContributionsByRepository: [contribution('team/active')],
    issueContributionsByRepository: [], pullRequestContributionsByRepository: [],
    pullRequestReviewContributionsByRepository: [contribution('lab/review')]
  }}}})
} else if (path.startsWith('/user/repos')) {
  const repos = [ROUND === 'renamed' ? 'team/moved' : 'team/active','team/recent']
  if (ROUND === 'next') repos.push('team/new')
  output(repos.map(repo))
} else if (path.startsWith('/users/alice/events')) {
  output([{actor: {id: 1}, type: 'PushEvent', created_at: '2025-03-16T12:00:00Z', repo: repo('team/recent')}])
} else if (path.startsWith('/repos/')) {
  const fullName = path.slice(7)
  if (fullName === 'team/active' && ['forbidden', 'fork-denied', 'auth', 'fork-auth', 'intercept'].includes(ROUND)) {
    console.error(ROUND.endsWith('auth') ? 'HTTP 401' : ROUND === 'intercept' ? 'HTTP 403 由于您的访问存在安全风险，已经被拦截' : 'HTTP 403')
    process.exit(1)
  }
  if (fullName === 'team/active' && ROUND.endsWith('-retry') && !require('node:fs').existsSync(HOME + '/retried')) {
    require('node:fs').writeFileSync(HOME + '/retried', '1')
    console.error('HTTP 404')
    process.exit(1)
  }
  if (!names.includes(fullName) || ROUND === 'hidden' && fullName === 'lab/archive') {
    console.error('HTTP 404')
    process.exit(1)
  }
  const details = repo(fullName)
  if (details.fork) details.parent = { id: 42 }
  if (ROUND === 'fork-changed') details.id = 99
  output(details)
} else output([])
`, { mode: 0o700 })
  }
  return {
    calls: () => readFileSync(join(dir, 'calls'), 'utf8'),
    run(commands: string[], args: string[] = [], round = 'first', id = 1, year = 2025, platform = 'github') {
      const entry = commands.includes('q') ? 'src/cli/index.ts' : 'tests/cli/fixtures/scope.ts'
      const result = spawnSync(process.execPath, ['--import', 'tsx', entry,
        '--year', String(year), '--platform', platform, ...args], {
        env: { ...process.env, HOME: dir, PATH: dir, USER_ID: String(id), ROUND: round },
        encoding: 'utf8', timeout: 15000, input: commands.join('\n') + '\n',
      })
      assert.ifError(result.error)
      const output = result.stdout + result.stderr
      const selected = result.status === 0 ? JSON.parse(result.stdout.split('RESULT ').at(-1)!) : undefined
      return { status: result.status, output, selected }
    },
  }
}

test('explicit only validates the requested repositories and retains platform boundaries', posix, t => {
  const { run, calls } = fixture(t)
  const result = run(['done', 'y'], ['--repo', 'github:team/active', '--repo', 'gitee:team/active'],
    'first', 1, 2025, 'github,gitee')
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(result.selected, ['gitee:team/active', 'github:team/active'])
  assert.doesNotMatch(calls(), /graphql|\/user\/repos/)
  assert.match(calls(), /gh \/repos\/team\/active/)
  assert.match(calls(), /gitee \/repos\/team\/active/)
})

test('review evidence, batch selection, temporary overrides and account/year isolation', posix, t => {
  const { run } = fixture(t)
  const first = run(['search recent', 'remove team/active', 'add lab/archive', 'done', 'y'])
  assert.equal(first.status, 0, first.output)
  assert.match(first.output, /\[x\] github:lab\/review · 2025 年有贡献证据/)
  assert.match(first.output, /\[ \] github:team\/recent/)
  assert.match(first.output, /已选 2 个仓库，已发现但未选 2 个/)
  const next = run(['all github', 'done', 'q'], [], 'next')
  assert.equal(next.status, 130, next.output)
  assert.match(next.output, /team\/new .*新增/)
  assert.match(next.output, /已排除 github:team\/active/)
  assert.match(next.output, /已选 4 个仓库，已发现但未选 1 个/)
  const override = run(['done', 'y'], ['--repo', 'team/active'])
  assert.equal(override.status, 0, override.output)
  assert.match(override.output, /\[x\] github:team\/active/)
  const blocked = run(['done', 'add team/active', 'done', 'add lab/review', 'done', 'y'],
    ['--repo', 'team/active', '--exclude', 'TEAM/Active'])
  assert.equal(blocked.status, 0, blocked.output)
  assert.equal(blocked.output.match(/未选中仓库/g)?.length, 2)
  assert.deepEqual(blocked.selected, ['github:lab/review'])
  const union = run(['done', 'y'], ['--repo', 'lab/review', '--org', 'team'])
  assert.equal(union.status, 0, union.output)
  assert.deepEqual(union.selected, ['github:lab/review', 'github:team/recent'])
  assert.doesNotMatch(union.output, /lab\/archive/)
  const again = run(['done', 'y'], [], 'next')
  assert.equal(again.status, 0, again.output)
  assert.match(again.output, /已排除 github:team\/active/)
  assert.match(again.output, /\[x\] github:lab\/archive/)
  assert.match(again.output, /team\/new .*新增/)
  assert.deepEqual(again.selected, ['github:lab/archive', 'github:lab/review'])
  for (const other of [run(['q'], [], 'first', 2), run(['q'], [], 'first', 1, 2024)]) {
    assert.match(other.output, /\[x\] github:team\/active/)
    assert.doesNotMatch(other.output, /archive|已排除/)
  }
})

test('hidden selections survive a confirmed run and can later be restored', posix, t => {
  const { run } = fixture(t)
  const first = run(['add lab/archive', 'done', 'y'])
  assert.equal(first.status, 0, first.output)
  const hidden = run(['done', 'y'], [], 'hidden')
  assert.equal(hidden.status, 0, hidden.output)
  assert.match(hidden.output, /暂不可见/)
  const restored = run(['q'])
  assert.match(restored.output, /\[x\] github:lab\/archive/)
})

test('discovery failure never persists a replacement selection', posix, t => {
  const { run } = fixture(t)
  const first = run(['remove team/active', 'done', 'y'])
  assert.deepEqual(first.selected, ['github:lab/review'])
  const partial = run(['add team/active', 'done', 'y'], [], 'broken')
  assert.match(partial.output, /不更新历史选择/)
  assert.deepEqual(partial.selected, ['github:lab/review', 'github:team/active'])
  const next = run(['org team', 'done', 'y'])
  assert.deepEqual(next.selected, ['github:lab/review', 'github:team/recent'])
  const manual = run(['add team/active', 'done', 'y'])
  assert.equal(manual.selected.length, 3)
  assert.deepEqual(run(['done', 'y']).selected, manual.selected)
})

test('Gitee activity outside target year remains unselected, manual review repo is accepted', posix, t => {
  const { run, calls } = fixture(t)
  const older = run(['done', 'add lab/review', 'done', 'y'], [], 'first', 1, 2024, 'gitee')
  assert.match(older.output, /\[ \] gitee:team\/recent · 近期候选/)
  assert.deepEqual(older.selected, ['gitee:lab/review'])
  const active = run(['done', 'q'], [], 'first', 1, 2025, 'gitee')
  assert.equal(active.status, 130, active.output)
  assert.match(active.output, /已选 1 个仓库，已发现但未选 1 个/)
  assert.match(active.output, /\[x\] gitee:team\/recent · 2025 年有贡献证据/)
  assert.doesNotMatch(calls(), /commits|pulls/)
})

test('only confirmed forks load parent metadata and reject changed identity', posix, t => {
  const { run, calls } = fixture(t)
  const cancelled = run(['done', 'q'], [], 'fork')
  assert.equal(cancelled.status, 130)
  assert.doesNotMatch(calls(), /\/repos\/team/)
  const confirmed = run(['done', 'y'], [], 'fork')
  assert.match(confirmed.output, /PARENT team\/active 42/)
  assert.doesNotMatch(calls(), /\/repos\/team\/recent/)
  const changed = run(['done', 'y'], [], 'fork-changed')
  assert.notEqual(changed.status, 0)
  assert.match(changed.output, /仓库身份已变更/)
})

test('renames preserve exclusion and name reuse does not inherit a selected identity', posix, t => {
  const { run } = fixture(t)
  const first = run(['remove team/active', 'add team/recent', 'add lab/archive', 'done', 'y'])
  assert.deepEqual(first.selected, ['github:lab/archive', 'github:lab/review', 'github:team/recent'])
  const moved = run(['done', 'y'], [], 'renamed')
  assert.match(moved.output, /已排除 github:team\/moved/)
  assert.match(moved.output, /\[ \] github:team\/recent .*新增/)
  assert.deepEqual(moved.selected, ['github:lab/archive', 'github:lab/review'])
  const reused = run(['done', 'y'], [], 'reused')
  assert.deepEqual(reused.selected, ['github:lab/review', 'github:team/recent'])
  assert.deepEqual(run(['done', 'y']).selected, first.selected)
})

test('explicit exclusion preempts verification for explicit, manual and hidden prior selections', posix, t => {
  const { run, calls } = fixture(t)
  const requested = run(['add team/gone', 'done', 'y'],
    ['--repo', 'team/gone', '--exclude', 'team/Gone', '--repo', 'team/active'])
  assert.deepEqual(requested.selected, ['github:team/active'])
  assert.match(requested.output, /--exclude github:team\/[Gg]one/)
  assert.doesNotMatch(calls(), /\/repos\/team\/gone/)
  const prior = run(['add lab/archive', 'done', 'y'])
  assert.ok(prior.selected.includes('github:lab/archive'))
  const offset = calls().length
  const hidden = run(['done', 'y'], ['--exclude', 'lab/archive'], 'hidden')
  assert.equal(hidden.status, 0, hidden.output)
  assert.doesNotMatch(calls().slice(offset), /\/repos\/lab\/archive/)
})

test('isolated explicit verification failures offer retry, skip or cancel without keeping unverifiable rows', posix, t => {
  const { run, calls } = fixture(t)
  const args = ['--repo', 'team/active', '--repo', 'lab/archive']
  for (const [first, round] of [['team/active', 'forbidden'], ['team/missing', 'first']]) {
    const skipped = run(['k', 's', 'done', 'y'], ['--repo', first, ...args.slice(2)], round)
    assert.deepEqual(skipped.selected, ['github:lab/archive'], skipped.output)
    assert.match(skipped.output, /重试.*跳过.*取消/)
    assert.doesNotMatch(skipped.output, /keep|保留有效数据/)
  }
  const retried = run(['retry', 'done', 'y'], args, 'explicit-retry')
  assert.deepEqual(retried.selected, ['github:lab/archive', 'github:team/active'], retried.output)
  const before = calls().length
  assert.equal(run(['q'], args, 'forbidden').status, 130)
  assert.doesNotMatch(calls().slice(before), /\/repos\/lab\/archive/)
})

test('skipping a fork requires reconfirmation, restores its prior selection and permits retry', posix, t => {
  const { run } = fixture(t)
  const prior = run(['all', 'done', 'y'])
  const skipped = run(['done', 'y', 'skip', 'done', 'y'], [], 'fork-denied')
  assert.deepEqual(skipped.selected, ['github:lab/review', 'github:team/recent'], skipped.output)
  assert.equal(skipped.output.match(/输入 y 确认/g)?.length, 2)
  assert.deepEqual(run(['done', 'y']).selected, prior.selected)
  const retried = run(['done', 'y', 'r'], [], 'fork-retry')
  assert.deepEqual(retried.selected, prior.selected, retried.output)
  assert.match(retried.output, /PARENT team\/active 42/)
  const changed = run(['done', 'y', 's', 'q'], [], 'fork-changed')
  assert.equal(changed.status, 130)
  assert.deepEqual(run(['done', 'y']).selected, prior.selected)
})

test('platform-wide verification errors stop further requests on the affected platform', posix, t => {
  const { run, calls } = fixture(t)
  const args = ['--repo', 'team/active', '--repo', 'lab/archive']
  for (const [platform, round] of [['github', 'auth'], ['gitee', 'intercept']]) {
    const failed = run(['s', 'done', 'y'], args, round, 1, 2025, platform)
    assert.notEqual(failed.status, 0)
    assert.match(failed.output, /仓库选择已停止/)
    assert.doesNotMatch(failed.output, /跳过整仓/)
    assert.doesNotMatch(calls(), /\/repos\/lab\/archive/)
  }
  const prior = run(['all', 'done', 'y'])
  const offset = calls().length
  const fork = run(['done', 'y', 's'], [], 'fork-auth')
  assert.notEqual(fork.status, 0)
  assert.match(fork.output, /仓库选择已停止/)
  assert.doesNotMatch(calls().slice(offset), /\/repos\/team\/recent/)
  assert.deepEqual(run(['done', 'y']).selected, prior.selected)
  const dual = run(['done', 'y'], ['--repo', 'gitee:team/recent', '--repo', 'gitee:team/active',
    '--repo', 'gitee:lab/archive', '--repo', 'github:lab/archive'], 'intercept', 1, 2025, 'github,gitee')
  assert.deepEqual(dual.selected, ['github:lab/archive'], dual.output)
  assert.doesNotMatch(calls(), /gitee \/repos\/lab\/archive/)
})

test('unattended additions respect exclusions, verify forks and leave the saved selection unchanged', posix, t => {
  const { run } = fixture(t)
  const baseline = run(['remove team/active', 'done', 'y'])
  const expanded = run([], ['--auto', '--include', 'team/active', '--include', 'team/recent', '--include', 'lab/archive',
    '--exclude', 'lab/archive'], 'fork')
  assert.deepEqual(expanded.selected, ['github:lab/review', 'github:team/recent'], expanded.output)
  assert.match(expanded.output, /PARENT team\/recent 42/)
  assert.deepEqual(run(['done', 'y']).selected, baseline.selected)
  const denied = run([], ['--auto', '--include', 'lab/archive'], 'hidden')
  assert.notEqual(denied.status, 0)
  assert.match(denied.output, /allow-partial/)
})

test('unattended Gitee selects accessible repositories and respects explicit exclusions', posix, t => {
  const { run } = fixture(t)
  const result = run([], ['--auto', '--exclude', 'team/recent'], 'first', 1, 2025, 'gitee')
  assert.deepEqual(result.selected, ['gitee:team/active'], result.output)
})
