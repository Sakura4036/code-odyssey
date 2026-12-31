import { execFile } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { devNull, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import type { Repository } from './discovery.js'
import { ApiError } from './process.js'
import type { Stats } from './stats.js'

const execute = promisify(execFile)

function inspect(path: string) {
  try {
    return lstatSync(path, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}

function metadata(dir: string) {
  if (!inspect(dir)?.isDirectory() || !inspect(join(dir, 'objects'))?.isDirectory()) return false
  return ['HEAD', 'config'].every(name => {
    const file = inspect(join(dir, name))
    return file?.isFile() && file.nlink === 1 && file.size > 0 && file.size <= 4 * 1024 * 1024
  })
}

function* candidates(roots: string[], parts: string[]) {
  const name = parts.at(-1)!
  for (const raw of roots) {
    if (!raw) continue
    const root = resolve(raw)
    if (!inspect(root)?.isDirectory()) continue
    if (metadata(root)) {
      yield root
      continue
    }
    candidate: for (const segments of [[], [name], parts.slice(-2), ...(parts.length > 2 ? [parts] : [])]) {
      let path = root
      for (const part of segments) {
        path = join(path, part)
        if (!inspect(path)?.isDirectory()) continue candidate
      }
      const dir = join(path, '.git')
      if (metadata(dir)) yield dir
    }
  }
}

function selfContained(objects: string) {
  if (!inspect(objects)?.isDirectory()) return false
  for (const entry of readdirSync(objects, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) return false
    if (!entry.isDirectory() || !/^(?:[a-f0-9]{2}|pack|info)$/.test(entry.name)) continue
    const files = readdirSync(join(objects, entry.name), { withFileTypes: true })
    if (files.some(f => f.isSymbolicLink() || f.name === 'alternates')) return false
  }
  return true
}

function parse(text: string, requested: Set<string>, result: Map<string, Stats>) {
  for (const entry of text.trim().split(/\r?\n(?=[a-f0-9])/)) {
    const [sha, ...lines] = entry.split(/\r?\n/)
    if (!requested.has(sha)) continue
    const summary = lines.join('').trim()
    const match = summary.match(/^\d+ files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?$/)
    if (summary && !match) continue
    const additions = Number(match?.[1] ?? 0)
    const deletions = Number(match?.[2] ?? 0)
    if (Number.isSafeInteger(additions) && Number.isSafeInteger(deletions)) result.set(sha, { additions, deletions })
  }
}

export async function localStats(
  roots: string[], repo: Repository, shas: string[], signal?: AbortSignal,
): Promise<Map<string, Stats>> {
  if (signal?.aborted) throw new ApiError('cancelled')
  const result = new Map<string, Stats>()
  const parts = repo.fullName.split('/')
  if (repo.platform !== 'gitee' || !roots.length || parts.length < 2 ||
      !parts.every(s => /^[\w.-]+$/.test(s) && s !== '.' && s !== '..')) return result
  const requested = new Set(shas.filter(s => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s)))
  if (!requested.size) return result
  const remote = '^(https://gitee[.]com/|ssh://git@gitee[.]com(:22)?/|git@gitee[.]com:)' +
    repo.fullName.replaceAll('.', '[.]') + '([.]git)?/?$'
  let cwd: string | undefined
  async function git(args: string[], objects?: string) {
    const { stdout } = await execute('git', args, {
      cwd, windowsHide: true, encoding: 'utf8', timeout: 30_000, signal,
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LC_ALL: 'C',
        GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_ATTR_NOSYSTEM: '1',
        GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1',
        GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_OBJECT_DIRECTORY: objects,
      },
    })
    return stdout
  }
  try {
    for (const dir of candidates(roots, parts)) {
      cwd ??= await mkdtemp(join(tmpdir(), 'odyssey-git-'))
      try {
        const config = ['config', '--file', join(dir, 'config'), '--no-includes']
        await git([...config, '--name-only', '--get-regexp', '^remote[.].+[.]url$', remote])
        const objects = join(dir, 'objects')
        if (!selfContained(objects)) continue
        const format = (await git([...config, '--default', 'sha1', '--get', 'extensions.objectFormat'])).trim()
        if (format !== 'sha1' && format !== 'sha256') continue
        const shallow = join(dir, 'shallow')
        const info = lstatSync(shallow, { throwIfNoEntry: false })
        if (info && (!info.isFile() || info.size > 4 * 1024 * 1024)) continue
        const boundary = new Set(info ? readFileSync(shallow, 'utf8').split(/\s+/) : [])
        const width = format === 'sha256' ? 64 : 40
        const pending = [...requested].filter(sha => sha.length === width && !result.has(sha) && !boundary.has(sha))
        if (!pending.length) continue
        await git(['init', '--bare', '--quiet', '--template=', '--object-format=' + format, '.'])
        for (let i = 0; i < pending.length; i += 256) {
          const batch = pending.slice(i, i + 256)
          const output = await git(['-c', 'core.commitGraph=false', '-c', 'core.multiPackIndex=false',
            'log', '--no-walk=unsorted', '--ignore-missing', '--no-merges',
            '--root', '--shortstat', '--no-ext-diff', '--no-textconv', '--format=%H', ...batch, '--'], objects)
          parse(output, requested, result)
        }
        if (result.size === requested.size) break
      } catch {
        if (signal?.aborted) throw new ApiError('cancelled')
      }
    }
  } catch {
    if (signal?.aborted) throw new ApiError('cancelled')
  } finally {
    if (cwd) await rm(cwd, { recursive: true, force: true, maxRetries: 3 })
  }
  return result
}
