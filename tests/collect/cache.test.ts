import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { clearCache, readDetail, readSnapshot, writeDetail, writeSnapshot } from '../../src/cache/details.js'
import { loadSelection, saveSelection } from '../../src/state/selection.js'

const repo = { platform: 'github', id: '12', fullName: 'team/demo', defaultBranch: 'main' } as const
const account = { platform: 'github', id: '7', login: 'ember' } as const
const sha = 'a'.repeat(40)
const stats = { additions: 0, deletions: 3 }
const gitee = { ...repo, platform: 'gitee' as const }
const owner = { ...account, platform: 'gitee' as const }

function isolated(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'odyssey cache '))
  const key = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const original = process.env[key]
  process.env[key] = home
  t.after(() => {
    if (original === undefined) delete process.env[key]
    else process.env[key] = original
    rmSync(home, { recursive: true, force: true })
  })
  assert.equal(homedir(), home)
  return { home, cache: join(home, '.code-odyssey', 'cache') }
}

test('only a complete pair is kept, scoped by stable IDs, platform and SHA', async t => {
  const { cache } = isolated(t)
  const payload = { ...stats, body: 'private', files: [{ patch: 'secret diff' }] }
  const mask = process.umask(0)
  try {
    await writeDetail(repo, account, sha, payload)
  } finally {
    process.umask(mask)
  }
  assert.deepEqual(await readDetail({ ...repo, fullName: 'other/new' }, account, sha), stats)
  assert.equal(await readDetail({ ...repo, id: '13' }, account, sha), undefined)
  assert.equal(await readDetail(repo, { ...account, id: '8' }, sha), undefined)
  assert.equal(await readDetail(repo, account, 'b'.repeat(40)), undefined)
  assert.equal(await readDetail({ ...repo, platform: 'gitee' }, { ...account, platform: 'gitee' }, sha), undefined)
  const [name] = readdirSync(cache)
  const file = join(cache, name)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), stats)
  if (process.platform !== 'win32') {
    assert.equal(statSync(cache).mode & 0o777, 0o700)
    assert.equal(statSync(file).mode & 0o777, 0o600)
  }
})

test('private Gitee snapshots bind account, repository, year and timezone independently of details', async t => {
  const { cache } = isolated(t)
  const data = { title: '修正日历', ids: [1, 2] }
  await writeSnapshot(gitee, owner, 2026, 'Asia/Shanghai', data)
  const [file] = readdirSync(cache)
  if (process.platform !== 'win32') assert.equal(statSync(join(cache, file)).mode & 0o777, 0o600)
  assert.deepEqual(await readSnapshot(gitee, owner, 2026, 'Asia/Shanghai'), data)
  assert.equal(await readSnapshot(gitee, { ...owner, id: '8' }, 2026, 'Asia/Shanghai'), undefined)
  assert.equal(await readSnapshot({ ...gitee, id: '13' }, owner, 2026, 'Asia/Shanghai'), undefined)
  assert.equal(await readSnapshot(gitee, owner, 2025, 'Asia/Shanghai'), undefined)
  assert.equal(await readSnapshot(gitee, owner, 2026, 'UTC'), undefined)
  await assert.rejects(writeSnapshot(repo, account, 2026, 'UTC', data), { code: 'cache' })
  await assert.rejects(readSnapshot(gitee, account, 2026, 'UTC'), { code: 'cache' })
  await assert.rejects(writeSnapshot({ ...gitee, id: '../x' }, owner, 2026, 'UTC', data), { code: 'cache' })
  await writeDetail(gitee, owner, sha, stats)
  assert.deepEqual(await readDetail(gitee, owner, sha), stats)
  assert.equal(await clearCache(), 2)
  assert.equal(await readSnapshot(gitee, owner, 2026, 'Asia/Shanghai'), undefined)
})

test('a damaged, misplaced or oversized Gitee snapshot is a cache miss', async t => {
  const { cache } = isolated(t)
  const read = () => readSnapshot(gitee, owner, 2026, 'UTC')
  await writeSnapshot(gitee, owner, 2026, 'UTC', { title: 'blue' })
  const file = join(cache, readdirSync(cache)[0])
  const initial = readFileSync(file, 'utf8')
  writeFileSync(file, initial.replace('blue', 'teal'))
  assert.equal(await read(), undefined)
  await writeSnapshot(gitee, owner, 2025, 'UTC', { title: 'blue' })
  const other = readdirSync(cache).map(name => join(cache, name)).find(path => path !== file)!
  writeFileSync(file, readFileSync(other))
  assert.equal(await read(), undefined)
  writeFileSync(file, '{')
  assert.equal(await read(), undefined)
  writeFileSync(file, initial)
  const padding = Buffer.alloc(1024 * 1024, 32)
  for (let i = 0; i < 32; i++) appendFileSync(file, padding)
  assert.equal(await read(), undefined)
  await writeSnapshot(gitee, owner, 2026, 'UTC', { title: 'recovered' })
  assert.deepEqual(await read(), { title: 'recovered' })
})

