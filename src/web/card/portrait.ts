import { brush } from '../scenes/art.js'

const outfits = {
  violet: ['#211936', '#342957', '#665293', '#9996e7'],
  jade: ['#13243a', '#165052', '#27867e', '#8de9cb'],
  cobalt: ['#181940', '#1f427f', '#4877af', '#8ee5ff'],
  amber: ['#2e182a', '#653044', '#b95c3d', '#ffc164'],
  berry: ['#2d173b', '#57205c', '#af4784', '#ff97b5'],
  silver: ['#201d35', '#434365', '#6a7190', '#c5daf7'],
}

type Role = readonly [
  keyof typeof outfits,
  'hood' | 'helm' | 'hat' | 'cap' | 'wing' | 'scholar' | 'orbit',
  'star' | 'leaf' | 'compass' | 'hammer' | 'pen' | 'prism' | 'bolt' | 'heart'
]
const roles: Record<string, Role> = {
  voyager: ['cobalt', 'hood', 'compass'],
  gardener: ['jade', 'hat', 'leaf'],
  'night-watch': ['violet', 'hood', 'star'],
  ranger: ['jade', 'wing', 'compass'],
  gatekeeper: ['silver', 'helm', 'star'],
  messenger: ['berry', 'cap', 'pen'],
  annotator: ['amber', 'scholar', 'pen'],
  captain: ['cobalt', 'cap', 'compass'],
  archivist: ['berry', 'scholar', 'star'],
  builder: ['amber', 'helm', 'hammer'],
  healer: ['berry', 'helm', 'heart'],
  refiner: ['violet', 'hat', 'hammer'],
  tester: ['jade', 'helm', 'prism'],
  sunrise: ['amber', 'wing', 'star'],
  weekend: ['cobalt', 'hat', 'leaf'],
  marathon: ['berry', 'wing', 'bolt'],
  scholar: ['violet', 'scholar', 'prism'],
  sprinter: ['cobalt', 'wing', 'bolt'],
  navigator: ['jade', 'cap', 'star'],
  polyglot: ['berry', 'hat', 'prism'],
  'month-streak': ['jade', 'orbit', 'leaf'],
  'secret-night-atlas': ['violet', 'orbit', 'star'],
  'secret-dial': ['amber', 'orbit', 'compass'],
  'secret-constellation': ['cobalt', 'orbit', 'bolt'],
  'secret-reader': ['silver', 'orbit', 'pen'],
  'secret-relay': ['berry', 'orbit', 'heart'],
  'secret-keeper': ['jade', 'orbit', 'compass'],
  'secret-craft': ['violet', 'orbit', 'prism'],
}

export function portraitColor(id: string) {
  return outfits[(roles[id] ?? roles.voyager)[0]][3]
}

