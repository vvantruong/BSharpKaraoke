/* Cinematic karaoke film. Every frame is a function of t. */
(() => {
  'use strict'

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
  const lerp = (a, b, k) => a + (b - a) * k
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / ((b - a) || 1))
    return k * k * (3 - 2 * k)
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

  const coverDraw = (ctx, media, W, H, kb, u) => {
    const scale = lerp(kb[0], kb[3], u)
    const fx = lerp(kb[1], kb[4], u)
    const fy = lerp(kb[2], kb[5], u)
    const mw = media.videoWidth || media.naturalWidth || media.width
    const mh = media.videoHeight || media.naturalHeight || media.height
    if (!mw || !mh) return
    const fit = Math.max(W / mw, H / mh) * scale
    const dw = mw * fit
    const dh = mh * fit
    const dx = (W - dw) * fx
    const dy = (H - dh) * fy
    ctx.drawImage(media, dx, dy, dw, dh)
  }

  const lyricOptions = (project, lines) => {
    const style = project.lyricStyle || 'bounce-ball'
    return {
      beat: project.beat || 0.5,
      font: '"Be Vietnam Pro", sans-serif',
      lines,
      instrumental: Array.isArray(project.instrumental) ? project.instrumental : [],
      brand: project.brand || 'B# Production',
      intro: { from: Math.min(8, Math.max(2, (lines[0]?.w?.[0]?.fs || 12) - 8)) },
      autoBreaks: true,
      equalizer: style === 'fill-sweep',
      colors: {
        unsung: project.palette?.light || '#f3ead8',
        sung: ['#fff6e4', project.palette?.accent || '#e8c484', '#a85a32'],
        ball: style === 'fill-sweep' ? 'rgba(255,36,36,0)' : (project.palette?.ball || '#ff2424'),
      },
    }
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

      const sing = window.SingAlong.create(lyricOptions(project, lines))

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

      const renderFrame = (t) => {
        t = clamp(t, 0, project.duration)
        ctx.fillStyle = project.palette?.ink || '#100c08'
        ctx.fillRect(0, 0, W, H)
        const shot = shotAt(t)
        if (shot) {
          const u = clamp((t - shot.from) / Math.max(0.001, shot.to - shot.from))
          const fallback = Object.values(videos)[0] || Object.values(plates)[0] || null
          const assigned = shot.plate ? (videos[shot.plate] || plates[shot.plate]) : null
          const media = assigned || fallback
          if (media) coverDraw(ctx, media, W, H, shot.kb || [1.04, 0.5, 0.5, 1.12, 0.5, 0.5], u)
          const card = project.hideTitle ? null : project.titleTime || { from: 0, to: Math.min(8, project.duration * 0.12) }
          if (shot.kind === 'title' || (card && t >= card.from && t < card.to)) {
            ctx.fillStyle = 'rgba(16,12,8,0.35)'
            ctx.fillRect(0, 0, W, H)
            ctx.fillStyle = project.palette?.light || '#f3ead8'
            ctx.textAlign = 'center'
            ctx.font = '600 84px "Playfair Display", Georgia, serif'
            ctx.fillText(project.title || 'Karaoke', W / 2, H / 2 - 20)
            ctx.font = '500 36px "Cormorant Garamond", Georgia, serif'
            ctx.fillText(project.artist || '', W / 2, H / 2 + 40)
          }
          if (shot.trans === 'fade' && shot.fade > 0) {
            const fadeIn = 1 - smooth(shot.from, shot.from + shot.fade, t)
            if (fadeIn > 0) {
              ctx.globalAlpha = fadeIn
              ctx.fillStyle = '#000'
              ctx.fillRect(0, 0, W, H)
              ctx.globalAlpha = 1
            }
          }
        }
        const grain = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.8)
        grain.addColorStop(0, 'rgba(0,0,0,0)')
        grain.addColorStop(1, 'rgba(0,0,0,0.38)')
        ctx.fillStyle = grain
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
