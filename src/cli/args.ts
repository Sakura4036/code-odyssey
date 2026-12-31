import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs as parse } from 'node:util'

export type Platform = 'github' | 'gitee'

export interface GenerateOptions {
  mode: 'generate'
  platforms: Platform[]
  year?: number
  timezone: string
  output: string
  exportJson: boolean
  noOpen: boolean
  refresh: boolean
  repos: string[]
  orgs: string[]
  exclude: string[]
}

export class CliError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export function currentYear(timezone: string, now = new Date()) {
  try {
    return Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric' }).format(now))
  } catch {
    throw new CliError('timezone', '请指定有效时区，例如 --timezone Asia/Shanghai。')
  }
}

export function parseYear(value: string, timezone: string, now = new Date()) {
  const max = currentYear(timezone, now)
  if (!/^[1-9]\d{3}$/.test(value) || Number(value) > max) {
    throw new CliError('year', `请指定不晚于 ${max} 的四位年份，例如 --year ${max}。`)
  }
  return Number(value)
}

function platform(value: string): Platform {
  if (value !== 'github' && value !== 'gitee') {
    throw new CliError('platform', '平台和范围前缀仅支持 github 或 gitee。')
  }
  return value
}

function names(values: string[], platforms: Platform[], flag: string) {
  const org = flag === 'org'
  const result = new Set<string>()
  for (const value of values) {
    const colon = value.indexOf(':')
    const source = colon < 0 ? undefined : platform(value.slice(0, colon))
    const path = value.slice(colon + 1)
    const parts = path.split('/')
    if (parts.length !== (org ? 1 : 2) || parts.some(p => !p || p === '.' || p === '..' || /[\s:\\?#%\p{Cc}]/u.test(p))) {
      throw new CliError('scope', `请使用 --${flag} ${org ? 'org' : 'owner/repo'} 格式。`)
    }
    if (source && platforms.length && !platforms.includes(source)) {
      throw new CliError('scope', `--${flag} 的平台 ${source} 未选中，请调整 --platform 或前缀。`)
    }
    if (!source && platforms.length > 1) {
      throw new CliError('scope', `双平台请给 --${flag} 加上 github: 或 gitee: 前缀。`)
    }
    const prefix = source ?? platforms[0]
    result.add(prefix ? `${prefix}:${path}` : path)
  }
  return [...result]
}

export function resolveScope(options: GenerateOptions, platforms: Platform[]) {
  return {
    repos: names(options.repos, platforms, 'repo'),
    orgs: names(options.orgs, platforms, 'org'),
    exclude: names(options.exclude, platforms, 'exclude'),
  }
}

const single = { type: 'string', multiple: true } as const
const boolean = { type: 'boolean' } as const
function readFlags(args: string[]) {
  try {
    return parse({ args, options: {
      platform: single, year: single, timezone: single, output: single,
      repo: single, org: single, exclude: single,
      refresh: boolean, 'no-open': boolean, 'export-json': boolean,
    } }).values
  } catch {
    throw new CliError('usage', '未知参数或缺少参数值，请用 --help 查看用法。')
  }
}

function unique(values: string[] | undefined, flag: string) {
  if (!values) return
  if (!values[0].trim() || new Set(values).size > 1) {
    throw new CliError('usage', `请为 --${flag} 指定一个有效值。`)
  }
  return values[0]
}

function directory(path: string) {
  const output = resolve(path)
  try {
    const info = statSync(output, { throwIfNoEntry: false })
    if (!info || info.isDirectory()) return output
  } catch {
    throw new CliError('output', '无法访问 --output，请检查目录和权限。')
  }
  throw new CliError('output', '--output 必须指定目录，不能指定已有文件。')
}

type Command = GenerateOptions | { mode: 'help' | 'version' | 'clear-cache' }
export function parseArgs(argv: string[], now = new Date()): Command {
  if (argv.includes('--help')) return { mode: 'help' }
  if (argv.includes('--version')) return { mode: 'version' }
  if (argv.includes('--clear-cache')) {
    if (argv.length !== 1) throw new CliError('usage', '--clear-cache 只能单独执行。')
    return { mode: 'clear-cache' }
  }
  const flags = readFlags(argv)
  const timezone = unique(flags.timezone, 'timezone') ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const year = unique(flags.year, 'year')
  if (!year) currentYear(timezone, now)
  const platforms = [...new Set((flags.platform ?? []).flatMap(value => value.split(',').map(platform)))]
  const options: GenerateOptions = {
    mode: 'generate', timezone, platforms,
    year: year ? parseYear(year, timezone, now) : undefined,
    output: directory(unique(flags.output, 'output') ?? '.'),
    exportJson: !!flags['export-json'], noOpen: !!flags['no-open'], refresh: !!flags.refresh,
    repos: flags.repo ?? [], orgs: flags.org ?? [], exclude: flags.exclude ?? [],
  }
  return { ...options, ...resolveScope(options, platforms) }
}
