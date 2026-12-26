/* Draws a film with more pixels, for 4K export. The worker loads this before the page, and only for 4K.
   The film keeps drawing in 1920 x 1080 units. Every full-frame canvas gets SCALE times the pixels underneath, and the few
   canvas calls that count real pixels are converted here, so the looks and AI-made films need no changes.
   Small canvases, such as the ones used for blurring, keep their size, or the blur would change.
   getImageData and putImageData on a full-frame canvas are not converted. Nothing in the runtime uses them. */
(() => {
  'use strict'

  const SCALE = window.FILM_SCALE || 1
  if (SCALE === 1) return

  const Canvas = HTMLCanvasElement.prototype
  const Context = CanvasRenderingContext2D.prototype
  const native = (proto, name) => Object.getOwnPropertyDescriptor(proto, name)
  const width = native(Canvas, 'width')
  const height = native(Canvas, 'height')
  const { getContext } = Canvas
  const { setTransform, getTransform, drawImage, createPattern } = Context

  /* canvas -> the size the film believes it has, and how many real pixels are under each unit */
  const known = new WeakMap()
  const sizeOf = (canvas) => {
    if (!known.has(canvas)) {
      known.set(canvas, { w: width.get.call(canvas), h: height.get.call(canvas), scale: 1, ctx: null })
      resize(canvas)
    }
    return known.get(canvas)
  }
  const scaleOf = (source) => (source instanceof HTMLCanvasElement ? sizeOf(source).scale : 1)

  const prepare = ({ ctx, scale }) => {
    if (!ctx || scale === 1) return
    setTransform.call(ctx, scale, 0, 0, scale, 0, 0)
    ctx.imageSmoothingQuality = 'high'
  }
  /* Setting a canvas's size also clears its scale, so that is put back each time. */
  const resize = (canvas) => {
    const size = known.get(canvas)
    size.scale = size.w >= 1920 && size.h >= 1080 ? SCALE : 1
    width.set.call(canvas, size.w * size.scale)
    height.set.call(canvas, size.h * size.scale)
    prepare(size)
  }

  Object.defineProperty(Canvas, 'width', { ...width, get() { return sizeOf(this).w }, set(value) { sizeOf(this).w = Math.floor(value) || 0; resize(this) } })
  Object.defineProperty(Canvas, 'height', { ...height, get() { return sizeOf(this).h }, set(value) { sizeOf(this).h = Math.floor(value) || 0; resize(this) } })
  Canvas.getContext = function (type, ...rest) {
    const size = sizeOf(this)
    const ctx = getContext.call(this, type, ...rest)
    if (type === '2d' && ctx && !size.ctx) {
      size.ctx = ctx
      prepare(size)
    }
    return ctx
  }

  Context.setTransform = function (...args) {
    const k = scaleOf(this.canvas)
    const [a, b, c, d, e, f] = args.length >= 6 ? args : [args[0]?.a ?? 1, args[0]?.b ?? 0, args[0]?.c ?? 0, args[0]?.d ?? 1, args[0]?.e ?? 0, args[0]?.f ?? 0]
    setTransform.call(this, a * k, b * k, c * k, d * k, e * k, f * k)
  }
  Context.resetTransform = function () { this.setTransform(1, 0, 0, 1, 0, 0) }
  Context.getTransform = function () {
    const k = 1 / scaleOf(this.canvas)
    return new DOMMatrix([k, 0, 0, k, 0, 0]).multiply(getTransform.call(this))
  }

  /* Copying from a scaled canvas: the source is counted in real pixels. */
  Context.drawImage = function (source, ...args) {
    const k = scaleOf(source)
    if (k === 1) return drawImage.call(this, source, ...args)
    if (args.length === 2) return drawImage.call(this, source, ...args, sizeOf(source).w, sizeOf(source).h)
    if (args.length === 8) return drawImage.call(this, source, ...args.slice(0, 4).map((value) => value * k), ...args.slice(4))
    return drawImage.call(this, source, ...args)
  }
  Context.createPattern = function (source, repeat) {
    const pattern = createPattern.call(this, source, repeat)
    const k = scaleOf(source)
    if (pattern && k !== 1) pattern.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]))
    return pattern
  }

  /* Glows and blurs ignore the scale, so they would come out smaller. */
  for (const name of ['shadowBlur', 'shadowOffsetX', 'shadowOffsetY']) {
    const own = native(Context, name)
    Object.defineProperty(Context, name, {
      ...own,
      get() { return own.get.call(this) / scaleOf(this.canvas) },
      set(value) { own.set.call(this, value * scaleOf(this.canvas)) },
    })
  }
  const filter = native(Context, 'filter')
  if (filter) {
    const convert = (value, k) => String(value).replace(/(-?[\d.]+)px/g, (_, size) => `${size * k}px`)
    Object.defineProperty(Context, 'filter', {
      ...filter,
      get() { return convert(filter.get.call(this), 1 / scaleOf(this.canvas)) },
      set(value) { filter.set.call(this, convert(value, scaleOf(this.canvas))) },
    })
  }
})()
