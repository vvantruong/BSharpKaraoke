/* Little characters that ride the progress bar.
   window.KaraokeMascots.draw(ctx, id, t, beat): feet at the origin, facing right, about 72px tall.
   Everything is a function of t, so preview and export match. The studio draws its thumbnails with this too. */
;(() => {
  const TAU = Math.PI * 2

  const oval = (g, x, y, rx, ry, color, turn = 0) => {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x, y, rx, ry, turn, 0, TAU)
    g.fill()
  }
  const shape = (g, color, trace) => {
    g.fillStyle = color
    g.beginPath()
    trace()
    g.closePath()
    g.fill()
  }
  const eyes = (g, t, x, y, gap, r) => {
    const shut = (t + 0.7) % 3.1 < 0.13
    for (const side of [-1, 1]) {
      oval(g, x + side * gap, y, r, shut ? r * 0.15 : r * 1.15, '#2a1d24')
      if (!shut) oval(g, x + side * gap + r * 0.3, y - r * 0.4, r * 0.35, r * 0.35, '#fff')
    }
  }
  const cheeks = (g, x, y, gap) => { for (const side of [-1, 1]) oval(g, x + side * gap, y, 4, 2.6, 'rgba(255,110,130,0.55)') }
  const smile = (g, x, y, r) => {
    g.strokeStyle = '#2a1d24'
    g.lineWidth = 1.8
    g.lineCap = 'round'
    g.beginPath()
    g.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI)
    g.stroke()
  }
  /* 0 on the ground, 1 at the top, landing on each beat. */
  const hop = (t, beat) => Math.abs(Math.sin((Math.PI * t) / beat))

  const flame = (g, w, h, sway, stops) => {
    const fill = g.createLinearGradient(0, 0, 0, -1)
    stops.forEach(([at, color]) => fill.addColorStop(at, color))
    g.save()
    g.scale(w, h)
    shape(g, fill, () => {
      g.moveTo(0, 0)
      g.bezierCurveTo(-1.05, -0.08, -0.72, -0.55, sway, -1)
      g.bezierCurveTo(0.4 - sway * 0.25, -0.5, 1.05, -0.12, 0, 0)
    })
    g.restore()
  }

  const heartPath = (g, r) => {
    g.moveTo(0, r)
    g.bezierCurveTo(-r * 1.9, -r * 0.1, -r * 1, -r * 1.5, 0, -r * 0.6)
    g.bezierCurveTo(r * 1, -r * 1.5, r * 1.9, -r * 0.1, 0, r)
  }

  const MASCOTS = {
    fire: (g, t) => {
      const flick = 0.86 + 0.14 * Math.sin(t * 8.6)
      const sway = Math.sin(t * 5.2) * 0.14
      g.translate(0, 3)
      flame(g, 20, 56 * flick, sway, [[0, 'rgba(120,12,0,0)'], [0.18, 'rgba(190,28,0,0.95)'], [0.55, 'rgba(255,110,16,0.95)'], [1, 'rgba(255,214,80,0.15)']])
      flame(g, 9, 48 * flick, sway, [[0, 'rgba(255,160,20,0)'], [0.35, 'rgba(255,220,90,0.98)'], [1, 'rgba(255,252,236,0.95)']])
    },

    cat: (g, t, beat) => {
      const nod = hop(t, beat * 2) * 3
      const swing = Math.sin((t * Math.PI) / beat)
      g.strokeStyle = '#e88b3c'
      g.lineWidth = 8
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(-18, -6)
      g.quadraticCurveTo(-44, -8, -38 + swing * 6, -40)
      g.stroke()
      oval(g, 0, -14, 21, 16, '#f29a48')
      g.translate(0, -36 - nod)
      g.rotate(swing * 0.06)
      for (const side of [-1, 1]) {
        shape(g, '#f29a48', () => { g.moveTo(side * 24, -4); g.lineTo(side * 21, -31); g.lineTo(side * 4, -17) })
        shape(g, '#ffc4b0', () => { g.moveTo(side * 19, -11); g.lineTo(side * 18.5, -24); g.lineTo(side * 9, -16) })
      }
      oval(g, 0, 0, 25, 20, '#f29a48')
      g.strokeStyle = '#cf7328'
      g.lineWidth = 3
      for (const x of [-7, 0, 7]) { g.beginPath(); g.moveTo(x, -18.5); g.lineTo(x * 0.85, -12); g.stroke() }
      oval(g, 0, 8, 12, 8, '#fff0df')
      eyes(g, t, 0, -1, 10.5, 3.6)
      cheeks(g, 0, 7, 17)
      shape(g, '#d9576b', () => { g.moveTo(-3, 4); g.lineTo(3, 4); g.lineTo(0, 7.4) })
      smile(g, -3, 7.5, 3)
      smile(g, 3, 7.5, 3)
      g.rotate(-swing * 0.06)
      g.translate(0, 36 + nod)
      for (const side of [-1, 1]) oval(g, side * 11, -3, 7, 5, '#fff0df')
    },

    bunny: (g, t, beat) => {
      const up = hop(t, beat)
      const flat = 1 - Math.min(1, up * 4)
      g.translate(0, -up * 15)
      g.scale(1 + flat * 0.1, 1 - flat * 0.12)
      oval(g, -17, -11, 7, 7, '#ffffff')
      oval(g, 0, -13, 17, 14, '#f6eef2')
      for (const side of [-1, 1]) {
        g.save()
        g.translate(side * 8, -42)
        g.rotate(side * (0.12 + 0.3 * (1 - up)))
        oval(g, 0, -13, 6, 18, '#f6eef2')
        oval(g, 0, -12, 3, 13, '#ffb3c4')
        g.restore()
      }
      oval(g, 0, -33, 19, 16, '#ffffff')
      eyes(g, t, 0, -34, 8, 3.2)
      cheeks(g, 0, -28, 13)
      oval(g, 0, -30, 2.2, 1.7, '#f0718a')
      smile(g, 0, -29, 3.2)
      for (const side of [-1, 1]) oval(g, side * 9, -2.5, 8, 4, '#ffffff')
    },

    duck: (g, t, beat) => {
      const step = Math.sin((t * Math.PI) / beat)
      for (const side of [-1, 1]) oval(g, side * 6 + 3, -2.5 - Math.max(0, side * step) * 5, 7, 3, '#f58a1f')
      g.translate(0, -5 - Math.abs(step) * 2)
      g.rotate(step * 0.09)
      shape(g, '#ffd23f', () => { g.moveTo(-14, -20); g.quadraticCurveTo(-30, -20, -33, -32); g.quadraticCurveTo(-34, -6, -14, -4) })
      oval(g, 0, -14, 23, 15, '#ffd23f')
      oval(g, -5, -15, 12, 8, '#f3b722', -0.2 + step * 0.18)
      oval(g, 10, -39, 16, 15, '#ffd23f')
      shape(g, '#ffd23f', () => { g.moveTo(4, -51); g.quadraticCurveTo(4, -62, 12, -61); g.quadraticCurveTo(9, -56, 13, -52) })
      shape(g, '#f58a1f', () => { g.moveTo(23, -43); g.quadraticCurveTo(39, -41, 38, -36); g.quadraticCurveTo(30, -31, 22, -34) })
      const shut = (t + 0.7) % 3.1 < 0.13
      oval(g, 15, -42, 3.3, shut ? 0.6 : 3.9, '#2a1d24')
      if (!shut) oval(g, 16.2, -43.6, 1.2, 1.2, '#fff')
      oval(g, 10, -34, 4, 2.6, 'rgba(255,110,90,0.5)')
    },

    ghost: (g, t, beat) => {
      const bob = Math.sin((t * Math.PI) / beat)
      oval(g, 0, -1, 16 - bob * 2, 3, 'rgba(0,0,0,0.25)')
      g.translate(0, -10 - bob * 4)
      g.rotate(0.08)
      shape(g, '#f7f5ff', () => {
        g.moveTo(-21, -30)
        g.bezierCurveTo(-21, -66, 21, -66, 21, -30)
        g.lineTo(21, -3)
        for (let i = 0; i < 6; i += 1) {
          const x = 21 - (i + 1) * 7
          g.quadraticCurveTo(x + 3.5, (i % 2 ? 5 : -9) + Math.sin(t * 6 + i) * 2, x, -3)
        }
      })
      for (const side of [-1, 1]) oval(g, side * 22, -23 + bob * side * 2, 6, 4.5, '#f7f5ff', side * 0.5)
      eyes(g, t, 3, -36, 7.5, 3.6)
      cheeks(g, 3, -28, 13)
      oval(g, 3, -26, 3, 2.6 + bob, '#5a3f60')
    },

    heart: (g, t, beat) => {
      const phase = (((t % beat) + beat) % beat) / beat
      const thump = 1 + 0.16 * Math.exp(-phase * 5)
      g.translate(0, -30)
      g.scale(thump, thump)
      const fill = g.createLinearGradient(0, -26, 0, 24)
      fill.addColorStop(0, '#ff8fa8')
      fill.addColorStop(1, '#ee3f63')
      shape(g, fill, () => heartPath(g, 25))
      oval(g, -13, -13, 5, 3.4, 'rgba(255,255,255,0.65)', -0.6)
      eyes(g, t, 0, -4, 8.5, 3.3)
      cheeks(g, 0, 2.5, 14)
      smile(g, 0, 1, 4)
    },

    rocket: (g, t) => {
      g.translate(4, -30 + Math.sin(t * 5) * 2.5)
      g.rotate(-0.16 + Math.sin(t * 3.1) * 0.04)
      g.save()
      g.translate(-24, 0)
      g.rotate(-Math.PI / 2)
      const push = 0.8 + 0.2 * Math.sin(t * 21)
      flame(g, 10, 32 * push, Math.sin(t * 9) * 0.15, [[0, '#ff7a1c'], [0.6, 'rgba(255,170,50,0.9)'], [1, 'rgba(255,220,120,0)']])
      flame(g, 5, 19 * push, 0, [[0, '#fff3c4'], [1, 'rgba(255,230,140,0.2)']])
      g.restore()
      for (const side of [-1, 1]) shape(g, '#ff5a5f', () => { g.moveTo(-6, side * 11); g.lineTo(-28, side * 24); g.lineTo(-22, side * 7) })
      shape(g, '#f7f7fb', () => { g.moveTo(-24, -11); g.quadraticCurveTo(12, -23, 38, 0); g.quadraticCurveTo(12, 23, -24, 11) })
      shape(g, '#ff5a5f', () => { g.moveTo(19, -12.4); g.quadraticCurveTo(30, -8, 38, 0); g.quadraticCurveTo(30, 8, 19, 12.4); g.quadraticCurveTo(23, 0, 19, -12.4) })
      oval(g, 3, 0, 9.5, 9.5, '#c9d3e6')
      oval(g, 3, 0, 7, 7, '#59c3f0')
      eyes(g, t, 3.6, -0.6, 2.9, 1.4)
      smile(g, 3.6, 1.2, 1.8)
    },

    note: (g, t, beat) => {
      const up = hop(t, beat)
      const swing = Math.sin((t * Math.PI) / beat)
      g.translate(0, -up * 9)
      g.rotate(swing * 0.09)
      const body = g.createLinearGradient(0, -70, 0, 0)
      body.addColorStop(0, '#b98cff')
      body.addColorStop(1, '#7a4be0')
      shape(g, body, () => { g.moveTo(9, -68); g.quadraticCurveTo(15, -56, 30, -50); g.quadraticCurveTo(39, -42, 30, -26); g.quadraticCurveTo(30, -38, 17, -41); g.lineTo(17, -16); g.lineTo(9, -16) })
      oval(g, -3, -17, 22, 16.5, body, -0.2)
      oval(g, -13, -27, 5, 2.8, 'rgba(255,255,255,0.55)', -0.5)
      eyes(g, t, -2, -19, 7.5, 3.2)
      cheeks(g, -2, -13, 12.5)
      smile(g, -2, -14.5, 3.6)
    },

    guitar: (g, t, beat) => {
      const strum = Math.sin((t * Math.PI) / beat)
      g.translate(-6, -21 - hop(t, beat) * 3)
      g.rotate(0.62 + strum * 0.07)
      g.fillStyle = '#6b3a1e'
      g.fillRect(-4.5, -52, 9, 40)
      shape(g, '#4d2713', () => { g.moveTo(-6, -50); g.lineTo(-7.5, -66); g.lineTo(7.5, -66); g.lineTo(6, -50) })
      for (const side of [-1, 1]) for (const y of [-62, -55]) oval(g, side * 9, y, 2.6, 2, '#f4e3c0')
      oval(g, 0, -14, 16, 14, '#b8621f')
      oval(g, 0, 4, 22, 18, '#b8621f')
      oval(g, 0, -14, 13, 11, '#eea04a')
      oval(g, 0, 4, 19, 15, '#eea04a')
      oval(g, 0, -13, 6.4, 6.4, '#5a2d14')
      g.lineWidth = 0.9
      for (const x of [-2.4, 0, 2.4]) {
        const buzz = Math.sin(t * 60 + x) * 0.7 * Math.abs(strum)
        g.strokeStyle = 'rgba(255,246,224,0.9)'
        g.beginPath()
        g.moveTo(x, -60)
        g.quadraticCurveTo(x + buzz, -30, x, -4)
        g.stroke()
      }
      g.fillStyle = '#5a2d14'
      g.fillRect(-7, -5, 14, 3)
      eyes(g, t, 0, 4, 7.5, 3)
      cheeks(g, 0, 10, 12)
      smile(g, 0, 8, 3.4)
    },

    mic: (g, t, beat) => {
      const sway = Math.sin((t * Math.PI) / beat)
      g.translate(0, -hop(t, beat) * 5)
      g.rotate(0.12 + sway * 0.08)
      const grip = g.createLinearGradient(-11, 0, 11, 0)
      grip.addColorStop(0, '#5b6078')
      grip.addColorStop(0.4, '#8b91ad')
      grip.addColorStop(1, '#3d4157')
      shape(g, grip, () => { g.moveTo(-11, -32); g.lineTo(11, -32); g.lineTo(6.5, -3); g.quadraticCurveTo(0, 1, -6.5, -3) })
      oval(g, 0, -21, 2.6, 3.4, '#ff5a72')
      oval(g, 0, -49, 21, 21, '#cfd5e6')
      g.save()
      g.beginPath()
      g.arc(0, -49, 21, 0, TAU)
      g.clip()
      g.strokeStyle = 'rgba(96,104,134,0.5)'
      g.lineWidth = 1.2
      for (let i = -6; i <= 6; i += 1) {
        g.beginPath(); g.moveTo(i * 7 - 22, -71); g.lineTo(i * 7 + 22, -27); g.stroke()
        g.beginPath(); g.moveTo(i * 7 + 22, -71); g.lineTo(i * 7 - 22, -27); g.stroke()
      }
      g.restore()
      oval(g, 0, -47, 15.5, 12.5, 'rgba(232,236,246,0.95)')
      g.fillStyle = '#ffc94d'
      g.fillRect(-14, -34, 28, 5.5)
      eyes(g, t, 0, -50, 7.5, 3.2)
      cheeks(g, 0, -44, 11.5)
      // It sings along.
      oval(g, 0, -42.5, 3.4, 1.6 + 2.4 * Math.abs(sway), '#8f2c45')
    },

    piano: (g, t, beat) => {
      const step = Math.floor(t / (beat / 2))
      const ease = 1 - ((((t % (beat / 2)) + beat / 2) % (beat / 2)) / (beat / 2))
      const swing = Math.sin((t * Math.PI) / beat)
      g.translate(0, -hop(t, beat) * 3)
      g.rotate(swing * 0.03)
      for (const x of [-26, 26]) { g.fillStyle = '#7e1f34'; g.fillRect(x - 3.5, -9, 7, 9) }
      shape(g, '#c93a55', () => { g.moveTo(-32, -60); g.quadraticCurveTo(0, -67, 32, -60); g.lineTo(32, -26); g.lineTo(-32, -26) })
      shape(g, '#e0566f', () => { g.moveTo(-28, -56); g.quadraticCurveTo(0, -62, 28, -56); g.lineTo(28, -31); g.lineTo(-28, -31) })
      g.fillStyle = '#9d2941'
      g.fillRect(-36, -29, 72, 21)
      const played = [0, 3, 5, 2, 6, 4, 1, 5][((step % 8) + 8) % 8]
      for (let i = 0; i < 7; i += 1) {
        const down = i === played ? ease * 3 : 0
        g.fillStyle = i === played ? '#ffe9a8' : '#ffffff'
        g.fillRect(-32.5 + i * 9.4, -26 + down, 8.4, 16 - down)
      }
      g.fillStyle = '#2a1d24'
      for (const i of [0, 1, 3, 4, 5]) g.fillRect(-26.6 + i * 9.4, -26, 5.4, 9)
      eyes(g, t, 0, -46, 9, 3.4)
      cheeks(g, 0, -40, 15)
      smile(g, 0, -41, 4)
    },

    drum: (g, t, beat) => {
      const phase = (((t % beat) + beat) % beat) / beat
      const hit = Math.exp(-phase * 6)
      const side = Math.floor(t / beat) % 2 ? 1 : -1
      g.scale(1 + hit * 0.05, 1 - hit * 0.06)
      const shell = g.createLinearGradient(-28, 0, 28, 0)
      shell.addColorStop(0, '#1f8fcf')
      shell.addColorStop(0.45, '#4dbcf2')
      shell.addColorStop(1, '#1774ad')
      shape(g, shell, () => { g.moveTo(-28, -43); g.lineTo(-28, -8); g.bezierCurveTo(-28, 3, 28, 3, 28, -8); g.lineTo(28, -43) })
      g.strokeStyle = '#ffc94d'
      g.lineWidth = 4
      g.beginPath(); g.moveTo(-28, -8); g.bezierCurveTo(-28, 3, 28, 3, 28, -8); g.stroke()
      oval(g, 0, -43, 30, 9.5, '#ffc94d')
      oval(g, 0, -44, 26.5, 7.5, '#fff8ea')
      eyes(g, t, 0, -25, 9, 3.4)
      cheeks(g, 0, -18, 15)
      smile(g, 0, -19.5, 4)
      for (const s of [-1, 1]) {
        const lift = s === side ? 1 - hit : 0.55 + 0.45 * Math.sin(phase * Math.PI)
        g.save()
        g.translate(s * 35, -47)
        g.rotate(s * (-1.55 + lift * 1.25))
        g.strokeStyle = '#e9b878'
        g.lineWidth = 4
        g.lineCap = 'round'
        g.beginPath(); g.moveTo(0, 4); g.lineTo(0, -21); g.stroke()
        oval(g, 0, -22, 4, 4.6, '#fff0d6')
        g.restore()
      }
    },

    record: (g, t, beat) => {
      g.translate(0, -32 - hop(t, beat) * 4)
      oval(g, 0, 0, 31, 31, '#17141d')
      g.save()
      g.rotate((t * TAU) / (beat * 4))
      g.lineWidth = 1
      g.strokeStyle = 'rgba(255,255,255,0.13)'
      for (const r of [20, 23.5, 27]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke() }
      for (const turn of [0, Math.PI]) {
        shape(g, 'rgba(255,255,255,0.2)', () => { g.moveTo(0, 0); g.arc(0, 0, 30, turn, turn + 0.5) })
        oval(g, Math.cos(turn + 1.6) * 24, Math.sin(turn + 1.6) * 24, 1.8, 1.8, '#ffc94d')
      }
      g.restore()
      g.strokeStyle = 'rgba(255,255,255,0.35)'
      g.lineWidth = 1.5
      g.beginPath(); g.arc(0, 0, 30.5, 0, TAU); g.stroke()
      oval(g, 0, 0, 16.5, 16.5, '#ff8a3c')
      oval(g, 0, 0, 14, 14, '#ffad5c')
      eyes(g, t, 0, -2.5, 6, 2.7)
      cheeks(g, 0, 3, 9.5)
      smile(g, 0, 1.5, 3.2)
    },

    disco: (g, t, beat) => {
      const turn = t / (beat * 4)
      g.translate(0, -33 - hop(t, beat) * 4)
      g.fillStyle = '#8b91ad'
      g.fillRect(-4, -34, 8, 7)
      const ball = g.createRadialGradient(-9, -11, 3, 0, 0, 30)
      ball.addColorStop(0, '#f4f2ff')
      ball.addColorStop(0.55, '#b7b3dc')
      ball.addColorStop(1, '#6d6699')
      oval(g, 0, 0, 29, 29, ball)
      g.save()
      g.beginPath()
      g.arc(0, 0, 29, 0, TAU)
      g.clip()
      const tints = ['255,120,190', '110,220,255', '255,226,120', '170,140,255']
      for (let row = -3; row <= 3; row += 1) {
        const y0 = 29 * Math.sin(((row - 0.5) * Math.PI) / 7)
        const y1 = 29 * Math.sin(((row + 0.5) * Math.PI) / 7)
        const wide = 29 * Math.cos((row * Math.PI) / 7)
        for (let i = 0; i < 14; i += 1) {
          // Tiles travel round the front of the ball and out of sight behind it.
          const a = (((i / 14 + turn) % 1) + 1) % 1
          if (a > 0.5) continue
          const x0 = -wide * Math.cos(a * TAU)
          const x1 = -wide * Math.cos(Math.min(0.5, a + 1 / 14) * TAU)
          const lit = 0.5 + 0.5 * Math.sin(t * 5 + i * 2.4 + row * 1.7)
          g.fillStyle = `rgba(${tints[(i + row + 8) % 4]},${0.15 + lit * 0.6})`
          g.fillRect(x0 + 0.7, y0 + 0.7, Math.max(0, x1 - x0 - 1.4), y1 - y0 - 1.4)
        }
      }
      g.restore()
      oval(g, 0, 3, 17, 12.5, 'rgba(240,238,255,0.94)')
      eyes(g, t, 0, 0.5, 7.5, 3.2)
      cheeks(g, 0, 7, 12)
      smile(g, 0, 5, 3.8)
      for (const [x, y, d] of [[-25, -22, 0], [27, -14, 1.3], [22, 22, 2.6]]) {
        const r = 6 * Math.max(0, Math.sin(t * 4 + d))
        shape(g, '#ffffff', () => { for (let i = 0; i < 8; i += 1) { const q = (i * Math.PI) / 4; const k = i % 2 ? r * 0.25 : r; g.lineTo(x + Math.cos(q) * k, y + Math.sin(q) * k) } })
      }
    },

    star: (g, t, beat) => {
      const up = hop(t, beat)
      g.translate(0, -31 - up * 9)
      g.rotate(Math.sin((t * Math.PI) / beat) * 0.12)
      const gold = g.createLinearGradient(0, -34, 0, 28)
      gold.addColorStop(0, '#ffe98a')
      gold.addColorStop(1, '#ffb01f')
      const points = Array.from({ length: 10 }, (_, i) => {
        const q = -Math.PI / 2 + (i * Math.PI) / 5
        const r = i % 2 ? 18.5 : 33
        return [Math.cos(q) * r, Math.sin(q) * r]
      })
      const trace = () => points.forEach(([x, y]) => g.lineTo(x, y))
      shape(g, gold, trace)
      // Rounds the tips.
      g.strokeStyle = gold
      g.lineWidth = 7
      g.lineJoin = 'round'
      g.beginPath()
      trace()
      g.closePath()
      g.stroke()
      oval(g, -8, -16, 5, 2.6, 'rgba(255,255,255,0.7)', -0.9)
      eyes(g, t, 0, -2, 8, 3.4)
      cheeks(g, 0, 5, 13)
      smile(g, 0, 3, 4)
    },
  }

  window.KaraokeMascots = {
    ids: Object.keys(MASCOTS),
    draw: (ctx, id, t, beat = 0.5) => {
      if (!MASCOTS[id]) return
      ctx.save()
      MASCOTS[id](ctx, t, beat)
      ctx.restore()
    },
  }
})()
