import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { launcher, openReport } from '../../src/output/open.js'

test('a report path is one literal argument on macOS and Linux', () => {
  const path = resolve('年度 #1 & $(echo hi)', 'report.html')
  assert.deepEqual(launcher(path, 'darwin'), { command: 'open', args: [path] })
  assert.deepEqual(launcher(path, 'linux'), { command: 'xdg-open', args: [path] })
})

test('Windows uses a local file URL for drive and UNC paths without cmd.exe', () => {
  for (const path of ['C:\\年度 #1 & %HOME%\\report.html', '\\\\server\\share\\annual reports\\report.html']) {
    const { command, args } = launcher(path, 'win32')
    assert.match(command, /\\System32\\rundll32\.exe$/i)
    assert.equal(args.length, 2)
    assert.equal(args[0], 'url.dll,FileProtocolHandler')
    assert.match(args[1], /^file:\/\//)
    assert.equal(fileURLToPath(args[1], { windows: true }), path)
  }
})

test('missing launcher returns a recoverable failure', { skip: process.platform === 'win32' }, async t => {
  const path = process.env.PATH
  t.after(() => { process.env.PATH = path })
  process.env.PATH = '/nonexistent-odyssey-tools'
  assert.equal(await openReport(resolve('missing.html')), false)
})
