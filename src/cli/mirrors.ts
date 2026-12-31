import { mirrorCandidates, proposedGroups } from '../analysis/mirrors.js'
import type { Source } from '../collect/run.js'
import { CliError } from './args.js'
import type { Prompt } from './prompt.js'

const relations = { mirror: '跨平台镜像', fork: '上游与 Fork', siblings: '同源 Fork' }

export async function confirmGroups(sources: Source[], prompt: Prompt): Promise<string[][]> {
  const candidates = mirrorCandidates(sources)
  if (!candidates.length) return []
  const labels = new Map(sources.map(({ repo }) => [`${repo.platform}:${repo.id}`, `${repo.platform}:${repo.fullName}`]))
  const members = (keys: string[]) => keys.map(key => labels.get(key)).join(' + ')
  prompt.write('候选分组按共同提交数占较小仓库提交数的比例推荐。分组不改变全年去重提交数。')
  for (const [index, pair] of candidates.entries()) {
    const mark = pair.rank === 'high' ? '[x] 高' : '[ ] 中'
    const percent = Math.floor(pair.shared * 10000 / pair.smaller) / 100
    prompt.write(`${index + 1}. ${mark} · ${relations[pair.relation]} · ${members([pair.left, pair.right])} · ${pair.shared}/${pair.smaller}（${percent}%）`)
  }

  while (true) {
    const answer = (await prompt.ask('回车采用预选，或输入编号（逗号分隔）、all 全选、none 不合并、q 退出：')).toLowerCase()
    if (answer === 'q') throw new CliError('cancelled', '已取消。')
    if (answer === 'none' || answer === 'n') return []
    const indexes = new Set(answer.split(/[,，\s]+/).map(Number))
    if (answer && answer !== 'all' && [...indexes].some(i => !Number.isInteger(i) || i < 1 || i > candidates.length)) {
      prompt.write('请选择列表中的有效编号。')
      continue
    }
    const selected = candidates.filter((pair, index) => !answer ? pair.rank === 'high'
      : answer === 'all' || indexes.has(index + 1))
    if (!selected.length) return []

    const { groups, skipped } = proposedGroups(selected)
    if (skipped.length) prompt.write('仅当组内所有仓库对均已勾选时才可合并，按候选顺序处理冲突。')
    for (const pair of skipped) prompt.write(`未合并：${members([pair.left, pair.right])}`)
    prompt.write('最终分组预览，其余仓库分别统计。')
    for (const group of groups) prompt.write(members(group))

    const confirmation = (await prompt.ask('y 确认合并，n 全部保留独立，edit 重新选择，q 退出：')).toLowerCase()
    if (confirmation === 'y' || confirmation === 'yes') return groups
    if (confirmation === 'n' || confirmation === 'no') return []
    if (confirmation === 'q') throw new CliError('cancelled', '已取消。')
  }
}

export function explicitGroups(sources: Source[], pairs: string[]) {
  if (!pairs.length) return []
  const candidates = mirrorCandidates(sources)
  const byName = new Map(sources.map(({ repo }) => [
    (repo.platform + ':' + repo.fullName).toLowerCase(), repo.platform + ':' + repo.id,
  ]))
  return pairs.map(pair => {
    const [a, b] = pair.toLowerCase().split('=').map(name => byName.get(name))
    if (!a || !b || !candidates.some(c => c.left === a && c.right === b || c.left === b && c.right === a)) {
      throw new CliError('scope', '指定镜像未入选或共同提交不足，无法确认合并。请检查 --mirror。')
    }
    return [a, b]
  })
}
