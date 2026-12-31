import { parseArgs, resolveScope } from '../../src/cli/args.js'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { resolve } from 'node:path'

const entry = resolve('src/cli/index.ts')
function run(...args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', entry, ...args], {
    encoding: 'utf8', env: { ...process.env, PATH: '' }, timeout: 10000,
  })
}

test('help and version work without platform tools', () => {
  const help = run('--help')
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /--platform/)
  const version = run('--version')
  assert.equal(version.status, 0, version.stderr)
  assert.match(version.stdout, /\d+\.\d+\.\d+/)
})

test('new year is evaluated in report timezone', () => {
  const now = new Date('2025-12-31T16:05:00Z')
  assert.throws(() => parseArgs(['--year', '2026', '--timezone', 'UTC'], now), { code: 'year' })
  assert.equal(parseArgs(['--year', '2026', '--timezone', 'Asia/Shanghai'], now).mode, 'generate')
})

test('defer platform resolution and deduplicate after prefixing', () => {
  const options = parseArgs(['--repo', 'a/b', '--repo', 'github:a/b', '--output', 'my reports'])
  assert.equal(options.mode, 'generate')
  assert.equal(options.output, resolve('my reports'))
  assert.deepEqual(resolveScope(options, ['github']).repos, ['github:a/b'])
  assert.throws(() => resolveScope(options, ['github', 'gitee']), { code: 'scope' })
  assert.throws(() => resolveScope(options, ['gitee']), { code: 'scope' })
})

test('clear cache is independent of generation', () => {
  assert.equal(parseArgs(['--clear-cache']).mode, 'clear-cache')
  for (const args of [['--refresh'], ['--no-open'], ['--year', '2025']]) {
    assert.throws(() => parseArgs(['--clear-cache', ...args]), { code: 'usage' })
  }
})

test('reject invalid inputs before starting the wizard', () => {
  for (const args of [
    ['--org', 'other:team'], ['--platform', 'github,gitee', '--exclude', 'a/b'],
    ['--repo', 'a/..'], ['--timezone', 'Bad/Zone'], ['--output', entry],
    ['--platform', 'gitee', '--repo', 'github:a/b'], ['--year', '2025', '--year', '2024'],
  ]) assert.throws(() => parseArgs(args))
  const invalid = run('--refresh', '--clear-cache')
  assert.equal(invalid.status, 2)
  assert.match(invalid.stderr, /--clear-cache/)
})

test('repeated selections retain each distinct platform and repository', () => {
  const options = parseArgs(['--platform', 'github,gitee', '--platform', 'github',
    '--repo', 'github:a/b', '--repo', 'gitee:a/b', '--repo', 'github:a/b',
    '--org', 'gitee:a', '--org', 'gitee:a', '--exclude', 'github:a/b'])
  assert.equal(options.mode, 'generate')
  assert.deepEqual(options.platforms, ['github', 'gitee'])
  assert.deepEqual(options.repos, ['github:a/b', 'gitee:a/b'])
  assert.deepEqual(options.orgs, ['gitee:a'])
  assert.deepEqual(options.exclude, ['github:a/b'])
})

test('unattended options reject ambiguous authorizations before platform discovery', () => {
  for (const args of [
    ['--also-gitee'], ['--allow-partial'], ['--auto', '--platform', 'gitee', '--also-gitee'],
    ['--auto', '--mirror', 'x/y=u/v'], ['--auto', '--include', 'aa/bb', '--repo', 'c/d'],
    ['--auto', '--mirror', 'github:a/b=gitee:c/d', '--mirror', 'github:A/B=gitee:e/f'],
  ]) assert.throws(() => parseArgs(args))
  const command = parseArgs(['--auto', '--also-gitee', '--include', 'gitee:lab/extra'])
  assert.equal(command.mode, 'generate')
  assert.deepEqual(command.platforms, ['github', 'gitee'])
  assert.equal(command.noOpen, true)
  assert.equal(command.refresh, false)
})

test('fast collection is explicit, scoped to Gitee and accepts opt-in local roots', () => {
  const regular = parseArgs(['--platform', 'gitee'])
  assert.equal(regular.mode, 'generate')
  assert.ok(!regular.fast)
  const fast = parseArgs(['--fast', '--platform', 'gitee,github', '--git-root', '.', '--git-root', 'src', '--git-root', '.'])
  assert.equal(fast.mode, 'generate')
  assert.equal(fast.fast, true)
  assert.deepEqual(fast.gitRoots, [resolve('.'), resolve('src')])
  for (const args of [
    ['--git-root', '.'], ['--fast', '--platform', 'github'], ['--fast', '--git-root', entry],
    ['--fast', '--git-root', ''], ['--fast', '--clear-cache'],
  ]) assert.throws(() => parseArgs(args))
  assert.match(run('--help').stdout, /--fast[^\n]*Gitee/)
})
