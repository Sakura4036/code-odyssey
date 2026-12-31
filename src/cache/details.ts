import { randomUUID } from 'node:crypto'
import { constants, lstatSync, mkdirSync, readdirSync, renameSync, rmdirSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
import { CliError } from '../cli/args.js'
import type { Repository } from '../providers/discovery.js'
import type { Account } from '../providers/identity.js'
import type { Stats } from '../providers/stats.js'

const key = /^(github|gitee)-[1-9]\d*-[1-9]\d*-(?:[a-f0-9]{40}|[a-f0-9]{64})\.json$/

function name(repo: Repository, account: Account, sha: string) {
  const value = `${repo.platform}-${account.id}-${repo.id}-${sha.toLowerCase()}.json`
  if (account.platform !== repo.platform || !key.test(value)) {
    throw new CliError('cache', '无法确定详情缓存的账号、仓库或提交。')
  }
  return value
}

function directory(create: boolean) {
  const root = join(homedir(), '.code-odyssey')
  const cache = join(root, 'cache')
  for (const path of [root, cache]) {
    let info = lstatSync(path, { throwIfNoEntry: false })
    if (!info) {
      if (!create) return
      try {
        mkdirSync(path, { mode: 0o700 })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
      info = lstatSync(path)
    }
    const disallowed = path === root ? 0o022 : 0o077
    if (!info.isDirectory() || (process.getuid && (info.uid !== process.getuid() || info.mode & disallowed))) {
      throw new CliError('cache', '详情缓存目录不安全，请检查链接、所有者和权限。')
    }
  }
  return cache
}

function inspect(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (info && (!info.isFile() || info.nlink !== 1 || (process.getuid && (info.uid !== process.getuid() || info.mode & 0o077)))) {
    throw new CliError('cache', '详情缓存文件不安全，请检查链接、所有者和权限。')
  }
  return info
}

function pair(value: unknown): Stats | undefined {
  const data = value as Stats | null
  if (data && Number.isSafeInteger(data.additions) && data.additions >= 0 &&
      Number.isSafeInteger(data.deletions) && data.deletions >= 0) {
    return { additions: data.additions, deletions: data.deletions }
  }
}

export async function readDetail(repo: Repository, account: Account, sha: string): Promise<Stats | undefined> {
  const filename = name(repo, account, sha)
  try {
    const dir = directory(false)
    if (!dir) return
    const path = join(dir, filename)
    const info = inspect(path)
    if (!info || info.size > 256) return
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      return pair(JSON.parse(await file.readFile('utf8')))
    } finally {
      await file.close()
    }
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') return
    if (error instanceof CliError) throw error
    throw new CliError('cache', '无法读取详情缓存，请检查目录和权限。')
  }
}

function release(lock: string, owner: string) {
  const file = join(lock, owner)
  if (inspect(file)) unlinkSync(file)
  try {
    rmdirSync(lock)
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code!)) throw error
  }
}

function recover(lock: string) {
  const info = lstatSync(lock, { throwIfNoEntry: false })
  if (!info) return
  if (!info.isDirectory() || (process.getuid && (info.uid !== process.getuid() || info.mode & 0o077))) {
    throw new CliError('cache', '详情缓存锁目录不安全，请检查链接和权限。')
  }
  try {
    const files = readdirSync(lock)
    if (!files.length) return rmdirSync(lock)
    const owner = files[0]
    const match = /^([1-9]\d*)-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.exec(owner)
    if (files.length !== 1 || !match) throw new CliError('cache', '详情缓存锁异常，请检查缓存目录。')
    try {
      process.kill(Number(match[1]), 0)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
      release(lock, owner)
    }
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code!)) throw error
  }
}

export async function writeDetail(repo: Repository, account: Account, sha: string, stats: Stats): Promise<void> {
  const filename = name(repo, account, sha)
  const data = pair(stats)
  if (!data) throw new CliError('cache', '增删数无效，未写入缓存。')
  try {
    const dir = directory(true)!
    const path = join(dir, filename)
    const original = inspect(path)
    const owner = `${process.pid}-${randomUUID()}`
    const lock = path + '.lock'
    let staging = `${path}.${owner}.tmp`
    mkdirSync(staging, { mode: 0o700 })
    try {
      const handle = await open(join(staging, owner), 'wx', 0o600)
      try {
        await handle.writeFile(JSON.stringify(data))
      } finally {
        await handle.close()
      }
      const deadline = performance.now() + 2000
      for (;;) {
        if (directory(false) !== dir) throw new CliError('cache', '详情缓存目录已变更。')
        try {
          renameSync(staging, lock)
          staging = lock
          break
        } catch (error) {
          if (!['ENOTEMPTY', 'EEXIST', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code!)) throw error
          recover(lock)
          if (performance.now() >= deadline) throw new CliError('cache', '等待详情缓存写入超时，请稍后重试。')
          await delay(20)
        }
      }
      const current = inspect(path)
      if (current?.ino !== original?.ino || current?.ctimeMs !== original?.ctimeMs) return
      renameSync(join(lock, owner), path)
    } finally {
      if (directory(false) === dir) release(staging, owner)
    }
  } catch (error) {
    if (error instanceof CliError) throw error
    throw new CliError('cache', '无法写入详情缓存，请检查目录和权限。')
  }
}

export async function clearCache(): Promise<number> {
  let count = 0
  try {
    const dir = directory(false)
    if (!dir) return 0
    for (const filename of readdirSync(dir)) {
      if (!key.test(filename)) continue
      const path = join(dir, filename)
      if (directory(false) !== dir || !inspect(path)) continue
      unlinkSync(path)
      count++
    }
    return count
  } catch {
    throw new CliError('cache', `已清理 ${count} 条详情缓存后停止，请检查缓存目录的链接和权限。`)
  }
}
