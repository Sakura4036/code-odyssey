import { type Candidate, discover, type Repository, verifyRepository } from '../providers/discovery.js'
import { api, ApiError } from '../providers/process.js'
import { choices, loadSelection, saveSelection, type RepositoryChoice } from '../state/selection.js'
import { CliError, type Platform, resolveScope } from './args.js'
import type { Prompt } from './prompt.js'
import type { Session } from './session.js'

interface Row {
  repo: Repository
  evidence: Candidate['evidence']
  fresh: boolean
  state: 'selected' | 'available' | 'excluded' | 'blocked'
}

function key(repo: Repository) {
  return `${repo.platform}:${repo.fullName}`.toLowerCase()
}

function nextSelection(previous: RepositoryChoice[], rows: Row[]) {
  const ids = new Set(rows.map(row => row.repo.id))
  const names = new Set(rows.map(row => row.repo.fullName.toLowerCase()))
  const repositories = previous.filter(item => item.id ? !ids.has(item.id) : !names.has(item.fullName.toLowerCase()))
  for (const { repo, state } of rows) {
    if (state !== 'blocked') repositories.push({ id: repo.id, fullName: repo.fullName, state })
  }
  return { repositories }
}

export async function selectRepositories(session: Session, prompt: Prompt, request = api): Promise<Repository[]> {
  const restricted = session.repos.length > 0 || session.orgs.length > 0
  const temporary = restricted || session.exclude.length > 0
  const blocked = new Set(session.exclude.map(name => name.toLowerCase()))
  const orgs = new Set(session.orgs.map(name => name.toLowerCase()))
  const rows = new Map<string, Row>()
  const history = new Map<Platform, RepositoryChoice[]>()
  let complete = true
  const partial = (message: string) => {
    if (session.auto && !session.allowPartial) throw new CliError('scope', message + ' 需要保留其余仓库时请加 --allow-partial。')
  }
  const stopped = new Set<Platform>()

  function stop(platform: Platform, error: unknown) {
    if (!(error instanceof ApiError) || !error.stopsPlatform) throw error
    partial(platform + ' 仓库发现已停止。')
    stopped.add(platform)
    complete = false
    prompt.write(`${platform} 仓库选择已停止，本轮跳过该平台。${error.message}`)
    if (stopped.size === session.accounts.length) throw error
    for (const [id, row] of rows) if (row.repo.platform === platform) rows.delete(id)
  }

  async function verify(platform: string, fullName: string, check: { restore?: boolean, forkId?: string } = {}) {
    const account = session.accounts.find(a => a.platform === platform)
    if (!account) throw new CliError('scope', '请指定已选平台。')
    if (stopped.has(account.platform)) return
    const name = `${platform}:${fullName}`
    while (true) {
      try {
        const repo = await verifyRepository(account, fullName, prompt.signal, request)
        if (!check.forkId || check.forkId === repo.id) return repo
        prompt.write(`${name} 仓库身份已变更，无法沿用已确认的范围。`)
      } catch (error) {
        if (!(error instanceof ApiError) || error.code === 'cancelled') throw error
        if (error.stopsPlatform) return stop(account.platform, error)
        if (check.restore && (error.code === 'not-found' || error.code === 'forbidden')) {
          partial(name + ' 暂不可见。')
          prompt.write(`${name} 暂不可见，保留上次选择，本轮跳过。`)
          return
        }
        prompt.write(`${name} 验证失败。${error.message}`)
      }
      if (session.auto) {
        partial(name + ' 验证失败。')
        prompt.write(name + ' 本轮跳过。')
        return
      }
      while (true) {
        const answer = (await prompt.ask('[r] 重试 · [s] 跳过整仓 · [q] 取消：')).toLowerCase()
        if (['q', 'quit', 'exit'].includes(answer)) throw new CliError('cancelled', '已取消。')
        if (answer === 'r' || answer === 'retry') break
        if (answer === 's' || answer === 'skip') {
          rows.delete(name.toLowerCase())
          prompt.write(`${name} 仅本轮跳过。`)
          return
        }
        prompt.write('请从当前可用的操作中选择。')
      }
    }
  }

  async function add(name: string, prior?: RepositoryChoice, respectExclusions = false) {
    if (blocked.has(name.toLowerCase())) return
    const [platform, fullName] = name.split(':')
    const repo = rows.get(name.toLowerCase())?.repo ?? await verify(platform, fullName, { restore: !!prior })
    if (!repo) return
    if (respectExclusions && history.get(repo.platform)?.some(item => item.state === 'excluded' &&
        (item.id === repo.id || item.fullName.toLowerCase() === repo.fullName.toLowerCase()))) return
    if (prior?.id && repo.id !== prior.id) {
      partial(name + ' 仓库身份已变更。')
      prompt.write(`${name} 仓库身份已变更，不沿用上次选择。`)
      return
    }
    const row = rows.get(key(repo)) ?? { repo, evidence: 'unknown', fresh: false, state: 'available' }
    row.state = 'selected'
    rows.set(key(repo), row)
  }

  for (const account of session.accounts) {
    const { platform } = account
    if (restricted && !session.orgs.some(org => org.startsWith(platform + ':'))) continue
    const previous = choices(await loadSelection(account, session.year))
    history.set(platform, previous)
    const saved = new Map(previous.map(item => [item.id ?? item.fullName.toLowerCase(), item.state]))
    const visible = new Set<string>()
    const excluded = new Set([...saved].filter(([, state]) => state === 'excluded').map(([id]) => id))
    let result
    try {
      result = await discover(account, session, prompt.signal, excluded, request)
    } catch (error) {
      stop(platform, error)
      continue
    }
    for (const warning of result.warnings) prompt.write(warning)
    if (!result.complete) {
      partial(platform + ' 发现不完整。')
      complete = false
    }
    for (const { evidence, ...repo } of result.candidates) {
      const id = key(repo)
      visible.add(repo.id)
      const prior = saved.get(repo.id) ?? saved.get(repo.fullName.toLowerCase())
      const inScope = restricted ? orgs.has(id.split('/')[0]) : prior === 'selected' || evidence === 'year'
      const includeGitee = session.auto && !restricted && platform === 'gitee' && !prior
      const state = blocked.has(id) ? 'blocked' : prior === 'excluded' ? 'excluded' : inScope || includeGitee ? 'selected' : 'available'
      rows.set(id, { repo, evidence, state, fresh: saved.size > 0 && !prior })
    }
    if (restricted) continue
    for (const item of previous) {
      if (item.state !== 'selected' || item.id && visible.has(item.id)) continue
      const id = `${platform}:${item.fullName}`
      if (rows.has(id.toLowerCase())) continue
      await add(id, item)
    }
  }
  for (const name of session.repos) await add(name)
  for (const name of session.include ?? []) {
    if (rows.get(name.toLowerCase())?.state !== 'excluded') await add(name, undefined, true)
  }

  if (session.auto) {
    for (const [id, row] of rows) {
      const { repo } = row
      if (row.state !== 'selected' || !repo.fork || repo.parentId) continue
      const verified = await verify(repo.platform, repo.fullName, { forkId: repo.id })
      if (verified) row.repo = { ...repo, ...verified }
      else rows.delete(id)
    }
    const selected = [...rows.values()].filter(r => r.state === 'selected').map(r => r.repo)
    if (!selected.length) throw new CliError('scope', '未选中仓库，请检查年份、平台、排除项或 --repo。')
    for (const repo of selected) prompt.write(`已选 ${repo.platform}:${repo.fullName}`)
    return selected
  }

  function list(search = '') {
    const labels = { year: `${session.year} 年有贡献证据`, recent: '近期候选', unknown: '年度证据未知' }
    const marks = { selected: '[x]', available: '[ ]', excluded: '[-] 已排除', blocked: '[-] --exclude' }
    let found = false
    const term = search.toLowerCase()
    for (const [id, row] of rows) {
      if (!id.includes(term)) continue
      found = true
      const { platform, fullName } = row.repo
      prompt.write(`${marks[row.state]} ${platform}:${fullName} · ${labels[row.evidence]}${row.fresh ? ' · 新增' : ''}`)
    }
    for (const name of blocked) {
      if (rows.has(name) || !name.includes(term)) continue
      prompt.write(`[-] --exclude ${name}`)
      found = true
    }
    if (!found) prompt.write('没有匹配的候选，可用 add 手动补入仓库。')
  }

  prompt.write(temporary ? '临时范围，不更新历史选择。' : complete
    ? '确认后保存本年选择和主动排除。' : '发现不完整，本轮不更新历史选择。')
  prompt.write('缺少年度证据的仓库仍可能有贡献，可用 add 补入旧仓库。')
  list()
  prompt.write('list 列表 · search 关键词 · all [平台] · org 组织 · add 或 remove owner/repo · done 确认范围 · q 取消')
  if (session.platforms.length > 1) prompt.write('双平台的组织和仓库需加 github: 或 gitee: 前缀。')

  selection: while (true) {
    const answer = await prompt.ask('选仓 [done]：')
    const [command, ...args] = (answer || 'done').split(/\s+/)
    const value = args.join(' ')
    if (command === 'q') throw new CliError('cancelled', '已取消。')
    if (command === 'done' && !value) {
      const chosen = [...rows.values()].filter(row => row.state === 'selected').map(row => row.repo)
      if (!chosen.length) {
        prompt.write('未选中仓库，请重新选择或输入 q 取消。')
        continue
      }
      prompt.write(`已选 ${chosen.length} 个仓库，已发现但未选 ${rows.size - chosen.length} 个。`)
      for (const repo of chosen) prompt.write(`${repo.platform}:${repo.fullName} · ${repo.defaultBranch}`)
      const confirm = await prompt.ask('输入 y 确认，回车返回选择，q 取消：')
      if (confirm === 'q') throw new CliError('cancelled', '已取消。')
      if (!/^(y|yes)$/i.test(confirm)) continue
      for (const [index, repo] of chosen.entries()) {
        if (!repo.fork || repo.parentId) continue
        const verified = await verify(repo.platform, repo.fullName, { forkId: repo.id })
        if (!verified) {
          list()
          continue selection
        }
        chosen[index] = verified
      }
      if (!temporary && complete) {
        for (const account of session.accounts) {
          const visible = [...rows.values()].filter(row => row.repo.platform === account.platform)
          if (visible.length) await saveSelection(account, session.year, nextSelection(history.get(account.platform)!, visible))
        }
      }
      return chosen
    }
    if (command === 'list' || command === 'search') {
      list(value)
      continue
    }
    try {
      if (command === 'all' || command === 'org') {
        const prefix = command === 'org'
          ? resolveScope({ ...session, orgs: [value] }, session.platforms).orgs[0].toLowerCase() + '/'
          : value ? value + ':' : ''
        for (const [id, row] of rows) {
          if (id.startsWith(prefix) && row.state === 'available') row.state = 'selected'
        }
        list(prefix)
      } else if (command === 'add' || command === 'remove') {
        const name = resolveScope({ ...session, repos: [value] }, session.platforms).repos[0]
        if (command === 'add') await add(name)
        else {
          const row = rows.get(name.toLowerCase())
          if (!row) throw new CliError('scope', '未找到该仓库。')
          if (row.state !== 'blocked') row.state = 'excluded'
        }
        list(name)
      } else prompt.write('命令无效，请输入 list 查看仓库或 done 确认。')
    } catch (error) {
      if (!(error instanceof CliError) || !['scope', 'platform', 'not-found', 'forbidden'].includes(error.code)) throw error
      prompt.write(error.message)
    }
  }
}
