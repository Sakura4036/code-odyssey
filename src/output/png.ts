import type { Page } from 'playwright'
import { CliError } from '../cli/args.js'

async function launch() {
  const { chromium } = await import('playwright')
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
}

export async function checkPngSupport() {
  try {
    const browser = await launch()
    await browser.close()
  } catch {
    throw new CliError('output', '无法启动 Chromium。请先运行 npx playwright install chromium 或省略 --png。')
  }
}

async function readPng(page: Page, kind: 'card' | 'long') {
  const ready = kind === 'card' ? '#download:enabled' : 'dialog[open] #long-poster'
  await page.locator(ready + ', #card-error:not(:empty)').waitFor()
  if (await page.locator('#card-error').textContent()) {
    throw new CliError('output', (kind === 'card' ? '角色卡' : '年度长图') + '绘制失败，请省略 --png 后打开报告查看。')
  }
  const canvas = page.locator(kind === 'card' ? '#poster' : '#long-poster')
  const data = await canvas.evaluate(node => (node as HTMLCanvasElement).toDataURL())
  const png = Buffer.from(data.split(',')[1], 'base64')
  const height = png.readUInt32BE(20)
  if (png.readUInt32BE(16) !== 1080 || (kind === 'card' ? height !== 1440 : height <= 1440)) throw new Error()
  return png
}

export async function renderPngs(html: string, signal: AbortSignal) {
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
      const png = await readPng(page, 'card')
      await page.locator('#preview-long').click()
      const longPng = await readPng(page, 'long')
      return { png, longPng }
    } finally {
      signal.removeEventListener('abort', cancel)
      await browser.close()
    }
  } catch (error) {
    if (signal.aborted) throw new CliError('cancelled', '已取消。')
    if (error instanceof CliError) throw error
    throw new CliError('output', 'PNG 导出失败。请安装 Playwright 和 Chromium，或省略 --png 后从报告下载。')
  }
}
