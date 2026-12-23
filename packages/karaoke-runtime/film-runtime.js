/* The studio film: looks, backgrounds, lyric animations. Every frame is a function of t.
   A film.js written by the AI director may replace window.KaraokeFilm after this loads. */
(() => {
  'use strict'

  const TAU = Math.PI * 2
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
  const lerp = (a, b, k) => a + (b - a) * k
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / ((b - a) || 1))
    return k * k * (3 - 2 * k)
  }
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 11.3) * 43758.5453
    return x - Math.floor(x)
  }
  const rgb = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '')
    const v = m ? parseInt(m[1], 16) : 0x808080
    return [v >> 16, (v >> 8) & 255, v & 255]
  }
  const alpha = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`
  const mix = (a, b, k) => {
    const [x, y] = [rgb(a), rgb(b)]
    return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], k))).join(',')})`
  }
  const layer = (w, h) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    return canvas
  }

  const FONTS = {
    sans: { css: '"Be Vietnam Pro", sans-serif', weight: 600 },
    rounded: { css: '"Baloo 2", "Be Vietnam Pro", sans-serif', weight: 700 },
    serif: { css: '"Playfair Display", Georgia, serif', weight: 700 },
    poster: { css: '"Oswald", "Be Vietnam Pro", sans-serif', weight: 600 },
  }

  const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Missing image ${src}`))
    img.src = src
  })

  const loadVideo = (src) => new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.loop = true
    video.onloadeddata = () => resolve(video)
    video.onerror = () => reject(new Error(`Missing video ${src}`))
    video.src = src
  })

  /* ------------------------------------------------------------ backgrounds */

  const sizeOf = (media) => [
    media.videoWidth || media.naturalWidth || media.width,
    media.videoHeight || media.naturalHeight || media.height,
  ]

  /* What some looks paint where a scene has no picture. The others use the colour clouds. */
  const plates = {
    blossom(g, t, palette, w, h) {
      const sky = g.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, mix(palette.accent, palette.ink, 0.62))
      sky.addColorStop(0.6, mix(palette.accent, palette.ink, 0.3))
      sky.addColorStop(1, mix(palette.accent, palette.ink, 0.75))
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      const sun = g.createRadialGradient(w * 0.32, h * 0.36, 0, w * 0.32, h * 0.36, w * 0.4)
      sun.addColorStop(0, alpha(palette.light, 0.55))
      sun.addColorStop(1, alpha(palette.light, 0))
      g.fillStyle = sun
      g.fillRect(0, 0, w, h)
      // A flowering branch reaches in from the top right.
      g.save()
      g.scale(w / 1920, h / 1080)
      g.translate(1960, 60)
      g.rotate(Math.sin(t * 0.5) * 0.012)
      g.strokeStyle = mix(palette.ink, palette.accent, 0.12)
      g.lineCap = 'round'
      const twigs = [[26, [0, 0], [-260, 90], [-640, 120]], [12, [-250, 72], [-380, 180], [-460, 300]], [10, [-430, 108], [-560, 40], [-760, 60]], [8, [-600, 118], [-720, 170], [-860, 210]]]
      for (const [wide, a, b, c] of twigs) {
        g.lineWidth = wide
        g.beginPath()
        g.moveTo(...a)
        g.quadraticCurveTo(...b, ...c)
        g.stroke()
      }
      twigs.forEach(([, a, b, c], n) => {
        for (let i = 0; i < 11; i += 1) {
          const k = 0.12 + (i / 10) * 0.88
          const at = (d) => lerp(lerp(a[d], b[d], k), lerp(b[d], c[d], k), k) + (hash(n * 31 + i * 3 + d) - 0.5) * 70
          flower(g, at(0), at(1), 20 + hash(n * 7 + i) * 17, hash(i + n) * TAU, palette)
        }
      })
      g.restore()
    },

    lantern(g, t, palette, w, h) {
      const sky = g.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, palette.ink)
      sky.addColorStop(1, mix(palette.ink, palette.accent, 0.42))
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      starfield(g, t, w, h * 0.7, palette.light, 110)
      const [x, y, r] = [w * 0.8, h * 0.23, h * 0.085]
      const halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 4)
      halo.addColorStop(0, alpha(palette.light, 0.34))
      halo.addColorStop(1, alpha(palette.light, 0))
      g.fillStyle = halo
      g.fillRect(0, 0, w, h)
      g.fillStyle = palette.light
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
      ridge(g, w, h, 0.74, 0.1, 3, mix(palette.ink, palette.accent, 0.2))
      ridge(g, w, h, 0.84, 0.07, 8, mix(palette.ink, palette.accent, 0.07))
    },

    aurora(g, t, palette, w, h) {
      const sky = g.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, palette.ink)
      sky.addColorStop(1, mix(palette.ink, palette.accent, 0.26))
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      starfield(g, t, w, h * 0.8, palette.light, 170)
      ridge(g, w, h, 0.76, 0.13, 5, mix(palette.ink, '#000000', 0.35))
    },
  }

  const starfield = (g, t, w, h, color, count) => {
    g.save()
    g.fillStyle = color
    for (let i = 0; i < count; i += 1) {
      g.globalAlpha = (0.25 + hash(i + 3) * 0.55) * (0.75 + 0.25 * Math.sin(t * (0.8 + hash(i) * 1.6) + i))
      const size = (1.5 + hash(i + 9) ** 3 * 3) * (w / 1920)
      g.beginPath()
      g.arc(hash(i * 1.7) * w, hash(i * 2.9 + 1) * h, size, 0, TAU)
      g.fill()
    }
    g.restore()
  }

  const ridge = (g, w, h, base, tall, seed, color) => {
    g.fillStyle = color
    g.beginPath()
    g.moveTo(0, h)
    for (let i = 0; i <= 48; i += 1) {
      const x = i / 48
      const rise = Math.sin(x * 5.1 + seed) * 0.5 + Math.sin(x * 11.7 + seed * 2.3) * 0.32 + Math.sin(x * 27 + seed) * 0.1
      g.lineTo(x * w, (base - rise * tall) * h)
    }
    g.lineTo(w, h)
    g.fill()
  }

  const petal = (g, size) => {
    g.beginPath()
    g.moveTo(0, size * 0.6)
    g.bezierCurveTo(-size * 0.85, size * 0.1, -size * 0.5, -size * 0.75, -size * 0.1, -size * 0.62)
    g.lineTo(0, -size * 0.46)
    g.lineTo(size * 0.1, -size * 0.62)
    g.bezierCurveTo(size * 0.5, -size * 0.75, size * 0.85, size * 0.1, 0, size * 0.6)
    g.fill()
  }

  const flower = (g, x, y, size, turn, palette) => {
    g.save()
    g.translate(x, y)
    g.rotate(turn)
    g.fillStyle = mix(palette.accent, '#ffffff', 0.35 + hash(x) * 0.4)
    for (let i = 0; i < 5; i += 1) {
      g.save()
      g.rotate((i * TAU) / 5)
      g.translate(0, -size * 0.55)
      petal(g, size)
      g.restore()
    }
    g.fillStyle = palette.ball
    g.beginPath()
    g.arc(0, 0, size * 0.17, 0, TAU)
    g.fill()
    g.restore()
  }

  /* One curtain of light, bright at its foot, stretched into every strip of the ribbon. */
  const curtains = {}
  const curtain = (color) => {
    if (!curtains[color]) {
      const strip = layer(1, 256)
      const c = strip.getContext('2d')
      const fill = c.createLinearGradient(0, 0, 0, 256)
      fill.addColorStop(0, alpha(color, 0))
      fill.addColorStop(0.55, alpha(color, 0.3))
      fill.addColorStop(0.88, alpha(color, 0.85))
      fill.addColorStop(1, alpha(color, 0))
      c.fillStyle = fill
      c.fillRect(0, 0, 1, 256)
      curtains[color] = strip
    }
    return curtains[color]
  }

  const makeStage = (W, H) => {
    const shotLayer = layer(W, H)
    const tiny = layer(192, 108)
    const middle = layer(480, 270)

    /* No picture yet: slow colour clouds from the palette, so every look works from the first second. */
    const drawAmbient = (g, t, palette, w, h) => {
      if (stage.plate) {
        stage.plate(g, t, palette, w, h)
        return
      }
      g.fillStyle = palette.ink
      g.fillRect(0, 0, w, h)
      const blobs = [[0.24, 0.3, palette.accent, 0.42], [0.78, 0.22, palette.light, 0.16], [0.6, 0.8, palette.accent, 0.24]]
      blobs.forEach(([x, y, color, a], i) => {
        const cx = (x + Math.sin(t * 0.13 + i * 2.1) * 0.08) * w
        const cy = (y + Math.cos(t * 0.11 + i * 1.7) * 0.08) * h
        const r = w * (0.38 + 0.04 * Math.sin(t * 0.2 + i))
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r)
        glow.addColorStop(0, alpha(color, a))
        glow.addColorStop(1, alpha(color, 0))
        g.fillStyle = glow
        g.fillRect(0, 0, w, h)
      })
    }

    const drawShot = (g, shot, media, t, w, h, palette, extraBlur = 0) => {
      if (!media) {
        drawAmbient(g, t, palette, w, h)
        return
      }
      const [mw, mh] = sizeOf(media)
      if (!mw || !mh) return
      const u = clamp((t - shot.from) / Math.max(0.001, shot.to - shot.from))
      const kb = shot.kb || [1.04, 0.5, 0.5, 1.12, 0.5, 0.5]
      const scale = lerp(kb[0], kb[3], u)
      const fx = lerp(kb[1], kb[4], u)
      const fy = lerp(kb[2], kb[5], u)
      const blur = Math.max(shot.blur || 0, extraBlur)
      const place = (target, tw, th, fit) => {
        const k = (fit === 'contain' ? Math.min(tw / mw, th / mh) : Math.max(tw / mw, th / mh)) * scale
        target.drawImage(media, (tw - mw * k) * fx, (th - mh * k) * fy, mw * k, mh * k)
      }
      const soft = (amount) => {
        const q = Math.max(0.12, 1 - amount * 0.88)
        const [sw, sh] = [Math.round(tiny.width * q), Math.round(tiny.height * q)]
        const s = tiny.getContext('2d')
        s.imageSmoothingQuality = 'high'
        s.save()
        s.beginPath()
        s.rect(0, 0, sw, sh)
        s.clip()
        place(s, sw, sh, 'cover')
        s.restore()
        // Enlarging in two steps hides the pixel grid.
        const m = middle.getContext('2d')
        m.imageSmoothingQuality = 'high'
        m.drawImage(tiny, 1, 1, sw - 2, sh - 2, 0, 0, 480, 270)
        for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) {
          m.globalAlpha = 0.4
          m.drawImage(middle, dx, dy)
        }
        m.globalAlpha = 1
        g.imageSmoothingQuality = 'high'
        g.drawImage(middle, 6, 6, 468, 258, 0, 0, w, h)
      }
      g.save()
      g.beginPath()
      g.rect(0, 0, w, h)
      g.clip()
      if (blur > 0.02) {
        if (blur < 0.35) {
          place(g, w, h, 'cover')
          g.globalAlpha = blur / 0.35
        }
        soft(blur)
        g.globalAlpha = 1
      } else if (shot.fit === 'contain') {
        soft(0.6)
        g.fillStyle = 'rgba(0,0,0,0.45)'
        g.fillRect(0, 0, w, h)
        place(g, w, h, 'contain')
      } else place(g, w, h, 'cover')
      if (shot.mono) {
        g.globalCompositeOperation = 'saturation'
        g.fillStyle = '#808080'
        g.fillRect(0, 0, w, h)
        g.globalCompositeOperation = 'source-over'
      }
      if (shot.dim > 0) {
        g.fillStyle = `rgba(0,0,0,${clamp(shot.dim)})`
        g.fillRect(0, 0, w, h)
      }
      g.restore()
    }

    /* The picture at t, transitions included, drawn into a w x h box at the current origin. */
    const drawScene = (g, scene, t, w, h, palette, extraBlur) => {
      const { shot, media, prev, prevMedia } = scene
      if (!shot) {
        drawAmbient(g, t, palette, w, h)
        return
      }
      const fade = Math.min(shot.fade || 0, (shot.to - shot.from) / 2)
      const k = shot.trans === 'cut' || fade <= 0 || shot.from <= 0 ? 1 : smooth(shot.from, shot.from + fade, t)
      if (k < 1 && shot.trans === 'dissolve' && prev) {
        drawShot(g, prev, prevMedia, t, w, h, palette, extraBlur)
        const l = shotLayer.getContext('2d')
        l.clearRect(0, 0, w, h)
        drawShot(l, shot, media, t, w, h, palette, extraBlur)
        g.globalAlpha = k
        g.drawImage(shotLayer, 0, 0, w, h, 0, 0, w, h)
        g.globalAlpha = 1
        return
      }
      drawShot(g, shot, media, t, w, h, palette, extraBlur)
      if (k < 1) {
        g.fillStyle = `rgba(0,0,0,${1 - k})`
        g.fillRect(0, 0, w, h)
      }
    }

    const stage = { drawScene, drawAmbient, plate: null }
    return stage
  }

  /* ------------------------------------------------------------------ looks */

  const vignette = (g, W, H, ink, strength) => {
    const shade = g.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.95)
    shade.addColorStop(0, alpha(ink, 0))
    shade.addColorStop(1, alpha(ink, strength))
    g.fillStyle = shade
    g.fillRect(0, 0, W, H)
  }

  const speckle = (g, t, W, H, count, color, size) => {
    const seed = Math.floor(t * 12)
    g.fillStyle = color
    for (let i = 0; i < count; i += 1) {
      g.fillRect(hash(seed * 3.7 + i) * W, hash(seed * 1.9 + i * 7.3) * H, size, size)
    }
  }

  /* Two-colour night light over the picture, shared by the neon looks. */
  const nightTint = (g, W, H, palette, dark) => {
    g.globalCompositeOperation = 'multiply'
    const duo = g.createLinearGradient(0, 0, W, H)
    duo.addColorStop(0, mix(palette.accent, '#ffffff', 0.25))
    duo.addColorStop(1, mix(palette.ball, palette.ink, 0.3))
    g.fillStyle = duo
    g.fillRect(0, 0, W, H)
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = alpha(palette.ink, dark)
    g.fillRect(0, 0, W, H)
  }

  /* A lit tube: the same path as a wide haze, a coloured line and a hot core. */
  const tube = (g, color, width, strength = 1) => {
    g.lineJoin = 'round'
    g.lineCap = 'round'
    for (const [wide, a, hot] of [[7, 0.12, 0], [3, 0.26, 0], [1, 0.95, 0.35]]) {
      g.lineWidth = width * wide
      g.strokeStyle = hot ? mix(color, '#ffffff', hot) : color
      g.globalAlpha = clamp(a * strength)
      g.stroke()
    }
    g.globalAlpha = 1
  }

  const looks = {
    cinematic(g, t, { W, H, stage, scene, palette }) {
      stage.drawScene(g, scene, t, W, H, palette)
      g.fillStyle = alpha(palette.accent, 0.07)
      g.fillRect(0, 0, W, H)
      vignette(g, W, H, palette.ink, 0.62)
      speckle(g, t, W, H, 220, 'rgba(255,255,255,0.05)', 2)
    },

    album(g, t, { W, H, stage, scene, palette }) {
      const paper = mix(palette.light, palette.accent, 0.45)
      g.fillStyle = paper
      g.fillRect(0, 0, W, H)
      g.fillStyle = alpha(palette.ink, 0.07)
      for (let i = 0; i < 120; i += 1) g.fillRect(hash(i) * W, hash(i + 19) * H, 40 + hash(i + 3) * 90, 2)
      const shot = scene.shot || { from: 0, to: 1 }
      const enter = shot.from <= 0 ? 1 : smooth(shot.from, shot.from + 0.9, t)
      const seed = Math.round(shot.from * 10)
      const [w, h] = [1180, 664]
      if (scene.prev && enter < 1) {
        const old = Math.round(scene.prev.from * 10)
        print(scene.prev, scene.prevMedia, old, 1)
      }
      print(shot, scene.media, seed, enter)
      vignette(g, W, H, palette.ink, 0.35)

      function print(item, media, s, k) {
        g.save()
        g.translate(W / 2 + (hash(s + 2) - 0.5) * 120, H / 2 - 70 - (1 - k) * 760)
        g.rotate((hash(s + 4) - 0.5) * 0.12 + (1 - k) * 0.18)
        g.shadowColor = alpha(palette.ink, 0.5)
        g.shadowBlur = 50
        g.shadowOffsetY = 22
        g.fillStyle = '#fbf7ee'
        g.fillRect(-w / 2 - 34, -h / 2 - 34, w + 68, h + 110)
        g.shadowColor = 'transparent'
        g.translate(-w / 2, -h / 2)
        stage.drawScene(g, { shot: { ...item, trans: 'cut' }, media }, t, w, h, palette)
        g.fillStyle = alpha(palette.accent, 0.1)
        g.fillRect(0, 0, w, h)
        g.restore()
      }
    },

    neon(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette)
      nightTint(g, W, H, palette, 0.38)
      const horizon = H * 0.62
      const floor = g.createLinearGradient(0, horizon, 0, H)
      floor.addColorStop(0, alpha(palette.ink, 0.1))
      floor.addColorStop(0.25, alpha(palette.ink, 0.92))
      floor.addColorStop(1, palette.ink)
      g.fillStyle = floor
      g.fillRect(0, horizon, W, H - horizon)
      g.save()
      g.strokeStyle = alpha(palette.accent, 0.5 + bass * 0.4)
      g.lineWidth = 2.5
      g.beginPath()
      for (let i = -14; i <= 14; i += 1) {
        g.moveTo(W / 2 + i * 46, horizon)
        g.lineTo(W / 2 + i * 330, H)
      }
      for (let i = 0; i < 12; i += 1) {
        const z = ((i + (t * 0.8) % 1) / 12) ** 2.4
        g.moveTo(0, horizon + z * (H - horizon))
        g.lineTo(W, horizon + z * (H - horizon))
      }
      g.stroke()
      g.shadowColor = palette.accent
      g.shadowBlur = 40 + bass * 50
      g.strokeStyle = mix(palette.accent, '#ffffff', 0.5)
      g.lineWidth = 5
      g.beginPath()
      g.moveTo(0, horizon)
      g.lineTo(W, horizon)
      g.stroke()
      g.restore()
    },

    sunset(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette)
      nightTint(g, W, H, palette, scene.media ? 0.42 : 0.3)
      const horizon = H * 0.6
      const [x, y, r] = [W / 2, H * 0.4, H * 0.3]
      const halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * (2 + bass * 0.3))
      halo.addColorStop(0, alpha(palette.accent, 0.5))
      halo.addColorStop(1, alpha(palette.accent, 0))
      g.fillStyle = halo
      g.fillRect(0, 0, W, H)
      g.save()
      // The gaps are cut from the sun, so whatever is behind shows through them as they slide down.
      g.beginPath()
      let from = y - r
      for (let i = 0; i < 8; i += 1) {
        const k = (i + ((t * 0.25) % 1)) / 8
        const at = y - r * 0.15 + k * r * 1.15
        const gap = 2 + k * 22
        g.rect(x - r, from, r * 2, Math.max(0, at - from))
        from = at + gap
      }
      g.rect(x - r, from, r * 2, Math.max(0, y + r - from))
      g.clip()
      const sun = g.createLinearGradient(0, y - r, 0, y + r)
      sun.addColorStop(0, mix(palette.ball, '#ffffff', 0.25))
      sun.addColorStop(0.75, palette.accent)
      g.fillStyle = sun
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
      g.restore()
      const peaks = (side) => Array.from({ length: 8 }, (_, i) => {
        const k = i / 7
        return [side < 0 ? k * W * 0.4 : W - k * W * 0.4, horizon - (1 - k) * H * 0.2 * (i % 2 ? 1.1 : 0.55 + hash(i + side) * 0.2)]
      })
      for (const side of [-1, 1]) {
        const line = peaks(side)
        g.beginPath()
        g.moveTo(side < 0 ? 0 : W, horizon)
        line.forEach(([px, py]) => g.lineTo(px, py))
        g.closePath()
        g.fillStyle = mix(palette.ink, palette.accent, 0.1)
        g.fill()
        g.beginPath()
        line.forEach(([px, py], i) => {
          if (i) { g.moveTo(...line[i - 1]); g.lineTo(px, py) }
          for (const lean of [-50, 50]) { g.moveTo(px, py); g.lineTo(px + lean, horizon) }
        })
        tube(g, palette.accent, 2, 0.75)
      }
      const floor = g.createLinearGradient(0, horizon, 0, H)
      floor.addColorStop(0, mix(palette.ink, palette.accent, 0.34))
      floor.addColorStop(0.5, palette.ink)
      g.fillStyle = floor
      g.fillRect(0, horizon, W, H - horizon)
      g.beginPath()
      for (let i = -16; i <= 16; i += 1) {
        g.moveTo(W / 2 + i * 60, horizon)
        g.lineTo(W / 2 + i * 400, H)
      }
      for (let i = 0; i < 12; i += 1) {
        const z = ((i + (t * 1.1) % 1) / 12) ** 2.4
        g.moveTo(0, horizon + z * (H - horizon))
        g.lineTo(W, horizon + z * (H - horizon))
      }
      tube(g, palette.accent, 2.2, 0.6 + bass * 0.35)
      g.beginPath()
      g.moveTo(0, horizon)
      g.lineTo(W, horizon)
      tube(g, palette.ball, 4, 1)
    },

    tunnel(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette)
      nightTint(g, W, H, palette, scene.media ? 0.5 : 0.62)
      const [cx, cy] = [W / 2 + Math.sin(t * 0.31) * 90, H * 0.45 + Math.sin(t * 0.23) * 40]
      const ring = (z) => {
        // Far rings sit at the vanishing point, near ones round the edge of the frame.
        const s = 0.05 / (1.04 - z)
        const turn = Math.sin(t * 0.2) * 0.16 + (1 - z) * 0.4 * Math.sin(t * 0.17)
        const [x, y] = [lerp(cx, W / 2, z), lerp(cy, H / 2, z)]
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
          const [u, v] = [a * W * s, b * H * s]
          return [x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)]
        })
      }
      const count = 14
      const step = t * 0.9
      g.save()
      g.globalCompositeOperation = 'lighter'
      g.beginPath()
      const depths = Array.from({ length: 20 }, (_, i) => ring(i / 19))
      for (let corner = 0; corner < 4; corner += 1) {
        for (const k of [0, 1 / 3, 2 / 3]) {
          depths.forEach((points, i) => {
            const [a, b] = [points[corner], points[(corner + 1) % 4]]
            g[i ? 'lineTo' : 'moveTo'](lerp(a[0], b[0], k), lerp(a[1], b[1], k))
          })
        }
      }
      tube(g, palette.ball, 1.6, 0.42)
      for (let i = 0; i < count; i += 1) {
        const z = (i + (step % 1)) / count
        const id = Math.floor(step) - i
        const points = ring(z)
        g.beginPath()
        points.forEach(([x, y], n) => g[n ? 'lineTo' : 'moveTo'](x, y))
        g.closePath()
        // Colour belongs to the frame, so it keeps it all the way out.
        tube(g, id % 3 ? palette.accent : palette.ball, 1.5 + z ** 3 * 8, smooth(0, 0.25, z) * (0.6 + bass * 0.5))
      }
      g.restore()
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 300 + bass * 120)
      glow.addColorStop(0, alpha(palette.accent, 0.5))
      glow.addColorStop(1, alpha(palette.accent, 0))
      g.fillStyle = glow
      g.fillRect(0, 0, W, H)
      vignette(g, W, H, palette.ink, 0.45)
    },

    highway(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette)
      nightTint(g, W, H, palette, scene.media ? 0.42 : 0.55)
      const [vx, vy] = [W / 2 + Math.sin(t * 0.18) * 130, H * 0.47]
      const road = g.createLinearGradient(0, vy, 0, H)
      road.addColorStop(0, alpha(palette.ink, 0.2))
      road.addColorStop(0.3, alpha(palette.ink, 0.92))
      road.addColorStop(1, palette.ink)
      g.fillStyle = road
      g.fillRect(0, vy, W, H - vy)
      // z runs from 0 at the horizon to 1 at the viewer; the road bends more the further it is.
      const spot = (lane, high, z) => {
        const k = z ** 2.6
        return [lerp(vx, W / 2, Math.sqrt(k)) + lane * k * W, vy + (H * 1.08 - vy) * k * (1 - high)]
      }
      const streak = (lane, high, a, b) => {
        g.beginPath()
        for (let i = 0; i <= 10; i += 1) g[i ? 'lineTo' : 'moveTo'](...spot(lane, high, lerp(a, b, i / 10)))
      }
      g.save()
      g.globalCompositeOperation = 'lighter'
      for (const lane of [-1.05, 1.05]) {
        streak(lane, 0, 0, 1)
        tube(g, palette.accent, 3, 0.6 + bass * 0.3)
      }
      for (let i = 0; i < 9; i += 1) {
        const z = (i + ((t * 1.6) % 1)) / 9
        streak(0, 0, z, Math.min(1, z + 0.045))
        tube(g, palette.light, 1 + z * 6, 0.75 * smooth(0, 0.3, z))
      }
      for (let i = 0; i < 34; i += 1) {
        // Tail lights leave on the right, headlights arrive on the left.
        const away = i % 2 === 0
        const run = (t * (0.28 + hash(i) * 0.3) + hash(i + 20)) % 1
        const head = (away ? 1 - run : run) * 1.35
        const lane = (away ? 1 : -1) * (0.14 + hash(i * 3.3) * 0.8)
        const [a, b] = [clamp(head - 0.3), clamp(head)]
        if (b - a < 0.01) continue
        streak(lane, 0.06 + hash(i + 7) * 0.16, a, b)
        tube(g, away ? palette.ball : palette.accent, 1 + b ** 2 * 5, 0.7 * smooth(0, 0.35, b) + bass * 0.2)
      }
      for (let i = 0; i < 10; i += 1) {
        // Lamps pass overhead on both sides.
        const z = (i + ((t * 0.8) % 1)) / 10
        for (const side of [-1, 1]) {
          const [fx, fy] = spot(side * 1.2, 0, z)
          const [tx, ty] = spot(side * 1.2, 1.7, z)
          const [ax, ay] = spot(side * 0.95, 1.76, z)
          g.beginPath()
          g.moveTo(fx, fy)
          g.lineTo(tx, ty)
          g.lineTo(ax, ay)
          tube(g, palette.ball, 0.6 + z ** 2 * 5, 0.5 * smooth(0.1, 0.5, z))
        }
      }
      const glow = g.createRadialGradient(vx, vy, 0, vx, vy, 520)
      glow.addColorStop(0, alpha(palette.accent, 0.55 + bass * 0.25))
      glow.addColorStop(1, alpha(palette.accent, 0))
      g.fillStyle = glow
      g.fillRect(0, 0, W, H)
      g.restore()
      vignette(g, W, H, palette.ink, 0.5)
    },

    waves(g, t, { W, H, stage, scene, palette, bass, level }) {
      stage.drawScene(g, scene, t, W, H, palette)
      nightTint(g, W, H, palette, scene.media ? 0.5 : 0.66)
      g.save()
      g.globalCompositeOperation = 'lighter'
      const rows = 15
      for (let n = 0; n < rows; n += 1) {
        const k = n / (rows - 1)
        const high = 34 + 96 * Math.sin(k * Math.PI) + bass * 60 + (level || 0) * 26
        g.beginPath()
        for (let x = -20; x <= W + 20; x += 20) {
          const u = x / W
          const swell = 0.35 + 0.65 * Math.sin(u * Math.PI) ** 2
          const y = Math.sin(u * 7 + t * 0.9 + n * 0.34) * 0.6 + Math.sin(u * 15 - t * 1.3 + n * 0.21) * 0.28 + Math.sin(u * 31 + t * 2.1 - n * 0.5) * 0.12
          g[x < 0 ? 'moveTo' : 'lineTo'](x, H * (0.14 + k * 0.62) + y * high * swell)
        }
        // A pulse of light travels through the stack.
        const lit = 0.5 + 0.55 * Math.max(0, Math.sin(k * 5 - t * 1.5)) ** 2
        tube(g, k < 0.5 ? palette.accent : palette.ball, 2.4, lit + bass * 0.25)
      }
      g.restore()
      vignette(g, W, H, palette.ink, 0.5)
    },

    vinyl(g, t, { W, H, stage, scene, palette, bass, project, font }) {
      stage.drawScene(g, scene, t, W, H, palette, 0.9)
      g.fillStyle = alpha(palette.ink, 0.55)
      g.fillRect(0, 0, W, H)
      const [x, y, r] = [560, 345, 285]
      g.save()
      g.translate(x, y)
      g.shadowColor = 'rgba(0,0,0,0.6)'
      g.shadowBlur = 60
      g.shadowOffsetY = 20
      g.fillStyle = '#0c0b0b'
      g.beginPath()
      g.arc(0, 0, r, 0, TAU)
      g.fill()
      g.shadowColor = 'transparent'
      g.lineWidth = 1.5
      for (let i = 0; i < 16; i += 1) {
        g.strokeStyle = `rgba(255,255,255,${0.04 + (i % 4 === 0 ? 0.05 : 0)})`
        g.beginPath()
        g.arc(0, 0, 134 + i * 9.2, 0, TAU)
        g.stroke()
      }
      for (const turn of [0.6, 0.6 + Math.PI]) {
        const shine = g.createLinearGradient(Math.cos(turn) * r, Math.sin(turn) * r, 0, 0)
        shine.addColorStop(0, 'rgba(255,255,255,0.2)')
        shine.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = shine
        g.beginPath()
        g.moveTo(0, 0)
        g.arc(0, 0, r - 4, turn - 0.2, turn + 0.2)
        g.fill()
      }
      g.rotate(t * 1.9)
      g.beginPath()
      g.arc(0, 0, 122, 0, TAU)
      g.clip()
      g.translate(-217, -122)
      stage.drawScene(g, { ...scene, shot: scene.shot && { ...scene.shot, trans: 'cut' } }, t, 434, 244, palette)
      g.restore()
      g.fillStyle = palette.ink
      g.beginPath()
      g.arc(x, y, 11, 0, TAU)
      g.fill()
      g.save()
      g.translate(x + 330, 70)
      g.rotate(0.42 + Math.sin(t * 1.9) * 0.004)
      g.strokeStyle = '#d9d4cb'
      g.lineWidth = 12
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(0, 330)
      g.lineTo(-34, 392)
      g.stroke()
      g.fillStyle = '#efeae0'
      g.beginPath()
      g.arc(0, 0, 30, 0, TAU)
      g.fill()
      g.fillStyle = palette.accent
      g.fillRect(-54, 380, 34, 50)
      g.restore()
      g.textAlign = 'left'
      g.textBaseline = 'alphabetic'
      g.fillStyle = palette.light
      fitText(g, project.title || 'Karaoke', 1010, 340, 800, 92, font)
      g.fillStyle = palette.accent
      fitText(g, project.artist || '', 1012, 412, 800, 44, font)
      g.fillStyle = alpha(palette.light, 0.8)
      fitText(g, project.subtitle || '', 1012, 512, 800, 36, font)
      fitText(g, project.credits || '', 1012, project.subtitle ? 562 : 512, 800, 32, font)
      g.fillStyle = alpha(palette.accent, 0.5 + bass * 0.5)
      g.fillRect(1012, 452, 120 + bass * 260, 6)
    },

    concert(g, t, { W, H, stage, scene, palette, bass, level }) {
      const back = g.createLinearGradient(0, 0, 0, H)
      back.addColorStop(0, palette.ink)
      back.addColorStop(1, mix(palette.ink, palette.accent, 0.22))
      g.fillStyle = back
      g.fillRect(0, 0, W, H)
      const [w, h] = [1150, 647]
      g.save()
      g.translate((W - w) / 2, 54)
      g.shadowColor = palette.accent
      g.shadowBlur = 50 + bass * 70
      g.fillStyle = '#000'
      g.fillRect(-10, -10, w + 20, h + 20)
      g.shadowBlur = 0
      stage.drawScene(g, scene, t, w, h, palette)
      g.fillStyle = 'rgba(0,0,0,0.16)'
      for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 1.5, h)
      g.restore()
      g.save()
      g.globalCompositeOperation = 'lighter'
      const colors = [palette.accent, palette.ball, palette.light]
      for (let i = 0; i < 8; i += 1) {
        const x = 120 + (i * (W - 240)) / 7
        const a = Math.PI / 2 + Math.sin(t * (0.5 + hash(i) * 0.5) + i * 1.3) * 0.55
        const beam = g.createLinearGradient(x, 0, x + Math.cos(a) * 1050, Math.sin(a) * 1050)
        beam.addColorStop(0, alpha(colors[i % 3], 0.26 + bass * 0.34))
        beam.addColorStop(1, alpha(colors[i % 3], 0))
        g.fillStyle = beam
        g.beginPath()
        g.moveTo(x, -10)
        g.lineTo(x + Math.cos(a - 0.075) * 1200, Math.sin(a - 0.075) * 1200)
        g.lineTo(x + Math.cos(a + 0.075) * 1200, Math.sin(a + 0.075) * 1200)
        g.fill()
      }
      g.restore()
      g.fillStyle = '#020308'
      for (let i = 0; i < 46; i += 1) {
        const x = (i / 45) * W
        const y = H - 34 - hash(i + 5) * 46 - Math.max(0, Math.sin(t * 5 + i * 0.7)) * 12 * level
        g.beginPath()
        g.arc(x, y, 24 + hash(i) * 9, 0, TAU)
        g.fill()
        g.fillRect(x - 36, y + 20, 72, 120)
      }
    },

    vhs(g, t, { W, H, stage, scene, palette, canvas }) {
      stage.drawScene(g, scene, t, W, H, palette)
      const slip = 5 + 4 * hash(Math.floor(t * 8))
      g.globalAlpha = 0.28
      g.globalCompositeOperation = 'lighten'
      g.drawImage(canvas, slip, 0)
      g.drawImage(canvas, -slip, 1)
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
      g.fillStyle = alpha(palette.accent, 0.06)
      g.fillRect(0, 0, W, H)
      const band = ((t * 0.13) % 1.3) * H
      g.drawImage(canvas, 0, band, W, 46, 26, band, W, 46)
      g.fillStyle = 'rgba(255,255,255,0.07)'
      g.fillRect(0, band, W, 46)
      g.fillStyle = 'rgba(0,0,0,0.2)'
      for (let y = 0; y < H; y += 5) g.fillRect(0, y, W, 2)
      speckle(g, t, W, H, 130, 'rgba(255,255,255,0.16)', 3)
      vignette(g, W, H, '#000000', 0.55)
      const stamp = [t / 3600, (t / 60) % 60, t % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':')
      g.font = '400 42px "IBM Plex Mono", monospace'
      g.textBaseline = 'alphabetic'
      g.fillStyle = palette.light
      g.textAlign = 'left'
      g.fillText('PLAY', 90, 108)
      g.beginPath()
      g.moveTo(214, 78)
      g.lineTo(242, 93)
      g.lineTo(214, 108)
      g.fill()
      g.textAlign = 'right'
      g.fillText(stamp, W - 90, 108)
    },

    minimal(g, t, { W, H, stage, scene, palette }) {
      stage.drawScene(g, scene, t, W, H, palette, 0.95)
      g.fillStyle = alpha(palette.ink, 0.42)
      g.fillRect(0, 0, W, H)
    },

    blossom(g, t, { W, H, stage, scene, palette }) {
      stage.drawScene(g, scene, t, W, H, palette)
      g.fillStyle = alpha(palette.accent, 0.08)
      g.fillRect(0, 0, W, H)
      vignette(g, W, H, palette.ink, 0.5)
      for (let i = 0; i < 64; i += 1) {
        // Later petals are nearer: bigger, faster and fainter.
        const near = i / 63
        const size = 12 + near ** 3 * 44
        const fall = (hash(i * 3.1) + t * (0.035 + near * 0.05 + hash(i) * 0.02)) % 1
        const x = ((hash(i * 5.3) + t * (0.012 + near * 0.012)) % 1) * (W + 200) - 100 + Math.sin(t * (0.7 + hash(i + 2) * 0.6) + i) * 46
        g.save()
        g.translate(x, fall * (H + 160) - 80)
        g.rotate(t * (hash(i + 7) - 0.5) * 1.8 + i)
        // Tumbling shows as the petal turning edge on.
        g.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + hash(i + 4)) + i * 2)))
        g.globalAlpha = 0.92 - near ** 3 * 0.5
        g.fillStyle = mix(palette.accent, '#ffffff', 0.2 + hash(i + 11) * 0.6)
        petal(g, size)
        g.restore()
      }
    },

    lantern(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette)
      if (scene.media) {
        g.fillStyle = alpha(palette.ink, 0.42)
        g.fillRect(0, 0, W, H)
      }
      vignette(g, W, H, palette.ink, 0.5)
      for (let i = 0; i < 26; i += 1) {
        const near = (i / 25) ** 2
        const size = 20 + near * 66
        const rise = (hash(i * 2.3 + 4) + t * (0.011 + near * 0.024)) % 1
        const x = ((i * 0.618 + 0.13) % 1) * W + Math.sin(t * 0.3 + i * 1.9) * (18 + near * 34)
        const y = H + size * 2 - rise * (H + size * 4)
        const glow = 0.8 + 0.12 * Math.sin(t * (2.2 + hash(i)) + i * 3) + bass * 0.15
        g.save()
        g.translate(x, y)
        g.rotate(Math.sin(t * 0.6 + i) * 0.07)
        const halo = g.createRadialGradient(0, 0, size * 0.3, 0, 0, size * 2.3)
        halo.addColorStop(0, alpha(palette.accent, 0.42 * glow))
        halo.addColorStop(1, alpha(palette.accent, 0))
        g.fillStyle = halo
        g.fillRect(-size * 2.3, -size * 2.3, size * 4.6, size * 4.6)
        const paper = g.createLinearGradient(0, -size, 0, size * 0.8)
        paper.addColorStop(0, mix(palette.ball, palette.ink, 0.25))
        paper.addColorStop(0.6, mix(palette.accent, palette.ball, 0.35))
        paper.addColorStop(1, mix(palette.accent, '#ffffff', clamp(0.65 * glow)))
        g.fillStyle = paper
        g.beginPath()
        g.moveTo(-size * 0.42, size * 0.8)
        g.bezierCurveTo(-size * 0.6, size * 0.2, -size * 0.86, -size * 0.95, 0, -size)
        g.bezierCurveTo(size * 0.86, -size * 0.95, size * 0.6, size * 0.2, size * 0.42, size * 0.8)
        g.fill()
        g.fillStyle = mix(palette.accent, '#ffffff', 0.8)
        g.beginPath()
        g.ellipse(0, size * 0.8, size * 0.42, size * 0.09, 0, 0, TAU)
        g.fill()
        g.restore()
      }
    },

    rain(g, t, { W, H, stage, scene, palette }) {
      stage.drawScene(g, scene, t, W, H, palette, 0.6)
      g.fillStyle = alpha(palette.ink, 0.3)
      g.fillRect(0, 0, W, H)
      // Rain falling outside.
      g.strokeStyle = alpha(palette.light, 0.13)
      g.lineWidth = 2
      g.beginPath()
      for (let i = 0; i < 90; i += 1) {
        const y = ((hash(i * 1.3) + t * (1.1 + hash(i) * 0.7)) % 1) * (H + 200) - 100
        const x = hash(i * 4.1) * (W + 100) - y * 0.06
        g.moveTo(x, y)
        g.lineTo(x - 5, y + 60 + hash(i + 2) * 50)
      }
      g.stroke()
      const drop = (x, y, r, tall) => {
        g.beginPath()
        g.ellipse(x, y, r, r * tall, 0, 0, TAU)
        const lens = g.createLinearGradient(0, y - r * tall, 0, y + r * tall)
        lens.addColorStop(0, alpha(palette.ink, 0.5))
        lens.addColorStop(0.55, alpha(palette.accent, 0.16))
        lens.addColorStop(1, alpha(palette.light, 0.7))
        g.fillStyle = lens
        g.fill()
        g.fillStyle = 'rgba(255,255,255,0.8)'
        g.beginPath()
        g.arc(x - r * 0.3, y - r * tall * 0.45, r * 0.17, 0, TAU)
        g.fill()
      }
      for (let i = 0; i < 150; i += 1) {
        // Each bead gathers, stays a while and dries, then another forms elsewhere.
        const life = t / (9 + hash(i) * 9) + hash(i + 40)
        const seed = i + Math.floor(life) * 151
        const age = life % 1
        const r = (3 + hash(seed + 5) ** 3 * 15) * smooth(0, 0.12, age) * (1 - smooth(0.88, 1, age))
        if (r > 0.6) drop(hash(seed * 1.9) * W, hash(seed * 3.3) * H, r, 1.12)
      }
      for (let i = 0; i < 13; i += 1) {
        const run = t / (6 + hash(i + 60) * 7) + hash(i + 80)
        const seed = i * 17 + Math.floor(run) * 29
        const k = run % 1
        // It slides in fits and starts.
        const y = (k + Math.sin(k * 25 + i) * 0.018) * (H + 420) - 60
        const r = 9 + hash(seed) * 8
        const at = (v) => hash(seed * 2.7) * W + Math.sin(v * 0.011 + seed) * 13
        const trail = g.createLinearGradient(0, y - 330, 0, y)
        trail.addColorStop(0, alpha(palette.light, 0))
        trail.addColorStop(1, alpha(palette.light, 0.3))
        g.strokeStyle = trail
        g.lineWidth = r * 0.95
        g.beginPath()
        for (let v = -330; v <= 0; v += 30) g.lineTo(at(y + v), y + v)
        g.stroke()
        drop(at(y), y, r, 1.4)
      }
      vignette(g, W, H, palette.ink, 0.6)
    },

    lights(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette, 0.95)
      g.fillStyle = alpha(palette.ink, 0.5)
      g.fillRect(0, 0, W, H)
      const colors = [palette.accent, palette.ball, mix(palette.accent, '#ffffff', 0.45), mix(palette.ball, '#5b6bff', 0.6)]
      g.save()
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 46; i += 1) {
        const near = hash(i * 2.1)
        const r = (34 + near ** 2 * 120) * (1 + bass * 0.12 * hash(i + 6))
        const x = hash(i * 3.7) * W + Math.sin(t * 0.17 + i * 2.2) * 70
        const y = (0.12 + hash(i * 5.9) * 0.76) * H + Math.cos(t * 0.14 + i * 1.4) * 44
        g.globalAlpha = (0.1 + (1 - near) * 0.24) * (0.72 + 0.28 * Math.sin(t * (0.4 + hash(i + 1) * 0.8) + i * 1.9)) + bass * 0.05
        g.fillStyle = colors[i % 4]
        g.strokeStyle = colors[i % 4]
        g.lineWidth = 2 + r * 0.03
        g.beginPath()
        g.arc(x, y, r, 0, TAU)
        g.fill()
        g.stroke()
      }
      g.restore()
      vignette(g, W, H, palette.ink, 0.7)
    },

    aurora(g, t, { W, H, stage, scene, palette, bass }) {
      stage.drawScene(g, scene, t, W, H, palette)
      if (scene.media) {
        g.fillStyle = alpha(palette.ink, 0.5)
        g.fillRect(0, 0, W, H)
      }
      g.save()
      g.globalCompositeOperation = 'lighter'
      const step = 8
      const ribbons = [[palette.accent, 0.5, 0.46, 0.75], [palette.ball, 0.4, 0.42, 0.6], [palette.accent, 0.62, 0.36, 0.4]]
      ribbons.forEach(([color, foot, tall, strength], n) => {
        const light = curtain(color)
        for (let x = 0; x < W; x += step) {
          const u = x / W
          const wave = Math.sin(u * 5.2 + t * 0.21 + n * 2.1) * 0.075 + Math.sin(u * 11 - t * 0.33 + n) * 0.028
          const folds = 0.62 + 0.24 * Math.sin(u * 34 + t * 0.8 + n * 4 + wave * 40) + 0.14 * Math.sin(u * 83 - t * 1.1 + n)
          const reach = 0.55 + 0.45 * Math.sin(u * 3.4 + t * 0.16 + n * 1.8)
          g.globalAlpha = clamp(strength * folds * reach * (0.85 + bass * 0.3))
          const high = H * tall * (0.8 + 0.2 * Math.sin(u * 17 + t * 0.5 + n))
          g.drawImage(light, x, H * (foot + wave) - high, step, high)
        }
      })
      g.restore()
      vignette(g, W, H, palette.ink, 0.45)
    },

    film(g, t, { W, H, stage, scene, palette }) {
      const tick = Math.floor(t * 12)
      // The frame weaves a little in the gate.
      const [dx, dy] = [(hash(tick) - 0.5) * 3, (hash(tick + 50) - 0.5) * 5]
      g.save()
      g.translate(W / 2 + dx, H / 2 + dy)
      g.scale(1.012, 1.012)
      g.translate(-W / 2, -H / 2)
      stage.drawScene(g, scene, t, W, H, palette)
      g.restore()
      g.save()
      g.globalCompositeOperation = 'color'
      g.fillStyle = mix(palette.accent, '#8a6a45', 0.5)
      g.fillRect(0, 0, W, H)
      g.restore()
      g.fillStyle = alpha(palette.accent, 0.1)
      g.fillRect(0, 0, W, H)
      g.fillStyle = `rgba(0,0,0,${0.05 + hash(tick * 1.7) * 0.07})`
      g.fillRect(0, 0, W, H)
      for (let i = 0; i < 4; i += 1) {
        const spell = Math.floor(t * (0.7 + i * 0.23)) + i * 97
        if (hash(spell) < 0.45) continue
        g.fillStyle = i % 2 ? 'rgba(20,12,4,0.3)' : 'rgba(255,244,220,0.24)'
        g.fillRect(hash(spell * 1.3) * W + (hash(tick + i) - 0.5) * 5, 0, 1.5 + hash(spell + 3) * 1.5, H)
      }
      for (let i = 0; i < 9; i += 1) {
        const s = tick * 9 + i
        g.strokeStyle = i % 3 ? 'rgba(20,12,4,0.5)' : 'rgba(255,246,226,0.5)'
        g.lineWidth = 2 + hash(s + 1) * 3
        g.lineCap = 'round'
        const [x, y] = [hash(s * 1.1) * W, hash(s * 2.3) * H]
        g.beginPath()
        g.moveTo(x, y)
        g.quadraticCurveTo(x + (hash(s + 4) - 0.5) * 30, y + (hash(s + 5) - 0.5) * 30, x + (hash(s + 6) - 0.5) * 34, y + (hash(s + 7) - 0.5) * 34)
        g.stroke()
      }
      speckle(g, t, W, H, 260, 'rgba(255,240,210,0.07)', 2)
      vignette(g, W, H, '#120a03', 0.8)
      // The dark rounded edge of the projector gate.
      g.fillStyle = '#0a0602'
      g.beginPath()
      g.rect(0, 0, W, H)
      g.roundRect(20 + dx, 18 + dy, W - 40, H - 36, 44)
      g.fill('evenodd')
    },

    blank(g, t, { W, H, project }) {
      const { kind = 'linear', colors = ['#2b1b5e', '#c2487e'], angle = 90, drift = false } = project.backdrop || {}
      let fill = colors[0]
      if (kind !== 'solid' && colors.length > 1) {
        const turn = ((angle + (drift ? t * 6 : 0)) * Math.PI) / 180
        const [dx, dy] = [Math.cos(turn), Math.sin(turn)]
        if (kind === 'linear') {
          // Long enough that the end colours always reach the corners.
          const reach = (Math.abs(dx) * W + Math.abs(dy) * H) / 2
          fill = g.createLinearGradient(W / 2 - dx * reach, H / 2 - dy * reach, W / 2 + dx * reach, H / 2 + dy * reach)
        } else {
          const [x, y] = drift ? [W / 2 + dx * W * 0.14, H / 2 + dy * H * 0.14] : [W / 2, H / 2]
          fill = g.createRadialGradient(x, y, 0, x, y, Math.hypot(W, H) * (drift ? 0.6 : 0.5))
        }
        colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color))
      }
      g.fillStyle = fill
      g.fillRect(0, 0, W, H)
    },
  }

  const fitText = (g, text, x, y, max, px, font, outline) => {
    let size = px
    g.font = `${font.weight} ${size}px ${font.css}`
    const wide = g.measureText(text).width
    if (wide > max) {
      size *= max / wide
      g.font = `${font.weight} ${size}px ${font.css}`
    }
    if (outline) {
      g.lineJoin = 'round'
      g.lineWidth = size * 0.11
      g.strokeStyle = outline
      g.strokeText(text, x, y)
    }
    g.fillText(text, x, y)
  }

  /* The brand in a corner, over everything, for the whole song. */
  const drawWatermark = (g, t, { project, palette, font, W, H }, logo) => {
    const mark = project.watermark
    if (!mark || mark.corner === 'none') return
    const picture = logo?.naturalWidth && (mark.show !== 'name' || !project.brand) ? logo : null
    // With no logo to show, the name stands in for it.
    const name = mark.show !== 'logo' || !picture ? project.brand || '' : ''
    if (!picture && !name) return
    const size = 34 * mark.size
    const fit = picture ? Math.min((72 * mark.size) / picture.naturalHeight, (360 * mark.size) / picture.naturalWidth) : 0
    const pw = picture ? picture.naturalWidth * fit : 0
    const ph = picture ? picture.naturalHeight * fit : 0
    const gap = picture && name ? size * 0.45 : 0
    g.save()
    g.globalAlpha = mark.opacity * smooth(0, 0.6, t)
    g.font = `${font.weight} ${size}px ${font.css}`
    const wide = pw + gap + (name ? g.measureText(name).width : 0)
    const tall = Math.max(ph, name ? size : 0)
    const x = mark.corner.endsWith('left') ? 48 : W - 48 - wide
    const y = mark.corner.startsWith('top') ? 40 + tall / 2 : H - 32 - tall / 2
    if (picture) g.drawImage(picture, x, y - ph / 2, pw, ph)
    if (name) {
      g.textAlign = 'left'
      g.textBaseline = 'alphabetic'
      g.lineJoin = 'round'
      g.lineWidth = size * 0.14
      g.strokeStyle = palette.ink
      g.strokeText(name, x + pw + gap, y + size * 0.34)
      g.fillStyle = palette.light
      g.fillText(name, x + pw + gap, y + size * 0.34)
    }
    g.restore()
  }

  const drawTitle = (g, t, env) => {
    const { scene, project, palette, font, W } = env
    const { shot } = scene
    if (!shot || shot.kind !== 'title' || env.look === 'vinyl') return
    const centred = project.lyricStyle === 'word-pop' || project.lyricStyle === 'scroll'
    const first = centred && !shot.from && project.lyrics?.length ? Math.min(...project.lyrics.map((line) => line.w[0]?.fs ?? Infinity)) : Infinity
    const to = Math.min(shot.to, first === Infinity ? shot.to : firstShow(project, first) + 0.2)
    const show = smooth(shot.from + 0.1, shot.from + 0.9, t) * (1 - smooth(to - 0.7, to - 0.05, t))
    if (show <= 0) return
    g.save()
    g.globalAlpha = show
    const outline = env.look === 'blank' ? alpha(palette.ink, 0.85) : ''
    if (!outline) {
      g.fillStyle = alpha(palette.ink, 0.45)
      g.fillRect(0, 0, W, env.H)
    }
    g.translate(0, (1 - smooth(shot.from, shot.from + 1.2, t)) * 24 - (project.subtitle ? 56 : 0))
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.fillStyle = palette.light
    fitText(g, project.title || 'Karaoke', W / 2, 500, 1600, 138, font, outline)
    g.fillStyle = palette.accent
    fitText(g, project.artist || '', W / 2, 590, 1400, 56, font, outline)
    g.fillStyle = palette.light
    const below = project.artist ? 662 : 590
    if (project.subtitle) fitText(g, project.subtitle, W / 2, below, 1400, 44, font, outline)
    fitText(g, project.credits || '', W / 2, project.subtitle ? below + 62 : below - 6, 1400, 36, font, outline)
    g.restore()
  }

  /* ----------------------------------------------------------------- lyrics */

  const cleanLines = (project) => (project.lyrics || [])
    .map((line) => ({
      text: line.w.map((word) => word.w).join(' '),
      chorus: !!line.chorus,
      w: line.w.filter((word) => word.w).map((word) => ({ w: word.w, fs: word.fs, fe: Math.max(word.fe, word.fs + 0.05) })),
    }))
    .filter((line) => line.w.length)
    .sort((a, b) => a.w[0].fs - b.w[0].fs)

  /* When words are on screen. Singers read ahead, so a line shows as soon as there is room for it.
     Only a long break clears the screen: the progress bar runs, then the next lines return early.
     The studio's BarSection.tsx uses the same two numbers. */
  const LONG_BREAK = 7
  const aheadOf = (project) => Math.max(4, 4 * (project.beat || 0.5) + 0.6)

  /* Word pop and the scrolling verse use the middle of the frame, so there the title makes way for the first line. */
  const firstShow = (project, on) => {
    const centred = project.lyricStyle === 'word-pop' || project.lyricStyle === 'scroll'
    return Math.max(on - aheadOf(project), centred && project.shots?.[0]?.kind === 'title' ? Math.min(2.4, on - 1.5) : 0, 0)
  }

  /* Marks the lines that open a section, which is the first line and any line after a long break. */
  const markSections = (lines) => {
    let sung = 0
    lines.forEach((line, i) => {
      const on = line.w[0].fs
      line.gap = on - sung
      line.long = !line.cont && line.gap >= LONG_BREAK
      line.opens = !i || line.long
      sung = Math.max(sung, line.w[line.w.length - 1].fe)
    })
    return lines
  }

  /* Two-row engine: bouncing ball and colour sweep. */
  /* show: when a line moves up to be sung. move: how long that takes. It always arrives before the next one sets off. */
  const planTurns = (lines, first, ahead) => {
    lines.forEach((line, i) => {
      const prev = lines[i - 1]
      line.show = !i ? first() : line.opens ? line.on - ahead : Math.max(prev.show + 0.1, Math.min(line.on - 0.15, prev.end + 0.12))
    })
    lines.forEach((line, i) => { line.move = Math.min(0.6, (lines[i + 1]?.show ?? Infinity) - line.show) })
  }

  const singAlong = (g, project, font, scale, underlay, ball, media) => {
    const palette = project.palette
    const bar = project.bar || {}
    const fill = bar.fill || palette.accent
    const lines = cleanLines(project)
    // One size for the whole song: a little smaller when that keeps lines whole.
    const full = 104 * scale
    g.font = `${font.weight} ${full}px ${font.css}`
    const widest = Math.max(1, ...lines.map((line) => g.measureText(line.text).width + line.w.length * full * 0.08))
    const px = Math.round(full * clamp(1660 / widest, 0.74, 1))
    const face = { font: font.css, px, weight: font.weight }
    const rows = window.SingAlong.splitLines(lines, window.SingAlong.planSplits(g, lines, face))
    // Two rows scroll up: the top one is sung, the lower one already holds what comes next.
    markSections(rows)
    rows.forEach((row) => { row.on = row.w[0].fs; row.end = row.w[row.w.length - 1].fe })
    planTurns(rows, () => Math.max(0, rows[0].on - aheadOf(project)), aheadOf(project))
    rows.forEach((row, i) => {
      const prev = rows[i - 1]
      const next = rows[i + 1]
      const follows = next && !next.opens
      row.slot = 0
      row.cd = row.long
      // The second row of a section arrives with the first. Every later one arrives as the row above it climbs.
      row.a = row.opens ? row.show : prev.show
      row.c = follows ? next.show : row.end + 0.5
      row.flow = {
        enter: row.opens || prev.opens ? 0.35 : prev.move,
        turn: row.opens ? null : row.show,
        move: row.move,
        leave: follows ? next.show : null,
        leaveFor: follows ? next.move : 0,
      }
    })
    return window.SingAlong.create({
      beat: project.beat || 0.5,
      fps: project.fps || 24,
      font: font.css,
      lines: rows,
      brand: bar.hideBrand ? '' : project.brand ?? 'B# Production',
      bar: {
        mascot: bar.mascot,
        font: bar.font === 'song' ? `${font.weight} 34px ${font.css}` : '',
        logo: () => (bar.hideBrand ? null : media.get(bar.logo)),
      },
      intro: rows[0]?.long ? { from: 0.6 } : null,
      autoBreaks: { min: 1.5 },
      ball: ball ? undefined : false,
      scrim: project.templateId === 'blank' ? false : undefined,
      dust: project.lyricDust || 'dust',
      lead: project.leadIn || 'bar',
      underlay,
      K: { px, weight: font.weight },
      colors: {
        ...window.SingAlong.palette({ ink: palette.ink, light: palette.light, accent: palette.accent }),
        ...(bar.fill ? { meter: [mix(fill, palette.ink, 0.45), fill], meterGlow: alpha(fill, 0.8) } : {}),
        ...(bar.badge ? { pill: bar.badge } : {}),
        pillText: bar.text || fill,
        lead: palette.accent,
        ball: palette.ball,
        ballGlow: alpha(palette.ball, 0.85),
        ballEdge: 'rgba(0,0,0,0.55)',
      },
    })
  }

  /* One-line-at-a-time engines: now and next, word pop, scrolling verse. */
  const focusLyrics = (g, project, font, scale, underlay, style, { drawBreaks: breaks, drawTrail }) => {
    const { palette, width: W = 1920, height: H = 1080 } = project
    const sungInk = window.SingAlong.palette({ ink: palette.ink, light: palette.light, accent: palette.accent })
    const lead = project.leadIn || 'bar'
    const lines = cleanLines(project).map((line) => ({ ...line, a: line.w[0].fs, e: line.w[line.w.length - 1].fe }))
    markSections(lines).forEach((line) => { line.on = line.a; line.end = line.e })
    planTurns(lines, () => firstShow(project, lines[0].a), aheadOf(project))
    const cache = new Map()

    const layout = (line, px, max, rows = 1) => {
      const key = `${lines.indexOf(line)}:${px}:${rows}`
      if (cache.has(key)) return cache.get(key)
      let size = px
      let result
      for (;;) {
        g.font = `${font.weight} ${size}px ${font.css}`
        const gap = size * 0.28
        const widths = line.w.map((word) => g.measureText(word.w).width)
        const total = widths.reduce((sum, w) => sum + w + gap, -gap)
        const use = Math.min(rows, Math.max(1, Math.ceil(total / max)))
        const target = total / use
        const out = [[]]
        let run = 0
        widths.forEach((w, i) => {
          const row = out[out.length - 1]
          if (row.length && out.length < use && run + w / 2 > target) {
            out.push([])
            run = 0
          }
          out[out.length - 1].push(i)
          run += w + gap
        })
        const spans = out.map((row) => row.reduce((sum, i) => sum + widths[i] + gap, -gap))
        const widest = Math.max(...spans)
        const words = []
        out.forEach((row, r) => {
          let x = -spans[r] / 2
          row.forEach((i) => {
            words[i] = { x, w: widths[i], row: r }
            x += widths[i] + gap
          })
        })
        result = { size, words, rows: out.length }
        if (widest <= max || size < 30) break
        size *= Math.max(0.6, (max / widest) * 0.99)
      }
      if (document.fonts?.check(`${font.weight} 40px ${font.css}`)) cache.set(key, result)
      return result
    }

    const drawLine = (line, x, y, px, t, opts = {}) => {
      const { opacity = 1, rows = 1, pop = false, idle = 1, from = 0, grow = 1, shrink = 0 } = opts
      if (opacity < 0.01) return
      const lay = layout(line, px, W - 180, rows)
      g.save()
      if ((from || shrink) && grow < 1) {
        // Scale the finished lettering, so it grows evenly instead of being set again at every size.
        const s = lerp(shrink || layout(line, from, W - 180, rows).size / lay.size, 1, grow)
        g.translate(x, y)
        g.scale(s, s)
        g.translate(-x, -y)
      }
      const height = lay.size * 1.16
      const run = opts.lead && lead === 'bar' ? window.SingAlong.leadTime(line.gap, line.a - line.show - 0.1, project.beat || 0.5) : 0
      if (run && t > line.a - run && t < line.a + 0.25) {
        const right = x + lay.words[0].x - lay.size * 0.2
        window.SingAlong.leadBar(g, {
          right,
          y: y - ((lay.rows - 1) / 2) * height - lay.size * 0.34,
          w: clamp(right - 24, 40, 300),
          h: Math.min(24, lay.size * 0.2),
          p: t < line.a ? 1 - (line.a - t) / run : 1 + (t - line.a),
          strength: opacity,
          fill: palette.accent,
          back: alpha(palette.ink, 0.85),
        })
      }
      g.save()
      g.font = `${font.weight} ${lay.size}px ${font.css}`
      g.textAlign = 'left'
      g.textBaseline = 'alphabetic'
      g.lineJoin = 'round'
      line.w.forEach((word, i) => {
        const spot = lay.words[i]
        const wx = x + spot.x
        const wy = y + (spot.row - (lay.rows - 1) / 2) * height
        const k = clamp((t - word.fs) / Math.max(0.08, word.fe - word.fs))
        g.save()
        if (pop) {
          const hit = clamp((t - word.fs) / 0.32)
          const s = 1 + (t >= word.fs ? 0.16 * Math.sin(Math.PI * hit) : 0)
          const cx = wx + spot.w / 2
          g.translate(cx, wy - lay.size * 0.35)
          g.scale(s, s)
          g.translate(-cx, -(wy - lay.size * 0.35))
        }
        g.globalAlpha = opacity * (t >= word.fs ? 1 : idle)
        if (k < 1) {
          g.lineWidth = lay.size * 0.12
          g.strokeStyle = alpha(palette.ink, 0.85)
          g.strokeText(word.w, wx, wy)
          g.fillStyle = palette.light
          g.fillText(word.w, wx, wy)
        }
        if (k > 0) {
          // The same finish as the two-row engine: a dark edge, a white bevel and shaded colour, with a soft glow.
          const edge = wx - lay.size * 0.06 + (spot.w + lay.size * 0.12) * k
          const left = wx - lay.size * 0.25
          g.globalAlpha = opacity
          g.beginPath()
          g.rect(left, wy - lay.size * 1.25, Math.max(0, (k < 1 ? edge : wx + spot.w + lay.size * 0.25) - left), lay.size * 1.7)
          g.clip()
          // On a faded line the bevel would show through the letters, so it leaves as the line steps back.
          const finish = smooth(0.6, 0.95, opacity)
          if (finish > 0) {
            g.shadowColor = alpha(palette.accent, 0.55 * finish)
            g.shadowBlur = 18
          }
          g.lineWidth = lay.size * 0.15
          g.strokeStyle = sungInk.outline
          g.strokeText(word.w, wx, wy)
          g.shadowBlur = 0
          if (finish > 0) {
            g.globalAlpha = opacity * finish
            g.lineWidth = lay.size * 0.07
            g.strokeStyle = sungInk.inner
            g.strokeText(word.w, wx, wy)
            g.globalAlpha = opacity
          }
          const shade = g.createLinearGradient(0, wy - lay.size * 0.9, 0, wy + lay.size * 0.15)
          shade.addColorStop(0, sungInk.sung[0])
          shade.addColorStop(0.42, sungInk.sung[1])
          shade.addColorStop(1, sungInk.sung[2])
          g.fillStyle = shade
          g.fillText(word.w, wx, wy)
        }
        g.restore()
      })
      // After all the words, so a trail is never hidden by the row above it.
      line.w.forEach((word, i) => {
        // The last speck is gone about two seconds after the word.
        if (t <= word.fs || t > word.fe + 2.4) return
        const spot = lay.words[i]
        const to = Math.max(word.fe, word.fs + 0.08)
        drawTrail(g, { text: word.w, seed: word.fs, x: x + spot.x, y: y + (spot.row - (lay.rows - 1) / 2) * height, w: spot.w, px: lay.size, from: word.fs, to, done: clamp((t - word.fs) / (to - word.fs)), vis: opacity, chorus: line.chorus }, t)
      })
      g.restore()
      g.restore()
    }

    /* Three dots that go out one by one before the voice returns. */
    const drawCue = (line, x, y, t) => {
      if (lead !== 'dots' || line.gap < 3.5) return
      const left = line.a - t
      if (left <= 0 || left > 3) return
      for (let i = 0; i < 3; i += 1) {
        const on = left > i
        g.globalAlpha = on ? 1 : 0.2
        g.fillStyle = palette.ball
        g.beginPath()
        g.arc(x + (i - 1) * 54, y, on ? 14 + 4 * Math.max(0, 1 - Math.abs(left - i - 1) * 4) : 9, 0, TAU)
        g.fill()
      }
      g.globalAlpha = 1
    }

    // Nothing darkens a background the user picked by colour.
    const plain = project.templateId === 'blank'
    const scrim = (from, strength) => {
      if (plain) return
      const shade = g.createLinearGradient(0, from, 0, H)
      shade.addColorStop(0, alpha(palette.ink, 0))
      shade.addColorStop(0.45, alpha(palette.ink, strength))
      shade.addColorStop(1, alpha(palette.ink, strength))
      g.fillStyle = shade
      g.fillRect(0, from, W, H - from)
    }

    const render = (_, t) => {
      let index = -1
      for (let i = 0; i < lines.length && lines[i].show <= t; i += 1) index = i
      const line = lines[index]
      const next = lines[index + 1]
      const ended = line ? smooth(line.e + 0.5, line.e + 0.9, t) : 1
      const enter = line ? smooth(line.show, line.show + 0.35, t) : 0
      const leaving = 1 - (next && !next.long ? 0 : ended)
      // The words stay lit from line to line. They only fade as a section opens or ends.
      const stay = line ? (line.opens ? enter : 1) * leaving : 0
      const moved = !line || line.opens ? 1 : smooth(line.show, line.show + line.move, t)

      if (style === 'dual-line') {
        if (stay > 0) scrim(H * 0.52, 0.62 * stay)
        underlay(g, t)
        breaks(g, t)
        if (!line) return
        const big = 118 * scale
        const small = 68 * scale
        // The sung line lifts away, the waiting line rises and grows into its place, and a new one comes in below.
        if (!line.opens) drawLine(lines[index - 1], W / 2, 850 - moved * big, big, t, { opacity: stay * (1 - smooth(0, 0.75, moved)) })
        drawLine(line, W / 2, lerp(1000, 850, moved), big, t, { opacity: stay * lerp(0.8, 1, moved), from: small, grow: moved, lead: true })
        if (next && !next.long) drawLine(next, W / 2, 1000 + (1 - moved) * 50, small, t, { opacity: stay * 0.8 * smooth(0.3, 1, moved) })
        drawCue(line, W / 2, 690, t)
        return
      }

      if (style === 'word-pop') {
        if (stay > 0 && !plain) {
          g.fillStyle = alpha(palette.ink, 0.34 * stay)
          g.fillRect(0, 0, W, H)
        }
        underlay(g, t)
        breaks(g, t)
        if (!line) return
        // The next line waits as a small copy of itself, so the whole block grows into place.
        const px = 164 * scale
        const big = { rows: 3, pop: true, idle: 0.8 }
        const small = (item) => ({ ...big, shrink: layout(item, px, W - 180, 3).rows > 2 ? 0.36 : 0.42 })
        if (!line.opens) drawLine(lines[index - 1], W / 2, 610 - 220 * moved, px, t, { ...big, opacity: stay * (1 - smooth(0, 0.6, moved)) })
        drawLine(line, W / 2, lerp(970, 610, moved), px, t, { ...small(line), opacity: stay, grow: moved, lead: true })
        if (next && !next.long) drawLine(next, W / 2, 970 + (1 - moved) * 50, px, t, { ...small(next), opacity: stay * smooth(0.3, 1, moved), grow: 0 })
        drawCue(line, W / 2, 330, t)
        return
      }

      const visible = stay
      if (visible > 0 && !plain) {
        g.fillStyle = alpha(palette.ink, 0.5 * visible)
        g.fillRect(0, 0, W, H)
      }
      underlay(g, t)
      breaks(g, t)
      if (!line) return
      const pitch = 148 * scale
      const at = index - 1 + moved
      for (let i = Math.max(0, index - 4); i <= Math.min(lines.length - 1, index + 5); i += 1) {
        const off = i - at
        const near = clamp(1 - Math.abs(off))
        // Lines still to come stay easy to read. Lines already sung step back.
        const fade = off < 0 ? clamp(1.05 + off * 0.3) * lerp(1, 0.55, clamp(-off)) : clamp(1.05 - off * 0.15)
        drawLine(lines[i], W / 2, 590 + off * pitch, 100 * scale, t, { from: 82 * scale, grow: near, opacity: visible * fade * lerp(off < 0 ? 0.55 : 0.8, 1, near), lead: i === index })
      }
      drawCue(line, W / 2, 590 - pitch * 1.05, t)
    }

    return { render }
  }

  /* ------------------------------------------------------------------- film */

  window.KaraokeFilm = {
    async boot(initial) {
      const canvas = document.getElementById('film')
      const ctx = canvas.getContext('2d', { alpha: false })
      let project = initial
      const W = project.width || 1920
      const H = project.height || 1080
      canvas.width = W
      canvas.height = H
      const media = new Map()
      const stage = makeStage(W, H)
      let missing = []
      let lyrics = null
      let font = FONTS.sans

      const loadAssets = async () => {
        const failed = []
        await Promise.all((project.assets || []).map(async (asset) => {
          if (media.has(asset.id)) return
          try {
            const src = window.CLIP_PROXIES?.[asset.id] || asset.src
            media.set(asset.id, asset.kind === 'clip' ? await loadVideo(src) : await loadImage(src))
          } catch (error) {
            failed.push(String(error.message || error))
          }
        }))
        missing = failed
      }

      const underlay = (g, t) => window.KaraokeEq?.draw(g, t, project)

      const buildLyrics = async () => {
        font = FONTS[project.lyricFont] || FONTS.sans
        const sample = `${project.title} ${(project.lyrics || []).map((line) => line.text).join(' ')}`
        try {
          await Promise.all([
            document.fonts.load(`${font.weight} 104px ${font.css}`, sample),
            document.fonts.load('400 32px "IBM Plex Mono"', '0:PLAY B#'),
          ])
        } catch { /* System fonts stand in. */ }
        const scale = clamp(project.lyricScale || 1, 0.6, 1.3)
        const style = project.lyricStyle || 'bounce-ball'
        // The two-row engine also draws the progress bar for the other animations.
        const rows = singAlong(ctx, project, font, scale, underlay, style === 'bounce-ball', media)
        lyrics = style === 'bounce-ball' || style === 'fill-sweep' ? rows : focusLyrics(ctx, project, font, scale, underlay, style, rows)
      }

      const sceneAt = (t) => {
        const shots = project.shots || []
        let i = shots.length - 1
        while (i > 0 && t < shots[i].from) i -= 1
        const shot = shots[i]
        const prev = shots[i - 1]
        const blending = shot && prev && t < shot.from + Math.max(shot.fade || 0, 0.9)
        return {
          shot,
          media: shot && media.get(shot.plate),
          prev: blending ? prev : null,
          prevMedia: blending ? media.get(prev.plate) : null,
        }
      }

      const clipTime = (video, shot, t) => {
        const length = video.duration || 0
        const local = Math.max(0, t - shot.from) + (shot.clipStart || 0)
        return length > 0.1 ? local % Math.max(0.1, length - 0.05) : 0
      }

      const seek = (video, at) => new Promise((resolve) => {
        if (Math.abs(video.currentTime - at) < 0.012 && !video.seeking) { resolve(); return }
        const timer = setTimeout(resolve, 3000)
        video.addEventListener('seeked', () => { clearTimeout(timer); resolve() }, { once: true })
        video.currentTime = at
      })

      const active = (t) => {
        const scene = sceneAt(t)
        return [[scene.media, scene.shot], [scene.prevMedia, scene.prev]]
          .filter(([item], i, list) => item instanceof HTMLVideoElement && list.findIndex(([other]) => other === item) === i)
      }

      const pauseVideos = (except = []) => {
        media.forEach((item) => {
          if (item instanceof HTMLVideoElement && !item.paused && !except.includes(item)) item.pause()
        })
      }

      const renderFrame = (t) => {
        t = clamp(t, 0, project.duration || 0)
        const look = looks[project.templateId] ? project.templateId : 'cinematic'
        const env = {
          W, H, stage, project, canvas, look, font,
          scene: sceneAt(t),
          palette: project.palette,
          bass: window.KaraokeEq?.bass(t) || 0,
          level: window.KaraokeEq?.level(t) || 0,
        }
        ctx.globalAlpha = 1
        stage.plate = plates[look] || null
        looks[look](ctx, t, env)
        drawTitle(ctx, t, env)
        lyrics?.render(ctx, t)
        drawWatermark(ctx, t, env, media.get(project.bar?.logo))
      }

      /* Exact: seek every clip to the frame. For stills, scrubbing and export. */
      const renderExact = async (t) => {
        pauseVideos()
        await Promise.all(active(t).map(([video, shot]) => seek(video, clipTime(video, shot, t))))
        renderFrame(t)
      }

      /* Live: let clips run and only correct them when they drift. */
      const renderLive = (t) => {
        const now = active(t)
        pauseVideos(now.map(([video]) => video))
        now.forEach(([video, shot]) => {
          const want = clipTime(video, shot, t)
          if (Math.abs(video.currentTime - want) > 0.3 && !video.seeking) video.currentTime = want
          if (video.paused) video.play().catch(() => undefined)
        })
        renderFrame(t)
      }

      const update = async (next) => {
        const old = project
        project = next
        const loading = loadAssets()
        const keys = ['templateId', 'lyrics', 'lyricStyle', 'lyricFont', 'lyricScale', 'lyricDust', 'leadIn', 'palette', 'brand', 'bar', 'shots', 'title', 'beat']
        if (keys.some((key) => old[key] !== next[key])) await buildLyrics()
        await loading
      }

      await loadAssets()
      await buildLyrics()

      return {
        canvas,
        ctx,
        drawsEqualizer: true,
        renderFrame,
        renderExact,
        renderLive,
        update,
        get missing() { return missing },
      }
    },
  }
})()
