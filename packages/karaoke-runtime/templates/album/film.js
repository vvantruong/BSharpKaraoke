/* Photo-album karaoke film. Every frame is a function of t. */
(() => {
  'use strict'

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
  const lerp = (a, b, k) => a + (b - a) * k
  const hash = (n) => {
    const x = Math.sin(n * 127.1) * 43758.5453
    return x - Math.floor(x)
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
    video.onloadeddata = () => resolve(video)
    video.onerror = () => reject(new Error(`Missing video ${src}`))
    video.src = src
  })

  const coverDraw = (ctx, media, x, y, w, h, u) => {
    const mw = media.videoWidth || media.naturalWidth || media.width
    const mh = media.videoHeight || media.naturalHeight || media.height
    if (!mw || !mh) return
    const scale = 1.04 + u * 0.08
    const fit = Math.max(w / mw, h / mh) * scale
    const dw = mw * fit
    const dh = mh * fit
    ctx.drawImage(media, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  }

  window.KaraokeFilm = {
    async boot(project) {
      const canvas = document.getElementById('film')
      const ctx = canvas.getContext('2d', { alpha: false })
      const W = project.width || 1920
      const H = project.height || 1080
      canvas.width = W
      canvas.height = H
      const plates = {}
      const videos = {}
      const missing = []

      await Promise.all((project.assets || []).map(async (asset) => {
        try {
          if (asset.kind === 'still') plates[asset.id] = await loadImage(asset.src)
          if (asset.kind === 'clip') videos[asset.id] = await loadVideo(asset.src)
        } catch (error) {
          missing.push(String(error.message || error))
        }
      }))

      if (window.SingAlong?.loadFonts) {
        await window.SingAlong.loadFonts({ font: '"Be Vietnam Pro", sans-serif', mono: '"IBM Plex Mono", monospace' })
      }

      const lines = (project.lyrics || []).map((line) => ({
        text: line.text,
        chorus: !!line.chorus,
        w: (line.w || []).map((word) => ({ w: word.w, fs: word.fs, fe: word.fe })),
      }))

      const style = project.lyricStyle || 'bounce-ball'
      const sing = window.SingAlong.create({
        beat: project.beat || 0.5,
        font: '"Be Vietnam Pro", sans-serif',
        lines,
        instrumental: Array.isArray(project.instrumental) ? project.instrumental : [],
        brand: project.brand || 'B# Production',
        intro: { from: Math.min(8, Math.max(2, (lines[0]?.w?.[0]?.fs || 12) - 8)) },
        autoBreaks: true,
        colors: {
          unsung: '#f4ead6',
          sung: ['#fff8ea', '#d7b07a', '#8a4b2a'],
          ball: style === 'fill-sweep' ? 'rgba(255,36,36,0)' : '#ff2424',
        },
      })

      const shotAt = (t) => {
        const shots = project.shots || []
        for (let i = shots.length - 1; i >= 0; i -= 1) {
          if (t >= shots[i].from) return shots[i]
        }
        return shots[0]
      }

      const primeVideos = async (t) => {
        const shot = shotAt(t)
        const video = (shot?.plate && videos[shot.plate]) || Object.values(videos)[0] || null
        if (!video) return
        const local = Math.max(0, t - shot.from)
        if (Math.abs((video.currentTime || 0) - local) > 0.04) {
          await new Promise((resolve) => {
            const done = () => { video.removeEventListener('seeked', done); resolve() }
            video.addEventListener('seeked', done)
            try { video.currentTime = Math.min(local, Math.max(0, (video.duration || local) - 0.05)) } catch { resolve() }
          })
        }
      }

      const drawPaper = () => {
        ctx.fillStyle = '#cbb892'
        ctx.fillRect(0, 0, W, H)
        ctx.fillStyle = '#b79d74'
        for (let i = 0; i < 80; i += 1) {
          ctx.globalAlpha = 0.08
          ctx.fillRect(hash(i) * W, hash(i + 19) * H, 40 + hash(i + 3) * 80, 2)
        }
        ctx.globalAlpha = 1
      }

      const drawPrint = (media, t, shot) => {
        const u = clamp((t - shot.from) / Math.max(0.001, shot.to - shot.from))
        const tilt = (hash((shot.from || 0) + 4) - 0.5) * 0.08
        ctx.save()
        ctx.translate(W / 2, H / 2 - 36)
        ctx.rotate(tilt)
        ctx.fillStyle = '#f7f1e4'
        ctx.fillRect(-620, -360, 1240, 760)
        ctx.save()
        ctx.beginPath()
        ctx.rect(-580, -320, 1160, 640)
        ctx.clip()
        if (media) coverDraw(ctx, media, -580, -320, 1160, 640, u)
        else {
          ctx.fillStyle = '#2a2118'
          ctx.fillRect(-580, -320, 1160, 640)
        }
        ctx.restore()
        ctx.restore()
      }

      const renderFrame = (t) => {
        t = clamp(t, 0, project.duration)
        drawPaper()
        const shot = shotAt(t)
        const fallback = Object.values(videos)[0] || Object.values(plates)[0] || null
        const assigned = shot?.plate ? (videos[shot.plate] || plates[shot.plate]) : null
        drawPrint(assigned || fallback, t, shot || { from: 0, to: project.duration })
        if (!shot || shot.kind === 'title' || t < 6) {
          ctx.fillStyle = 'rgba(28,20,12,0.28)'
          ctx.fillRect(0, 0, W, H)
          ctx.fillStyle = '#2a1c10'
          ctx.textAlign = 'center'
          ctx.font = '600 78px "Dancing Script", cursive'
          ctx.fillText(project.title || 'Karaoke', W / 2, 168)
          ctx.font = '500 32px "Cormorant Garamond", Georgia, serif'
          ctx.fillText(project.artist || '', W / 2, 214)
        }
        const wash = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.85)
        wash.addColorStop(0, 'rgba(40,24,10,0)')
        wash.addColorStop(1, 'rgba(40,24,10,0.28)')
        ctx.fillStyle = wash
        ctx.fillRect(0, 0, W, H)
        sing.render(ctx, t)
      }

      const renderExact = async (t) => {
        await primeVideos(t)
        renderFrame(t)
      }

      return { canvas, ctx, sing, missing, renderFrame, renderExact, shotAt }
    },
  }
})()
