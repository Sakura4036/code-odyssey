import { CliError } from '../cli/args.js'

async function launch() {
  const { chromium } = await import('playwright')
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
}

export async function checkPortraitSupport() {
  try {
    const browser = await launch()
    await browser.close()
  } catch {
    throw new CliError('output', '无法启动 Chromium。请先运行 npx playwright install chromium 或省略 --png。')
  }
}

export async function renderPortrait(html: string, signal: AbortSignal): Promise<Buffer> {
  try {
    const browser = await launch()
    const cancel = () => { void browser.close() }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      signal.throwIfAborted()
      const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' })
      await page.setContent(html)
      await page.locator('#menu').click()
      await page.locator('[data-target=dawn]').click()
      await page.locator('#download:enabled').waitFor()
      const data = await page.locator('#poster').evaluate(node => (node as HTMLCanvasElement).toDataURL())
      const png = Buffer.from(data.split(',')[1], 'base64')
      if (png.readUInt32BE(16) !== 1080 || png.readUInt32BE(20) !== 1440) throw new Error()
      return png
    } finally {
      signal.removeEventListener('abort', cancel)
      await browser.close()
    }
  } catch {
    if (signal.aborted) throw new CliError('cancelled', '已取消。')
    throw new CliError('output', 'PNG 导出失败。请安装 Playwright 和 Chromium，或省略 --png 后从报告下载。')
  }
}