export function portrait(id: string) {
  const [palette, head, tool] = roles[id] ?? roles.voyager
  const [shade, navy, edge, sky] = outfits[palette]
  const canvas = document.createElement('canvas')
  canvas.width = 154
  canvas.height = 145
  const b = brush(canvas.getContext('2d')!)
  const si = Math.sin,
    coral = '#ee7952'
  const p = b.p,
    o = b.o,
    l = b.l,
    night = '#100d27',
    rim = '#f7a94e',
    sun = '#ffe499',
    white = '#fff9d9'
  const star = (x: number, y: number, q: number, col: string) => {
    p([x, y - q, x + 2, y - 1, x + q, y, x + 1, y + 2, x, y + q, x - 1, y + 2, x - q, y, x - 2, y - 1], col)
    b(x, y, 1, 1, white)
  }
  if (head !== 'orbit') {
    p([43, 89, 57, 75, 95, 65, 131, 82, 146, 108, 154, 141, 21, 145], night)
    p([72, 78, 114, 73, 141, 90, 153, 116, 130, 110, 141, 129, 92, 118], navy)
    p([99, 74, 117, 74, 139, 88, 152, 111, 134, 99, 121, 97], edge)
    p([110, 70, 129, 73, 146, 92, 120, 78], sky)
    p([52, 68, 35, 56, 42, 38, 55, 20, 77, 9, 91, 11, 107, 20, 122, 40, 124, 61, 116, 81, 94, 94, 62, 88], night)
    p([38, 54, 45, 36, 57, 20, 79, 10, 97, 15, 111, 25, 121, 44, 121, 66, 108, 81, 86, 86], navy)
    p([48, 32, 64, 16, 82, 11, 99, 17, 112, 29, 109, 39, 92, 27, 101, 30, 83, 17, 66, 21], edge)
    p([56, 23, 78, 10, 93, 13, 107, 22, 83, 14, 73, 16, 80, 16, 64, 20], sky)
    p([97, 16, 113, 24, 123, 42, 122, 59, 119, 48, 109, 35, 112, 38, 106, 27], sky)
    p([111, 30, 123, 43, 121, 65, 116, 70, 118, 49], edge)
    p([116, 45, 112, 66, 95, 76, 101, 57, 98, 41, 111, 61], shade)
    p([37, 60, 48, 37, 66, 22, 79, 20, 99, 41, 102, 67, 85, 84, 56, 87, 38, 74], night)
    p([41, 53, 56, 35, 74, 25, 91, 37, 99, 60, 87, 73, 66, 80, 47, 71], shade)
    p([42, 56, 54, 43, 82, 33, 94, 46, 94, 58, 79, 78, 55, 74, 43, 65], night)
    p(
      [38, 60, 38, 48, 47, 29, 57, 21, 78, 13, 94, 26, 103, 44, 105, 66, 94, 76, 96, 50, 83, 36, 68, 34, 46, 49],
      navy
    )
    p([38, 58, 41, 39, 50, 25, 76, 14, 62, 25, 48, 33], edge)
    p([53, 42, 64, 28, 72, 23, 87, 31, 68, 30], edge)
    p([38, 59, 42, 46, 61, 33, 78, 24, 95, 40, 100, 52, 99, 70, 95, 54, 89, 43, 76, 32, 64, 37, 44, 50], rim)
    p([37, 58, 43, 44, 64, 31, 77, 24, 63, 34, 46, 46], sun)
    p([39, 49, 54, 39, 71, 36, 61, 46, 66, 40, 47, 54], shade)
    for (const x of [48, 70]) {
      b(x, 51, 6, 10, '#d67b39')
      b(x + 1, 50, 4, 10, sun)
      b(x + 2, 50, 3, 6, white)
      b.glow(x + 2, 54, 9, '#ffaa3a', 0.45)
    }
    b(75, 20, 1, 11, sun)
    star(76, 28, 6, sun)
    o(102, 48, 9, night)
    o(102, 48, 7, rim)
    o(102, 48, 6, sun)
    o(104, 46, 5, navy)
    star(105, 46, 3, white)
    l(101, 55, 104, 64, rim)
    star(104, 66, 4, sun)
    p(
      [
        39, 66, 53, 70, 75, 69, 96, 61, 117, 60, 142, 49, 154, 53, 130, 64, 154, 64, 135, 73, 114, 72, 94, 87, 64,
        95, 45, 82,
      ],
      night
    )
    p(
      [
        42, 67, 54, 71, 74, 69, 109, 60, 127, 56, 145, 50, 154, 52, 130, 60, 113, 70, 94, 74, 83, 85, 63, 90, 44,
        81,
      ],
      '#af3044'
    )
    p(
      [41, 66, 60, 71, 75, 68, 105, 60, 124, 58, 141, 51, 152, 51, 128, 60, 120, 63, 93, 65, 65, 75, 47, 73],
      '#f35549'
    )
    p([45, 74, 62, 80, 88, 73, 71, 83, 53, 81], '#fb704a')
    p([92, 72, 115, 63, 131, 65, 152, 61, 141, 69, 123, 71, 112, 67, 91, 77], '#e14442')
    l(43, 68, 62, 72, sun)
    l(65, 72, 93, 64, rim)
    p([57, 85, 96, 78, 124, 99, 140, 144, 15, 144, 27, 99], night)
    p([56, 85, 74, 99, 69, 128, 51, 144, 30, 144, 42, 96], navy)
    p([66, 99, 55, 90, 45, 96, 36, 125, 57, 106], edge)
    p([83, 85, 111, 79, 129, 88, 142, 112, 125, 106, 144, 144, 84, 144, 77, 106], navy)
    p([81, 87, 111, 78, 126, 85, 135, 96, 110, 88, 92, 90], sky)
    p([92, 92, 114, 89, 132, 97, 140, 110, 118, 102, 103, 104], edge)
    p([99, 105, 123, 107, 140, 126, 108, 111, 117, 127, 101, 118], shade)
    l(80, 90, 89, 137, rim, 2)
    l(83, 88, 94, 140, edge, 2)
    for (let i = 0; i < 7; i++) o(86 + i * 4, 89 + i * 2 - i * i * 0.36, 1.3, sun)
    o(79, 90, 10, night)
    o(79, 90, 8, rim)
    o(79, 90, 7, navy)
    star(79, 90, 6, sun)
    headwear(b, head, navy, edge, sky)
    l(28, 58, 36, 142, night, 6)
    l(29, 58, 37, 142, rim, 2)
    l(29, 59, 37, 142, sun)
    for (let j = 0; j < 4; j++) b(27 + j, 64 + j * 9, 8, 3, rim)

    if (tool === 'star') {
      o(29, 42, 18, night)
      o(29, 42, 16, rim)
      o(29, 42, 14, sun)
      o(29, 42, 12, navy)
      o(29, 42, 10, night)
      star(29, 42, 10, sun)
      star(29, 42, 6, white)
      star(29, 23, 5, sun)
      b.glow(29, 42, 21, '#ffae31', 0.51)
    } else accessory(b, tool, 29, 42, navy, sky)
    b(27, 94, 15, 16, night)
    b(28, 92, 13, 14, edge)
    for (let j = 0; j < 3; j++) b(29, 94 + j * 4, 9, 2, sky)
    star(113, 111, 5, sun)
    star(119, 118, 2, sun)
  } else {
    const hi = '#fff1bb',
      cold = sky,
      type = edge,
      warm = '#f09353'
    b(107, 9, 2, 56, night)
    b(108, 10, 1, 52, sun)
    o(108, 10, 4, night)
    o(108, 10, 3, coral)
    b.glow(108, 10, 10, '#ff7829')
    b(98, 50, 30, 71, night)
    b(105, 53, 20, 57, cold)
    b(110, 54, 12, 55, hi)
    b(114, 58, 3, 40, rim)
    p([30, 114, 45, 75, 79, 66, 119, 79, 131, 108, 134, 145, 16, 145], night)
    p([20, 130, 33, 96, 55, 80, 83, 80, 95, 142], cold)
    p([16, 132, 37, 93, 54, 83, 38, 123], hi)
    p([38, 132, 49, 88, 83, 85, 93, 123, 77, 145], hi)
    b(47, 104, 41, 33, night)
    b(50, 106, 34, 27, cold)
    b(53, 108, 29, 12, navy)
    for (let j = 0; j < 3; j++) b(55 + j * 9, 122, 7, 5, [coral, sun, '#87f8ed'][j])
    b(56, 111, 15, 2, '#82fefa')
    b(56, 115, 23, 1, '#6d9ad8')
    o(105, 103, 24, night)
    o(105, 103, 21, cold)
    o(102, 100, 17, hi)
    b(97, 110, 32, 26, night)
    b(99, 111, 28, 20, cold)
    b(102, 113, 24, 6, coral)
    o(108, 99, 11, night)
    o(108, 99, 9, navy)
    o(108, 99, 6, warm)
    star(108, 99, 7, sun)
    o(71, 84, 38, night, 0.38)
    o(71, 83, 36, warm, 0.32)
    o(71, 80, 34, hi, 0.29)
    o(72, 47, 42, night, 0.98)
    o(72, 46, 40, cold, 0.97)
    o(69, 43, 37, hi, 0.97)
    o(66, 49, 36, navy, 0.9)
    o(64, 49, 33, warm, 0.89)
    o(63, 49, 31, night, 0.88)
    o(63, 48, 29, '#36255d', 0.83)
    o(63, 52, 28, '#582f73', 0.66)
    o(62, 57, 24, '#9f4273', 0.46)
    o(60, 56, 13, '#ffac61')
    o(60, 56, 11, '#ffd88d')
    for (let k = -23; k <= 23; k++) {
      const v = 61 + 0.04 * k * k + si(k * 0.4) * 3
      if (v < 69) b(63 + k, v - 7, 1, 68 - v + 8, navy)
    }
    b(47, 68, 34, 2, night)
    b(52, 70, 23, 2, night)
    p([38, 43, 46, 31, 55, 27, 46, 37, 42, 44], white)
    p([66, 26, 73, 27, 85, 40, 80, 38], cold)
    star(72, 43, 5, white)
    star(50, 44, 3, hi)
    o(102, 48, 13, night, 1.21)
    o(102, 48, 11, hi, 1.24)
    o(102, 48, 8, type, 1.3)
    o(101, 48, 6, warm, 1.2)
    b(99, 42, 3, 10, hi)
    l(103, 55, 89, 73, cold, 3)
    l(87, 73, 72, 74, night, 3)
    b(101, 63, 3, 18, night)
    b(100, 66, 2, 14, rim)
    p([29, 111, 15, 94, 12, 78, 21, 74, 28, 86, 33, 81, 38, 87, 35, 100, 42, 107], night)
    p([28, 108, 16, 92, 14, 79, 20, 77, 26, 89, 32, 84, 36, 86, 32, 98, 38, 105], hi)
    l(21, 100, 34, 96, type, 3)

    if (tool === 'star') {
      star(17, 66, 7, sun)
      b.glow(17, 66, 14, '#ff9534')
    } else {
      const context = canvas.getContext('2d')!
      context.save()
      context.translate(24, 56)
      context.scale(0.8, 0.8)
      accessory(b, tool, 0, 0, navy, sky)
      context.restore()
    }
  }
  return canvas
}

