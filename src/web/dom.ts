import type { ChapterKey, Content } from '../content/types.js'

declare const CHAPTER_CAPTIONS: Content['chapters']

export function chapterCaption(key: ChapterKey) {
  return el('div', 'kicker', CHAPTER_CAPTIONS[key])
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', ...children: (Node | string | number)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children.map(child => typeof child === 'number' ? String(child) : child))
  return node
}

export function button(label: string, onClick: () => void, className = '') {
  const node = el('button', className, label)
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}

export function safeCommitURL(raw: string): string | undefined {
  if (typeof raw !== 'string' || /[\s\\?#\p{Cc}\p{Cf}]/u.test(raw)) return
  const match = /^https:\/\/(github\.com|gitee\.com)\/([^/]+)\/([^/]+)\/commit\/(?:[a-f\d]{40}|[a-f\d]{64})$/i.exec(raw)
  if (!match) return
  try {
    for (const part of match.slice(2)) {
      const name = decodeURIComponent(part)
      if (name === '.' || name === '..' || /[\s/\\?#%:@\p{Cc}\p{Cf}]/u.test(name)) return
    }
    return new URL(raw).href
  } catch {
    return
  }
}
