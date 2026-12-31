import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mirrorCandidates, rankOverlap } from '../../src/analysis/mirrors.js'
import { confirmGroups, explicitGroups } from '../../src/cli/mirrors.js'
import type { Prompt } from '../../src/cli/prompt.js'
import type { Source } from '../../src/collect/run.js'

function source(platform: 'github' | 'gitee', id: string, count: number, parentId?: string, offset = 0): Source {
  return {
    repo: { platform, id, fullName: 'owner/project', parentId, defaultBranch: 'main' },
    commits: Array.from({ length: count }, (_, i) => ({
      sha: (i + offset).toString(16).padStart(40, '0'), authorId: '7', parentCount: 1,
      authoredAt: '2026-05-01T00:00:00Z', title: '', url: '',
    })),
  }
}

function script(...answers: string[]) {
  const output: string[] = []
  const prompt: Prompt = {
    signal: new AbortController().signal,
    write(message) { output.push(message) },
    async ask(question) {
      output.push(question)
      const answer = answers.shift()
      assert.ok(answer !== undefined, 'unexpected question')
      return answer
    },
  }
  return { prompt, output }
}

test('D1 applies both thresholds before rounding and checks high first', () => {
  assert.equal(rankOverlap(18, 20), 'high')
  assert.equal(rankOverlap(14, 20), 'medium')
  assert.equal(rankOverlap(13, 20), 'low')
  assert.equal(rankOverlap(9, 9), 'medium')
  assert.equal(rankOverlap(4, 4), 'low')
  assert.equal(rankOverlap(10, 10), 'high')
  assert.equal(rankOverlap(5, 5), 'medium')
  assert.equal(rankOverlap(8999, 10000), 'medium')
  assert.equal(rankOverlap(6999, 10000), 'low')
  assert.equal(rankOverlap(0, 0), 'low')
})

test('D7 ignores names and absent lists, deduplicates full SHAs, permits explicit sibling forks', async () => {
  const a = source('github', '1', 20)
  const unrelated = source('github', '2', 20)
  unrelated.repo.fork = true
  const absent = source('gitee', '1', 20)
  delete absent.commits
  assert.deepEqual(await confirmGroups([a, unrelated, absent, source('gitee', '2', 0)], script().prompt), [])
  const b = source('gitee', '1', 40, undefined, 2)
  a.commits!.push(a.commits![0], a.commits![2])
  assert.deepEqual(mirrorCandidates([a, b]), [{
    left: 'gitee:1', right: 'github:1', relation: 'mirror', smaller: 20, shared: 18, rank: 'high',
  }])
  const child = source('github', '3', 20, '1')
  const sibling = source('github', '4', 20, '1')
  assert.equal(mirrorCandidates([a, child])[0].relation, 'fork')
  assert.equal(mirrorCandidates([child, sibling])[0].relation, 'siblings')
})

test('high pairs still require preview confirmation and medium pairs start unchecked', async () => {
  const sources = [source('github', '1', 20), source('gitee', '2', 20, undefined, 2)]
  const accepted = script('', 'y')
  assert.deepEqual(await confirmGroups(sources, accepted.prompt), [['gitee:2', 'github:1']])
  assert.match(accepted.output.join('\n'), /\[x\].*跨平台.*18\/20.*90%/)
  assert.match(accepted.output.join('\n'), /最终分组/)
  assert.deepEqual(await confirmGroups(sources, script('', 'n').prompt), [])
  await assert.rejects(confirmGroups(sources, script('', 'q').prompt), { code: 'cancelled' })
  sources[1] = source('gitee', '2', 20, undefined, 6)
  const medium = script('')
  assert.deepEqual(await confirmGroups(sources, medium.prompt), [])
  assert.match(medium.output.join('\n'), /\[ \].*14\/20.*70%/)
  assert.deepEqual(await confirmGroups(sources, script('1', 'y').prompt), [['gitee:2', 'github:1']])
})

test('a declined pair cannot be linked indirectly, edits apply only after a new preview', async () => {
  const sources = [source('github', '1', 500), source('github', '2', 500, '1'), source('gitee', '3', 500)]
  const partial = script('1,2', 'y')
  assert.deepEqual(await confirmGroups(sources, partial.prompt), [['gitee:3', 'github:1']])
  assert.match(partial.output.join('\n'), /未合并/)
  assert.deepEqual(await confirmGroups(sources, script('none').prompt), [])
  assert.deepEqual(await confirmGroups(sources.reverse(), script('1', 'edit', 'all', 'y').prompt),
    [['gitee:3', 'github:1', 'github:2']])
})

test('automatic mirrors require both explicit names and sufficient overlap', () => {
  const sources = [source('github', '1', 12), source('gitee', '2', 10)]
  const pair = ['github:Owner/project=gitee:owner/project']
  assert.deepEqual(explicitGroups(sources, []), [])
  assert.deepEqual(explicitGroups(sources, pair), [['github:1', 'gitee:2']])
  assert.throws(() => explicitGroups(sources.slice(1), pair), { code: 'scope' })
  assert.throws(() => explicitGroups([sources[0], source('gitee', '2', 3)], pair), { code: 'scope' })
})
