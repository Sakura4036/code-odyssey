import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { api, ApiError } from '../../src/providers/process.js'
import { fetchStats } from '../../src/providers/stats.js'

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
  for (const bad of ['mutation { x }', query + ' mutation { x }', 'subscription { x }', query + '\nsubscription Later { x }', '']) {
    await assert.rejects(api('github', 'graphql', { query: bad }), { code: 'invalid' })
  }
  for (const key of ['query', 'operationName', 'variables', 'query[]', 'name=bad']) {
    await assert.rejects(api('github', 'graphql', { query, variables: { [key]: 'mutation { x }' } }), { code: 'invalid' })
  }
  await assert.rejects(api('github', '/user', { variables: { name: 'x' } }), { code: 'invalid' })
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

test('Gitee risk interception is distinct from a repository 403 and never prints the response', posix, async t => {
  fixture(t, `
    const path = process.argv.at(-1)
    const notice = '<html>PRIVATE 对不起，由于您的访问存在安全风险，已经被拦截</html>'
    if (path === '/forbidden') console.error('HTTP 403 Forbidden')
    else if (path === '/rate') console.error('HTTP 403 rate limit exceeded')
    else if (path === '/success') return console.log(JSON.stringify({ title: notice }))
    else if (path === '/html') return console.log(notice)
    else if (path === '/stderr') console.error('HTTP 403 ' + notice + 'X'.repeat(40000))
    else { console.error('HTTP 403'); console.log(' '.repeat(40000) + notice) }
    process.exitCode = 1
  `)
  for (const path of ['/user', '/repos/demo/secret', '/html', '/stderr']) {
    await assert.rejects(api('gitee', path), error => {
      assert.ok(error instanceof ApiError)
      assert.equal(error.code, 'blocked')
      assert.match(error.message, /安全策略.*拦截/)
      assert.doesNotMatch(error.message, /PRIVATE|html|登录|权限/)
      return true
    })
  }
  await assert.rejects(api('github', '/user'), { code: 'forbidden' })
  await assert.rejects(api('gitee', '/forbidden'), { code: 'forbidden' })
  await assert.rejects(api('gitee', '/rate'), { code: 'rate' })
  assert.ok(await api('gitee', '/success'))
})

test('stats pass names resembling operations as literal gh fields outside the query', posix, async t => {
  const dir = fixture(t, `
    require('node:fs').appendFileSync(__dirname + '/calls', JSON.stringify(process.argv.slice(2)) + '\\n')
    const c0 = { oid: 'a'.repeat(40), additions: 3, deletions: 1 }
    const c1 = { oid: 'b'.repeat(40), additions: 0, deletions: 2 }
    console.log(JSON.stringify({ data: { repository: { c0, c1 } } }))
  `)
  const shas = ['a'.repeat(40), 'b'.repeat(40)]
  const names = ['acme/subscription-service', 'acme/mutation-testing', 'mutation/acme']
  for (const fullName of names) {
    const result = await fetchStats({ platform: 'github', id: '1', fullName, defaultBranch: 'main' }, shas)
    assert.deepEqual([...result.values()], [{ additions: 3, deletions: 1 }, { additions: 0, deletions: 2 }])
  }
  const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.equal(calls.length, 3)
  const query = calls[0][3]
  assert.match(query, /^query=query\s*\(\$owner:\s*String!,\s*\$name:\s*String!\)/)
  assert.match(query, /repository\(owner:\s*\$owner,\s*name:\s*\$name\)/)
  assert.doesNotMatch(query, /acme|subscription|mutation/)
  for (const [index, fullName] of names.entries()) {
    const [owner, name] = fullName.split('/')
    assert.deepEqual(calls[index], ['api', 'graphql', '-f', query, '-f', 'owner=' + owner, '-f', 'name=' + name])
  }
})
