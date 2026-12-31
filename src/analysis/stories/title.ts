const conventional = /^(fix|feat|docs|test|refactor|perf|build|ci|style|revert)(?:\([^()]+\))?!?\s*[:：]/i
const keywords = [
  ['revert', /\breverts?\b|回退|回滚|撤销提交/i],
  ['docs', /\b(?:docs?|documentation|readme)\b|文档|说明书/i],
  ['test', /\b(?:tests?|testing|specs?)\b|测试|单测/i],
  ['refactor', /\brefactor(?:ing|ed|s)?\b|重构/i],
  ['perf', /\b(?:perf|performance)\b|性能优化|优化性能/i],
  ['build', /\b(?:build|ci|deps|dependencies)\b|构建|依赖/i],
  ['style', /\b(?:style|formatting|lint)\b|格式化|代码风格/i],
  ['fix', /\b(?:fix(?:es|ed|ing)?|bugfix|hotfix|repair)\b|修复|修正|纠正/i],
  ['feat', /\b(?:feat|feature|implement(?:ed|s)?)\b|新增|新功能|增加支持/i],
] as const

export function firstLine(value: string) {
  return value.split(/[\r\n\u2028\u2029]/, 1)[0]
}

export function classifyTitle(title: string): typeof keywords[number][0] | 'other' {
  const text = firstLine(title).trim().toLowerCase()
  if (/(?:不|未|没|无需|无须|别|禁止|取消|避免|并非)(?:要|再|打算|能|有|做|进行|是|去|需|用|了|真正)*\s*(?:修|改|回|撤|新增|测试|重构|增加|优化|构建|更新|fix|revert)|\b(?:no|not|never|without|avoid|cannot|skip|\w+n['’]t)\b/i.test(text)) return 'other'
  const prefix = conventional.exec(text)?.[1]
  if (prefix === 'ci') return 'build'
  return keywords.find(([kind, pattern]) => prefix ? prefix === kind : pattern.test(text))?.[0] ?? 'other'
}

function grams(title: string) {
  const chars = Array.from(firstLine(title).trim().replace(conventional, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''))
  const result = new Set<string>()
  for (let i = 1; i < chars.length; i++) result.add(chars[i - 1] + chars[i])
  return result
}

export function similarity(first: string, second: string) {
  const a = grams(first)
  const b = grams(second)
  if (Math.min(a.size, b.size) < 3) return 0
  let common = 0
  for (const gram of a) if (b.has(gram)) common++
  return common / (a.size + b.size - common)
}
