import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { loadSelection, saveSelection } from '../../src/state/selection.js'

const account = { platform: 'github', id: '7', login: 'ember' } as const
const saved = { selected: ['demo/one'], excluded: ['demo/two'], seen: ['demo/one', 'demo/two'] }
const empty = { selected: [], excluded: [], seen: [] }

async function home(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'odyssey selection '))
  const key = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const original = process.env[key]
  process.env[key] = dir
  t.after(async () => {
    if (original === undefined) delete process.env[key]
    else process.env[key] = original
    await rm(dir, { recursive: true, force: true })
  })
  assert.equal(homedir(), dir)
  return dir
}

test('only stable account ID, platform and year identify saved choices', async t => {
  const dir = await home(t)
  assert.deepEqual(await loadSelection(account, 2024), empty)
  assert.deepEqual(await readdir(dir), [])
  await saveSelection(account, 2024, saved)
  assert.deepEqual(await loadSelection({ ...account, login: 'renamed' }, 2024), saved)
  assert.deepEqual(await loadSelection({ ...account, platform: 'gitee' }, 2024), empty)
  assert.deepEqual(await loadSelection({ ...account, id: '8' }, 2024), empty)
  assert.deepEqual(await loadSelection(account, 2023), empty)
  const state = join(dir, '.code-odyssey', 'state')
  const files = await readdir(state)
  assert.equal(files.length, 1)
  if (process.platform !== 'win32') {
    assert.equal((await stat(state)).mode & 0o777, 0o700)
    assert.equal((await stat(join(state, files[0]))).mode & 0o777, 0o600)
  }
})

test('invalid writes and damaged records cannot erase prior state', async t => {
  const dir = await home(t)
  await saveSelection(account, 2024, saved)
  await assert.rejects(saveSelection(account, 2024, { ...saved, selected: ['../one'] }), { code: 'state' })
  await assert.rejects(saveSelection(account, 2024, { ...saved, selected: saved.excluded }), { code: 'state' })
  await assert.rejects(saveSelection({ ...account, id: '../other' }, 2024, empty), { code: 'state' })
  assert.deepEqual(await loadSelection(account, 2024), saved)
  const state = join(dir, '.code-odyssey', 'state')
  const [name] = await readdir(state)
  const file = join(state, name)
  await writeFile(file, '{')
  await assert.rejects(loadSelection(account, 2024), { code: 'state' })
  await assert.rejects(saveSelection(account, 2024, empty), { code: 'state' })
  assert.equal(await readFile(file, 'utf8'), '{')
})

for (const level of ['.code-odyssey', 'state']) {
  test(`reject redirected ${level} directory`, async t => {
    const dir = await home(t)
    const target = join(dir, 'outside')
    await mkdir(target)
    const root = join(dir, '.code-odyssey')
    if (level === 'state') await mkdir(root)
    await symlink(target, level === 'state' ? join(root, 'state') : root, 'junction')
    await assert.rejects(loadSelection(account, 2024), { code: 'state' })
    await assert.rejects(saveSelection(account, 2024, saved), { code: 'state' })
    assert.deepEqual(await readdir(target), [])
  })
}

test('reject linked state files', { skip: process.platform === 'win32' }, async t => {
  const dir = await home(t)
  await saveSelection(account, 2024, saved)
  const state = join(dir, '.code-odyssey', 'state')
  const [name] = await readdir(state)
  const target = join(dir, 'target')
  await writeFile(target, JSON.stringify(empty))
  await rm(join(state, name))
  await symlink(target, join(state, name))
  await assert.rejects(loadSelection(account, 2024), { code: 'state' })
  await assert.rejects(saveSelection(account, 2024, saved), { code: 'state' })
  assert.equal(await readFile(target, 'utf8'), JSON.stringify(empty))
})

test('replacement keeps a complete selection and leaves no temporary files', async t => {
  const dir = await home(t)
  await saveSelection(account, 2024, saved)
  const update = { ...saved, excluded: [] }
  await saveSelection(account, 2024, update)
  assert.deepEqual(await loadSelection(account, 2024), update)
  assert.equal((await readdir(join(dir, '.code-odyssey', 'state'))).length, 1)
})

test('stable identities survive name reuse and malformed updates preserve the last selection', async t => {
  await home(t)
  const original = { id: '31', fullName: 'team/demo', state: 'excluded' } as const
  const replacement = { id: '33', fullName: 'team/demo', state: 'available' } as const
  const repositories = [original, replacement]
  await saveSelection(account, 2024, { repositories })
  for (const id of ['31', '', '0', '1.2']) {
    await assert.rejects(saveSelection(account, 2024, {
      repositories: [original, { ...replacement, id }],
    }), { code: 'state' })
  }
  assert.deepEqual((await loadSelection(account, 2024)).repositories, repositories)
})
