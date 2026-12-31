function rng(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
function line(draw, x, y, a, b, k, th = 1) {
  let n = Math.max(1, Math.ceil(Math.max(Math.abs(a - x), Math.abs(b - y))))
  for (let j = 0; j <= n; j++) draw(x + ((a - x) * j) / n, y + ((b - y) * j) / n, th, th, k)
}
function pine(draw, x, y, size, color, edge) {
  draw(x - 1, y - size, 2, size, color)
  for (let layer = 0; layer < 5; layer++) {
    const top = y - size + layer * size * 0.15
    for (let j = 0; j < size * 0.29; j++) {
      const a = Math.floor(j * (0.4 + layer * 0.055))
      draw(x - a, top + j, 2 * a + 1, 1, color)
      if (edge && j % 3 === 0) draw(x - a, top + j, 2, 1, edge)
    }
  }
}
const tau = Math.PI * 2,
  si = Math.sin,
  co = Math.cos,
  abs = Math.abs
const ink = '#151229',
  coal = '#24203c',
  slate = '#433357',
  gold = '#ffc976',
  butter = '#fff2bc',
  rust = '#aa4040',
  coral = '#ee7952'
function sheet(w, h, fn) {
  const a = document.createElement('canvas')
  a.width = w
  a.height = h
  const c = a.getContext('2d')
  if (!c) throw new Error('Canvas 2D unavailable')
  c.imageSmoothingEnabled = false
  if (fn) fn(c, brush(c))
  return a
}
export function brush(c) {
  const b = (x, y, w, h, k) => {
    c.fillStyle = k
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  b.l = (x, y, u, v, k, n = 1) => line(b, x, y, u, v, k, n)
  b.o = (x, y, r, k, ratio = 1) => {
    for (let j = -Math.floor(r * ratio); j <= r * ratio; j++) {
      let f = Math.round(Math.sqrt(Math.max(0, r * r - (j / ratio) ** 2)))
      b(x - f, y + j, 2 * f + 1, 1, k)
    }
  }
  b.p = (coords, k) => {
    const ys = coords.filter((_, j) => j % 2)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const xs = []
      for (let j = 0; j < coords.length; j += 2) {
        let a = coords[j],
          v = coords[j + 1],
          u = coords[(j + 2) % coords.length],
          z = coords[(j + 3) % coords.length]
        if ((v <= y && y < z) || (v > y && y >= z)) xs.push(Math.round(a + ((y - v) * (u - a)) / (z - v)))
      }
      xs.sort((l, r) => l - r)
      for (let j = 0; j < xs.length; j += 2) b(xs[j], y, xs[j + 1] - xs[j] + 1, 1, k)
    }
  }
  b.glow = (x, y, r, col = '#ffb050', alpha = 0.55) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col)
    g.addColorStop(1, col + '00')
    c.save()
    c.globalAlpha *= alpha
    b(x - r, y - r, r * 2, r * 2, g)
    c.restore()
  }
  return b
}
function lamp(b, x, y, s = 1) {
  b(x - 3 * s, y - 6 * s, 7 * s, 12 * s, ink)
  b(x - 4 * s, y - 4 * s, 9 * s, 2 * s, ink)
  b(x - 2 * s, y - 2 * s, 5 * s, 6 * s, '#f47f39')
  b(x - s, y - 2 * s, 3 * s, 5 * s, butter)
  b(x - 3 * s, y - 5 * s, 7 * s, s, gold)
  b.glow(x, y, s * 18, '#ffa63b', 0.6)
}
function planks(b, x, y, w, h, tone) {
  b(x, y, w, h, tone)
  for (let j = 3; j < h; j += 4) {
    b(x, y + j, w, 1, '#1a10366b')
    b(x + 2, y + j - 1, w - 4, 1, '#ffe18a18')
  }
}
function trim(b, x, y, w, h, k) {
  b(x - 2, y - 2, w + 4, h + 4, ink)
  b(x - 1, y - 1, w + 2, h + 2, k)
  b(x, y, w, h, '#37203a')
  b(x + 1, y + 1, w - 2, h - 2, '#9d4134')
  b(x + 2, y + 3, w - 4, h - 4, '#fa9543')
  b(x + 3, y + 5, w - 6, h - 7, '#ffe08e')
  b(x + 1, y + h - 3, w - 2, 3, '#b25037')
  b(x + w - 4, y + 3, 2, h - 6, '#d2603b')
  b(x + 1, y + 1, w - 2, 2, '#472338')
  b.glow(x + w / 2, y + h * 0.58, w * 0.95, '#ff9d3a', 0.38)
}
function skipper(c, x, y, t, pet, kind) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  const b = brush(c)
  const up = pet < 1 ? Math.sin(Math.max(0, pet) * Math.PI) * 3 : 0,
    tilt = Math.round(si(t * 2.6) * 0.8 - up)
  const fur = '#1c1933',
    edge = '#110e24',
    lit = '#855276'
  b(-12, -8, 25, 12, fur)
  b(-8, -8, 14, 11, '#ffdaad')
  c.save()
  c.translate(0, tilt)
  b(-13, -11, 26, 5, '#a4313b')
  b(-11, -9, 23, 2, '#ff8854')
  b(-1, -8, 3, 3, gold)
  b.p([-15, -14, -15, -32, -12, -32, -6, -26, 5, -26, 12, -32, 14, -32, 14, -14], edge)
  b.p([-14, -17, -14, -31, -7, -24, 6, -24, 13, -31, 13, -17], fur)
  b.p([-12, -28, -7, -23, -12, -21], '#e88578')
  b.p([11, -28, 6, -23, 11, -20], '#ce635e')
  b(-14, -22, 28, 11, edge)
  b(-11, -24, 22, 15, edge)
  b(-9, -25, 18, 17, edge)
  b(-14, -21, 27, 9, fur)
  b(-11, -23, 22, 13, fur)
  b(-9, -24, 18, 15, fur)
  b(-13, -22, 2, 8, lit)
  b(-14, -29, 1, 10, gold)
  b(-10, -24, 5, 1, '#996878')
  b(-10, -13, 18, 4, '#f9d2a1')
  b(-6, -14, 10, 5, butter)
  b(-4, -15, 6, 5, butter)
  b(-3, -15, 3, 2, '#c95659')
  b(-2, -13, 1, 1, ink)
  const happy = pet < 1.2 || t % 5.4 > 5.18,
    look = si(t * 0.9) > 0.65 ? 1 : -1
  for (let u of [-10, 4]) {
    if (happy) {
      b(u, -17, 6, 1, butter)
      b(u + 1, -18, 4, 1, butter)
    } else {
      b(u, -20, 6, 6, '#f2a341')
      b(u, -20, 6, 4, '#ffe283')
      b(u + 2 + look, -20, 3, 5, ink)
      b(u + 1 + look, -20, 2, 2, '#fffbea')
    }
    b(u, -13, 3, 1, '#ff9575')
  }
  b(-17, -14, 5, 1, '#fff3cb')
  b(12, -14, 5, 1, '#f7c68d')
  if (kind === 1) {
    b(-11, -29, 23, 5, ink)
    b(-8, -31, 17, 3, butter)
    b(-11, -29, 21, 3, '#ffe2ac')
    b(-10, -25, 20, 2, '#583659')
    b(-11, -23, 15, 1, gold)
    b(-2, -28, 3, 4, '#e78539')
  } else {
    b(-11, -29, 22, 5, ink)
    b(-8, -31, 16, 4, slate)
    b(-10, -28, 19, 4, slate)
    b(-11, -25, 22, 2, coral)
    b(-13, -23, 18, 2, ink)
    b(-2, -28, 4, 4, gold)
    b(-1, -27, 2, 2, rust)
  }
  c.restore()
  b(-21, 0, 43, 4, '#4f2534')
  b(-21, 0, 43, 1, '#ffd385')
  for (let p of [-10, 4]) {
    let q = p === -10 ? -Math.round(up * 2) : 0
    b(p - 1, -3 + q, 9, 6, ink)
    b(p, -3 + q, 7, 5, butter)
    b(p + 1, -4 + q, 5, 1, butter)
    b(p + 2, q, 1, 2, '#ce9479')
    b(p + 4, q, 1, 2, '#ce9479')
  }
  c.restore()
}
function steamer() {
  return sheet(240, 143, (c, b) => {
    const wood = '#692d38',
      lit = '#e48b58',
      warm = '#ffc174'
    b(65, 7, 3, 102, wood)
    b(65, 7, 1, 99, warm)
    b(59, 16, 15, 3, wood)
    b(63, 5, 7, 3, gold)
    b.l(22, 93, 65, 12, '#341932')
    b.l(66, 14, 218, 94, '#331a34')
    b.l(171, 50, 188, 28, ink, 2)
    b(185, 25, 6, 3, lit)
    b(178, 46, 15, 37, ink)
    b(179, 49, 12, 30, '#952f32')
    b(181, 49, 3, 27, lit)
    b(177, 55, 17, 3, ink)
    b(175, 43, 20, 7, ink)
    b(176, 43, 17, 1, gold)
    b(38, 79, 58, 21, ink)
    planks(b, 39, 80, 56, 19, '#aa4d3e')
    b(37, 77, 63, 4, ink)
    b(37, 77, 62, 1, warm)
    for (let a = 44; a < 91; a += 13) {
      b.o(a, 88, 5, ink)
      b.o(a, 88, 4, gold)
      b.o(a, 88, 3, coal)
      b(a - 2, 86, 3, 2, lit)
    }
    b(88, 46, 90, 52, ink)
    planks(b, 91, 47, 84, 48, '#ae583f')
    for (let a of [90, 109, 155, 173]) {
      b(a, 47, 3, 49, wood)
      b(a, 47, 1, 49, warm)
    }
    trim(b, 95, 54, 12, 28, warm)
    trim(b, 159, 54, 12, 28, warm)
    b(111, 49, 44, 40, ink)
    b(112, 50, 42, 38, '#74333b')
    b(114, 51, 38, 35, '#dc743d')
    b(-1 + 116, 55, 36, 28, '#ffb653')
    b(118, 58, 29, 24, '#ffe686')
    b.glow(131, 65, 36)
    b.p([79, 47, 88, 36, 164, 36, 184, 45, 184, 50, 80, 50], ink)
    b.p([80, 45, 90, 35, 164, 35, 182, 45], rust)
    for (let u = 0; u < 12; u++) b.l(91 + u * 6, 36, 82 + u * 8, 44, '#ec7850', 2)
    b(90, 34, 76, 2, warm)
    b(79, 45, 104, 2, lit)
    b(80, 47, 103, 2, wood)
    b(136, 22, 2, 13, ink)
    b(128, 24, 18, 2, wood)
    lamp(b, 137, 23)
    for (let j = 0; j < 80; j++) {
      const t = j / 79,
        y = 15 + 29 * t + 7 * Math.sin(Math.PI * t)
      b(67 + j, y, 1, 1, '#4b2d38')
      if (j % 10 === 0) {
        b(67 + j, y, 1, 3, coal)
        b(66 + j, y + 3, 3, 3, butter)
        b.glow(67 + j, y + 3, 8)
      }
    }
    b(202, 78, 17, 19, wood)
    b(203, 79, 15, 17, lit)
    b(204, 82, 13, 3, wood)
    for (let a = 17; a < 227; a += 15) {
      b(a, 88, 2, 16, ink)
      b(a, 88, 1, 12, lit)
    }
    b(16, 88, 211, 2, wood)
    b(17, 88, 210, 1, gold)
    b.p([6, 90, 39, 94, 109, 98, 207, 97, 233, 92, 220, 122, 201, 129, 53, 129, 30, 121], ink)
    b.p([9, 93, 90, 99, 225, 97, 218, 117, 35, 117], wood)
    b.p([7, 91, 84, 97, 209, 96, 233, 92, 231, 97, 192, 101, 85, 102, 11, 95], warm)
    b.p([12, 96, 93, 102, 201, 101, 228, 98, 225, 104, 101, 108, 17, 102], rust)
    b.p([18, 103, 112, 109, 226, 104, 218, 119, 35, 119], coal)
    b.p([33, 117, 218, 117, 213, 122, 201, 125, 51, 125], rust)
    b(59, 120, 146, 2, coral)
    for (let j of [47, 68, 90, 112, 134, 155, 180, 204]) {
      b.o(j, 111, 4, ink)
      b.o(j, 111, 3, '#dc9355')
      b.o(j, 111, 2, butter)
      b.glow(j, 111, 10)
    }
    for (let a of [80, 194]) {
      b.o(a, 100, 10, ink)
      b.o(a, 100, 9, coral)
      b(a - 2, 91, 5, 19, butter)
      b(a - 9, 98, 19, 4, butter)
      b.o(a, 100, 5, wood)
      b.o(a, 100, 4, coal)
    }
    b(23, 76, 2, 22, wood)
    lamp(b, 24, 76)
    lamp(b, 219, 80)
    b.l(26, 93, 10, 79, wood, 2)
    b.l(25, 92, 10, 78, warm, 1)
  })
}
function carriage() {
  return sheet(404, 120, (c, b) => {
    for (let j = 0; j < 2; j++) {
      const x = 220 + j * 165
      b(x, 27, 161, 68, ink)
      b(x + 5, 24, 151, 5, slate)
      b(x + 9, 21, 143, 3, '#66445b')
      b(x + 4, 34, 153, 54, '#91353b')
      b(x + 4, 35, 153, 33, '#e49b59')
      b(x + 4, 71, 153, 2, '#ffbc66')
      b(x + 4, 84, 153, 2, '#ffbc66')
      for (let a = x + 10; a < x + 146; a += 24) {
        trim(b, a, 41, 17, 22, '#77303e')
        b(a, 47, 17, 2, '#693034')
        b(a + 8, 42, 1, 19, '#693034')
        b(a, 76, 17, 4, '#b3563b')
      }
      b(x + 18, 94, 120, 5, coal)
    }
    b(13, 81, 211, 11, ink)
    b(14, 82, 207, 4, rust)
    b(15, 82, 207, 1, gold)
    b.p([19, 84, 28, 84, 18, 113, 0, 113], ink)
    for (let y = 0; y < 4; y++) b(14 - y * 4, 91 + y * 6, 16, 2, '#d65939')
    b(17, 67, 22, 16, coal)
    b(21, 31, 23, 26, ink)
    b(24, 31, 16, 25, '#4b3552')
    b(24, 32, 3, 23, '#90605b')
    b.p([13, 13, 51, 13, 42, 34, 21, 34], ink)
    b.p([16, 15, 48, 15, 40, 31, 23, 31], '#453354')
    b(14, 12, 37, 4, ink)
    b(16, 11, 32, 2, gold)
    b(19, 21, 26, 2, coral)
    b(20, 31, 24, 3, rust)
    for (let a of [64, 104]) {
      b.o(a, 43, 10, ink)
      b.o(a, 42, 8, rust)
      b(a - 10, 42, 21, 8, ink)
      b(a - 7, 42, 14, 6, gold)
      b(a - 4, 35, 5, 6, butter)
    }
    b(25, 46, 120, 35, ink)
    b(26, 48, 111, 29, '#342944')
    b(28, 49, 110, 6, '#684257')
    b(29, 50, 108, 2, '#bf6960')
    b(29, 59, 108, 4, '#483956')
    for (let a of [34, 55, 91, 126]) {
      b(a, 46, 7, 34, ink)
      b(a + 1, 47, 4, 32, '#bb643f')
      b(a + 2, 48, 2, 13, gold)
    }
    b(20, 50, 8, 25, ink)
    b(19, 53, 4, 18, '#d06543')
    b(16, 55, 5, 13, gold)
    b(45, 67, 84, 2, '#ffb764')
    b(24, 78, 112, 3, gold)
    b(138, 19, 76, 65, ink)
    planks(b, 142, 22, 69, 58, '#ac453b')
    b(142, 69, 69, 8, '#d56242')
    b(142, 70, 69, 2, gold)
    trim(b, 150, 25, 50, 40, gold)
    b(132, 11, 87, 10, ink)
    b(139, 7, 73, 6, slate)
    b(141, 7, 70, 2, gold)
    b(131, 14, 89, 2, coral)
    b(132, 16, 87, 1, gold)
    b(140, 19, 6, 62, '#692431')
    b(207, 19, 4, 62, '#642539')
    b(213, 65, 8, 19, ink)
    lamp(b, 139, 33)
    b(12, 43, 11, 12, ink)
    b(11, 45, 9, 8, '#ffab46')
    b(10, 46, 7, 6, butter)
    b.glow(14, 48, 36, '#ffbd56', 0.84)
    b(84, 43, 1, 1, gold)
    for (let a = 25; a < 210; a += 9) b(a, 87, 2, 2, coral)
  })
}
export function horizon(w, h, m, k, light) {
  const ocean = k === 1,
    day = ocean && light === 'day',
    blue = ocean && light === 'night'
  const sea = Math.floor(h * (m ? 0.712 : 0.61)),
    base = Math.floor(h * (m ? 0.837 : 0.766)),
    rail = base + 8
  const sunX = Math.round(w * (m ? 0.74 : 0.788)),
    sunY = Math.floor(h * (m ? 0.604 : 0.302)),
    R = Math.floor(Math.min(h * (m ? 0.081 : 0.138), w * (m ? 0.155 : 0.09)))
  const scale = Math.min(w / (m ? 333 : 683), h / (m ? 720 : 410))
  const rand = rng(k * 133 + 76),
    skyColors = day
      ? ['#303560', '#50679d', '#f9b989', '#fff1be']
      : blue
      ? ['#10102d', '#32235c', '#a65779', '#ffb56e']
      : ['#171032', '#642951', '#d86558', '#ffc772']
  const stars = []
  const far = sheet(w, h, (c, b) => {
    const g = c.createLinearGradient(0, 0, 0, sea)
    skyColors.forEach((s, j) => g.addColorStop([0, 0.45, 0.81, 1][j], s))
    b(0, 0, w, h, g)
    for (let l = 0; l < (w * h) / 635; l++) {
      const x = rand() * w,
        y = rand() * sea
      const bright = rand() > 0.59
      if (!day) b(x, y, 1, 1, bright ? '#ffe8c5bb' : '#eab3ce66')
      if (l % 15 === 0 && !day) stars.push([x, y])
    }
    b.glow(sunX, sunY, R * 2.65, '#ff9a54', 0.6)
    b.o(sunX, sunY, R, '#ffc876')
    for (let j = -R; j < R; j++) {
      const n = Math.round(Math.sqrt(R * R - j * j))
      b(
        sunX - n,
        sunY + j,
        n * 2,
        1,
        j > R * 0.65 ? '#ffbb78' : j > R * 0.28 ? '#ffd38b' : j > R * -0.18 ? '#ffe5a0' : '#fff2bf'
      )
    }
    for (let j = 0; j < 44; j++) {
      const x = sunX + (rand() - 0.5) * R * 1.4,
        y = sunY + (rand() - 0.5) * R * 1.4
      if ((x - sunX) ** 2 + (y - sunY) ** 2 < R * R * 0.8) b.o(x, y, rand() * R * 0.065, '#ee935a1a')
    }
    if (ocean) {
      const water = c.createLinearGradient(0, sea, 0, h)
      water.addColorStop(0, blue ? '#965376' : '#c67968')
      water.addColorStop(0.42, '#483266')
      water.addColorStop(0.85, '#20193d')
      water.addColorStop(1, ink)
      b(0, sea, w, h - sea, water)
      for (let j = 0; j < w * 2.3; j++) {
        const a = rand() * w,
          y = sea + rand() * (h - sea),
          width = rand() * 12 + 1
        b(a, y, width, 1, rand() > 0.6 ? '#fdd5ca24' : '#180f352c')
      }
    }
  })
  const clouds = sheet(w + 164, h, (c, b) => {
    for (let a = 0; a < 31; a++) {
      const x = rand() * (w + 130),
        y = sea * (0.32 + rand() * 0.62),
        len = 16 + rand() * 75
      for (let j = 0; j < 9; j++) {
        const z = x + j * len * 0.08,
          high = Math.floor(rand() * len * 0.14 + 2)
        b.o(z, y - high / 2, high, '#ffca9033', 0.54)
        b(z - high, y - high / 2, high * 2, Math.ceil(high / 2), '#c4607321')
      }
      b(x - 10, y, len * 0.97, 1, '#ffd5a985')
      b(x + 5, y + 2, len * 0.68, 1, '#ffbe9485')
    }
  })
  const peaks = sheet(w + 180, h, (c, b) => {
    for (let l = 0; l < 3; l++) {
      let r = 0
      for (let x = 0; x < w + 180; x++) {
        const a = x - 90,
          ratio = a / w,
          crest =
            0.45 + 0.32 * si(ratio * 17 + l * 23) + 0.24 * co(ratio * 34 + l * 18) + 0.13 * si(ratio * 68 + l * 9)
        r = r * 0.91 + rand() * 2.4 - 1.2
        const H = Math.max(0, Math.floor(((ocean ? 40 : 86) - l * 9 + crest * (ocean ? 43 : 74)) * scale + r))
        const y = (ocean ? sea : rail) - H
        const col = (ocean ? ['#805076', '#553862', '#382956'] : ['#c56a6a', '#984863', '#6c3353'])[l]
        b(x, y, 1, H, col)
        if (!ocean && l === 0 && H > 99 * scale) b(x, y, 1, (H - 99 * scale) * 0.51 + rand() * 4, '#ffbe8d')
        if (l === 2 && rand() < 0.23) pine(b, x, y + 3, rand() * 9 + 4, col)
      }
    }
  })
  const town = sheet(w + 240, h, (c, b) => {
    if (!ocean) {
      for (let j = 0; j < 290; j++) {
        const x = rand() * (w + 240),
          y = rail - 40 * scale + si(x * 0.023) * 15 * scale
        pine(b, x, rail, rail - y + rand() * 46 * scale, '#402346', '#813c4c')
      }
      b(0, rail, w + 240, h - rail, '#422242')
      return
    }
    for (let layer = 0; layer < 3; layer++)
      for (let x = -10; x < w + 240; ) {
        const a = x - 120,
          hh = 10 + rand() * 17,
          ww = 10 + rand() * 19
        const y = sea - Math.floor((2 - layer) * (8 + 10 * si(a * 0.017)) + hh) - 4,
          side = ['#63305a', '#472754', '#291e43'][layer]
        b(x, y, ww, hh + 25, side)
        b(x, y, ww, 1, '#d98774')
        if (rand() > 0.25) b.p([x - 2, y, x + ww * 0.52, y - ww * 0.39, x + ww + 2, y], side)
        if (rand() > 0.68) b(x + 4, y - ww * 0.4, 3, 9, side)
        for (let u = x + 3; u < x + ww - 2; u += 5)
          for (let v = y + 3; v < sea - 4; v += 6)
            if (rand() > 0.38) b(u, v, 2, 3, rand() > 0.46 ? '#f79a59' : '#ffe3a1')
        x += ww + 2
      }
    c.clearRect(0, sea, w + 240, h)
    b(0, sea - 3, w + 240, 3, '#211a3c')
    const tx = 120 + w * (m ? 0.23 : 0.927),
      ty = sea - 7
    b.p([tx - 27, ty, tx - 14, ty - 7, tx + 13, ty - 7, tx + 37, ty], ink)
    b.p([tx - 12, ty - 4, tx - 7, ty - 55, tx + 7, ty - 55, tx + 12, ty - 4], '#f8b478')
    b.p([tx + 2, ty - 4, tx + 3, ty - 55, tx + 7, ty - 55, tx + 12, ty - 4], '#b96769')
    for (let j = 0; j < 2; j++) {
      b(tx - 10 + j * 2, ty - 18 - j * 23, 21 - j * 4, 9, '#b63940')
      b(tx - 1, ty - 26 - j * 23, 3, 6, ink)
    }
    b(tx - 11, ty - 58, 23, 5, ink)
    b(tx - 8, ty - 70, 17, 12, gold)
    b(tx - 6, ty - 68, 11, 9, butter)
    for (let j = -1; j <= 1; j++) b(tx + j * 8, ty - 70, 1, 13, coal)
    b.p([tx - 12, ty - 70, tx, ty - 82, tx + 12, ty - 70], rust)
    b(tx, ty - 88, 1, 10, ink)
    b.o(tx, ty - 87, 1, butter)
    b.glow(tx, ty - 64, 34, '#ffb237', 0.8)
  })
  const ground = sheet(414, 180, (c, b) => {
    if (ocean) {
      for (let a = 0; a < 3; a++) {
        const X = 140 * a
        for (let j = 0; j < 140; j += 2) b(X + j, 30 + Math.sin(j * 0.08) * 4, 2, 8, ink)
        b(X, 20, 6, 45, ink)
        b(X, 22, 6, 1, rust)
        b(X + 1, 20, 1, 20, slate)
        if (a === 0) lamp(b, X + 3, 15, 1.2)
        for (let j = 0; j < 62; j++) {
          const x = X + rand() * 110
          b.l(x, 76, x + rand() * 16 - 8, 60 - rand() * 22, rand() > 0.5 ? ink : '#261638', 2)
        }
      }
    } else {
      for (let x = 0; x < 414; x += 138) {
        b(x, 0, 138, 18, '#2d1834')
        b(x, 0, 138, 3, '#da8260')
        b(x, 4, 138, 3, ink)
        for (let j = 0; j < 138; j += 12) b(x + j, 7, 7, 4, '#6e3950')
        b(x, 17, 138, 3, '#9f5052')
        for (let j = 0; j < 70; j++) {
          const height = 86 - Math.sqrt(Math.max(0, 63 * 63 - j * j))
          b(x + 69 + j, 20, 1, height, '#221735')
          b(x + 69 - j, 20, 1, height, '#221735')
          if (j < 63) {
            b(x + 69 + j, 14 + height, 1, 5, '#7b3b4a')
            b(x + 69 - j, 14 + height, 1, 5, '#7b3b4a')
          }
        }
        b(x, 12, 5, 120, ink)
        b(x + 6, 21, 2, 100, '#57304c')
      }
    }
  })
  const foliage = sheet(w + 120, 192, (c, b) => {
    for (let j = 0; j < 130; j++) {
      const x = rand() * (w + 120)
      if (!ocean) pine(b, x, 189, 30 + rand() * 76, ink, '#3d2341')
      for (let z = 0; z < 3; z++) {
        const top = 155 + Math.sin(x * 0.04) * 8 - rand() * 20
        b.l(x, 192, x + rand() * 12 - 6, top, ink, 2)
        if (rand() > 0.64) b.o(x, top, 1, coral)
      }
    }
  })
  const treeline = sheet(w + 80, h, (c, b) => {
    if (!ocean) {
      for (let l = 0; l < 125; l++) {
        const x = rand() * (w + 80)
        pine(b, x, rail + 8, 17 + rand() * 42 + si(x * 0.035) * 19, '#2d1e40', '#56304a')
      }
    }
  })
  const close = sheet(176, 202, (c, b) => {
    if (ocean) {
      for (let j = 0; j < 33; j++) {
        let x = rand() * 138 + 10
        const height = rand() * 36 + 10
        b.l(x, 192, x + 5, 192 - height, ink, 2)
        if (j % 3 === 0) b(x + 4, 192 - height - 8, 4, 11, '#34203b')
      }
    } else {
      for (let x of [45, 72, 108, 120, 147]) pine(b, x, 201, 180 - abs(x - 105) * 1.35, ink, '#30203e')
    }
  })
  return {
    treeline,
    close,
    far,
    peaks,
    town,
    clouds,
    ground,
    foliage,
    stars,
    w,
    h,
    m,
    kind: k,
    sea,
    rail,
    scale,
    sunX,
    craft: ocean ? steamer() : carriage(),
    glass: sheet(240, 143),
    y: base,
  }
}
function trainWheels(c, dist) {
  const b = brush(c)
  for (const a of [29, 52, 88, 124, 160, 196, 255, 339]) {
    const r = a < 60 || a > 200 ? 10 : 17,
      y = 114 - r
    b.o(a, y, r, ink)
    b.o(a, y, r - 2, '#c57d50')
    b.o(a, y, r - 3, '#723442')
    b.o(a, y, r - 5, '#24192e')
    for (let j = 0; j < 8; j++) {
      const v = (j * tau) / 8 - dist / r
      b.l(a, y, a + (r - 4) * co(v), y + (r - 4) * si(v), '#d05d42', 2)
    }
    b.o(a, y, 4, ink)
    b.o(a, y, 2, gold)
  }
  const dx = co(-dist / 17) * 8,
    dy = si(-dist / 17) * 8
  b(86 + dx, 96 + dy, 111, 5, ink)
  b(86 + dx, 96 + dy, 111, 2, '#ffb880')
  for (let a = 88; a <= 196; a += 36) b.o(a + dx, 97 + dy, 2, '#f6d8a4')
  b.l(34, 96, 88 + dx, 97 + dy, ink, 5)
  b.l(34, 96, 88 + dx, 97 + dy, '#ab7f79', 3)
}
function dust(c, b, x, y, t, n, s, fast) {
  for (let j = 0; j < 16; j++) {
    const p = (t * (fast ? 0.46 : 0.29) + j / 16) % 1,
      r = (1 + p * 11) * s
    const u = x + (p * n + si(p * 7) * 3) * s,
      v = y - ((fast ? 54 : 39) * p + si(p * 14) * 3) * s
    c.globalAlpha = (1 - p) * 0.76
    b.o(u, v, r, fast ? '#edb295' : '#cc9ca8', 0.83)
    b.o(u - r * 0.2, v - r * 0.52, r * 0.68, '#ffdec1', 0.57)
  }
  c.globalAlpha = 1
}
export function voyage(c, S, t, dt, offset, pan, reduced) {
  const {
    far,
    peaks,
    town,
    clouds,
    ground,
    foliage,
    stars,
    w,
    h,
    m,
    kind: k,
    sea,
    rail,
    scale: s,
    sunX,
    craft,
    glass,
  } = S
  const ocean = k === 1,
    track = ocean ? 8 : 68
  const b = brush(c),
    pet = dt < 1.3,
    dr = reduced ? 0 : pan + si(t * 0.31) * 0.28
  const cx = w * (m ? (ocean ? 0.6 : 0.66) : ocean ? 0.79 : 0.82) + s * (si(t * 0.43) * 5 + dr * 5) + offset * 20
  const cy = ocean ? S.y + si(t * 1.65) * 1.6 * s : rail
  const z = s * (m ? 1 : ocean ? 0.985 : 0.93)
  const X = cx - z * (ocean ? 133 : 175),
    Y = cy - z * (ocean ? 124 : 114)
  c.drawImage(far, 0, 0)
  for (let n = 0; n < stars.length; n++) {
    const [u, v] = stars[n]
    c.globalAlpha = 0.5 + 0.47 * si(t * 2.2 + n * 2)
    b(u - 1, v, 3, 1, butter)
    b(u, v - 1, 1, 3, butter)
  }
  c.globalAlpha = 1
  const flight = (t % 6) / 1.5
  if (flight < 1)
    for (let j = 0; j < 38; j++) {
      c.globalAlpha = (1 - j / 38) * si(flight * 3.14)
      b(w * (0.98 - flight * 0.5) + j, h * (0.085 + flight * 0.29) - j * 0.4, 2, 1, butter)
    }
  c.globalAlpha = 1
  c.drawImage(clouds, -82 + 8 * dr + si(t * 0.09) * 28 + offset * 13, 0)
  const middle = -90 + dr * 5 + si(t * 0.15) * 38 + offset * 32
  c.drawImage(peaks, middle, 0)
  const edge = -120 + dr * 11 + si(t * 0.22) * 44 + offset * 56
  c.drawImage(town, edge, 0)
  if (!ocean) for (let a = -1; a < 1; a++) c.drawImage(S.treeline, a * (w + 80) + ((t * 24) % (w + 80)), 0)
  if (ocean) {
    const beamX = w * (m ? 0.23 : 0.927) + edge + 120,
      beamY = sea - 71
    const ray = c.createLinearGradient(beamX, 0, beamX - 145, 0)
    ray.addColorStop(0, '#fff9a779')
    ray.addColorStop(1, '#fff2b900')
    const spread = si(t * 0.74) * 32
    b.p(
      [beamX, beamY - 2, beamX - 145, beamY - 17 + spread, beamX - 145, beamY + 15 + spread, beamX, beamY + 3],
      ray
    )
    for (let a = 0; a < 95; a++) {
      const u = a / 95,
        yy = sea + u * h * 0.32
      const len = si(a * 2.4 + t * 2.2) * 10 + 12
      c.globalAlpha = (1 - u) * 0.65
      b(sunX + co(a * 0.72 + t) * u * 58 + si(a * 2) * 21, yy, len, 1, a % 3 ? '#ffac66' : '#fff4b6')
      b(beamX + si(a + t) * 6 - 4, yy, len * 0.49, 1, gold)
    }
    c.globalAlpha = 1
    for (let j = 0; j < 160; j++) {
      const yy = sea + ((j * 17.31) % (h - sea)),
        speed = ((yy - sea) / h) * 4
      b(
        ((j * 91 + t * (8 + speed * 10)) % (w + 40)) - 26,
        yy + si(t + j) * 1.6,
        5 + 8 * speed,
        1,
        j % 3 ? '#ffa88757' : '#21153c83'
      )
    }
    const q = glass.getContext('2d'),
      g = brush(q)
    q.clearRect(0, 0, 240, 143)
    q.drawImage(craft, 0, 0)
    for (let j = 0; j < 28; j++) {
      const a = si(j * 0.23 + t * 4) * (j * 0.12)
      g(67 + j, 6 + a + j * 0.053, 1, 11 - j * 0.17, j % 8 < 4 ? '#fb5d47' : '#c63440')
      g(67 + j, 6 + a + j * 0.053, 1, 1, '#ffd574')
    }
    skipper(q, 133, 85, t, dt, 1)
    c.save()
    c.translate(cx, cy)
    c.scale(z, z)
    c.rotate(si(t * 1.22) * 0.018)
    dust(c, b, 52, -82, t, 46, 1, false)
    c.drawImage(glass, -133, -124)
    c.restore()
    for (let j = 0; j < Math.min(56, Math.floor((h - cy) / z)); j += 2) {
      c.globalAlpha = (1 - j / 56) * 0.48
      c.drawImage(
        glass,
        2,
        122 - j * 1.4,
        234,
        2,
        X + (3 + si(j + t * 3) * (j * 0.15 + 1)) * z,
        cy + (j + 1) * z,
        234 * z,
        z
      )
    }
    c.globalAlpha = 1
    for (let l = 0; l < 50; l++) {
      let q = (l / 50 + t * 0.41) % 1,
        xx = X + z * (39 + q * 258),
        yy = cy + z * (1 + q * 6 + si(l * 7) * 3 + si(t * 4 + l * 9) * 1.6)
      c.globalAlpha = 0.92 - q * 0.77
      b(xx, yy, (3 + (l % 13)) * z, 1.35 * z, l % 2 ? butter : '#eab5ba')
      if (l % 5 === 0) b(X + (26 - q * 9) * z, cy - z * (3 + q * 3), 2, 1, butter)
    }
    c.globalAlpha = 1
  } else {
    for (let l = -1; l < w / 414 + 1; l++) c.drawImage(ground, l * 414 + ((t * track) % 414), rail)
    c.save()
    c.translate(X, Y)
    c.scale(z, z)
    const light = c.createLinearGradient(14, 0, -117, 0)
    light.addColorStop(0, '#ffdf87cb')
    light.addColorStop(1, '#ffdb9700')
    c.fillStyle = light
    c.beginPath()
    c.moveTo(15, 45)
    c.lineTo(15, 54)
    c.lineTo(-117, 89)
    c.lineTo(-117, 36)
    c.fill()
    dust(c, b, 30, 10, t, 160, 1, true)
    c.drawImage(craft, 0, 0)
    trainWheels(c, (t * track) / z)
    skipper(c, 175, 65, t, dt, 2)
    for (let j = 0; j < 13; j++) {
      const a = (t * 0.68 + j / 13) % 1
      c.globalAlpha = (1 - a) * 0.6
      b.o(44 + a * 83, 108 - 9 * a + si(j) * 2, a * 7 + 1, '#fff0cd', 0.62)
    }
    c.restore()
  }
  const farFront = (t * track * 1.45 + dr * 17 + offset * 75) % (w + 120)
  for (let j = -1; j <= 1; j++) {
    const x = j * (w + 120) + farFront
    c.drawImage(foliage, x, h - 185)
    if (!ocean) {
      const y = rail + 27
      for (let a = 0; a < 4; a++) {
        const xx = x + (a * (w + 120)) / 4
        b(xx, y, 4, 59, ink)
        b(xx, y, 4, 2, rust)
        b(xx, y + 7, (w + 120) / 4 + 1, 3, ink)
      }
    } else {
      const y = h - (m ? 66 : 45)
      for (let z = 0; z < 5; z++) {
        const xx = x + (z * (w + 120)) / 5,
          L = (w + 120) / 5
        b(xx, y, 8, 72, ink)
        b(xx, y, 8, 2, '#9a5c5b')
        for (let p = 0; p < L; p += 2) b(xx + p, y + 6 + si((p / L) * Math.PI) * 12, 3, 2, ink)
        if (z === 1 || z === 4) lamp(b, xx + 3, y - 7)
      }
    }
  }
  c.drawImage(S.close, ((t * (ocean ? 36 : 158)) % (w * 1.75 + 176)) - 176, h - (ocean ? 184 : 145))
  for (let a = 0; a < 6; a++) {
    const f = (t * 0.035 + a * 0.16) % 1,
      px = w * 0.48 + f * w * 0.66,
      py = h * 0.19 + 12 * si(t * 0.8 + a) + a * 4
    b.l(px - 4, py - si(t * 3 + a) * 3, px, py, coal)
    b.l(px, py, px + 4, py - si(t * 3 + a) * 3, coal)
  }
  if (pet)
    for (let j = 0; j < 9; j++) {
      const ang = (j * tau) / 9
      c.globalAlpha = 1 - dt / 1.3
      const px = cx + co(ang) * (14 + 20 * dt) * z,
        py = Y + (ocean ? 64 : 43) * z + si(ang) * (13 + 21 * dt) * z - 14 * dt
      b(px - 2, py, 5, 1, butter)
      b(px, py - 2, 1, 5, gold)
    }
  c.globalAlpha = 1
  return { x: cx, y: Y + (ocean ? 71 : 51) * z, z }
}
function fir(b, x, y, h, base, shade, rim, r, snow = false) {
  b(x - h * 0.017, y - h, h * 0.034, h, base)
  for (let j = 8; j >= 0; j--) {
    const v = y - h + h * (0.06 + 0.092 * j),
      a = h * (0.035 + 0.017 * j)
    for (const side of [-1, 1]) {
      const tip = x + side * a * (0.8 + r() * 0.49),
        end = v + h * (0.08 + r() * 0.05)
      b.p([x, v - h * 0.12, tip, end, tip - side * 4, end - 1, x, v + h * 0.04], base)
      for (let q = 0; q < 7; q++) {
        const u = q / 7,
          px = x + (tip - x) * u,
          py = v - h * 0.087 + (end - v + h * 0.093) * u,
          sz = h * (0.049 + r() * 0.04)
        b.p(
          [px, py, px + side * sz * 0.7, py + sz * 1.6, px, py + sz, px - side * sz * 0.24, py + sz * 1.4],
          q % 3 ? base : shade
        )
        if ((side === -1 && r() > 0.28) || snow) {
          const color = snow && side === 1 ? shade : rim
          b.p(
            [
              px,
              py - sz * 0.25,
              px + side * sz * 0.56,
              py + sz,
              px,
              py + sz * 0.65,
              px - side * sz * 0.23,
              py + sz * 0.36,
            ],
            color
          )
          if (snow) b.o(px, py, sz * 0.42, color, 0.7)
        }
      }
    }
  }
}
function windowLights(b, x, y, d, h, r, l, lamps) {
  const wall = ['#975078', '#55396e', '#34295b', '#201d46'][l]
  b(x, y, d, h, wall)
  b(x, y, d * 0.21, h, ['#b16183', '#724576', '#483364', '#302853'][l])
  b(x, y, d, 1, ['#ffb391', '#e38685', '#af6386', '#965a7f'][l])
  if (r() > 0.45) {
    b(x + 2, y - 4, d * 0.4, 4, wall)
    b(x + 4, y - 9, 1, 9, wall)
  }
  const step = l + 3,
    pane = l > 1 ? 2 : 1,
    mode = r()
  for (let j = 3; j < h - 2; j += step + 1) {
    if (mode > 0.8) b(x + 1, y + j - 1, d - 2, pane + 2, '#19193646')
    for (let q = 2; q < d - 2; q += step) {
      const n = r()
      if (n > 0.38)
        b(
          x + q,
          y + j,
          pane,
          pane + 1,
          n > 0.86 ? (mode < 0.45 ? '#ffc183' : '#ffe0ad') : n > 0.67 ? '#be8bac' : '#857cb481'
        )
      if (n > 0.977) lamps.push([x + q, y + j, pane])
    }
  }
}
function spire(b, x, y, s) {
  const steel = '#5e325e',
    hot = '#fa6e60'
  for (let j = 0; j < 132; j++) {
    const width = 2 + Math.floor((j / 132) ** 3 * 22)
    for (let u of [-1, 1]) {
      b(x + u * width * s, y + j * s, 2 * s, 1.3 * s, steel)
      b(x + (u * width - 1) * s, y + j * s, s, s, hot)
    }
    if (j % 9 === 0) {
      b(x - width * s, y + j * s, width * s * 2, 1, hot)
      b.l(x - width * s, y + j * s, x + width * s, y + (j + 9) * s, j % 18 ? hot : '#ffc379')
      b.l(x + width * s, y + j * s, x - width * s, y + (j + 9) * s, hot)
    }
  }
  b(x, y - 35 * s, s, 42 * s, '#ff9881')
  for (let j = 0; j < 6; j++) b(x - s, y - 29 * s + j * 5 * s, 3 * s, 3 * s, j % 2 ? butter : coral)
  for (const [j, d] of [
    [12, 5],
    [50, 9],
    [88, 14],
  ]) {
    b(x - d * s, y + j * s, d * 2 * s, 8 * s, steel)
    b(x - (d + 1) * s, y + j * s, (d * 2 + 2) * s, 2 * s, '#ff9b6a')
    for (let n = 1; n < d * 2; n += 3) b(x + (n - d) * s, y + (j + 3) * s, 2 * s, 3 * s, butter)
  }
  b.glow(x, y + 45 * s, 52 * s, '#ff664e', 0.32)
}
function ridge(b, x, y, d, h, j, r) {
  const dark = ['#91679c', '#645690', '#47447c'][j],
    cool = ['#d899b7', '#ac92c4', '#7974ae'][j],
    lit = ['#ffdebc', '#ffc6bb', '#efb6cb'][j]
  const a = []
  let drift = 0
  for (let n = -d; n <= d; n++) {
    drift = drift * 0.93 + r() * 3 - 1.5
    const v = y + (abs(n) / d) * h * 0.88 + drift + si(n * 0.061 + j) * 9 * si(n * 0.143) + si(n * 0.231) * 1.6
    a.push([x + n, v])
    b(x + n, v, 1, y + h + 30 - v, dark)
  }

  for (let n = 0; n < a.length; n += 4) {
    const [u, v] = a[n],
      depth = h * (0.05 + 0.34 * r()) * (1 - abs(u - x) / d),
      L = u < x
    const end = u + (L ? -1 : 1) * depth * (0.35 + r() * 0.78)
    b.p([u - 3, v + 3, u + 2, v - 1, end, v + depth, u, v + depth * 0.24], L ? cool : dark)
    b.p([u - 2, v, u + 1, v, end + (L ? 0 : -4), v + depth * 0.7, u - 4, v + 6], L ? lit : cool)
  }
  for (let n = 0; n < 34; n++) {
    const q = r() * 0.91,
      u = x - d * q,
      v = y + q * h * 0.89 + 9 + r() * h * 0.22
    const len = r() * (1 - q) * h * 0.56
    b.p([u, v, u + 2, v + 3, u - len * 0.73, v + len, u - len * 0.46, v + len * 0.41], r() > 0.46 ? cool : dark)
  }
}
function house(b, x, y, z, r) {
  const timber = '#5c3042',
    edge = '#351d35'
  b(x - 38 * z, y - 35 * z, 79 * z, 35 * z, edge)
  planks(b, x - 35 * z, y - 33 * z, 72 * z, 31 * z, timber)
  b(x + 16 * z, y - 68 * z, 10 * z, 38 * z, edge)
  b(x + 14 * z, y - 70 * z, 14 * z, 5 * z, '#8e5041')
  b.p([x - 41 * z, y - 32 * z, x - 13 * z, y - 61 * z, x + 19 * z, y - 61 * z, x + 46 * z, y - 32 * z], edge)
  for (let j = 0; j < 7; j++)
    b(
      x + (-14 - j * 4) * z,
      y + (-60 + 4 * j) * z,
      (34 + j * 8) * z,
      3 * z,
      ['#9f4140', '#843238', '#71303a'][j % 3]
    )
  b.l(x - 13 * z, y - 62 * z, x + 18 * z, y - 62 * z, '#ffb970', 2)
  b.p([x - 43 * z, y - 30 * z, x - 15 * z, y - 62 * z, x + 12 * z, y - 30 * z], edge)
  b.p([x - 37 * z, y - 30 * z, x - 15 * z, y - 56 * z, x + 7 * z, y - 30 * z], timber)
  b.l(x - 43 * z, y - 30 * z, x - 15 * z, y - 62 * z, gold, 2)
  b.l(x - 15 * z, y - 62 * z, x + 12 * z, y - 30 * z, coral, 2)
  for (let j of [-28, -11, 14]) {
    trim(b, x + j * z, y - 23 * z, 11 * z, 16 * z, '#cd7151')
    b(x + (j + 5) * z, y - 21 * z, z, 13 * z, rust)
    b(x + j * z, y - 16 * z, 10 * z, z, rust)
  }
  b.o(x - 15 * z, y - 40 * z, 6 * z, edge)
  b.o(x - 15 * z, y - 40 * z, 4 * z, butter)
  b(x - 15 * z, y - 44 * z, 1, 9 * z, rust)
  b(x - 19 * z, y - 40 * z, 9 * z, 1, rust)
  b.glow(x - 14 * z, y - 22 * z, 39 * z, '#ffa22c', 0.38)
  b(x - 45 * z, y, 93 * z, 3 * z, ink)
}
export function landscape(w, h, m, k) {
  const ending = k === 5,
    city = k === 0 || ending,
    snow = k === 4,
    s = m ? Math.min(w / 355, h / 658) : Math.min(w / 755, h / 450),
    r = rng(1231 + (city ? 0 : k * 24))
  const x = Math.round(w * (m ? 0.74 : 0.788)),
    y = Math.round(h * (m ? 0.604 : 0.302)),
    R = Math.floor(Math.min(h * (m ? 0.081 : 0.138), w * (m ? 0.155 : 0.09)))
  const base = Math.round(h * (m ? 0.865 : 0.837)),
    lake = base - 72 * s
  const catX = Math.round(w * (m ? 0.592 : 0.775)),
    tx = w * (m ? 0.25 : 0.92),
    ty = base - (m ? 142 : 179) * s
  const hutX = w * (m ? 0.265 : 0.615),
    hutY = lake + 1
  const stars = [],
    lights = [],
    bulbs = []
  const far = sheet(w, h, (c, b) => {
    const ramp = ending
      ? ['#26184c', '#85446b', '#ff9271', '#ffda9f']
      : city
      ? ['#100e32', '#362267', '#995080', '#ff9469']
      : snow
      ? ['#090e34', '#303778', '#985c9d', '#ffc595']
      : ['#090e29', '#142a50', '#307379', '#99c180']
    const g = c.createLinearGradient(0, 0, 0, base - 42 * s)
    ramp.forEach((v, j) => g.addColorStop([0, 0.44, 0.78, 1][j], v))
    b(0, 0, w, h, g)
    for (let j = 0; j < (w * h) / 430; j++) {
      const u = r() * w,
        v = r() * base * 0.82
      if ((u - x) ** 2 + (v - y) ** 2 < R * R * 1.1) continue
      b(u, v, 1, 1, r() > 0.68 ? '#ffe5bec9' : '#ffdddd55')
      if (j % 19 === 0) stars.push([u, v])
    }
  })
  const disc = sheet(w, h, (c, b) => {
    b.glow(x, y, R * 2.8, city ? '#ff996c' : snow ? '#ffa1b3' : '#f7d780', 0.57)
    b.glow(x, y, R * 1.56, '#ffd682', 0.35)
    for (let j = -R; j < R; j++) {
      const n = Math.round(Math.sqrt(R * R - j * j))
      b(
        x - n,
        y + j,
        n * 2,
        1,
        j > R * 0.65 ? '#ffbb78' : j > R * 0.28 ? '#ffd38b' : j > R * -0.18 ? '#ffe5a0' : '#fff2bf'
      )
    }
    for (let j = 0; j < 36; j++) {
      const u = (r() - 0.5) * R * 1.72,
        v = (r() - 0.5) * R * 1.7
      if (u * u + v * v < R * R * 0.8) b.o(x + u, y + v, r() * R * 0.079, '#ee935a1e')
    }
  })
  const cloud = sheet(w + 200, h, (c, b) => {
    for (let j = 0; j < 24; j++) {
      const u = r() * (w + 200),
        v = y + R * (-0.66 + r() * 2.9),
        d = r() * 69 + 27
      for (let n = 0; n < 8; n++) {
        const a = u + (d * n) / 8,
          q = 3 + si(n * 0.4) * d * (0.05 + r() * 0.15)
        b.o(a, v - q * 0.35, q, city ? '#ec87aa38' : '#b38acf2d', 0.54)
      }
      b(u - 5, v, d, 1, '#ffe9bc77')
      b(u + 8, v + 3, d * 0.67, 1, '#ffc3a95e')
    }
  })
  const distant = sheet(w + 160, h, (c, b) => {
    if (city) {
      for (let l = 0; l < 2; l++) {
        for (let u = 0; u < w + 160; ) {
          const d = Math.floor(6 + r() * 17),
            H = Math.round(s * (72 + r() * 61 + si(u * 0.07) * 12 - l * 16))
          windowLights(b, u, base - H, d, H, r, l, lights)
          u += d + r() * 4
        }
      }
      spire(b, tx + 80, ty, s)
    } else if (snow) {
      for (let j = 0; j < 3; j++) {
        const d = Math.ceil((m ? 121 : 159) * s)
        for (let a = -Math.ceil((x + 100) / d) - 1; a < (w - x + 100) / d + 2; a++) {
          const u = 80 + x + d * (a * 1.04 + (j % 2 ? 0.51 : -0.11) + r() * 0.33 - 0.15),
            H = s * ((m ? 143 : 187) - j * (m ? 27 : 34) + r() * 48 - abs(a) * 3)
          ridge(b, u, base - H, d, H, j, r)
        }
      }
    } else {
      for (let j = 0; j < 3; j++) {
        const tone = ['#27616b', '#1b4158', '#142f48'][j]
        for (let n = 0; n < w + 160; n += 2) {
          const f = (n - 80 - x) / w,
            yy =
              lake - s * ((m ? 34 : 72) - j * 19 + abs(f) * 78 + 13 * si(n * 0.034 + j * 17) + 10 * co(n * 0.066))
          b(n, yy, 2, lake - yy + 2, tone)
          if (r() > 0.38) pine(b, n, yy + 4, (6 + r() * 15) * s, tone)
        }
      }
    }
  })
  const middle = sheet(w + 160, h, (c, b) => {
    if (city) {
      for (let l = 2; l < 4; l++) {
        for (let u = 0; u < w + 160; ) {
          const d = Math.floor(18 + r() * 32),
            H = Math.round(s * (34 + r() * 58 + si(u * 0.063) * 18 - (l - 2) * 15))
          windowLights(b, u, base - H, d, H, r, l, lights)
          if (r() > 0.47) {
            b(u + 4, base - H - 6, 8, 6, '#342857')
            b(u + 6, base - H - 13, 1, 8, '#342857')
          }
          u += d - 1
        }
      }
    } else if (snow) {
      for (let j = 0; j < 66; j++) {
        const u = r() * (w + 160),
          ht = s * (r() * 39 + 18 + abs(u - 80 - catX) * 0.07)
        fir(b, u, base + 6, ht, '#222453', '#403869', '#9583bc', r, true)
      }
    } else {
      for (let n = 0; n < 58; n++) {
        const u = r() * (w + 160),
          v = abs(u - 80 - x) / w
        if (v > 0.1) fir(b, u, lake + 4, s * (26 + v * 105 + r() * 55), '#101f3a', '#173647', '#286158', r)
      }
      house(b, hutX + 80, hutY, (m ? 0.82 : 1) * s, r)
      const water = c.createLinearGradient(0, lake, 0, base)
      water.addColorStop(0, '#387578')
      water.addColorStop(0.4, '#184959')
      water.addColorStop(1, '#112239')
      b(0, lake, w + 160, h - lake, water)
      for (let a = 0; a < 760; a++)
        b(r() * (w + 160), lake + r() * 74 * s, r() * 15 + 1, 1, r() > 0.59 ? '#9cebb931' : '#0c1c4254')
    }
  })
  const front = sheet(w + 160, h, (c, b) => {
    const u = catX + 80
    if (city) {
      const pole = w * (m ? 0.952 : 0.97) + 80
      const top = base - (m ? 230 : 305) * s
      b(pole, top, 5, h - top, ink)
      b(pole, top, 1, h - top, '#754474')
      for (let j = 0; j < 3; j++) {
        b(pole - 13, top + 8 + j * 11, 31, 3, ink)
        for (let a = -10; a < 18; a += 12) b(pole + a, top + 5 + j * 11, 3, 4, ink)
      }
      const len = w * (m ? 0.95 : 0.54)
      for (let q = 0; q < len; q++) {
        const p = q / len,
          v = top + 12 + si(p * 3.14) * 33 * s - p * 142 * s
        b(pole - q, v, 2, 1.7, ink)
        b(pole - q, v + 11 + si(p * 3.14) * 9, 2, 1, '#251942')
        if (q % 31 === 18) {
          b(pole - q, v, 1, 5, ink)
          b(pole - q - 1, v + 5, 3, 2, ink)
          bulbs.push([pole - q, v + 8])
        }
      }
      for (let j = 0; j < 2; j++) for (let a = 0; a < w + 160; a += 3) b(a, base - 44 * s + j * 17 * s, 3, 2, ink)
      for (let a = 10; a < w + 160; a += 65) {
        b(a, base - 45 * s, 4, 55 * s, ink)
        b(a, base - 45 * s, 3, 1, '#fc976c')
      }
      b(0, base, w + 160, h - base, '#221b3a')
      for (let j = 0; j < 12; j++) {
        const v = base + j * 10
        for (let a = (j % 2) * 10 - 20; a < w + 160; a += 36) {
          b(a, v, 35, 9, '#372340')
          b(a, v, 34, 2, j === 0 ? '#f5946c' : '#70405b')
          b(a + 3, v + 2, 29, 1, '#a85e61')
        }
      }
    } else {
      for (const [f, ht] of [
        [0.018, 204],
        [0.12, 154],
        [0.985, 228],
        [1.045, 304],
        [0.936, 120],
        [0.072, 226],
      ]) {
        fir(
          b,
          80 + w * f,
          base + 10,
          ht * s,
          snow ? '#191e43' : '#0c172c',
          snow ? '#4e4a84' : '#133043',
          snow ? '#b0a7da' : '#396859',
          r,
          snow
        )
      }
      if (snow) {
        b(0, base, w + 160, h - base, '#262149')
        for (let a = 0; a < w + 160; a++) {
          const v = base + si(a * 0.034) * 3 + si(a * 0.085) * 2
          b(a, v, 1, 11 + r() * 6, '#8e81ba')
          b(a, v - 2, 1, 7, '#f1dbed')
          b(a, v + 4, 1, 3, '#b7acd9')
        }
        b.o(u, base + 1, 90 * s, '#decce5', 0.061)
        for (let j = 0; j < 21; j++) b.o(u - 48 * s - j * 9 * s, base + 4 + si(j * 3.8) * 2, 3, '#9288bb', 0.46)
      } else {
        b(0, base, w + 160, h - base, '#141529')
        for (let a = -12; a < w + 160; a += 23) {
          b(a, base, 22, 10, '#6f3940')
          b(a, base, 22, 1, '#e89057')
          b(a + 2, base + 2, 13, 1, '#994741')
          b(a, base + 8, 22, 1, '#311c34')
        }
        for (let a = 6; a < w + 160; a += 56) {
          b(a, base + 11, 48, 3, '#512c39')
          b(a, base + 11, 6, 38, '#34213b')
        }
      }
    }
  })
  const near = sheet(w + 200, h, (c, b) => {
    for (let n = 0; n < 98; n++) {
      const a = r() * (w + 200),
        d = abs(a - 100 - catX) / w,
        v = base + 30 * s
      if (d < 0.18) continue
      const z = r() * 19 + (a < 136 || a > w + 60 ? 31 : 1)
      for (let j = 0; j < 9; j++) {
        const dx = (r() - 0.5) * 36,
          dy = r() * z * 1.3
        b.p(
          [a, v + 7, a + dx, v - dy, a + dx * 0.36 - 3, v - dy * 0.42, a - 2, v + 5],
          snow ? '#282047' : city ? '#1a1531' : '#081424'
        )
        if (j === 1 && r() > 0.61)
          b.o(a + dx, v - dy, 1 + r() * 2, snow ? '#e3ccf2' : city ? '#f88f80' : '#f5ac66')
      }
    }
  })
  return {
    w,
    h,
    m,
    kind: k,
    scale: s,
    base,
    lake,
    catX,
    tx,
    ty,
    hutX,
    hutY,
    far,
    disc,
    cloud,
    distant,
    middle,
    front,
    near,
    bulbs,
    stars,
    lights,
    x,
    y,
    ending,
  }
}
function treasure(c, t, { v, dt }) {
  const b = brush(c)
  c.save()
  c.translate(-43, -1)
  b.o(0, 0, 20, '#332647a1', 0.14)
  b.glow(0, -9, 30, '#ffae2c', 0.42 + si(t * 3) * 0.12)
  b(-16, -13, 33, 14, ink)
  b(-14, -11, 29, 10, '#713546')
  b(-14, -11, 29, 3, '#aa4f2d')
  b(-13, -7, 27, 2, '#944036')
  b(-16, -13, 33, 2, '#fec35e')
  b(-15, -3, 31, 2, '#cd663d')
  for (const x of [-13, 10]) {
    b(x, -12, 4, 11, '#d37940')
    b(x, -12, 2, 10, gold)
    b(x + 1, -8, 1, 2, '#60324b')
  }
  b(-4, -14, 9, 7, ink)
  b(-3, -13, 7, 5, '#ffd077')
  b(-1, -12, 3, 2, ink)
  b(0, -10, 1, 1, ink)
  c.save()
  c.translate(0, -v * 9)
  b(-16, -21, 33, 8, ink)
  b(-13, -24, 27, 4, ink)
  b(-14, -20, 29, 6, '#b45433')
  b(-12, -22, 25, 3, coral)
  b(-11, -22, 23, 1, '#ffa668')
  b(-15, -16, 31, 2, gold)
  for (const x of [-13, 10]) {
    b(x, -21, 4, 7, '#ffb546')
    b(x + 1, -22, 2, 7, butter)
  }
  c.restore()
  if (v > 0) {
    b(-13, -13 - 9 * v, 27, 9 * v, butter)
    b.glow(0, -16, 25, '#ffab35', 0.76)
    if (dt < 1.45) {
      c.globalAlpha = Math.max(0, si(Math.PI * Math.min(1, dt / 1.45))) * 0.69
      const ray = c.createLinearGradient(0, -14, 0, -108 * v - 14)
      ray.addColorStop(0, '#fffac4')
      ray.addColorStop(0.35, '#ffcd6f86')
      ray.addColorStop(1, '#ffa93900')
      for (let j = 0; j < 3; j++) {
        const a = -8 + j * 8,
          tilt = si(dt * 2 + j) * 4
        b.p([a - 5, -13, a * 3 - 11 + tilt, -108 * v - 14, a * 3 + 13 + tilt, -108 * v - 14, a + 5, -13], ray)
      }
      c.globalAlpha = 1
    }
  }
  if (!v) {
    const y = -34 + si(t * 3) * 2
    b.glow(0, y, 12, '#ffb644', 0.52)
    b.p([-5, y, 0, y - 6, 5, y, 0, y + 6], butter)
    b.p([-2, y, 0, y - 3, 2, y, 0, y + 3], coral)
  }
  c.restore()
}
function traveller(c, t, dt, k, look, step, part, phase) {
  const b = brush(c),
    [hat, accent, light, pin, glasses] = look || [null, '#ee5847', '#ffab66']
  const move = dt >= 0 && dt < 0.8 ? si((dt / 0.8) * Math.PI) ** 2 : 0
  const fy = -Math.round(move * 4 + si(t * 2.3) * 0.7)
  b.o(3, 0, 24, '#151025ac', 0.12)
  for (let j = 0; j < 30; j++) {
    const a = j / 29,
      x = 9 + j * 0.78 + si(a * 4 + t * 2) * a * 3,
      y = -3 - a * a * (12 + 6 * si(t * 2.2 + a * 3)) - move * a * 5
    b.o(x, y, 3.5, ink)
    b.o(x, y, 2.5, j < 24 ? '#252039' : butter)
    if (j < 24) b(x, y - 3, 1, 1, '#824964')
  }
  b(-12, -19, 25, 18, '#100d22')
  b(-11, -18, 23, 15, '#2c2242')
  b(-7, -17, 14, 14, '#f1ba8e')
  b(-5, -14, 10, 10, butter)
  for (let a = 0; a < 26; a++) {
    const p = a / 26,
      u = 10 + a,
      v = -16 + fy + si(p * 6 - t * 4) * 3 * p - p * 6
    b(u, v, 1, 6, '#762440')
    b(u, v, 1, 4, accent)
    b(u, v, 1, 1, light)
    if (a === 18 || a === 20) b(u, v, 1, 4, light)
  }
  c.save()
  c.translate(0, fy)
  b(-13, -20, 27, 6, ink)
  b(-12, -20, 25, 5, accent)
  b(-11, -16, 21, 1, light)
  b(9, -17, 5, 5, accent)
  b.o(-2, -14, 2, gold)
  b(-2, -15, 1, 2, butter)
  b.p([-16, -24, -15, -43, -12, -43, -5, -36, 6, -36, 14, -43, 16, -43, 16, -23], ink)
  b.p([-14, -27, -14, -41, -6, -34, 6, -34, 14, -41, 14, -27], '#644060')
  b.p([-12, -38, -6, -31, -12, -30], '#fc9d83')
  b.p([13, -38, 6, -31, 13, -30], '#eb8075')
  b(-15, -41, 1, 12, gold)
  b(-13, -42, 2, 2, butter)
  b(14, -42, 2, 9, '#b56a78')
  b(-16, -30, 33, 7, ink)
  b(-14, -33, 29, 12, ink)
  b(-11, -35, 23, 16, ink)
  b(-15, -29, 31, 6, '#26213a')
  b(-13, -32, 27, 10, '#26213a')
  b(-10, -34, 21, 14, '#26213a')
  b(-14, -30, 1, 7, '#c07876')
  b(-10, -34, 15, 1, '#925879')
  b(-14, -32, 4, 1, '#d38a78')
  b(-9, -23, 19, 3, '#e8b88b')
  b(-5, -24, 11, 4, butter)
  b(-3, -25, 6, 2, butter)
  b(-2, -25, 4, 2, '#e3755e')
  b(-1, -23, 2, 1, '#692f43')
  const blink = dt < 1.1 || t % 5.8 > 5.61,
    dir = k === 0 ? -1 : phase < 1.8 || phase > 7.8 ? -1 : phase < 3.8 ? 1 : Math.round(si(t * 0.81))
  for (const u of [-11, 5]) {
    if (blink) {
      b(u, -27, 7, 1, butter)
      b(u + 1, -28, 5, 1, butter)
    } else {
      b(u, -30, 7, 6, '#e79641')
      b(u, -30, 7, 4, '#ffde72')
      b(u + 2 + dir, -30, 3, 5, ink)
      b(u + 1 + dir, -30, 2, 2, '#fffceb')
    }
    b(u, -23, 3, 1, '#ff967c')
    if (glasses) {
      for (let a of [-32, -24]) b(u - 1, a, 9, 1, gold)
      for (let a of [-2, 8]) b(u + a, -31, 1, 7, gold)
    }
  }
  if (glasses) b(-3, -29, 7, 1, gold)
  for (const n of [-1, 1]) {
    b(n * 16 - 2, -24, 6, 1, butter)
    b(n * 17 - 2, -21, 4, 1, '#f4cca2')
  }
  if (hat === 'knit') {
    b(-12, -39, 25, 5, ink)
    b(-8, -43, 17, 7, accent)
    b(-11, -40, 23, 5, accent)
    b(-14, -37, 29, 4, accent)
    b(-13, -37, 26, 1, light)
    b(-12, -34, 23, 1, '#542844')
    for (let a = -10; a < 13; a += 4) b(a, -36, 1, 2, light)
    b.o(1, -45, 4, butter)
    b(-5, -41, 5, 1, light)
  }
  if (hat) headwear(b, hat, accent, light, pin)
  c.restore()
  for (let u of [-10, 2]) {
    const lead = (step % 2 === 0) === (u === -10)
    const lift = lead ? Math.sin(part * Math.PI) * 3 : 0
    const wave = lift + (u === -10 ? move * 11 : 0),
      typing = k === 0 ? 2 + 2 * si(t * 11 + u * 0.3) : 0
    if (k === 0) u -= 6
    else u += (lead ? part : 1 - part) * 2.5 - 1.25
    b(u - 1, -7 - wave - typing, 11, 6 + typing, ink)
    b(u, -5 - wave - typing, 9, 5, butter)
    b(u + 1, -6 - wave - typing, 7, 2, '#fff4c8')
    b(u + 2, -2 - wave - typing, 1, 2, '#d98668')
    b(u + 6, -2 - wave - typing, 1, 2, '#d98668')
  }
  if (dt < 1.15)
    for (let j = 0; j < 6; j++) {
      const a = (j * tau) / 6,
        xx = co(a) * (17 + dt * 15),
        yy = -34 + si(a) * (19 + dt * 12) - dt * 11
      c.globalAlpha = 1 - dt / 1.15
      b(xx - 2, yy, 5, 1, gold)
      b(xx, yy - 2, 1, 5, butter)
    }
  c.globalAlpha = 1
}
export function island(c, S, t, dt, offset, pan, reduced, look, chest) {
  const {
    w,
    h,
    m,
    kind: k,
    scale: s,
    base,
    lake,
    catX,
    tx,
    ty,
    hutX,
    hutY,
    far,
    disc,
    cloud,
    distant,
    middle,
    front,
    near,
    bulbs,
    stars,
    lights,
    x,
    y,
    ending,
  } = S
  const b = brush(c),
    dr = reduced ? 0 : pan * 0.65 + si(t * 0.34) * 0.34,
    snow = k === 4,
    city = k === 0 || ending
  const farX = dr * 4 + offset * 9,
    midX = dr * 9 + offset * 22,
    dx = dr * 14 + offset * 34,
    X = catX + dx,
    z = s * (m ? 1.57 : 1.84)
  c.drawImage(far, 0, 0)
  if (snow) {
    for (let j = 0; j < 2; j++) {
      const band = c.createLinearGradient(0, 0, 0, 140 * s)
      band.addColorStop(0, '#69eeec00')
      band.addColorStop(0.8, j ? '#7b60c981' : '#54d7be66')
      band.addColorStop(1, '#95ffe900')
      for (let n = 0; n < w; n += 3) {
        const yy =
          y * 0.69 + s * (35 * si(t * 0.33 + n * 0.015 + j * 2) + 23 * co(n * 0.024 - t * 0.2 + j * 2) + j * 28)
        c.save()
        c.translate(n, yy - 100 * s)
        c.globalAlpha = 0.6 + 0.22 * si(n * 0.53 + t) + 0.18 * co(n * 0.15 + t * 0.5)
        b(0, 0, 3, 141 * s, band)
        c.restore()
      }
    }
  }
  for (const [a, v] of stars) {
    c.globalAlpha = 0.52 + 0.47 * si(t * 2.3 + a)
    b(a - 1, v, 3, 1, butter)
    b(a, v - 1, 1, 3, butter)
  }
  const f = ((t + 1.1) % 7) / 1.46
  if (f < 1)
    for (let j = 0; j < 45; j++) {
      c.globalAlpha = (1 - j / 45) * si(f * Math.PI)
      b(w * (0.92 - f * 0.41) + j, h * (0.057 + f * 0.26) - j * 0.43, 2, 1, butter)
    }
  c.globalAlpha = 1
  c.drawImage(disc, 0, 0)
  c.drawImage(cloud, -100 + dr * 3 + si(t * 0.11) * 43 + offset * 6, 0)
  c.drawImage(distant, farX - 80, 0)
  if (city) {
    b.glow(tx + farX, ty - 35 * s, 9, '#ff634c', 0.65 + 0.32 * si(t * 3))
    b.o(tx + farX, ty - 35 * s, 1.4, butter)
    for (let j = 0; j < 3; j++) {
      const xx = (w + 80) * ((t * 0.028 + j * 0.36) % 1) - 40,
        v = base - s * (36 + j * 9)
      b(xx, v, 33, 4, '#d2767b')
      b(xx + 1, v, 31, 1, butter)
    }
  } else if (!snow) {
    c.save()
    c.translate(hutX + midX + (m ? 17 : 21) * s, hutY - (m ? 56 : 69) * s)
    dust(c, b, 0, 0, t, 27, 0.87 * s, false)
    c.restore()
  }
  c.drawImage(middle, midX - 80, 0)
  if (city) {
    for (let j = 0; j < lights.length; j++) {
      const [u, v, d] = lights[j]
      if (d === 2 && si(j + t * 1.75) > 0.6) b(u + midX - 80, v, d, d + 1, '#ffd890')
    }
  } else if (!snow) {
    for (let j = 0; j < 102; j++) {
      const q = j / 102,
        v = lake + (q * 70 + 1) * s
      c.globalAlpha = (1 - q) * 0.87
      for (let u of [x, hutX + midX]) {
        const a = u + si(j * 32) * s * (14 + q * 16) + si(t * 1.55 + j) * 6
        b(a, v, 9 + 7 * si(t * 2 + j), 1, j % 4 ? (u === x ? '#bcf6ad' : '#ffac58') : butter)
      }
    }
    c.globalAlpha = 1
  }
  c.drawImage(front, dx - 80, 0)
  c.save()
  c.translate(X, base)
  c.scale(z, z)
  if (city) {
    for (const [u, v] of bulbs) {
      const a = (u - 80 - catX) / z,
        y = (v - base) / z
      b.glow(a, y, 10, '#ffab42', 0.58 + 0.18 * si(t * 2 + u))
      b.o(a, y, 1.44, gold, 1.32)
      b(a, y - 1, 1, 2, butter)
    }
    for (let n = 0; n < 12; n++) {
      const a = (t * 0.71 + n / 12) % 1
      c.globalAlpha = 0.81 * (1 - a)
      b(-53 + si(a * 6 + t * 2) * 2, -9 - a * 13, 1.4, 1, '#ffe5cf')
    }
    c.globalAlpha = 1
    b(-57, -8, 8, 8, '#de7e59')
    b(-56, -7, 5, 6, '#ffba6a')
    b(-57, -8, 8, 1, butter)
    b(-60, -7, 4, 1, gold)
    b(-60, -6, 1, 4, gold)
    b(-60, -3, 4, 1, gold)
    b.glow(-9, -19, 31, '#f7aad1', 0.38)
  } else if (snow) {
    b(43, -79, 3, 82, ink)
    b(43, -78, 1, 81, gold)
    b.o(44, -81, 2, butter)
    for (let n = 0; n < 29; n++) {
      const v = -76 + si(t * 3 - n * 0.26) * n * 0.095 + n * 0.09
      b(46 + n, v, 1, 17 - n * 0.39, n % 8 < 4 ? '#ec584f' : '#ff7652')
      b(46 + n, v, 1, 1, gold)
      if (n > 2 && n < 13) {
        const q = Math.abs(n - 8)
        b(46 + n, v + 2 + q, 1, 11 - 2 * q, butter)
      }
    }
    lamp(b, 44, -19, 1.4)
    if (chest) treasure(c, t, chest)
  } else {
    b(43, -46, 3, 46, '#562637')
    b(43, -46, 1, 46, '#c9754a')
    b(34, -45, 17, 2, '#7a3734')
    b(36, -44, 1, 8, ink)
    lamp(b, 36, -29, 1.35)
    b.glow(-34, -13, 38, '#ff912a', 0.55 + 0.09 * si(t * 14))
    for (let n = 0; n < 15; n++) {
      const a = (n / 15 + t * 0.57) % 1
      c.globalAlpha = 1 - a
      b(-34 + si(n * 41) * 6 + a * 8, -11 - 34 * a, 1.3, 1.3, gold)
    }
    c.globalAlpha = 1
    for (let j = 0; j < 3; j++)
      for (let n = 0; n < 16; n++) {
        const p = n / 16,
          len = 19 + si(t * 8 + j) * 3 - j * 4
        b.o(
          -34 + si(t * 7 - p * 6) * p * 3,
          -5 - len * p,
          (9 - j * 2) * (1 - p),
          ['#fb5427', '#ffa12e', '#ffed81'][j],
          0.76
        )
      }
    for (let n = 0; n < 6; n++) b.o(-45 + n * 4, -2 + si(n), 3, n % 2 ? '#533440' : '#9e4a3a', 0.66)
  }
  const phase = t % 12,
    walk = city || reduced ? 0 : Math.min(1, Math.max(0, phase < 6 ? phase - 2 : 9 - phase))
  const stride = walk * 4,
    step = Math.floor(stride),
    part = stride - step
  const advance = 2.5 * stride
  c.save()
  c.translate(advance, 0)
  traveller(c, t, dt, city ? 0 : k, snow ? look : null, step, part, phase)
  c.restore()
  if (city) {
    b(-44, -2, 51, 3, ink)
    b(-43, -2, 49, 1, '#efa387')
    for (let n = 0; n < 21; n++) {
      const a = -46 + n * 0.19
      b(a, -22 + n, 35, 1, ink)
      b(a + 1, -22 + n, 32, 1, n === 0 ? '#ffc785' : n < 3 ? '#936284' : '#4b426d')
      b(a + 2, -22 + n, 1, 1, '#e58e78')
    }
    b(-25, -13, 6, 5, butter)
    b(-25, -14, 1, 1, butter)
    b(-20, -14, 1, 1, butter)
    b(-24, -11, 1, 1, coal)
    b(-21, -11, 1, 1, coal)
    b.glow(-22, -11, 11, '#ffc869', 0.27)
    b(-39, -2, 30, 1, '#ffbe82')
  }
  c.restore()
  c.drawImage(near, -100 + dr * 23 + offset * 60, 0)
  if (snow) {
    for (let j = 0; j < (reduced ? 24 : 149); j++) {
      const speed = (j % 3) + 1,
        u = (w + j * 95.7 + si(t * 0.8 + j) * 5 + t * speed * 4) % w,
        v = (j * 147.56 + t * speed * 9) % h
      c.globalAlpha = 0.23 + speed * 0.17
      b(u, v, speed * 0.67, speed * 0.65, '#ffeffa')
    }
  } else if (!city) {
    for (let j = 0; j < (reduced ? 12 : 46); j++) {
      const a = w * (0.37 + ((j * 0.137) % 0.62)) + si(t * 0.73 + j * 16) * 17,
        v = base - (22 + ((j * 67) % 158)) * s + si(t * 0.94 + j * 11) * 9
      c.globalAlpha = 0.51 + 0.48 * si(j + t * 2.1)
      b.glow(a, v, 8 + (j % 5), '#f3ed63', 0.41)
      b.o(a, v, j % 4 ? 1 : 1.6, '#fff792')
    }
  }
  c.globalAlpha = 1
  return { x: X + advance * z, y: base - 23 * z, z: z * 1.05, chestX: X - 43 * z, chestY: base - 13 * z }
}
function headwear(b, hat, accent, light, pin) {
  if (hat === 'beret') {
    b.o(3, -39, 14, ink, 0.42)
    b.o(3, -39, 13, accent, 0.35)
    b(3, -45, 4, 3, light)
    b(-12, -36, 25, 3, ink)
    b(-11, -36, 23, 2, light)
    b(9, -42, 5, 1, light)
  } else if (hat === 'brim' || hat === 'witch') {
    if (hat === 'witch') {
      b.p([-11, -38, -2, -55, 9, -53, 3, -51, 11, -38], ink)
      b.p([-9, -38, -1, -54, 6, -53, 1, -51, 9, -38], accent)
      b.l(-7, -41, -1, -52, light)
    } else {
      b(-10, -44, 21, 8, ink)
      b(-9, -43, 19, 6, light)
      b(-7, -42, 15, 1, butter)
    }
    b(-10, -39, 21, 4, accent)
    b(-20, -36, 41, 3, ink)
    b(-19, -36, 39, 2, hat === 'brim' ? light : accent)
  } else if (hat === 'cap') {
    b(-14, -43, 29, 6, ink)
    b(-11, -45, 23, 3, ink)
    b(-13, -42, 27, 5, light)
    b(-10, -44, 21, 4, light)
    b(-12, -39, 25, 5, accent)
    b(-16, -35, 27, 3, ink)
    b(-15, -35, 23, 1, gold)
  } else if (hat === 'crown') {
    b.glow(0, -42, 16, light, 0.5)
    b.p([-12, -34, -14, -46, -6, -40, 0, -49, 6, -40, 14, -46, 12, -34], gold)
    b.p([-10, -36, -11, -42, -5, -38, 0, -45, 5, -38, 11, -42, 10, -36], accent)
    b(-12, -36, 25, 2, light)
    for (const x of [-13, 0, 13]) b.o(x, x ? -46 : -49, 1.5, butter)
  } else if (hat === 'helm') {
    for (let row = 0; row < 10; row++) {
      const radius = Math.round(13 * Math.sqrt(1 - ((row - 9) / 10) ** 2))
      b(-radius, row - 46, 2 * radius + 1, 1, ink)
      if (row) b(1 - radius, row - 46, 2 * radius - 1, 1, accent)
    }
    b(-13, -36, 27, 1, accent)
    b(-3, -46, 7, 8, light)
    b(-2, -45, 5, 6, accent)
    b(-15, -36, 31, 3, ink)
    b(-14, -36, 29, 2, light)
  } else if (hat === 'band') {
    b(-15, -38, 31, 5, ink)
    b(-14, -38, 29, 4, accent)
    b(-14, -35, 29, 1, light)
    b.p([14, -35, 20, -43, 23, -42, 21, -39, 16, -35, 24, -33, 22, -30], accent)
  }
  if (pin === 'cross') {
    b(-2, -41, 5, 7, butter)
    b(-4, -39, 9, 3, butter)
    b(-1, -41, 3, 7, '#b82348')
    b(-3, -39, 7, 3, '#b82348')
  } else if (pin === 'leaf') {
    b.p([-1, -37, -6, -39, -6, -43, -2, -42, 0, -39, 3, -44, 7, -44, 6, -40, 1, -37], '#97ff8b')
    b(0, -39, 2, 5, '#218850')
  } else if (pin === 'wing') {
    for (let j = 0; j < 3; j++) b(6 + j, -36 - 2 * j, 5 + j, 2, j === 1 ? gold : butter)
  } else if (pin === 'gem') {
    b.p([-5, -38, 0, -43, 5, -38, 0, -33], ink)
    b.p([-4, -38, 0, -42, 4, -38, 0, -34], light)
    b(-1, -40, 2, 3, butter)
  } else {
    b(-1, -42, 3, 8, gold)
    b(-4, -39, 9, 2, gold)
    b(-1, -40, 3, 4, butter)
  }
}