type Brush = ReturnType<typeof brush>
const ink = '#100d27',
  gold = '#f7a94e',
  pearl = '#fff4b4'

function headwear(b: Brush, head: Role[1], navy: string, edge: string, sky: string) {
  const p = b.p
  if (head === 'hood') return
  if (head === 'wing') {
    p([99, 32, 113, 15, 139, 5, 134, 20, 123, 27, 136, 25, 118, 39, 103, 43], ink)
    p([103, 33, 115, 18, 136, 8, 132, 17, 115, 29, 127, 27, 116, 35, 102, 41], sky)
    p([102, 39, 111, 25, 132, 13, 116, 26, 111, 34, 124, 29, 115, 36], edge)
    b.l(104, 34, 132, 12, pearl)
    b.o(104, 38, 7, ink)
    b.o(104, 38, 5, gold)
    b.o(104, 37, 3, pearl)
    return
  }
  if (head === 'hat') {
    p([30, 42, 49, 25, 62, 8, 88, 3, 110, 17, 119, 32, 139, 43, 124, 48, 91, 38, 64, 40], ink)
    p([34, 40, 54, 23, 62, 10, 87, 5, 107, 17, 117, 33, 135, 43, 122, 45, 88, 35, 63, 37], gold)
    p([51, 33, 67, 11, 85, 7, 72, 23, 95, 14, 107, 21, 124, 39, 85, 31], pearl)
    p([54, 26, 75, 19, 100, 20, 113, 28, 110, 33, 84, 28, 54, 31], navy)
    for (let i = 0; i < 6; i++) b.l(67 + i * 9, 29, 61 + i * 12, 35, '#c06a34')
    b.l(40, 38, 69, 33, pearl, 2)
    b.l(98, 35, 131, 43, pearl)
    return
  }
  if (head === 'scholar') {
    p([27, 18, 82, 1, 141, 17, 106, 36, 79, 26, 51, 34], ink)
    p([32, 18, 82, 4, 136, 17, 95, 29, 70, 27], navy)
    p([32, 18, 82, 4, 136, 17, 107, 16, 85, 11, 65, 11], edge)
    b.l(32, 19, 78, 31, sky, 2)
    b.l(83, 14, 127, 18, gold, 2)
    b.l(127, 18, 127, 42, gold, 2)
    b.o(83, 14, 4, pearl, 0.62)
    b.o(127, 42, 4, ink)
    b.o(127, 42, 3, pearl)
    p([127, 41, 122, 54, 131, 53], gold)
    for (const x of [51, 73]) {
      b.o(x, 55, 10, ink)
      b.o(x, 55, 9, gold)
      b.o(x, 55, 8, navy)
      b(x - 2, 51, 4, 9, pearl)
      b(x + 3, 49, 3, 2, sky)
    }
    b(60, 53, 5, 2, gold)
    return
  }
  if (head === 'helm') {
    p([30, 43, 38, 32, 45, 15, 65, 6, 94, 5, 114, 16, 122, 33, 128, 39, 122, 46, 85, 37, 42, 45], ink)
    p([34, 41, 41, 32, 48, 16, 66, 8, 93, 7, 112, 17, 120, 34, 124, 40, 118, 42, 86, 34], edge)
    p([42, 33, 48, 17, 69, 8, 88, 8, 76, 12, 61, 15, 54, 25], sky)
    p([85, 10, 98, 16, 104, 32, 118, 38, 111, 21], navy)
    b.l(64, 8, 56, 30, pearl, 3)
    b.l(72, 7, 68, 30, navy, 4)
    b.l(34, 40, 74, 33, pearl, 3)
    b.l(76, 33, 121, 40, gold, 3)
    b.o(80, 27, 10, ink)
    b.o(80, 27, 8, gold)
    b.o(80, 27, 6, navy)
    b(78, 22, 4, 10, pearl)
    b(75, 25, 10, 4, pearl)
    return
  }
  p([30, 37, 42, 27, 36, 13, 67, 3, 106, 6, 126, 19, 109, 40, 64, 38], ink)
  p([43, 27, 39, 14, 68, 5, 105, 8, 122, 19, 108, 35, 67, 32], sky)
  p([47, 23, 42, 15, 70, 7, 94, 9, 69, 12], pearl)
  p([44, 25, 76, 17, 112, 24, 109, 36, 75, 30, 41, 36], navy)
  p([29, 38, 42, 32, 77, 27, 98, 35, 72, 34, 43, 42], ink)
  b.l(32, 37, 76, 29, gold, 2)
  b.l(79, 29, 109, 36, gold, 2)
  b.o(77, 22, 8, gold)
  b.o(77, 22, 6, navy)
  b.l(77, 17, 77, 25, pearl, 2)
  b.l(73, 21, 77, 25, pearl)
  b.l(77, 25, 82, 21, pearl)
}

