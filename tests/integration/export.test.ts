import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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
  const output = join(home, '年度 reports & $(echo hello) #1')
  const opened = join(home, 'opened')
  const launcher = join(home, process.platform === 'darwin' ? 'open' : 'xdg-open')
  writeFileSync(launcher, `#!${process.execPath}
    require('node:fs').writeFileSync(process.env.HOME + '/opened', JSON.stringify(process.argv.slice(2)))
    process.exitCode = Number(process.env.OPEN_STATUS)
  `, { mode: 0o700 })
  return {
    opened,
    html: (suffix = '') => join(output, 'code-odyssey-2026' + suffix + '.html'),
    file: (suffix = '') => join(output, 'code-odyssey-2026' + suffix + '.json'),
    calls: () => readFileSync(join(home, 'requests'), 'utf8').trim().split('\n').sort(),
    run(scenario = 'baseline', input = 'done\ny\n', dual = 'github,gitee', flags = ['--export-json', '--no-open'], openStatus = 0) {
      const platforms = scenario === 'baseline' ? dual : 'gitee'
      const result = spawnSync(process.execPath, [process.env.npm_execpath!, 'start', '--',
        '--year', '2026', '--platform', platforms, ...flags,
        '--timezone', 'Asia/Shanghai', '--output', output], {
        encoding: 'utf8', input, timeout: 20000,
        env: { ...process.env, HOME: home, PATH: home, SCENARIO: scenario, OPEN_STATUS: String(openStatus), npm_config_script_shell: '/bin/sh' },
      })
      assert.ifError(result.error)
      const text = result.stdout + result.stderr
      assert.doesNotMatch(text, /PRIVATE_/)
      return { text, status: result.status }
    },
  }
}

