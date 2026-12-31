import { api } from '../providers/process.js'
import type { Prompt } from './prompt.js'

export function measure(prompt: Prompt, request = api) {
  const started = performance.now()
  const counts = new Map<string, number>()
  const elapsed = () => Math.round((performance.now() - started) / 1000)
  let next = 60
  const summary = () => prompt.write('请求统计（含重试） · ' +
    [...counts].map(([name, n]) => name + ' ' + n).join(' · ') + ` · 总耗时 ${elapsed()} 秒`)
  const measured: typeof api = (platform, path, options) => {
    const category = options?.query ? 'GraphQL'
      : path.includes('/commits?') ? '历史' : path.includes('/commits/') ? '增删'
      : path.includes('/branches?') ? '分支' : path.includes('/operate_logs') ? '合并与审查日志'
      : path.includes('/comments') ? '行评' : path.includes('/reviews') ? '审查'
      : path.includes('/events?') ? '本人动态' : path === '/emails' ? '作者筛选'
      : path.includes('/pulls') ? 'PR' : path.includes('/issues') ? '任务' : '身份与发现'
    const key = platform + ' ' + category
    counts.set(key, (counts.get(key) ?? 0) + 1)
    if (elapsed() >= next) {
      summary()
      next = elapsed() + 60
    }
    return request(platform, path, options)
  }
  return { measured, summary, elapsed }
}
