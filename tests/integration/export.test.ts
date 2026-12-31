import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'

const posix = { skip: process.platform === 'win32' }

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'odyssey export '))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  symlinkSync(process.execPath, join(home, 'node'))
  for (const exe of ['gh', 'gitee']) {
    const file = join(home, exe)
    copyFileSync(new URL('./fixtures/platform.cjs', import.meta.url), file)
    chmodSync(file, 0o700)
  }
  const output = join(home, 'annual reports')
  return {
    file: (suffix = '') => join(output, 'code-odyssey-2026' + suffix + '.json'),
    calls: () => readFileSync(join(home, 'requests'), 'utf8').trim().split('\n').sort(),
    run(scenario = 'baseline', input = 'done\ny\n', dual = 'github,gitee') {
      const platforms = scenario === 'baseline' ? dual : 'gitee'
      const result = spawnSync(process.execPath, [process.env.npm_execpath!, 'start', '--',
        '--year', '2026', '--platform', platforms, '--export-json', '--no-open',
        '--timezone', 'Asia/Shanghai', '--output', output], {
        encoding: 'utf8', input, timeout: 20000,
        env: { ...process.env, HOME: home, PATH: home, SCENARIO: scenario, npm_config_script_shell: '/bin/sh' },
      })
      assert.ifError(result.error)
      const text = result.stdout + result.stderr
      assert.doesNotMatch(text, /PRIVATE_/)
      return { text, status: result.status }
    },
  }
}

test('npm start replays §3.3 and exports only display fields without replacing earlier reports', posix, t => {
  const { run, file, calls } = fixture(t)
  const first = run()
  assert.equal(first.status, 0, first.text)
  assert.ok(first.text.includes(file()), first.text)
  const raw = readFileSync(file(), 'utf8')
  const { nickname, version, facts } = JSON.parse(raw)
  assert.equal(nickname, 'fable')
  assert.match(version, /^\d+\.\d+\.\d+/)
  assert.equal(facts.year, 2026)
  assert.deepEqual([facts.commits, facts.activeDays, facts.streak, facts.additions, facts.deletions,
    facts.changes, facts.net], [2, 2, 2, 12, 11, 23, 1])
  assert.deepEqual(facts.repositories.map((r: { commits: number }) => r.commits), [2, 1])
  assert.doesNotMatch(raw, /PRIVATE_|"authorId"|"repoKeys"|"complete"|"failures"|"accounts"|"cache"/)
  assert.deepEqual(calls(), ['gitee details', 'github details'])
  for (const suffix of ['-2', '-3']) {
    const next = run('baseline', 'done\ny\n', 'gitee,github')
    assert.equal(next.status, 0, next.text)
    assert.ok(next.text.includes(file(suffix)), next.text)
    assert.deepEqual(JSON.parse(readFileSync(file(suffix), 'utf8')).facts, facts)
    assert.equal(readFileSync(file(), 'utf8'), raw)
    assert.deepEqual(calls(), ['gitee details', 'github details'])
  }
})

test('pure collaboration works without commits and unavailable reviews stay absent after keep', posix, t => {
  const { run, file } = fixture(t)
  const complete = run('collaboration')
  assert.equal(complete.status, 0, complete.text)
  const data = JSON.parse(readFileSync(file(), 'utf8'))
  assert.equal(data.nickname, 'cedar')
  assert.deepEqual([data.facts.commits, data.facts.reviewedPulls, data.facts.reviews, data.facts.comments], [0, 1, 1, 1])
  const partial = run('partial', 'done\ny\nkeep\n')
  assert.equal(partial.status, 0, partial.text)
  assert.match(partial.text, /正式审查未知/)
  assert.match(partial.text, /谨慎分享/)
  const raw = readFileSync(file('-2'), 'utf8')
  assert.doesNotMatch(raw, /PRIVATE_|正式审查未知|forbidden|"failures"/)
  const { facts } = JSON.parse(raw)
  assert.equal(facts.reviews, undefined)
  assert.deepEqual([facts.reviewedPulls, facts.comments], [1, 1])
})

test('no activity and cancellation at recovery both leave output untouched', posix, t => {
  const { run, file } = fixture(t)
  const empty = run('empty')
  assert.notEqual(empty.status, 0)
  assert.match(empty.text, /调整年份、账号或仓库/)
  assert.equal(existsSync(file()), false)
  const cancelled = run('partial', 'done\ny\nexit\n')
  assert.equal(cancelled.status, 130, cancelled.text)
  assert.equal(existsSync(file()), false)
})
