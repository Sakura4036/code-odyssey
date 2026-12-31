import { clearCache } from '../cache/details.js'
import { CliError, parseArgs } from './args.js'
import { createPrompt } from './prompt.js'
import { selectRepositories } from './repositories.js'
import { startSession } from './session.js'
import { createRequire } from 'node:module'

const help = `Code Odyssey · 代码奇旅
用法  npm start -- [选项]
  --year YYYY                 回顾年份，默认在向导中选择
  --platform github,gitee     选择一个或两个已登录的平台
  --repo owner/repo           加入仓库，可重复
  --org org                   限定组织，可重复
  --exclude owner/repo        排除仓库，可重复
  --timezone Asia/Shanghai    报告时区，默认使用本机时区
  --output 目录               输出目录，默认为当前目录
  --export-json               额外导出同名 JSON
  --no-open                   生成后不打开浏览器
  --refresh                   忽略本次所选范围的详情缓存
  --clear-cache               单独清理详情缓存
  --help                      查看帮助
  --version                   查看版本

双平台请注明来源，例如 --repo github:owner/repo --org gitee:org。
报告可能包含私有仓库名称、标题和链接，请谨慎分享。`

try {
  const now = new Date()
  const options = parseArgs(process.argv.slice(2), now)
  switch (options.mode) {
    case 'help':
      console.log(help)
      break
    case 'version':
      console.log(createRequire(import.meta.url)('../../package.json').version)
      break
    case 'clear-cache':
      console.log(`已清理 ${await clearCache()} 条详情缓存。`)
      break
    case 'generate': {
      const prompt = createPrompt()
      try {
        const session = await startSession(options, prompt, now)
        prompt.write(`${session.year} 年（${session.timezone}）· ${session.platforms.join(', ')}`)
        const repos = await selectRepositories(session, prompt)
        prompt.write(`已确认 ${repos.length} 个仓库。当前仅完成选仓，尚未采集年度详情或生成报告。`)
        break
      } finally {
        prompt.close()
      }
    }
  }
} catch (error) {
  if (!(error instanceof CliError)) throw error
  console.error(error.message)
  process.exitCode = error.code === 'cancelled' ? 130 : error.code === 'unavailable' ? 1 : 2
}
