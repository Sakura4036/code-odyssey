import { randomUUID } from 'node:crypto'
import { constants, lstatSync, mkdirSync } from 'node:fs'
import { open, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CliError } from '../cli/args.js'
import type { Account } from '../providers/identity.js'

export interface Selection {
  selected: string[]
  excluded: string[]
  seen: string[]
}

function checkPath({ platform, id }: Account, year: number, create: boolean) {
  if (!['github', 'gitee'].includes(platform) || !/^[1-9]\d*$/.test(id) || !Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new CliError('state', '无法确定仓库选择的账号或年份。')
  }
  const root = join(homedir(), '.code-odyssey')
  const state = join(root, 'state')
  for (const dir of [root, state]) {
    if (create) {
      try {
        mkdirSync(dir, { mode: 0o700 })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
    const info = lstatSync(dir, { throwIfNoEntry: false })
    if (!info && !create) return
    if (!info?.isDirectory() || (process.getuid && (info.uid !== process.getuid() || info.mode & 0o022))) {
      throw new CliError('state', '仓库选择目录不安全，请检查目录链接和权限。')
    }
  }
  const file = join(state, `${platform}-${id}-${year}.json`)
  const info = lstatSync(file, { throwIfNoEntry: false })
  if (!info && !create) return
  if (info && (!info.isFile() || info.nlink !== 1 || (process.getuid && info.uid !== process.getuid()))) {
    throw new CliError('state', '仓库选择文件不安全，请检查文件链接和权限。')
  }
  return file
}

function validated(input: unknown): Selection {
  const value = input as Partial<Selection> | null
  function names(items: unknown): items is string[] {
    return Array.isArray(items) && items.every(item => typeof item === 'string' &&
      item.split('/').length === 2 && item.split('/').every(part =>
        part && part !== '.' && part !== '..' && !/[\s:\\?#%\p{Cc}\p{Cf}]/u.test(part)))
  }
  if (!value || !names(value.selected) || !names(value.excluded) || !names(value.seen)) {
    throw new CliError('state', '仓库选择格式无效，请检查本地选择记录。')
  }
  const selected = new Set(value.selected)
  if (value.excluded.some(name => selected.has(name))) {
    throw new CliError('state', '仓库选择和排除项冲突，请检查本地选择记录。')
  }
  return { selected: [...selected], excluded: [...new Set(value.excluded)], seen: [...new Set(value.seen)] }
}

async function read(file: string) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    return validated(JSON.parse(await handle.readFile('utf8')))
  } finally {
    await handle.close()
  }
}

export async function loadSelection(account: Account, year: number): Promise<Selection> {
  try {
    const file = checkPath(account, year, false)
    return file ? await read(file) : { selected: [], excluded: [], seen: [] }
  } catch (error) {
    if (error instanceof CliError) throw error
    throw new CliError('state', '无法读取仓库选择，请检查本地记录和权限。')
  }
}

export async function saveSelection(account: Account, year: number, selection: Selection): Promise<void> {
  const body = JSON.stringify(validated(selection))
  try {
    const file = checkPath(account, year, true)!
    if (lstatSync(file, { throwIfNoEntry: false })) await read(file)
    const temp = `${file}.${randomUUID()}.tmp`
    const handle = await open(temp, 'wx', 0o600)
    try {
      try {
        await handle.writeFile(body)
        await handle.sync()
      } finally {
        await handle.close()
      }
      checkPath(account, year, true)
      await rename(temp, file)
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
  } catch (error) {
    if (error instanceof CliError) throw error
    throw new CliError('state', '无法保存仓库选择，请检查本地记录和权限。')
  }
}
