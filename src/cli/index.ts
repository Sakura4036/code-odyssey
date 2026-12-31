import { clearCache } from '../cache/details.js'
import { CliError, parseArgs } from './args.js'
import { createPrompt } from './prompt.js'
import { run } from './run.js'
import { version } from '../report/model.js'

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
  --auto                      无需输入，默认本年和已登录平台，不打开浏览器
  --include 平台:owner/repo   自动发现时额外核验仓库，可重复
  --mirror github:a/x=gitee:b/x  自动模式明确确认的一对镜像，可重复
  --also-gitee                自动模式从双平台采集另生成仅 Gitee 报告
  --allow-partial             自动模式保留已核实数据，默认缺项时失败
  --png                       同时导出竖版角色卡和年度长图，需 Playwright Chromium
  --fast                      Gitee 精简采集，动态筛选协作，增删显示核实覆盖率
  --git-root 目录             配合 --fast 从本地 Git 只读补充增删，可重复
  --refresh                   忽略本次所选范围的详情和快照缓存
  --clear-cache               单独清理详情和快照缓存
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
      console.log(version)
      break
    case 'clear-cache':
      console.log(`已清理 ${await clearCache()} 条详情缓存（含 Gitee 精简采集快照）。`)
      break
    case 'generate': {
      const prompt = createPrompt(options.auto)
      try {
        await run(options, prompt, now)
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
