import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Prompt } from '../../src/cli/prompt.js'
import { chooseRecovery } from '../../src/cli/recovery.js'

const repo = { platform: 'github', id: '8', fullName: 'team/forest', defaultBranch: 'main' } as const

function scripted(...answers: string[]) {
  const output: string[] = []
  const prompt: Prompt = {
    signal: new AbortController().signal,
    write(message) { output.push(message) },
    async ask(question) {
      output.push(question)
      const answer = answers.shift()
      assert.notEqual(answer, undefined, 'unexpected question')
      return answer!
    },
  }
  return { prompt, output }
}

test('invalid or unavailable choices never silently keep, retry or skip', async () => {
  const { prompt, output } = scripted('', 'keep', 'k', 'r', 'retry', 's')
  const result = await chooseRecovery(prompt, repo, ['无法核对仓库身份'], false, false)
  assert.equal(result, 'skip')
  const text = output.join('\n')
  assert.match(text, /github:team\/forest/)
  assert.equal(text.match(/无法核对仓库身份/g)?.length, 1)
  assert.doesNotMatch(text, /重试|保留|retry|keep/)
  assert.match(text, /跳过整仓/)
  assert.match(text, /退出/)
})

test('retry and keep may be offered independently and each issue is shown', async () => {
  for (const [answer, expected] of [['retry', 'retry'], ['r', 'retry'], ['keep', 'keep'], ['k', 'keep'], ['skip', 'skip']]) {
    const { prompt, output } = scripted(answer)
    const issues = ['提交列表缺页', '行评不可用']
    assert.equal(await chooseRecovery(prompt, repo, issues, expected !== 'retry', expected !== 'keep'), expected)
    const text = output.join('\n')
    for (const issue of issues) assert.ok(text.includes(issue))
    assert.equal(text.includes('重试'), expected !== 'keep')
    assert.equal(text.includes('保留'), expected !== 'retry')
  }
})

test('exit cancels the run instead of returning a repository decision', async () => {
  for (const answer of ['exit', 'q']) {
    const { prompt } = scripted(answer)
    await assert.rejects(chooseRecovery(prompt, repo, ['部分详情缺失'], true, true), { code: 'cancelled' })
  }
})