test('concurrent Gitee snapshot writers publish one intact result and refuse hard links', async t => {
  const { cache, home } = isolated(t)
  const write = (n: number) => writeSnapshot(gitee, owner, 2026, 'UTC', { n, title: String(n).repeat(1024) })
  await Promise.all([0, 1, 2, 3].map(write))
  const result = await readSnapshot(gitee, owner, 2026, 'UTC') as { n: number, title: string }
  assert.ok([0, 1, 2, 3].includes(result.n))
  assert.equal(result.title, String(result.n).repeat(1024))
  assert.equal(readdirSync(cache).length, 1)
  const file = join(cache, readdirSync(cache)[0])
  const before = readFileSync(file)
  const outside = join(home, 'outside')
  linkSync(file, outside)
  await assert.rejects(readSnapshot(gitee, owner, 2026, 'UTC'), { code: 'cache' })
  await assert.rejects(write(4), { code: 'cache' })
  await assert.rejects(clearCache(), { code: 'cache' })
  assert.deepEqual(readFileSync(outside), before)
  assert.deepEqual(readFileSync(file), before)
})

test('corruption is a miss and invalid updates cannot erase complete pairs', async t => {
  const { cache } = isolated(t)
  await writeDetail(repo, account, sha, stats)
  const file = join(cache, readdirSync(cache)[0])
  for (const text of ['{', '{"additions":0}', '{"additions":0,"deletions":-1}', ' '.repeat(1000)]) {
    writeFileSync(file, text)
    assert.equal(await readDetail(repo, account, sha), undefined)
  }
  await writeDetail(repo, account, sha, stats)
  await assert.rejects(writeDetail(repo, account, sha, { additions: NaN, deletions: 0 }), { code: 'cache' })
  await assert.rejects(writeDetail(repo, account, '../other', stats), { code: 'cache' })
  assert.deepEqual(await readDetail(repo, account, sha), stats)
})

test('parallel writers leave complete isolated values, even with repeated SHAs', async t => {
  const { cache } = isolated(t)
  const ids = Array.from({ length: 20 }, (_, n) => n.toString(16).padStart(40, '0'))
  await Promise.all(ids.flatMap((id, additions) => [1, 2].map(deletions =>
    writeDetail(repo, account, id, { additions, deletions }))))
  assert.equal(readdirSync(cache).length, ids.length)
  for (const [index, id] of ids.entries()) {
    const data = await readDetail(repo, account, id)
    assert.equal(data?.additions, index)
    assert.ok(data.deletions === 1 || data.deletions === 2)
  }
  await writeDetail(repo, account, ids[0], stats)
  assert.deepEqual(await readDetail(repo, account, ids[0]), stats)
})

test('cache redirection is rejected, including during cleanup', async t => {
  const { home, cache } = isolated(t)
  const outside = join(home, 'outside')
  mkdirSync(outside)
  mkdirSync(join(home, '.code-odyssey'))
  symlinkSync(outside, cache, 'junction')
  await assert.rejects(writeDetail(repo, account, sha, stats), { code: 'cache' })
  await assert.rejects(readDetail(repo, account, sha), { code: 'cache' })
  await assert.rejects(clearCache(), { code: 'cache' })
  assert.deepEqual(readdirSync(outside), [])
})

test('linked cache entries cannot reach another file', { skip: process.platform === 'win32' }, async t => {
  const { home, cache } = isolated(t)
  await writeDetail(repo, account, sha, stats)
  const file = join(cache, readdirSync(cache)[0])
  const target = join(home, 'private')
  writeFileSync(target, 'private')
  rmSync(file)
  symlinkSync(target, file)
  await assert.rejects(readDetail(repo, account, sha), { code: 'cache' })
  await assert.rejects(writeDetail(repo, account, sha, stats), { code: 'cache' })
  await assert.rejects(clearCache(), { code: 'cache' })
  assert.equal(readFileSync(target, 'utf8'), 'private')
})

