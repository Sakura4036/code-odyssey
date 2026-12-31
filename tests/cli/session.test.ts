import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'

function tools(t: TestContext, providers: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'odyssey accounts '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const [name, body] of Object.entries(providers)) {
    const script = `#!${process.execPath}
const args = process.argv.slice(2)
if (!args.includes('/user')) {
  console.log('[]')
} else {
  require('node:fs').appendFileSync(process.env.HOME + '/calls', JSON.stringify(['${name}', ...args]) + '\\n')
  ${body}
}`
    writeFileSync(join(dir, name), script, { mode: 0o700 })
  }
  return dir
}

function run(path: string, input: string, ...args: string[]) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/index.ts', ...args], {
    encoding: 'utf8', input, env: { ...process.env, PATH: path, HOME: path }, timeout: 10000,
  })
  assert.ifError(result.error)
  return { status: result.status, output: result.stdout + result.stderr }
}

const posix = { skip: process.platform === 'win32' }
const gh = 'console.log(JSON.stringify({id: 31, login: "ember", name: "PRIVATE"}))'
const gitee = 'console.log(JSON.stringify({id: 31, login: "frost"}))'

test('explicit platforms and year need no input and only display login names', posix, t => {
  const path = tools(t, { gh, gitee })
  const { output } = run(path, '', '--year', '2025', '--platform', 'github,gitee')
  const calls = readFileSync(join(path, 'calls'), 'utf8').trim().split('\n')
  assert.deepEqual(calls.map(line => JSON.parse(line)), [
    ['gh', 'api', '-X', 'GET', '/user'], ['gitee', 'api', '-X', 'GET', '/user'],
  ])
  assert.match(output, /github.*ember/)
  assert.match(output, /gitee.*frost/)
  assert.match(output, /2025/)
  assert.doesNotMatch(output, /PRIVATE|请选择平台|回顾年份/)
})

test('redirected platform and year answers are both kept', posix, t => {
  const { output } = run(tools(t, { gh, gitee }), 'gitee\n2022\n')
  assert.match(output, /请选择平台/)
  assert.match(output, /回顾年份/)
  assert.match(output, /2022 年.*· gitee/)
})

const loggedOut = 'console.error("HTTP 401: PRIVATE"); process.exit(1)'

test('missing tools and login failures give separate instructions', posix, t => {
  const { output, status } = run(tools(t, { gitee: loggedOut }), '')
  assert.notEqual(status, 0)
  assert.match(output, /安装 gh/)
  assert.match(output, /gitee auth login/)
  assert.doesNotMatch(output, /PRIVATE|回顾年份/)
})

test('explicit incomplete selection requires opt-in and never drops scoped flags', posix, t => {
  const path = tools(t, { gh, gitee: loggedOut })
  const args = ['--platform', 'github,gitee', '--year', '2023']
  const declined = run(path, '\n', ...args)
  assert.equal(declined.status, 130)
  assert.match(declined.output, /仅使用 github/)
  assert.doesNotMatch(declined.output, /2023 年/)
  assert.match(run(path, 'y\n', ...args).output, /2023 年.*· github/)
  assert.match(run(path, 'y\n', ...args, '--repo', 'gitee:a/b').output, /gitee 未选中/)
})

test('single available login prompts only for year and cancels at EOF', posix, t => {
  const path = tools(t, { gh })
  const { output, status } = run(path, '')
  assert.equal(status, 130)
  assert.doesNotMatch(output, /请选择平台/)
  assert.match(output, /回顾年份/)
  assert.match(output, /已取消/)
  assert.match(run(path, '9999\n').output, /不晚于/)
})

test('explicit login failure does not probe an unrequested platform', posix, t => {
  const path = tools(t, { gh, gitee: 'process.exit(1)' })
  const { output } = run(path, '', '--platform', 'gitee')
  assert.match(output, /暂时失败/)
  assert.doesNotMatch(output, /ember|auth login/)
  assert.doesNotMatch(readFileSync(join(path, 'calls'), 'utf8'), /"gh"/)
})

test('malformed account cannot become an active identity', posix, t => {
  const path = tools(t, { gh: 'console.log(JSON.stringify({ id: 1, login: "PRIVATE\\n" }))' })
  const { output } = run(path, '', '--platform', 'github')
  assert.match(output, /格式无效/)
  assert.doesNotMatch(output, /PRIVATE/)
})
