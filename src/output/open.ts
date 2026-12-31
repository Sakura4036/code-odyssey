import { spawn } from 'node:child_process'
import { resolve, win32 } from 'node:path'
import { pathToFileURL } from 'node:url'

export function launcher(path: string, platform: NodeJS.Platform = process.platform) {
  if (platform === 'win32') {
    const command = win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe')
    return { command, args: ['url.dll,FileProtocolHandler', pathToFileURL(path, { windows: true }).href] }
  }
  return { command: platform === 'darwin' ? 'open' : 'xdg-open', args: [resolve(path)] }
}

export async function openReport(path: string): Promise<boolean> {
  try {
    const { command, args } = launcher(path)
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true })
    return await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => {
        child.unref()
        resolve(false)
      }, 5000)
      child.once('error', () => {
        clearTimeout(timer)
        resolve(false)
      })
      child.once('exit', code => {
        clearTimeout(timer)
        resolve(code === 0)
      })
    })
  } catch {
    return false
  }
}
