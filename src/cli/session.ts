import { type Account, identity } from '../providers/identity.js'
import { api, ApiError } from '../providers/process.js'
import { CliError, currentYear, type GenerateOptions, parseYear, type Platform, resolveScope } from './args.js'
import type { Prompt } from './prompt.js'

export interface Session extends GenerateOptions {
  year: number
  cutoff: string
  accounts: Account[]
}

export async function startSession(options: GenerateOptions, prompt: Prompt, now = new Date(), request = api): Promise<Session> {
  const cutoff = now.toISOString()
  const available: Account[] = []
  let blocked = false
  const requested: Platform[] = options.platforms.length ? options.platforms : ['github', 'gitee']
  for (const platform of requested) {
    try {
      const account = await identity(platform, prompt.signal, request)
      available.push(account)
      prompt.write(`${platform} 已登录 @${account.login}`)
    } catch (error) {
      if (!(error instanceof ApiError) || error.code === 'cancelled') throw error
      if (error.code === 'blocked') blocked = true
      const tool = platform === 'github' ? 'gh' : 'gitee'
      let hint = ''
      if (error.code === 'missing') hint = `请安装 ${tool} 后运行 ${tool} auth login。`
      if (error.code === 'auth') hint = `请运行 ${tool} auth login。`
      prompt.write(`${platform} 不可用，${error.message}${hint}`)
    }
  }
  if (!available.length) {
    if (blocked) throw new CliError('unavailable', '没有可用平台，请在访问恢复后重试。')
    throw new CliError('unavailable', '没有可用账号，请检查登录状态或调整 --platform 后重试。')
  }
  if (available.length < options.platforms.length) {
    if (options.auto) throw new CliError('unavailable', '指定平台未全部登录，自动生成已停止。')
    const answer = await prompt.ask(`是否仅使用 ${available[0].platform} 继续？[y/N]`)
    if (!/^(y|yes)$/i.test(answer)) throw new CliError('cancelled', '已取消。')
  }
  let accounts = available
  if (!options.auto && !options.platforms.length && available.length > 1) {
    const answer = await prompt.ask('请选择平台 github、gitee 或 github,gitee [github,gitee]：')
    const selected = new Set((answer || 'github,gitee').split(',').map(name => name.trim()))
    accounts = available.filter(account => selected.has(account.platform))
    if (accounts.length !== selected.size) throw new CliError('platform', '请从已登录的平台中选择。')
  }
  const platforms = accounts.map(a => a.platform)
  const scope = resolveScope(options, platforms)
  const { timezone } = options
  const current = currentYear(timezone, now)
  const year = options.year ?? (options.auto ? current : parseYear(
    await prompt.ask(`回顾年份 [${current}]：`) || String(current), timezone, now,
  ))
  return { ...options, ...scope, platforms, accounts, year, cutoff }
}