function accessory(b: Brush, tool: Role[2], x: number, y: number, navy: string, sky: string) {
  const p = (coords: number[], color: string) =>
    b.p(
      coords.map((value, i) => value + (i % 2 ? y : x)),
      color
    )
  b.glow(x, y, 20, sky, 0.56)
  if (tool === 'compass') {
    for (const [r, color] of [
      [17, ink],
      [15, gold],
      [13, pearl],
      [12, navy],
    ] as const)
      b.o(x, y, r, color)
    for (let j = 0; j < 8; j++)
      b(x + 10 * Math.sin((j * Math.PI) / 4) - 1, y + 10 * Math.cos((j * Math.PI) / 4) - 1, 2, 2, pearl)
    p([-10, 11, -4, -4, 10, -12, 4, 4], sky)
    p([-4, -4, 10, -12, 4, 4], pearl)
    b.o(x, y, 3, ink)
    b.o(x, y, 2, gold)
  } else if (tool === 'leaf') {
    p([0, 18, -4, 2, -13, -4, -15, -15, -3, -12, 1, -5, 6, -15, 19, -19, 16, -4, 4, 3, 3, 18], ink)
    p([1, 16, -2, 1, -11, -4, -13, -13, -5, -10, 1, -3, 7, -13, 17, -17, 14, -5, 3, 2], '#56cc87')
    b.l(x - 10, y - 10, x + 1, y + 2, pearl, 2)
    b.l(x, y + 2, x + 13, y - 13, pearl, 2)
    b(x, y + 3, 2, 15, gold)
  } else if (tool === 'hammer') {
    b(x - 5, y - 13, 11, 32, ink)
    b(x - 3, y - 11, 7, 27, gold)
    b(x - 19, y - 9, 36, 19, ink)
    b(x - 17, y - 7, 32, 15, navy)
    b(x - 17, y - 7, 32, 5, sky)
    b(x - 16, y - 7, 30, 2, pearl)
    for (const dx of [-15, 8]) {
      b(x + dx, y - 8, 5, 17, gold)
      b(x + dx, y - 8, 2, 17, pearl)
    }
    b.o(x, y, 5, gold)
    b.o(x - 1, y - 1, 3, pearl)
  } else if (tool === 'pen') {
    p([0, 18, -12, 0, -1, -20, 13, -2, 6, 17], ink)
    p([2, 16, -10, 0, -1, -17, 11, -1, 4, 15], gold)
    p([1, 13, -8, 0, -1, -17, 1, 1], pearl)
    b.o(x, y, 4, ink)
    b.l(x - 1, y - 16, x, y, ink, 2)
    b(x - 5, y + 13, 14, 2, pearl)
  } else if (tool === 'prism') {
    p([1, 19, -14, 0, 0, -19, 14, 0], ink)
    p([1, 16, -11, 0, 0, -16, 11, 0], sky)
    p([0, -16, 0, 2, -11, 0], pearl)
    p([0, 2, 11, 0, 1, 16], navy)
    p([-11, 0, 0, 2, 1, 16], '#da67ce')
  } else if (tool === 'bolt') {
    p([-10, 19, -3, 4, -14, 4, 1, -18, 14, -18, 4, -5, 15, -5], ink)
    p([-5, 13, 0, 2, -10, 2, 2, -16, 10, -16, 0, -3, 11, -3], gold)
    p([-5, 13, 3, 0, -6, 0, 4, -15, 8, -15, -1, -2, 9, -2], pearl)
  } else {
    for (const dx of [-7, 7]) {
      b.o(x + dx, y - 5, 10, ink)
      b.o(x + dx, y - 5, 8, '#f86169')
    }
    p([-16, -2, 0, 18, 16, -2], ink)
    p([-14, -4, 0, 15, 14, -4], '#f86169')
    b(x - 2, y - 7, 5, 15, pearl)
    b(x - 7, y - 2, 15, 5, pearl)
  }
}
