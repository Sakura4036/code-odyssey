import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { api, ApiError } from '../../src/providers/process.js'

const posix = { skip: process.platform === 'win32' }

function fixture(t: TestContext, body: string) {
  const dir = mkdtempSync(join(tmpdir(), 'odyssey api-'))
  const previous = process.env.PATH
  process.env.PATH = dir
  t.after(() => {
    process.env.PATH = previous
    rmSync(dir, { recursive: true, force: true })
  })
  for (const name of ['gh', 'gitee']) {
    writeFileSync(join(dir, name), '#!' + process.execPath + '\n' + body, { mode: 0o700 })
  }
  return dir
}

test('drains both pipes and preserves a read-only request as separate arguments', posix, async t => {
  fixture(t, `
    process.stderr.write('x'.repeat(2 ** 21))
    console.log(JSON.stringify({ padding: 'y'.repeat(2 ** 21), args: process.argv.slice(2) }))
  `)
  const path = '/repos/a/b?x=1&y=$(echo hi)'
  for (const platform of ['github', 'gitee'] as const) {
    const result = await api<{ args: string[] }>(platform, path)
    assert.deepEqual(result.args, ['api', '-X', 'GET', path])
  }
})

test('oversize, timeout and cancellation terminate hanging children and discard partial data', posix, async t => {
  const dir = fixture(t, `
    require('fs').writeFileSync(__dirname + '/pid', String(process.pid))
    process.stdout.write('{"a":"中文"}')
    setTimeout(() => process.exit(0), 1000)
  `)
  for (const [code, options] of [
    ['oversize', { maxBytes: 10 }],
    ['timeout', { timeoutMs: 250 }],
    ['cancelled', {}],
  ] as const) {
    await assert.rejects(api('github', '/user', code === 'cancelled' ? { signal: AbortSignal.timeout(250) } : options), { code })
    const pid = Number(readFileSync(join(dir, 'pid')))
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    rmSync(join(dir, 'pid'))
  }
  await assert.rejects(api('github', '/user', { signal: AbortSignal.abort() }), { code: 'cancelled' })
})

test('keeps partial GraphQL data on nonzero exit and restricts operations', posix, async t => {
  fixture(t, `
    console.log(JSON.stringify({ data: { args: process.argv.slice(2), missing: null }, errors: [{ path: ['missing'] }] }))
    process.exitCode = 1
  `)
  const query = 'query Viewer { viewer { login } }'
  assert.deepEqual(await api('github', 'graphql', { query }), {
    data: { args: ['api', 'graphql', '-f', 'query=' + query], missing: null },
    errors: [{ path: ['missing'] }],
  })
  for (const bad of ['mutation { x }', query + ' mutation { x }', 'subscription { x }', '']) {
    await assert.rejects(api('github', 'graphql', { query: bad }), { code: 'invalid' })
  }
  await assert.rejects(api('gitee', 'graphql', { query }), { code: 'invalid' })
  await assert.rejects(api('github', '--method=DELETE'), { code: 'invalid' })
})

test('classifies failures without exposing response bodies or stderr', posix, async t => {
  const dir = fixture(t, `
    const status = process.argv.at(-1).slice(1)
    console.error('private text')
    if (status !== 'invalid') {
      process.stdout.write(JSON.stringify({ message: 'private text', status }))
      if (status === '429') console.error('HTTP 403 rate limit exceeded')
      process.exitCode = 1
    } else console.log('private text')
  `)
  for (const [status, code] of Object.entries({
    401: 'auth', 403: 'forbidden', 404: 'not-found', 429: 'rate', 503: 'transient', invalid: 'invalid',
  })) {
    await assert.rejects(api('gitee', '/' + status), error => {
      assert.ok(error instanceof ApiError)
      assert.equal(error.code, code)
      assert.doesNotMatch(String(error), /private text/)
      return true
    })
  }
  rmSync(join(dir, 'gh'))
  await assert.rejects(api('github', '/user'), { code: 'missing' })
})
