import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Report } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'

const examples = { night: '暗夜守望者', ranger: '全栈游侠', guard: '合并守门人' }
const hash = (html: string) => createHash('sha256').update(html).digest('hex')

test('从隔离目录重建三份示例，核对虚构来源、代表事实和发布文件', async t => {
  const dir = await mkdtemp(join(tmpdir(), '代码奇旅 examples '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('../../scripts/examples.ts', import.meta.url))
  await promisify(execFile)(process.execPath, ['--import', import.meta.resolve('tsx'), script], {
    cwd: dir, env: { ...process.env, HOME: dir, USERPROFILE: dir },
  })
  const output = join(dir, 'examples')
  assert.deepEqual((await readdir(output)).sort(), ['guard.html', 'night.html', 'ranger.html'])
  for (const name of ['night', 'ranger', 'guard'] as const) {
    const { sources, session } = profile(name)
    const commits = sources.flatMap(s => s.commits!)
    const reviews = new Set(sources.flatMap(s => [...s.reviews!, ...s.comments!])
      .map(row => [row.platform, row.repoId, row.number].join('/')))
    const html = await readFile(join(output, name + '.html'), 'utf8')
    const archived = await readFile(new URL('../../examples/' + name + '.html', import.meta.url), 'utf8')
    assert.ok(!/file:\/\/\/|\/Users\/|\/home\/|[A-Z]:\\Users\\|gh[pousr]_[A-Za-z0-9]{30}|github_pat_|GIT TALES/.test(html))
    const embedded = html.match(/<script type="application\/json" id="report-data">([^<]+)<\/script>/)
    assert.ok(embedded)
    const report: Report = JSON.parse(embedded[1])
    const { facts } = report
    assert.equal(report.primary.name, examples[name])
    assert.equal(report.nickname, session.accounts[0].login)
    assert.equal(facts.commits, new Set(commits.map(commit => commit.sha)).size)
    assert.ok(facts.issues && facts.merges && facts.mergeCommits)
    assert.equal(facts.issues, sources.flatMap(s => s.issues!).length)
    assert.equal(facts.pulls, sources.flatMap(s => s.pulls!).length)
    assert.equal(facts.merges, sources.flatMap(s => s.merges!).length)
    assert.equal(facts.mergeCommits, commits.filter(c => c.parentCount > 1).length)
    assert.equal(facts.contributions, commits.length + facts.issues + facts.pulls + facts.merges)
    assert.equal(facts.days.reduce((sum, d) => sum + d.contributions, 0), facts.contributions)
    assert.equal(facts.months.reduce((sum, n) => sum + n, 0), facts.contributions)
    assert.equal(facts.hours.reduce((sum, n) => sum + n, 0), facts.commits)
    assert.ok(facts.days.some(d => d.contributions && !d.commits))
    assert.equal(facts.reviewedPulls, reviews.size)
    assert.equal(facts.repositories.length, sources.length)
    for (const repo of facts.repositories) assert.match(repo.name, /^odyssey-fiction\/[a-z-]+$/)
    for (const story of [...report.stories, ...report.reserve]) {
      for (const quote of story.quotes) {
        assert.ok(commits.some(commit => commit.url === quote.url && commit.title === quote.title))
        assert.match(quote.url, /^https:\/\/(github|gitee)\.com\/odyssey-fiction\//)
      }
    }
    const night = commits.filter(commit => (new Date(commit.authoredAt).getUTCHours() + 8) % 24 < 5)
    assert.equal(facts.hours.slice(0, 5).reduce((sum, value) => sum + value, 0), night.length)
    if (name === 'night') assert.equal(night.length, 402)
    if (name === 'ranger') assert.equal(facts.repositories.length, 12)
    if (name === 'guard') assert.equal(facts.reviewedPulls, 104)
    assert.equal(hash(html), hash(archived), name + ' 示例需要执行 npm run examples 重建')
  }
})

test('指定目录遇到同名文件时保留原文件且不提前发布其他示例', async t => {
  const dir = await mkdtemp(join(tmpdir(), '代码奇旅 已有文件 '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('../../scripts/examples.ts', import.meta.url))
  await writeFile(join(dir, 'guard.html'), '原有页面')
  await assert.rejects(promisify(execFile)(process.execPath, ['--import', import.meta.resolve('tsx'), script, dir]),
    /已有同名文件，未覆盖/)
  assert.deepEqual(await readdir(dir), ['guard.html'])
  assert.equal(await readFile(join(dir, 'guard.html'), 'utf8'), '原有页面')
})
