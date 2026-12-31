import { brush } from '../scenes/art.js'
import type { CardInput } from './types.js'
import { portrait } from './portrait.js'

const si = Math.sin,
  butter = '#fff2bc'

export function landscape(c: CanvasRenderingContext2D, input: CardInput, W: number, artH: number) {
  const wide = input.format === 'wide',
    square = input.format === 'square',
    skin = input.theme === 'dawn',
    hidden = input.title.quality === 'hidden'
  c.save()
  c.beginPath()
  c.rect(0, 0, W, artH)
  c.clip()
  const b = brush(c)
  const bg = document.createElement('canvas')
  const w = (bg.width = W / 4),
    h = (bg.height = Math.ceil(artH / 4))
  const g = bg.getContext('2d')!,
    k = brush(g)
  let seed = 405
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const gradient = g.createLinearGradient(0, 0, 0, h)
  const stops = skin
    ? ['#42224e', '#a34467', '#ff9266', '#ffe399']
    : hidden
    ? ['#171333', '#34205b', '#a74865', '#fea263']
    : ['#10112f', '#302560', '#6b519b', '#f5a5a3']
  stops.forEach((v, j) => gradient.addColorStop(j / 3, v))
  k(0, 0, w, h, gradient)
  for (let j = 0; j < 290; j++) {
    const u = r() * w,
      v = r() * h * 0.87
    if (!skin || j % 5 === 0) k(u, v, 1, 1, j % 3 ? '#ffedc382' : '#f9f0ff41')
    if (!skin && j % 23 === 0) {
      k(u - 1, v, 3, 1, butter)
      k(u, v - 1, 1, 3, butter)
    }
  }
  const x = w * (wide ? 0.79 : 0.762),
    y = h * (wide ? 0.405 : 0.478),
    R = h * (wide ? 0.33 : 0.32)
  k.glow(x, y, R * 1.7, '#ffaa5a', 0.66)
  k.o(x, y, R, skin ? '#ffdb89' : '#ffdf9f')
  k.o(x, y - 2, R - 1, skin ? '#fff6bc' : '#ffe9b4')
  if (hidden) {
    for (let j = -R * 1.35; j < R * 1.35; j += 0.4) k(x + j, y - j * 0.46, 1, 1.5, '#ffd591')
  }
  for (let j = 0; j < 16; j++) {
    const u = r() * w,
      v = r() * h * 0.59
    if (skin) {
      k(u, v + 0.12 * h, 8 + (j % 9), 2, '#ffdd9f70')
      k(u + 6, v + 0.12 * h - 1, 6, 1, '#ffd38e55')
    } else k.l(u, v, u + 9, v - 4, j % 3 ? '#ffe6c166' : butter)
  }
  for (let j = 0; j < 3; j++) {
    let v = 0
    for (let u = 0; u < w; u++) {
      v = 0.89 * v + 2 * r() - 1
      const yy = h * (0.67 + j * 0.104 + 0.07 * si(u * 0.067 + j * 3) + 0.068 * si(u * 0.111 + j * 1.7)) + v
      const tone = (skin ? ['#ba5d68', '#773d5a', '#371d42'] : ['#805078', '#382958', '#191637'])[j]
      k(u, yy, 1, h - yy + 1, tone)
      if (!j) k(u, yy, 1, 1 + r() * 3, '#ffa689')
      if (j === 2 && r() > 0.64) {
        const height = r() * 13 + 3
        for (let t = 0; t < height; t++) {
          const breadth = Math.floor(t * 0.23 * (0.65 + (t % 4) * 0.16))
          k(u - breadth, yy - height + t, 1 + 2 * breadth, 2, tone)
        }
      }
    }
  }
  c.imageSmoothingEnabled = false
  c.drawImage(bg, 0, 0, W, artH)
  const mask = c.createLinearGradient(0, 0, W, 0)
  mask.addColorStop(0, skin ? '#29142dfc' : '#101029fc')
  mask.addColorStop(wide ? 0.46 : 0.31, skin ? '#351932e6' : '#101029d8')
  mask.addColorStop(0.72, '#16102c00')
  b(0, 0, W, artH, mask)

  const z = wide ? 5.54 : square ? 2.94 : 3.67
  const art = portrait(input.title.id)
  const left = wide ? 1086 : square ? 591 : 539
  c.drawImage(art, left, Math.round(artH - 132 * z), Math.round(154 * z), Math.round(145 * z))
  const horizon = artH - (square ? 58 : wide ? 0 : 35)
  const fade = c.createLinearGradient(0, horizon * 0.8, 0, horizon),
    floor = skin ? '#27132f' : '#101029'
  fade.addColorStop(0, floor + '00')
  fade.addColorStop(1, floor)
  b(0, Math.floor(horizon * 0.8), W, artH, fade)
  c.restore()
}
