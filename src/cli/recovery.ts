import type { Repository } from '../providers/discovery.js'
import { CliError } from './args.js'
import type { Prompt } from './prompt.js'

export async function chooseRecovery(
  prompt: Prompt, repo: Repository, issues: string[], canKeep: boolean, canRetry: boolean,
): Promise<'retry' | 'keep' | 'skip'> {
  prompt.write(`${repo.platform}:${repo.fullName} 采集未完成`)
  for (const issue of issues) prompt.write(`  · ${issue}`)

  const options = []
  if (canRetry) options.push('[r] retry 重试')
  if (canKeep) options.push('[k] keep 保留有效数据')
  options.push('[s] skip 跳过整仓', '[q] exit 退出')
  while (true) {
    const choice = (await prompt.ask(options.join(' · '))).trim().toLowerCase()
    if (choice === 'q' || choice === 'quit' || choice === 'exit') throw new CliError('cancelled', '已取消。')
    if (choice === 's' || choice === 'skip') return 'skip'
    if (canRetry && (choice === 'r' || choice === 'retry')) return 'retry'
    if (canKeep && (choice === 'k' || choice === 'keep')) return 'keep'
    prompt.write('请从当前可用的操作中选择。')
  }
}