test('npm start -- --clear-cache preserves selection, credentials, unrelated files and reports', async t => {
  const { home, cache } = isolated(t)
  const selection = { selected: ['team/active'], excluded: ['team/demo'], seen: ['team/active', 'team/demo'] }
  await saveSelection(account, 2025, selection)
  await writeDetail(repo, account, sha, stats)
  const protectedFiles = [join(home, 'code-odyssey-2025.html'), join(home, 'credentials'), join(cache, 'other.json')]
  for (const path of protectedFiles) writeFileSync(path, 'keep')
  const calls = join(home, 'calls')
  for (const program of ['gh', 'gitee']) {
    writeFileSync(join(home, program), `#!${process.execPath}
require('node:fs').appendFileSync(${JSON.stringify(calls)}, 'called')`, { mode: 0o700 })
  }
  const result = spawnSync(process.execPath, [process.env.npm_execpath!, 'start', '--', '--clear-cache'], {
    encoding: 'utf8', timeout: 15000,
    env: { ...process.env, PATH: home + (process.platform === 'win32' ? ';' : ':') + process.env.PATH },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /已清理 1 条详情缓存/)
  assert.throws(() => statSync(calls), { code: 'ENOENT' })
  assert.deepEqual(await loadSelection(account, 2025), selection)
  for (const path of protectedFiles) assert.equal(readFileSync(path, 'utf8'), 'keep')
  assert.equal(await readDetail(repo, account, sha), undefined)
  assert.equal(await clearCache(), 0)
})

test('ordinary wizard keeps an explicitly excluded contribution after clearing details', { skip: process.platform === 'win32' }, async t => {
  const { home } = isolated(t)
  await saveSelection(account, 2025, { selected: ['team/active'], excluded: ['team/demo'], seen: ['team/active', 'team/demo'] })
  await writeDetail(repo, account, sha, stats)
  assert.equal(await clearCache(), 1)
  writeFileSync(join(home, 'gh'), `#!${process.execPath}
const path = process.argv.slice(2).find(a => a.startsWith('/') || a === 'graphql')
const repos = ['team/active','team/demo'].map((nameWithOwner, i) =>
  ({repository:{databaseId: i + 11, nameWithOwner, defaultBranchRef:{name:'main'}}}))
console.log(JSON.stringify(path === '/user' ? {id:7,login:'ember'} : path === 'graphql'
  ? {data:{viewer:{contributionsCollection:{commitContributionsByRepository:repos,
    issueContributionsByRepository: [], pullRequestContributionsByRepository:[],pullRequestReviewContributionsByRepository:[]}}}} : []))
`, { mode: 0o700 })
  const rerun = spawnSync(process.execPath, ['--import', 'tsx', 'tests/cli/fixtures/scope.ts',
    '--year', '2025', '--platform', 'github'], {
    env: { ...process.env, PATH: home }, input: 'done\ny\n', encoding: 'utf8', timeout: 10000,
  })
  assert.equal(rerun.status, 0, rerun.stdout + rerun.stderr)
  assert.deepEqual(JSON.parse(rerun.stdout.split('RESULT ').at(-1)!), ['github:team/active'])
  assert.deepEqual((await loadSelection(account, 2025)).excluded, ['team/demo'])
})

test('private umask permits cold and warm cache access', { skip: process.platform === 'win32' }, async t => {
  isolated(t)
  const mask = process.umask(0o077)
  try {
    await writeDetail(repo, account, sha, stats)
    assert.deepEqual(await readDetail(repo, account, sha), stats)
    assert.equal(await clearCache(), 1)
  } finally {
    process.umask(mask)
  }
})

for (const interrupt of [false, true]) {
  test(`competing process ${interrupt ? 'recovers an interrupted writer' : 'keeps the first publication'}`, { timeout: 8000 }, async t => {
    const { cache } = isolated(t)
    await writeDetail(repo, account, sha, stats)
    const path = join(cache, readdirSync(cache)[0])
    const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
      import fs from 'node:fs'
      import { syncBuiltinESMExports } from 'node:module'
      import { writeDetail } from './src/cache/details.ts'
      const rename = fs.renameSync
      fs.renameSync = (source, dest) => {
        if (dest === process.argv[1]) {
          process.send('ready')
          const until = Date.now() + 4000
          while (!fs.existsSync(process.argv[2])) {
            if (Date.now() > until) process.exit(2)
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
          }
        }
        return rename(source, dest)
      }
      syncBuiltinESMExports()
      await writeDetail(${JSON.stringify(repo)}, ${JSON.stringify(account)}, '${sha}', { additions: 19, deletions: 1 })
      process.disconnect()
    `, path, path + '.go'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    t.after(() => { if (child.exitCode === null && !child.signalCode) child.kill() })
    await once(child, 'message')
    const next = { additions: 8, deletions: 2 }
    const pending = writeDetail(repo, account, sha, next)
    await new Promise(resolve => setTimeout(resolve, 100))
    assert.deepEqual(await readDetail(repo, account, sha), stats)
    const exit = once(child, 'exit')
    if (interrupt) child.kill('SIGKILL')
    else writeFileSync(path + '.go', '')
    const [code] = await exit
    if (!interrupt) {
      assert.equal(code, 0)
      rmSync(path + '.go')
    }
    await pending
    assert.deepEqual(await readDetail(repo, account, sha), interrupt ? next : { additions: 19, deletions: 1 })
    assert.equal(readdirSync(cache).length, 1)
  })
}
