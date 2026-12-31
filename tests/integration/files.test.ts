import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { writeReports } from '../../src/output/files.js'

const report = { html: '<html>private</html>', json: '{"private":1}' }

function fixture(t: TestContext) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'odyssey output '))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

for (const ext of ['json', 'html']) {
  test(`an existing ${ext} reserves the pair, protecting the original`, async t => {
    const dir = fixture(t)
    const original = join(dir, 'code-odyssey-2026.' + ext)
    fs.writeFileSync(original, 'original')
    const output = await writeReports(dir, 2026, report)
    assert.equal(output.html, resolve(dir, 'code-odyssey-2026-2.html'))
    assert.equal(output.json, resolve(dir, 'code-odyssey-2026-2.json'))
    assert.equal(fs.readFileSync(original, 'utf8'), 'original')
    assert.equal(fs.readFileSync(output.html, 'utf8'), report.html)
    assert.equal(fs.readFileSync(output.json, 'utf8'), report.json)
    assert.equal(fs.readdirSync(dir).length, 3)
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(output.html).mode & 0o777, 0o600)
      assert.equal(fs.statSync(output.json).mode & 0o777, 0o600)
    }
  })
}

test('single-format requests only reserve requested extensions in a new directory', async t => {
  const dir = join(fixture(t), 'new path')
  assert.deepEqual(await writeReports(dir, 2026, { html: '' }), { html: join(dir, 'code-odyssey-2026.html') })
  assert.deepEqual(await writeReports(dir, 2026, { json: '{}' }), { json: join(dir, 'code-odyssey-2026.json') })
  await assert.rejects(writeReports(dir, 2026, {}), { code: 'output' })
})

test('parallel exports never split or overwrite pairs', async t => {
  const dir = fixture(t)
  const paths = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    writeReports(dir, 2026, { html: '<p>' + i + '</p>', json: String(i) })))
  assert.equal(new Set(paths.map(p => p.html)).size, paths.length)
  assert.equal(fs.readdirSync(dir).length, 2 * paths.length)
  for (const [i, path] of paths.entries()) {
    assert.equal(path.html?.replace(/\.html$/, '.json'), path.json)
    assert.equal(fs.readFileSync(path.html!, 'utf8'), '<p>' + i + '</p>')
    assert.equal(fs.readFileSync(path.json!, 'utf8'), String(i))
  }
})

test('an existing file cannot be used as a directory', async t => {
  const dir = fixture(t)
  const path = join(dir, 'target')
  fs.writeFileSync(path, 'keep')
  await assert.rejects(writeReports(path, 2026, report), { code: 'output' })
  assert.equal(fs.readFileSync(path, 'utf8'), 'keep')
  assert.deepEqual(fs.readdirSync(dir), ['target'])
})

test('a read-only directory fails without side effects', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async t => {
  const dir = fixture(t)
  fs.chmodSync(dir, 0o500)
  try {
    await assert.rejects(writeReports(dir, 2026, report), { code: 'output' })
    assert.deepEqual(fs.readdirSync(dir), [])
  } finally {
    fs.chmodSync(dir, 0o700)
  }
})

for (const replace of [false, true]) {
  test(`second publication fails, ${replace ? 'keeps a replacement and identifies its path' : 'rolls back only this invocation'}`, async t => {
    const dir = fixture(t)
    const first = join(dir, 'code-odyssey-2026.html')
    const previous = join(dir, 'code-odyssey-2025.html')
    fs.writeFileSync(previous, 'keep')
    const link = fs.linkSync
    const mock = t.mock.method(fs, 'linkSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to).endsWith('.json')) {
        if (replace) {
          fs.unlinkSync(first)
          fs.writeFileSync(first, 'concurrent owner')
        }
        throw Object.assign(new Error('private content'), { code: 'ENOSPC' })
      }
      return link(from, to)
    })
    syncBuiltinESMExports()
    try {
      await assert.rejects(writeReports(dir, 2026, report), (error: Error) => {
        assert.match(error.message, /ENOSPC.*code-odyssey-2026.json/)
        assert.doesNotMatch(error.message, /private content|<html>|"private"/)
        assert.equal(error.message.includes(first), replace)
        return true
      })
    } finally {
      mock.mock.restore()
      syncBuiltinESMExports()
    }
    assert.equal(fs.readFileSync(previous, 'utf8'), 'keep')
    assert.equal(fs.readdirSync(dir).length, replace ? 2 : 1)
    if (replace) assert.equal(fs.readFileSync(first, 'utf8'), 'concurrent owner')
  })
}

test('independent processes competing for the same names preserve complete pairs', async t => {
  const dir = fixture(t)
  const run = promisify(execFile)
  const outputs = await Promise.all(Array.from({ length: 4 }, async (_, i) => {
    const { stdout } = await run(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
      import { writeReports } from './src/output/files.ts'
      const body = process.argv[2]
      console.log(JSON.stringify(await writeReports(process.argv[1], 2026, { html: body, json: body })))
    `, dir, String(i)], { timeout: 10000 })
    return JSON.parse(stdout)
  }))
  assert.equal(fs.readdirSync(dir).length, 8)
  for (const [i, output] of outputs.entries()) {
    assert.equal(output.html.replace(/\.html$/, '.json'), output.json)
    assert.equal(fs.readFileSync(output.html, 'utf8'), String(i))
    assert.equal(fs.readFileSync(output.json, 'utf8'), String(i))
  }
})

for (const kind of ['card', 'long']) {
  test(`an existing ${kind} PNG reserves its sequence across all four formats`, async t => {
    const dir = fixture(t)
    const original = join(dir, `code-odyssey-2026-${kind}.png`)
    fs.writeFileSync(original, 'keep')
    const output = await writeReports(dir, 2026, { ...report, png: Buffer.from('card'), longPng: Buffer.from('long') })
    const base = join(dir, 'code-odyssey-2026-2')
    assert.deepEqual(output, { html: base + '.html', json: base + '.json', png: base + '-card.png', longPng: base + '-long.png' })
    assert.equal(fs.readFileSync(original, 'utf8'), 'keep')
    assert.equal(fs.readFileSync(output.png!, 'utf8'), 'card')
    assert.equal(fs.readFileSync(output.longPng!, 'utf8'), 'long')
    assert.equal(fs.readdirSync(dir).length, 5)
  })
}
