import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

test('npm start replays both providers, reuses isolated details and recovers in a Unicode path', t => {
  const home = mkdtempSync(join(tmpdir(), '奇旅 cli '))
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  const output = join(home, '年度 报告 #1')
  const log = join(home, 'opened')
  const windows = process.platform === 'win32'
  if (windows) copyFileSync(process.execPath, join(home, 'node.exe'))
  else symlinkSync(process.execPath, join(home, 'node'))
  const preload = resolve('tests/integration/fixtures/compat.cjs').replaceAll('\\', '/')
  function run(scenario: 'baseline' | 'partial', input: string, open = false) {
    const args = ['start', '--', '--year', '2026', '--timezone', 'Asia/Shanghai', '--output', output,
      '--platform', scenario === 'baseline' ? 'github,gitee' : 'gitee', '--export-json']
    if (!open) args.push('--no-open')
    const { SystemRoot, ComSpec, PATHEXT } = process.env
    const result = spawnSync(process.execPath, [process.env.npm_execpath!, ...args], {
      encoding: 'utf8', timeout: 60_000, input,
      env: {
        SystemRoot, ComSpec, PATHEXT, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home,
        PATH: home, TEMP: home, TMP: home, TMPDIR: home, OPEN_LOG: log, SCENARIO: scenario,
        NODE_OPTIONS: '--require "' + preload + '"', npm_config_offline: 'true', npm_config_cache: join(home, 'npm'),
        npm_config_script_shell: windows ? ComSpec : '/bin/sh',
      },
    })
    assert.ifError(result.error)
    const text = result.stdout + result.stderr
    assert.doesNotMatch(text, /PRIVATE_/)
    assert.equal(result.status, input.endsWith('exit\n') ? 130 : 0, text)
    return text
  }
  const file = (suffix: string, ext: string) => join(output, 'code-odyssey-2026' + suffix + '.' + ext)
  const read = (suffix: string) => JSON.parse(readFileSync(file(suffix, 'json'), 'utf8'))
  const calls = () => readFileSync(join(home, 'requests'), 'utf8').trim().split('\n').sort()

  run('partial', 'done\ny\nexit\n')
  assert.equal(existsSync(file('', 'html')), false)
  assert.equal(existsSync(file('', 'json')), false)
  const first = run('baseline', 'done\ny\n', true)
  const html = file('', 'html')
  assert.ok(first.includes(html), first)
  const original = readFileSync(html, 'utf8')
  assert.match(original, /<!doctype html>/i)
  assert.doesNotMatch(original, /PRIVATE_/)
  const expected = windows
    ? [join(process.env.SystemRoot!, 'System32', 'rundll32.exe'), 'url.dll,FileProtocolHandler', pathToFileURL(html).href]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', html]
  assert.deepEqual(JSON.parse(readFileSync(log, 'utf8')), expected)
  const { facts } = read('')
  assert.deepEqual([facts.contributions, facts.commits, facts.additions, facts.deletions], [6, 3, 12, 11])
  assert.deepEqual(calls(), ['gitee details', 'github details'])
  assert.equal(readdirSync(join(home, '.code-odyssey', 'cache')).length, 3)
  const next = run('baseline', 'done\ny\n')
  assert.ok(next.includes(file('-2', 'html')), next)
  assert.deepEqual(read('-2').facts, facts)
  assert.deepEqual(calls(), ['gitee details', 'github details'])
  assert.equal(readFileSync(html, 'utf8'), original)
  const recovered = run('partial', 'done\ny\nkeep\n')
  assert.match(recovered, /正式审查未知/)
  const partial = read('-3').facts
  assert.deepEqual([partial.commits, partial.reviewedPulls, partial.reviews, partial.comments], [0, 1, undefined, 1])
  assert.deepEqual(JSON.parse(readFileSync(log, 'utf8')), expected)
})
