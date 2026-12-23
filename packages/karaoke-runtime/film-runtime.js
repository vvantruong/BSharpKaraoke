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

  const makeStage = (W, H) => {
    const shotLayer = layer(W, H)
    const tiny = layer(192, 108)
    const middle = layer(480, 270)

    /* No picture yet: slow colour clouds from the palette, so every look works from the first second. */
    const drawAmbient = (g, t, palette, w, h) => {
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

    return { drawScene, drawAmbient }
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
      g.globalCompositeOperation = 'multiply'
      const duo = g.createLinearGradient(0, 0, W, H)
      duo.addColorStop(0, mix(palette.accent, '#ffffff', 0.25))
      duo.addColorStop(1, mix(palette.ball, palette.ink, 0.3))
      g.fillStyle = duo
      g.fillRect(0, 0, W, H)
      g.globalCompositeOperation = 'source-over'
      g.fillStyle = alpha(palette.ink, 0.38)
      g.fillRect(0, 0, W, H)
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
  const focusLyrics = (g, project, font, scale, underlay, style, breaks) => {
    const { palette, width: W = 1920, height: H = 1080 } = project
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
        g.lineWidth = lay.size * 0.12
        g.strokeStyle = alpha(palette.ink, 0.85)
        g.strokeText(word.w, wx, wy)
        g.fillStyle = palette.light
        g.fillText(word.w, wx, wy)
        if (k > 0) {
          g.globalAlpha = opacity
          g.beginPath()
          g.rect(wx - 8, wy - lay.size * 1.3, (spot.w + 16) * k, lay.size * 1.8)
          g.clip()
          g.fillStyle = palette.accent
          g.fillText(word.w, wx, wy)
        }
        g.restore()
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
        lyrics = style === 'bounce-ball' || style === 'fill-sweep' ? rows : focusLyrics(ctx, project, font, scale, underlay, style, rows.drawBreaks)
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
