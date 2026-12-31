import { createInterface } from 'node:readline'
import { CliError } from './args.js'

export interface Prompt {
  signal: AbortSignal
  ask(question: string): Promise<string>
  write(message: string): void
}

export function createPrompt(auto = false): Prompt & { close(): void } {
  const controller = new AbortController()
  const reader = auto ? undefined : createInterface({ input: process.stdin, output: process.stdout, crlfDelay: Infinity })
  const lines = reader?.[Symbol.asyncIterator]()
  function cancel() {
    controller.abort()
    reader?.close()
  }
  process.once('SIGINT', cancel)
  reader?.once('SIGINT', cancel)

  return {
    signal: controller.signal,
    write: message => console.log(message),
    async ask(question) {
      if (!lines) throw new CliError('usage', '自动模式无法请求交互输入。')
      process.stdout.write(question + ' ')
      const line = await lines.next()
      if (line.done || controller.signal.aborted) throw new CliError('cancelled', '已取消。')
      return line.value.trim()
    },
    close() {
      process.off('SIGINT', cancel)
      reader?.off('SIGINT', cancel)
      reader?.close()
    },
  }
}