test('npm start replays §3.3 and exports only display fields without replacing earlier reports', posix, t => {
  const { run, file, calls, html, opened } = fixture(t)
  const first = run()
  assert.equal(first.status, 0, first.text)
  assert.ok(first.text.includes(file()), first.text)
  const original = readFileSync(html(), 'utf8')
  assert.match(original, /<!doctype html>/i)
  assert.doesNotMatch(original, /PRIVATE_/)
  assert.equal(existsSync(opened), false)
  const raw = readFileSync(file(), 'utf8')
  const embedded = original.match(/<script type="application\/json" id="report-data">([^<]+)<\/script>/)
  assert.ok(embedded)
  assert.deepEqual(JSON.parse(embedded[1]), JSON.parse(raw))
  const { nickname, version, facts } = JSON.parse(raw)
  assert.equal(nickname, 'fable')
  assert.match(version, /^\d+\.\d+\.\d+/)
  assert.equal(facts.year, 2026)
  assert.deepEqual([facts.contributions, facts.commits, facts.mergeCommits, facts.issues, facts.pulls, facts.merges,
    facts.reviews], [6, 3, 1, 1, 1, 1, 1])
  assert.deepEqual([facts.activeDays, facts.streak, facts.additions, facts.deletions,
    facts.changes, facts.net], [5, 5, 12, 11, 23, 1])
  assert.deepEqual(facts.days.slice(0, 6).map((day: { contributions: number }) => day.contributions), [1, 1, 2, 1, 1, 0])
  assert.equal(facts.hours.reduce((a: number, b: number) => a + b, 0), 3)
  assert.deepEqual(facts.repositories.map((r: { commits: number }) => r.commits), [3, 1])
  assert.match(first.text, /贡献度 6.*提交 3.*创建任务 1.*发起 PR 1.*执行合并 1/)
  assert.match(first.text, /其中合并提交 1，增删 2\/2/)
  assert.doesNotMatch(raw, /PRIVATE_|"authorId"|"repoKeys"|"complete"|"failures"|"accounts"|"cache"/)
  assert.deepEqual(calls(), ['gitee details', 'github details'])
  for (const suffix of ['-2', '-3']) {
    const next = run('baseline', 'done\ny\n', 'gitee,github')
    assert.equal(next.status, 0, next.text)
    assert.ok(next.text.includes(file(suffix)), next.text)
    assert.deepEqual(JSON.parse(readFileSync(file(suffix), 'utf8')).facts, facts)
    assert.equal(readFileSync(file(), 'utf8'), raw)
    assert.equal(readFileSync(html(), 'utf8'), original)
    assert.ok(existsSync(html(suffix)))
    assert.equal(existsSync(opened), false)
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
  const { run, file, html } = fixture(t)
  const empty = run('empty')
  assert.notEqual(empty.status, 0)
  assert.match(empty.text, /调整年份、账号或仓库/)
  assert.equal(existsSync(file()), false)
  assert.equal(existsSync(html()), false)
  const cancelled = run('partial', 'done\ny\nexit\n')
  assert.equal(cancelled.status, 130, cancelled.text)
  assert.equal(existsSync(file()), false)
  assert.equal(existsSync(html()), false)
})

test('HTML alone opens by default and launcher failure preserves the next HTML and JSON pair', posix, t => {
  const { run, file, html, opened } = fixture(t)
  const first = run('baseline', 'done\ny\n', 'github', [])
  assert.equal(first.status, 0, first.text)
  assert.ok(first.text.includes(html()))
  assert.equal(existsSync(file()), false)
  assert.deepEqual(JSON.parse(readFileSync(opened, 'utf8')), [html()])
  const original = readFileSync(html(), 'utf8')
  const second = run('baseline', 'done\ny\n', 'github', ['--export-json'], 1)
  assert.equal(second.status, 0, second.text)
  assert.match(second.text, /手动打开/)
  assert.ok(second.text.includes(html('-2')))
  assert.deepEqual(JSON.parse(readFileSync(opened, 'utf8')), [html('-2')])
  assert.ok(existsSync(file('-2')) && existsSync(html('-2')))
  assert.equal(existsSync(file()), false)
  assert.equal(readFileSync(html(), 'utf8'), original)
})

test('task-only and merge-only repositories produce reports without commit activity', posix, t => {
  const { run, file } = fixture(t)
  for (const scenario of ['task', 'merge']) {
    const result = run(scenario)
    assert.equal(result.status, 0, result.text)
    const { facts } = JSON.parse(readFileSync(file(scenario === 'task' ? '' : '-2'), 'utf8'))
    assert.deepEqual([facts.contributions, facts.commits, facts.pulls, facts.activeDays, facts.streak], [1, 0, 0, 1, 1])
    assert.deepEqual([facts.issues, facts.merges], scenario === 'task' ? [1, 0] : [0, 1])
    assert.equal(facts.peakHour, undefined)
    assert.equal(facts.additions, undefined)
  }
})

test('unavailable tasks leave only a contribution lower bound when the complete PR list is kept', posix, t => {
  const { run, file } = fixture(t)
  const result = run('incomplete', 'done\ny\nkeep\n')
  assert.equal(result.status, 0, result.text)
  assert.match(result.text, /贡献度 至少 1.*创建任务 未知.*发起 PR 1/)
  const { facts } = JSON.parse(readFileSync(file(), 'utf8'))
  assert.deepEqual([facts.contributions, facts.issues, facts.pulls, facts.streak], [1, undefined, 1, undefined])
  assert.deepEqual(facts.days, [])
})

test('unattended dual output uses one collection and repeats without input or opening a browser', posix, t => {
  const { run, file, opened, calls } = fixture(t)
  const flags = ['--auto', '--also-gitee', '--export-json']
  const first = run('baseline', '', 'github,gitee', flags)
  assert.equal(first.status, 0, first.text)
  assert.doesNotMatch(first.text, /选仓 \[done\]|确认合并/)
  assert.match(first.text, /总耗时/)
  assert.match(first.text, /请求统计/)
  const path = (folder: string, suffix = '') => join(file(), '..', folder, 'code-odyssey-2026' + suffix + '.json')
  const all = JSON.parse(readFileSync(path('GitHub + Gitee'), 'utf8'))
  const single = JSON.parse(readFileSync(path('Gitee'), 'utf8'))
  assert.equal(all.facts.contributions, 6)
  assert.equal(single.facts.contributions, 1)
  assert.equal(single.nickname, 'cedar')
  assert.equal(single.facts.platforms.length, 1)
  assert.equal(single.facts.platforms[0].platform, 'gitee')
  assert.equal(existsSync(opened), false)
  assert.deepEqual(calls(), ['gitee details', 'github details'])
  const again = run('baseline', '', 'github,gitee', flags)
  assert.equal(again.status, 0, again.text)
  assert.deepEqual(calls(), ['gitee details', 'github details'])
  assert.deepEqual(JSON.parse(readFileSync(path('Gitee', '-2'), 'utf8')).facts, single.facts)
  assert.match(again.text, /上次.*贡献度.*变化 0/)
})

test('unattended strict failure and explicit keep never prompt or silently infer zeros', posix, t => {
  const { run, file } = fixture(t)
  const failure = run('incomplete', '', 'gitee', ['--auto'])
  assert.equal(failure.status, 2, failure.text)
  assert.match(failure.text, /allow-partial/)
  assert.equal(existsSync(file()), false)
  const kept = run('incomplete', '', 'gitee', ['--auto', '--allow-partial', '--export-json'])
  assert.equal(kept.status, 0, kept.text)
  const { facts } = JSON.parse(readFileSync(file(), 'utf8'))
  assert.equal(facts.issues, undefined)
  assert.deepEqual(facts.days, [])
  assert.match(kept.text, /至少 1/)
})
