/* Equalizers drawn from window.SPECTRUM, which the server measures once per song.
   Every frame is a function of t, so preview and export match exactly. */
(() => {
  'use strict'

  const TAU = Math.PI * 2
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
  let source = null
  let bytes = null

  const load = () => {
    if (source === window.SPECTRUM) return
    source = window.SPECTRUM
    bytes = null
    if (!source?.data) return
    const raw = atob(source.data)
    bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  }

  /* n band heights, 0..1, low to high. */
  const heights = (t, n = 48) => {
    load()
    const out = new Float32Array(n)
    if (!bytes) return out
    const { bands, fps } = source
    const frames = bytes.length / bands
    const pos = clamp(t * fps, 0, Math.max(0, frames - 1.001))
    const f = Math.floor(pos)
    const k = pos - f
    const at = (frame, band) => bytes[Math.min(frames - 1, frame) * bands + band] / 255
    for (let i = 0; i < n; i += 1) {
      const b = n === 1 ? 0 : (i / (n - 1)) * (bands - 1)
      const b0 = Math.floor(b)
      const b1 = Math.min(bands - 1, b0 + 1)
      const mix = b - b0
      const now = at(f, b0) * (1 - mix) + at(f, b1) * mix
      const next = at(f + 1, b0) * (1 - mix) + at(f + 1, b1) * mix
      out[i] = now * (1 - k) + next * k
    }
    return out
  }

  const level = (t) => {
    const h = heights(t, 16)
    return h.reduce((sum, v) => sum + v, 0) / h.length
  }
  const bass = (t) => {
    const h = heights(t, 16)
    return (h[0] + h[1] + h[2]) / 3
  }

  const curve = (ctx, points) => {
    ctx.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length - 1; i += 1) {
      const [x, y] = points[i]
      const [nx, ny] = points[i + 1]
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last[0], last[1])
  }

  const variants = {
    bars(ctx, t, box) {
      const n = 64
      const h = heights(t, n)
      const step = box.W / n
      for (let i = 0; i < n; i += 1) {
        const tall = 6 + h[i] * box.tall
        const y = box.up ? box.base - tall : box.base
        ctx.beginPath()
        ctx.roundRect(i * step + step * 0.18, y, step * 0.64, tall, 5)
        ctx.fill()
      }
    },
    mirror(ctx, t, box) {
      const half = 40
      const h = heights(t, half)
      const step = box.W / (half * 2)
      const mid = box.middle
      for (let i = 0; i < half; i += 1) {
        const tall = 5 + h[i] * box.tall * 0.9
        for (const x of [box.W / 2 + i * step, box.W / 2 - (i + 1) * step]) {
          ctx.beginPath()
          ctx.roundRect(x + step * 0.22, mid - tall / 2, step * 0.56, tall, step * 0.28)
          ctx.fill()
        }
      }
    },
    dots(ctx, t, box) {
      const n = 48
      const rows = 12
      const h = heights(t, n)
      const step = box.W / n
      const rowH = box.tall / rows
      const alpha = ctx.globalAlpha
      for (let i = 0; i < n; i += 1) {
        const lit = Math.round(h[i] * rows)
        for (let r = 0; r < rows; r += 1) {
          ctx.globalAlpha = alpha * (r < lit ? 1 : 0.1)
          const y = box.up ? box.base - (r + 1) * rowH : box.base + r * rowH
          ctx.fillRect(i * step + step * 0.12, y + rowH * 0.18, step * 0.76, rowH * 0.64)
        }
      }
      ctx.globalAlpha = alpha
    },
    line(ctx, t, box) {
      const n = 72
      const h = heights(t, n)
      const dir = box.up ? -1 : 1
      ctx.lineWidth = 5
      ctx.lineJoin = 'round'
      ctx.shadowColor = box.color
      ctx.shadowBlur = 18
      ctx.beginPath()
      curve(ctx, Array.from(h, (v, i) => [(i / (n - 1)) * box.W, box.base + dir * (6 + v * box.tall * 0.8)]))
      ctx.stroke()
    },
    wave(ctx, t, box) {
      const n = 40
      const h = heights(t, n)
      const alpha = ctx.globalAlpha
      for (let layer = 0; layer < 3; layer += 1) {
        const swing = (i) => Math.sin(i * 0.42 + t * (1.1 + layer * 0.35) + layer * 1.9)
        const reach = (i) => (0.12 + h[i] * 0.88) * box.tall * (0.55 - layer * 0.12)
        const top = Array.from({ length: n }, (_, i) => [(i / (n - 1)) * box.W, box.middle + swing(i) * reach(i)])
        ctx.globalAlpha = alpha * (0.5 - layer * 0.13)
        ctx.beginPath()
        curve(ctx, top)
        for (let i = n - 1; i >= 0; i -= 1) {
          ctx.lineTo((i / (n - 1)) * box.W, box.middle - swing(i) * reach(i) * 0.4)
        }
        ctx.closePath()
        ctx.fill()
      }
      ctx.globalAlpha = alpha
    },
    ring(ctx, t, box) {
      const n = 60
      const h = heights(t, n)
      const r = 190 + bass(t) * 26
      ctx.translate(box.W / 2, box.ringY)
      ctx.lineWidth = 9
      ctx.lineCap = 'round'
      for (let i = 0; i < n * 2; i += 1) {
        const v = h[i < n ? i : n * 2 - 1 - i]
        const a = -Math.PI / 2 + (i / (n * 2)) * TAU
        const out = r + 6 + v * box.tall * 0.62
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
        ctx.lineTo(Math.cos(a) * out, Math.sin(a) * out)
        ctx.stroke()
      }
      ctx.lineWidth = 3
      ctx.globalAlpha *= 0.6
      ctx.beginPath()
      ctx.arc(0, 0, r - 12, 0, TAU)
      ctx.stroke()
    },
    glow(ctx, t, box) {
      const low = bass(t)
      const all = level(t)
      const alpha = ctx.globalAlpha
      const reach = 90 + low * box.tall * 1.3
      const edge = (x0, y0, x1, y1, rect, k) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1)
        g.addColorStop(0, box.color)
        g.addColorStop(1, `${box.color}00`)
        ctx.globalAlpha = alpha * k
        ctx.fillStyle = g
        ctx.fillRect(...rect)
      }
      const k = 0.2 + low * 0.7
      edge(0, 0, reach, 0, [0, 0, reach, box.H], k)
      edge(box.W, 0, box.W - reach, 0, [box.W - reach, 0, reach, box.H], k)
      edge(0, box.H, 0, box.H - reach * 0.7, [0, box.H - reach * 0.7, box.W, reach * 0.7], 0.15 + all * 0.6)
    },
  }

  const draw = (ctx, t, project) => {
    const cfg = project.equalizer
    const paint = cfg && variants[cfg.type]
    if (!paint) return
    const W = project.width || 1920
    const H = project.height || 1080
    const color = cfg.color || project.palette?.accent || '#ffffff'
    const tall = 260 * (cfg.size || 1)
    const position = cfg.position || 'bottom'
    const end = project.duration || 0
    const fade = clamp(t / 0.8) * (end ? clamp((end - t) / 1.2) : 1)
    if (fade <= 0) return
    ctx.save()
    ctx.globalAlpha = (cfg.opacity ?? 0.85) * fade
    ctx.fillStyle = color
    ctx.strokeStyle = color
    paint(ctx, t, {
      W,
      H,
      color,
      tall,
      up: position !== 'top',
      base: position === 'top' ? 0 : position === 'middle' ? 600 : H,
      middle: position === 'top' ? tall * 0.55 : position === 'middle' ? 480 : H - tall * 0.5,
      ringY: position === 'top' ? 330 : position === 'middle' ? 480 : H - 330,
    })
    ctx.restore()
  }

  window.KaraokeEq = { draw, heights, level, bass }
})()
