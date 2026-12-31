import { spawn } from 'node:child_process'
import { CliError, type Platform } from '../cli/args.js'

const messages = {
  missing: '未安装平台命令行工具。',
  auth: '未登录或登录已失效。',
  blocked: '平台安全策略已拦截访问，本轮停止该平台请求。请稍后确认访问恢复再运行。',
  forbidden: '无权访问。',
  'not-found': '资源不存在或不可见。',
  rate: '请求受到限流，请稍后重试。',
  timeout: '请求超时。',
  cancelled: '请求已取消。',
  oversize: '响应超过大小限制。',
  transient: '平台请求暂时失败。',
  invalid: '平台请求或响应格式无效。',
}

type Code = keyof typeof messages

export class ApiError extends CliError {
  declare readonly code: Code
  get stopsPlatform() {
    return this.code === 'auth' || this.code === 'missing' || this.code === 'blocked'
  }

  constructor(code: Code) {
    super(code, messages[code])
  }
}

interface Options {
  query?: string
  variables?: Record<string, string>
  signal?: AbortSignal
  timeoutMs?: number
  maxBytes?: number
}

function requestArgs(platform: Platform, path: string, { query, variables }: Options) {
  if (query !== undefined) {
    if (platform !== 'github' || !/^\s*(?:query\b|\{)/.test(query) || /\b(?:mutation|subscription)\b/i.test(query)) {
      throw new ApiError('invalid')
    }
    const args = ['api', 'graphql', '-f', 'query=' + query]
    for (const [key, value] of Object.entries(variables ?? {})) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || ['query', 'operationName', 'variables'].includes(key)
        || typeof value !== 'string' || value.includes('\0')) throw new ApiError('invalid')
      args.push('-f', key + '=' + value)
    }
    return args
  }
  if (variables !== undefined || !/^\/(?!\/)/.test(path) || path.includes('\0')) throw new ApiError('invalid')
  return ['api', '-X', 'GET', path]
}

function classify(text: string): Code {
  if (/\b429\b|rate[_ -]?limit|too many requests|限流|访问频繁/i.test(text)) return 'rate'
  if (/\b401\b|unauthorized|bad credentials|auth login|not logged in|invalid_token|未登录|请先登录/i.test(text)) return 'auth'
  if (/\b403\b|forbidden|权限不足/i.test(text)) return 'forbidden'
  if (/\b404\b|not[_ ]found/i.test(text)) return 'not-found'
  if (/timed? ?out|超时/i.test(text)) return 'timeout'
  return 'transient'
}

export async function api<T = unknown>(platform: Platform, path: string, options: Options = {}): Promise<T> {
  const { signal, timeoutMs = 120_000, maxBytes = 32 * 1024 * 1024 } = options
  if (signal?.aborted) throw new ApiError('cancelled')
  const args = requestArgs(platform, path, options)
  return new Promise((resolve, reject) => {
    let spawned
    try {
      spawned = spawn(platform === 'github' ? 'gh' : 'gitee', args, {
        stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      })
    } catch {
      return reject(new ApiError('invalid'))
    }
    const child = spawned
    const chunks: Buffer[] = []
    let bytes = 0
    let failure: Code | undefined
    const stop = (code: Code) => {
      if (failure) return
      failure = code
      chunks.length = 0
      child.kill('SIGKILL')
      child.stdout.destroy()
      child.stderr.destroy()
    }

    const cancel = () => stop('cancelled')
    signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(() => stop('timeout'), timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => {
      if (failure) return
      bytes += chunk.length
      if (bytes > maxBytes) return stop('oversize')
      chunks.push(chunk)
    })
    child.stdout.on('error', () => stop('transient'))
    child.stderr.on('error', () => stop('transient'))
    const blocked = (text: string) => platform === 'gitee' && /由于您的访问存在安全风险[，,\s]*已经被拦截/.test(text)
    let intercepted = false
    let diagnostic = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      diagnostic += chunk
      intercepted ||= blocked(diagnostic)
      diagnostic = diagnostic.slice(-8192)
    })
    child.on('error', error => {
      failure ??= (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'transient'
    })
    child.on('close', status => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      if (failure) return reject(new ApiError(failure))
      const body = Buffer.concat(chunks).toString()
      const reason = () => {
        if (intercepted || blocked(body)) return 'blocked'
        return classify(diagnostic + ' ' + body.slice(0, 8192))
      }
      let result
      try {
        result = JSON.parse(body)
      } catch {
        const code = reason()
        return reject(new ApiError(status === 0 && code !== 'blocked' ? 'invalid' : code))
      }
      const graphqlErrors = options.query && Array.isArray(result?.errors) && result.errors.length
      const partial = graphqlErrors && result.data && typeof result.data === 'object' && !Array.isArray(result.data)
      if ((status !== 0 || graphqlErrors) && !partial) {
        return reject(new ApiError(reason()))
      }
      resolve(result)
    })
  })
}
