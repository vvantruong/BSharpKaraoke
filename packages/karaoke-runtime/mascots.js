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
