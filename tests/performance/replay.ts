import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Totals } from '../../src/analysis/facts.js'
import type { Report } from '../../src/report/model.js'

const [baseline, candidate, count] = process.argv.slice(2)
const rounds = Number(count ?? (candidate ? 5 : 1))
const npm = process.env.npm_execpath
assert.ok(baseline && npm && Number.isSafeInteger(rounds) && rounds > 0,
  'npm exec --offline -- tsx tests/performance/replay.ts <baseline> [candidate] [rounds]')
const samples = new Map<string, { times: number[], metrics: unknown }>()
const windows = process.platform === 'win32'
const phases = {
  cold: { minutes: 0, suffix: '' },
  warm: { minutes: 10, suffix: '-2' },
  day: { minutes: 1440, suffix: '-3' },
  expired: { minutes: 7 * 1440, suffix: '-4' },
}
let reference: unknown

async function compare(cwd: string, report: Report, fast: boolean) {
  const { cardInput }: typeof import('../../src/web/card/projection.js') =
    await import(pathToFileURL(join(cwd, 'src/web/card/projection.ts')).href)
  const { stats, radar, title } = cardInput(report, report.nickname, 'night', 'portrait')
  assert.deepEqual(stats, [
    { label: '贡献度', value: 10034 }, { label: '提交', value: 8631 },
    { label: '活跃天数', value: 318 }, { label: '贡献仓库', value: 19 },
  ])
  function withoutLines({ additions, deletions, changes, net, lineCoverage, ...rest }: Totals) {
    if (fast) {
      assert.deepEqual(lineCoverage, { known: 0, eligible: rest.commits! - rest.mergeCommits! })
      assert.ok([additions, deletions, changes, net].every(value => value === undefined))
    } else {
      assert.equal(lineCoverage, undefined)
      assert.equal(changes, additions! + deletions!)
      assert.equal(net, additions! - deletions!)
    }
    return rest
  }
  const { repositories, platforms, ...series } = report.facts
  const observed = {
    series: withoutLines(series), repositories: repositories.map(withoutLines), platforms: platforms.map(withoutLines),
    stats, radar, title, primary: report.primary,
  }
  reference ??= observed
  assert.deepEqual(observed, reference)
}

async function run(cwd: string, home: string, fast: boolean, phase: keyof typeof phases) {
  const { minutes, suffix } = phases[phase]
  const args = ['start', '--', '--platform', 'gitee', '--auto', '--year', '2026', '--timezone', 'UTC',
    '--output', home, '--export-json', ...(fast ? ['--fast'] : [])]
  const { SystemRoot, ComSpec, PATHEXT } = process.env
  const started = performance.now()
  const result = spawnSync(process.execPath, [npm!, ...args], {
    cwd, encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4_194_304,
    env: {
      SystemRoot, ComSpec, PATHEXT, PATH: home, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home,
      TEMP: home, TMP: home, TMPDIR: home, ODYSSEY_FIXTURE_HOME: home, ODYSSEY_FIXTURE_MINUTES: String(minutes),
      NODE_OPTIONS: '--import=' + import.meta.resolve('tsx') + ' --import=' + new URL('./gitee.ts', import.meta.url),
      npm_config_offline: 'true', npm_config_cache: join(home, 'npm'), npm_config_script_shell: windows ? ComSpec : '/bin/sh',
    },
  })
  const elapsed = Math.round(performance.now() - started)
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stdout.slice(-1200) + result.stderr)
  const path = join(home, 'code-odyssey-2026' + suffix)
  const report: Report = JSON.parse(readFileSync(path + '.json', 'utf8'))
  const html = readFileSync(path + '.html', 'utf8')
  assert.ok(!html.includes('PRIVATE_'))
  const embedded = html.match(/id="report-data">([^<]+)<\/script>/)
  assert.ok(embedded)
  assert.deepEqual(JSON.parse(embedded[1]), report)
  await compare(cwd, report, fast)
  const { facts: f } = report
  assert.equal(f.days.reduce((sum, day) => sum + day.contributions, 0), f.contributions)
  assert.equal(f.hours.reduce((sum, n) => sum + n, 0), f.commits)
  const { contributions, commits, mergeCommits, issues, pulls, merges, activeDays, reviewedPulls, reviews, comments } = f
  const totals = { contributions, commits, mergeCommits, issues, pulls, merges, activeDays,
    repositories: f.repositories.length, reviewedPulls, reviews, comments }
  const { calls, rows }: { calls: Record<string, number>, rows: Record<string, number> } =
    JSON.parse(readFileSync(join(home, 'calls.json'), 'utf8'))
  assert.ok(calls.identity && calls.discovery)
  if (!fast) {
    assert.deepEqual(Object.values(totals), [10034, 8631, 1114, 275, 489, 639, 318, 19, 213, 216, 0])
    assert.equal(calls.details ?? 0, phase === 'cold' ? 7517 : 0)
  } else if (phase === 'day') {
    assert.ok(calls.issues && calls.pulls, '次日需要重新核对协作')
  }
  const name = (fast ? 'candidate-' : 'baseline-') + phase
  const n = Object.values(calls).reduce((sum, value) => sum + value, 0)
  const metrics = {
    version: report.version, totals, changes: f.changes ?? null, lineCoverage: f.lineCoverage,
    primary: report.primary.name, radar: report.radar,
    requests: n, minSpacingMs: (n - 1) * 334, calls, rows,
  }
  const previous = samples.get(name)
  if (previous) {
    assert.deepEqual(metrics, previous.metrics)
    previous.times.push(elapsed)
  } else {
    samples.set(name, { times: [elapsed], metrics })
    console.log(name, JSON.stringify(metrics))
  }
  if (phase === 'expired') assert.deepEqual(metrics, samples.get('candidate-cold')!.metrics)
  const warm = phase === 'warm' || phase === 'day'
  if (fast) assert.ok(metrics.minSpacingMs < (warm ? 120_000 : 600_000), name + ' 请求间隔下界超出目标')
  return report
}

console.log('虚构 Gitee 回放，进程内替代平台 CLI，跳过请求间隔。墙钟含 npm 启动、分析和落盘，不代表线上耗时。')
for (let round = 0; round < rounds; round++) {
  const targets = candidate ? [false, true] : [false]
  for (const fast of round % 2 ? targets.reverse() : targets) {
    const home = mkdtempSync(join(tmpdir(), 'odyssey-perf-'))
    try {
      if (windows) copyFileSync(process.execPath, join(home, 'node.exe'))
      else symlinkSync(process.execPath, join(home, 'node'))
      const cwd = resolve(fast ? candidate : baseline)
      const cold = await run(cwd, home, fast, 'cold')
      assert.deepEqual(await run(cwd, home, fast, 'warm'), cold)
      if (fast) {
        assert.deepEqual(await run(cwd, home, true, 'day'), cold)
        assert.deepEqual(await run(cwd, home, true, 'expired'), cold)
      }
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }
}
for (const [name, { times }] of samples) {
  const sorted = times.toSorted((a, b) => a - b)
  const middle = (times.length - 1) / 2
  const median = (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2
  console.log(name, '回放毫秒', { median, min: sorted[0], max: sorted.at(-1), times })
}
