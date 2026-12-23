/*
 * SingAlong — generic full-karaoke band for any B# motion film.
 *
 * Song-agnostic. A film passes its own measured lyrics, beat, palette and
 * (optionally) a count-in motif. Nothing in this file names a song.
 *
 *   <script src="/projects/_template/sing-along.js"></script>
 *   const sing = SingAlong.create({
 *     beat: 0.96,
 *     font: '"Be Vietnam Pro", sans-serif',
 *     lines: [{ text, w:[{w, fs, fe}], chorus, cont, cd, ln, slot, a, c, e, burst }],
 *     instrumental: [{ a, b }],
 *     colors: { ball, sung, unsung, ... },
 *     brand: 'B# Production',
 *     energy(t) {}, punch(t) {},
 *     // New in v2, all optional (defaults keep the older look):
 *     intro: { from: 12.4 },       // mandatory intro B# meter, see 9.1
 *     autoBreaks: true,            // meters for every gap before a count-in
 *     motif: myFilmMotif,          // per film: your own fn or a registered name ('bud' is the neutral default)
 *     provenance: { audio, kind: 'vocal-stem', flags: 0, tool },  // see 13
 *     K: { weight: 600 },          // lyric weight; px, maxW, slotY ... also here
 *     ball: false,                 // no bouncing ball
 *     underlay(ctx, t) {},         // drawn above the scrim and below the lyrics
 *     equalizer: true,             // bottom equalizer line, see 14. Then: sing.setAudioBuffer(decodedAudioBuffer)
 *   })
 *   sing.render(ctx, t)     // pure function of t
 *   sing.report()           // { errors, warnings, provenance, bands }
 *   sing.debug(ctx)         // QA overlay: lyric rows, ball zone, count-in, meter
 *   sing.setAudioBuffer(buf) // equalizer only: the decoded AudioBuffer of AUDIO_SRC
 *   sing.eq(t)              // equalizer only: band heights 0..1 at t (QA)
 *
 *   Helpers on the global:
 *   SingAlong.palette({ ink, light, accent, cool, accent2 })   // film palette -> full colors
 *   SingAlong.motifs                                           // count-in motif registry
 *   SingAlong.planSplits(ctx, klines, { font, px, maxW })      // wide lines -> split plan
 *   SingAlong.splitLines(klines, plan)                         // plan -> sequential rows
 *   SingAlong.countInStart(firstFs, beat, fps)                 // where a count-in begins
 *   SingAlong.loadFonts({ font, mono })                        // Promise, never rejects
 *
 * Lines may be fully timed (slot, a, c, e, cd, ln already set) or only words.
 * Missing page fields are filled from the rules below. Provided fields are kept.
 *
 * ---------------------------------------------------------------------------
 * STANDARD (replaces SING_ALONG_LYRIC_RULES.md)
 *
 * Deterministic 1920×1080 canvas. Every cue is a function of t. Randomness is
 * the seeded hash(). No Math.random. Frames must match on export.
 *
 * 1. Data
 *    Lyrics match the song's lyrics file: same spelling, same breaks, NFC.
 *    Word times are measured from the vocal (onset fs, end fe). Every word
 *    lands on the sung vowel, the pitch lock, not a recognizer token. An
 *    aligner time is not the onset: it often marks the release, a guess
 *    when its score is low, or the tail of the previous note. A pitch lock
 *    that starts its search at the stored time will accept that tail and
 *    keep it. If the mark sits on the end of a note, inside a note that
 *    began well before the word, or no note is there and the note starts
 *    later in the gap, the time is wrong. Do not guess a replacement. Do not shift a
 *    later chorus onto an opening. Snap cues to the nearest frame.
 *    Before handoff, run `.tools/check_sung_onsets.py` on the karaoke file.
 *    It flags those misses. It does not move the time.
 *    KLINES fields: text, slot (0 top / 1 bottom), a appear, c clear, e vocal
 *    end, cd count-in, chorus, ln lead-in dots, cont continuation, burst,
 *    w[] {w, fs, fe}.
 *    Instrumentals are {a, b} only. Never draw "Intro", "Solo", or any label.
 *    BEAT = 60 / measured BPM.
 *
 * 2. Layout
 *    Two centred rows in the lower third, one size for every line.
 *    Defaults: px 104, weight 600, letter-spacing 1px, word gap 0.3×size,
 *    maxW 1740. Never shrink and never wrap. Split a line that exceeds maxW
 *    at a phrase break into sequential rows. Parts must rebuild the original
 *    line. Only the first part may have a count-in. Continuations get no new
 *    lead-in; the ball hops onto them.
 *    Slot baselines default to [760, 988]. The gap has to hold the ball: at
 *    104px Be Vietnam Pro the ascent is about the full size, so the older
 *    [806, 998] pair leaves the ball on the other row's letters.
 *    Top row enters from above, bottom row from below.
 *    Scrim: dark gradient over the lower third while a line or meter shows.
 *    The film's own kinetic cards are not drawn in the karaoke file.
 *    Lyrics and the ball stay off faces, hair and the corner brand mark.
 *
 * 2.1 Bouncing ball — the sing-along guide
 *    The ball is how the singer follows the vocal. When a word is sung, the
 *    ball is on that word. It is not on the next word early.
 *    Landing time is the measured sung onset fs for every word. The wipe may
 *    lead by 0.1s. The ball does not.
 *    Rest: centred on the word, ballGap (10px) above the tallest mark.
 *    Radius 0.21×size. Default colour #ff2424 (a bright colour that is not
 *    the lyric fill). Films override colors.ball when the grade swallows it.
 *    Hop: one shared step. Projectile motion — constant horizontal speed,
 *    vertical motion y = chord − 4·STEP·u·(1−u), STEP 56px. Gravity is chosen
 *    so every hop rises that same height. The ball is in the air between
 *    words and touches the next word only at its onset, then squashes.
 *    Hop length is min(0.42s, max(0.12s, 0.55×gap), 0.82×gap), so a short
 *    word still gets a rest before the ball leaves.
 *    A hop between rows uses the same step and stays between the two words.
 *    A new phrase does not get the ball early. The hop onto its first word
 *    arrives at the sung onset. Until that hop, the dot stays on the previous
 *    word while that line is still up, and it stays off through a count-in
 *    once the previous line has faded. It does not drop onto the word ahead
 *    of the voice, and it does not cut across to the left edge. Each landing
 *    kicks a short dust puff, seeded by the onset.
 *    No ball during an instrumental, or after the line has faded.
 *
 * 3. Text
 *    Vietnamese diacritics must render. NFC. Split with
 *    Intl.Segmenter('vi', {granularity:'grapheme'}). Preload the font before
 *    the first frame. Outline width scales with size.
 *
 * 4. Colour roles — from the film, not fixed
 *    Unsung: warm white, dark outline.
 *    Sung: vertical accent gradient, dark outer stroke, pale inner stroke.
 *    No wipe-front bead. No accent trail above the wipe. No halo on the sung
 *    word and no chorus halo behind the line. Those read as a second guide
 *    and fight the ball.
 *    Motes are born behind the wipe, never ahead of it.
 *    Count-in motif and chorus burst use the film's colours.
 *    The count-in motif is chosen per film, never per template. Pick the
 *    icon and its colours from that film's own imagery (a lantern, a petal, a
 *    raindrop, a key, a bird, a star ...). Do not reuse the previous film's
 *    icon. The motif is four icons that wait closed and open on their beat.
 *    The default 'bud' is a neutral placeholder only. 'moon' and 'drop' are
 *    worked examples of the hook, not standards. Write your own: a function
 *    (ctx, { open, colors }) drawn at the origin, about 40px tall, where
 *    open === 0 is the waiting icon and 0 < open <= 1 is the beat animation.
 *    Pass it as `motif: fn`, or register it as SingAlong.motifs.myName = fn
 *    and pass `motif: 'myName'`. Read every colour from `colors` (sung, tint,
 *    second, scrim, meter, motif: { core, ring, ring2 }), never hard-code
 *    them. `drawMotif` still overrides everything. Default: 'bud'.
 *    SingAlong.palette({ ink, light, accent, cool, accent2 }) turns the film's
 *    own dark / light / accent / cool colours into the whole colors object
 *    (lyrics, glow, scrim, meter, pill, motif). Spread it, then override.
 *
 * 5. Line timing
 *    Normal appear: onset − 2.6s. Count-in appear: onset − 4 beats − 0.6s.
 *    A continuation row appears with its first part. A slot stays free 0.15s.
 *    Entrance ~0.28s fade and 18px settle. Waiting line alpha 0.84, scale 0.95,
 *    waking 0.3s before the lead-in.
 *    Clear: vocal end + 0.5s, fade 0.3s.
 *    Optional breathe: ~1.2% with energy, ~1% extra on the chorus punch.
 *    A highlight never starts after the sung onset. No leftover line in a
 *    break or the next section.
 *
 * 6. Wipe
 *    Mid-phrase words, including the first word of a continuation, start at
 *    fs − 0.1s. The first word of a new phrase starts on fs. The ball ignores
 *    this lead and always lands on fs.
 *    fe: if the gap to the next onset is ≤ 0.35s, fill through to that onset;
 *    otherwise word end + 0.05s. Minimum fill 0.12s.
 *    Each word bumps ~5.5% over 0.3s as its wipe starts.
 *
 * 7. Lead-ins and count-ins
 *    Count-in after a vocal gap ≥ max(3.9s, 4 beats + 0.6s). Four motif marks,
 *    default cdY 548, 78px apart, clear of the top row. They open right to
 *    left, one per beat. The last opens on the first word's onset.
 *    Lead-in dots: when the gap before a non-continuation is at least 0.6s,
 *    ln = max(1, min(3, floor((gap − 0.25) / beat))). One beat apart, last
 *    pop on the onset. A short real pause still gets one dot. A count-in
 *    does not cancel dots when ln is set. Continuations get neither.
 *    Dots measure the glyphs under them (actualBoundingBoxAscent) and ride
 *    above any stacked Vietnamese mark (a tilde on a circumflex, a hook, a
 *    capital with an accent), so they never sit on a diacritic.
 *    No first-word glow.
 *    lead: 'bar' replaces both with one bar that runs into the first word of
 *    any row after a rest of two beats (0.75s to 1s). It moves at a steady speed for up
 *    to 3s and arrives on the onset, so the singer can time the entry.
 *
 * 8. Effects
 *    Motes: min(16, 6 + 2×graphemes) per word, +3 in a chorus. Life ~1.7s.
 *    They rise 70–125px from the top row and only 16–34px from the bottom row.
 *    Chorus end: a short shimmer and a burst of petals. No trail band.
 *
 * 9. Instrumental meter
 *    No text labels. Bar defaults: 72% of the width, 28px thick, y 860.
 *    Accent fill. The white bead is not used. The brand (default
 *    "B# Production") rides the head of the fill in a dark pill. The brand
 *    text is the sung highlight (default #3aa0ff). One flame sits above the
 *    brand, centred on the wordmark. It is a single tongue, drawn from t.
 *    Another rider can take its place: bar.mascot names one in mascots.js.
 *    It is not a row of dots and not a video or GIF. Omit it when reduced
 *    motion is on. The fill hits 100% as the meter ends (the next count-in).
 *    Fade in 0.6s, out over the last 0.5s. No meter on the outro.
 *    Palette: the bar is dressed from the film, not from a house look.
 *    colors.meter = [left, right] is the fill gradient. Use that film's
 *    shadow tone to its accent so the bar belongs to the picture. meterGlow is the accent at ~0.8, pill the ink at 0.9, track the
 *    light tone at 0.22, meterBack the ink at 0.62. SingAlong.palette() sets
 *    all of these from four film colours. The meter ends on a frame boundary
 *    equal to the next line's appear time (the count-in start).
 *
 * 9.1 Intro meter (mandatory)
 *    After the title card and before the first sung line the B# meter runs,
 *    filling 0 -> 100% so it completes exactly as the first-verse count-in
 *    starts (first onset − 4 beats − 0.6s); with no count-in, as the first
 *    line appears (onset − 2.6s). The count-in then lands on the first word.
 *    Use `intro: { from }`, where from is when the title card has gone.
 *    The film's title card must clear first. If it covers the intro, shorten
 *    its hold in the karaoke copy only (fade out ~1.4s, start the meter ~0.2s
 *    after it). The report errors when the meter would be under 0.6s and
 *    warns under 2.5s. Instrumental breaks use the same bar: `autoBreaks`
 *    or hand-written {a, b}, each b = the next count-in start.
 *
 * 10. Subtle sing-along
 *    Not this engine. Keep the film's own lyric cards, show the phrase early,
 *    dim unsung words, and add a short lead-in. No meters.
 *
 * 11. Film file
 *    Karaoke is motion-karaoke.html beside motion.html. Do not edit the main
 *    film. PROJECT.tag = 'Karaoke', slug suffix -karaoke, title "(Karaoke)".
 *    Corner mark "B# PRODUCTION" at 60% opacity after the title card, drawn
 *    by the film (pass brandMark to have this engine draw it). Export button
 *    stays enabled. No MP4 unless asked. The film's own drifting overlays
 *    (dashes, lines, timers) stay out of the lower third and off the meter;
 *    move them to the top band in the karaoke copy. The Export button goes to
 *    the top-left if the corner mark sits top-right.
 *
 * 12. Checks
 *    One size. Nothing wider than maxW. Split parts rebuild the source line.
 *    Ball on the sung onset, never early, visible through every hop, staying
 *    between the two words, absent in instrumentals. `.tools/check_sung_onsets.py`
 *    reports a word whose time is the release of a note, the tail of the
 *    previous note, or a word with no note at its time. Meter has the brand
 *    in the sung colour, one flame above
 *    it, and no label. report().errors is empty and report().warnings read.
 *    The intro meter exists and ends on the first count-in. Every meter ends
 *    as a line appears. Lead-in dots clear every diacritic.
 *
 * 13. Build workflow (applies to every karaoke build)
 *    a. Files. The repo gets motion-karaoke.html and, at most, a small
 *       timing JSON and QA frames under the project's ProductionBible.
 *       No stems, no analysis audio, no copies of tools or generators, no
 *       extra assets. Vocal separation, alignment and scratch scripts live in
 *       a temp folder outside the repo; delete it when the build ends.
 *       Never delete or overwrite existing project files without asking.
 *    b. Audio. AUDIO_SRC is the project's instrumental when one exists. If
 *       not, point at the master as a stand-in and say the instrumental must
 *       be supplied. The creator supplies instrumentals; do not make them.
 *    c. Onset check. Run `.tools/check_sung_onsets.py` against the vocal stem
 *       during the build, until it reports 0 words. A full mix gives false
 *       flags. Record what it was checked against and pass it as
 *       provenance { audio, kind: 'vocal-stem' | 'full-mix', flags, tool }.
 *       Store the same note in the timing JSON. report().warnings says when
 *       provenance is missing or not a vocal stem. Words it cannot judge
 *       (legato nasals) go in the handoff as "check by ear".
 *    d. Title and intro. Section 9.1: the intro meter is part of every film.
 *    e. Faces. Capture a frame from every scene (including both halves of
 *       split frames and every portrait / close-up) with the lyric rows up
 *       and sing.debug(ctx) on. No row, ball, count-in or meter over a face,
 *       eyes or mouth. Fix by reframing that shot (zoom / focus / crop) in the
 *       karaoke copy only, and list each change in the handoff. Never edit
 *       motion.html. Record its checksum before and after.
 *    f. Fonts. Preload with SingAlong.loadFonts({ font, mono }) before frame
 *       0. The lyric weight is 600; if the film ships only 400 and 700, the
 *       browser picks 700, which is fine, and the handoff says so. The brand
 *       pill uses the mono stack; if IBM Plex Mono is not loaded it falls back
 *       to ui-monospace. Neither case is an error.
 *    g. Long lines. Use SingAlong.planSplits then splitLines: every part of a
 *       split line carries `source` = the full line, only the last part of a
 *       chorus line bursts, only the first part counts in. planSplits breaks
 *       after the lyric's own punctuation first (never inside a phrase such
 *       as "Huyền | nhiệm"), then at the longest sung pause. A repeated
 *       chorus is checked per occurrence.
 *    h. Previews on the dev server already running; do not restart it. The
 *       dev server's /@vite/client 404 is known and harmless.
 *
 * 14. Equalizer (opt-in, `equalizer: true`)
 *    Every new karaoke build wires the song's audio into the band and turns the
 *    equalizer on, unless the song asks otherwise. It is one smooth pure-white
 *    line (#ffffff, 2.4 px, soft white glow) from x = 0 to x = 1920 along the
 *    bottom: flat at y 1074 in silence or before the audio has decoded, peaks
 *    rising to about y 1051. Row 2 ink ends near y 1021, so it never touches the
 *    lyrics, the ball or the B# bar. It fades in 0.6-1.8 s and out with the
 *    film's end (last 5 s -> 1.5 s before the end).
 *    a. Wiring. The film already decodes AUDIO_SRC for its envelope: pass that
 *       AudioBuffer to sing.setAudioBuffer(buf) once it has decoded, before the
 *       film reports ready (so export frames never see the pre-decode state).
 *       Or give `equalizer: { audioBuffer: buf }`. No second fetch, no extra
 *       files. Swapping AUDIO_SRC to the instrumental re-syncs it by itself.
 *    b. Deterministic. Hann 2048 FFT of the PCM around t, six windows 20 ms
 *       apart (fast attack, smoothed release), 72 log-spaced bands 45 Hz-14 kHz
 *       (+3 dB/oct tilt), scaled by a fixed per-band reference measured once
 *       over the whole file. The picture is a function of t only: live, paused,
 *       scrubbed (?t=) and WebCodecs export all match.
 *    c. Options (all optional): equalizer: { color, lineWidth, glow, glowBlur,
 *       alpha, yBase, peakHeight, gain, bars, fMin, fMax, fadeIn: [a, b],
 *       fadeOut: [secondsBeforeEnd, ...], duration (film length; default the
 *       decoded audio length), off, audioBuffer }. Defaults are SingAlong.EQ_DEFAULTS.
 *    d. QA. ?noeq=1 hides it. sing.eq(t) returns the band heights.
 *       sing.drawEqualizer(ctx, t, alpha) draws it by hand if a film must place it
 *       in its own layer order (render() already draws it last). report() warns
 *       when it is enabled but no audio has been supplied.
 *    e. Off by default: a film that omits `equalizer` renders pixel-identically.
 * -------------------------------------------------------------------------
 */
;(() => {
  'use strict'

  const DEFAULTS = {
    width: 1920,
    height: 1080,
    fps: 24,
    font: '"Be Vietnam Pro", sans-serif',
    mono: '"IBM Plex Mono", ui-monospace, monospace',
    brand: 'B# Production',
    K: {
      px: 104,
      maxW: 1740,
      slotY: [760, 988],
      cdY: 548,
      lead: 0.1,
      ballGap: 10,
      appear: 2.6,
      countAppear: 0.6,
      countGap: 3.9,
      clear: 0.5,
      meterY: 860,
      meterW: 0.72,
      meterTh: 28,
      weight: 600,
    },
    BALL: { rEm: 0.21, hop: 0.42, step: 56, color: '#ff2424' },
    colors: {
      unsung: '#fbf8f1',
      outline: 'rgba(12,11,17,0.92)',
      inner: '#fff8ee',
      sung: ['#e7f3ff', '#3aa0ff', '#0a4ea8'],
      glow: 'rgba(40,140,255,0.55)',
      tint: [190, 220, 255],
      second: [201, 160, 168],
      scrim: '12,11,17',
      meter: ['#a07848', '#f0d7a4'],
      meterGlow: 'rgba(228,199,138,0.8)',
      countdown: '#e7f3ff',
      track: 'rgba(251,248,241,0.22)',
      meterBack: 'rgba(12,11,17,0.62)',
      pill: 'rgba(12,11,17,0.9)',
      pillText: '#3aa0ff',
    },
  }

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
  const lerp = (a, b, k) => a + (b - a) * k
  const smooth = (a, b, x) => {
    const k = clamp((x - a) / Math.max(1e-4, b - a))
    return k * k * (3 - 2 * k)
  }
  const easeOut = (k) => 1 - (1 - clamp(k)) ** 3
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
  const TAU = Math.PI * 2
  const parseColor = (c) => {
    if (Array.isArray(c)) return c.slice(0, 3)
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim())
    if (!m) return [255, 255, 255]
    const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1]
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  }
  const mixColor = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
  const hexColor = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')

  // Film palette -> the full colors object. Four colours are enough.
  //   ink    the film's darkest tone (scrim, outlines, pill)
  //   light  warm white for unsung lyrics
  //   accent the film's signature colour (sung wipe, glow, meter head, motif)
  //   cool   a shadow tone for the left end of the meter (default: ink toward accent)
  //   accent2 a second colour for sparks and petals (default: cool, lifted)
  const palette = (o = {}) => {
    const ink = parseColor(o.ink || '#0c0b11')
    const light = parseColor(o.light || '#fbf8f1')
    const acc = parseColor(o.accent || '#e8b574')
    const cool = parseColor(o.cool || hexColor(mixColor(ink, acc, 0.28)))
    const acc2 = parseColor(o.accent2 || hexColor(mixColor(cool, [255, 255, 255], 0.35)))
    const white = [255, 255, 255]
    return {
      unsung: hexColor(light),
      outline: rgba(ink, 0.92),
      inner: hexColor(mixColor(light, white, 0.5)),
      sung: [hexColor(mixColor(acc, white, 0.8)), hexColor(acc), hexColor(mixColor(acc, ink, 0.5))],
      glow: rgba(acc, 0.55),
      tint: mixColor(acc, white, 0.35).map(Math.round),
      second: acc2,
      scrim: ink.map(Math.round).join(','),
      meter: [hexColor(cool), hexColor(acc)],
      meterGlow: rgba(acc, 0.8),
      meterBack: rgba(ink, 0.62),
      track: rgba(light, 0.22),
      pill: rgba(ink, 0.9),
      pillText: hexColor(acc),
      motif: { core: [hexColor(mixColor(acc, white, 0.85)), hexColor(acc)], ring: hexColor(acc), ring2: hexColor(acc2) },
    }
  }

  /* The run-up to a line after a break. It fills at a steady speed and touches the
     first word exactly as that word is sung. right: where it ends. p: 0 to 1, above 1 it fades. */
  const leadBar = (ctx, { right, y, w, h, p, strength, fill, back }) => {
    const left = right - w
    ctx.save()
    ctx.globalAlpha = strength * clamp(p > 1 ? 1 - (p - 1) * 4 : 1)
    ctx.fillStyle = back
    ctx.beginPath()
    ctx.roundRect(left - 4, y - h / 2 - 4, w + 8, h + 8, h / 2 + 4)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.beginPath()
    ctx.roundRect(left, y - h / 2, w, h, h / 2)
    ctx.fill()
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(left, y - h / 2, Math.max(h, w * clamp(p)), h, h / 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(left + Math.max(h, w * clamp(p)) - h / 2, y, h * 0.36, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  // Seconds the bar runs for, or 0 when the pause is too short to need one. Two beats of rest is enough, a breath is not.
  const leadTime = (gap, seen, beat = 0.5) => {
    const time = Math.min(3, gap - 0.15, seen)
    // Half a tenth of slack, because times are rounded to whole frames.
    return gap + 0.05 >= clamp(2 * beat, 0.75, 1) && time >= 0.55 ? time : 0
  }

  // Particles above sung words. Each draws one shape at the origin, about r in radius.
  // ink: 'tint' film colour, 'ball' ball colour, or a fixed css colour. share: how many of the usual particles.
  const DUSTS = {
    dust: { ink: 'tint', size: 1, share: 1, glow: true, draw: (ctx, r) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill() } },
    stars: {
      ink: 'tint', size: 4.2, share: 0.6, glow: true, spin: 1.2, twinkle: true,
      draw: (ctx, r) => {
        ctx.beginPath()
        ctx.moveTo(0, -r)
        for (const [cx, cy, x, y] of [[0.12, -0.12, 1, 0], [0.12, 0.12, 0, 1], [-0.12, 0.12, -1, 0], [-0.12, -0.12, 0, -1]]) ctx.quadraticCurveTo(cx * r, cy * r, x * r, y * r)
        ctx.fill()
      },
    },
    embers: { ink: '#ff8a32', alt: '#ffd36b', size: 1.15, share: 1, glow: true, twinkle: true, sway: 1.8, lift: 1.5, draw: (ctx, r) => { ctx.beginPath(); ctx.ellipse(0, 0, r * 0.75, r * 1.35, 0, 0, Math.PI * 2); ctx.fill() } },
    bubbles: {
      ink: 'tint', size: 3.6, share: 0.6, sway: 1.6, lift: 1.2,
      draw: (ctx, r) => {
        ctx.lineWidth = Math.max(1.4, r * 0.16)
        ctx.beginPath()
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(-r * 0.35, -r * 0.35, r * 0.2, 0, Math.PI * 2)
        ctx.fill()
      },
    },
    hearts: {
      ink: 'ball', size: 3.8, share: 0.5, tilt: 0.35,
      draw: (ctx, r) => {
        ctx.beginPath()
        ctx.moveTo(0, r)
        ctx.bezierCurveTo(-r * 1.7, -r * 0.1, -r * 0.8, -r * 1.3, 0, -r * 0.45)
        ctx.bezierCurveTo(r * 0.8, -r * 1.3, r * 1.7, -r * 0.1, 0, r)
        ctx.fill()
      },
    },
    notes: {
      ink: 'tint', size: 4, share: 0.45, tilt: 0.3,
      draw: (ctx, r) => {
        ctx.lineWidth = Math.max(1.6, r * 0.18)
        ctx.beginPath()
        ctx.ellipse(-r * 0.3, r * 0.75, r * 0.46, r * 0.34, -0.35, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(r * 0.1, r * 0.7)
        ctx.lineTo(r * 0.1, -r)
        ctx.quadraticCurveTo(r * 0.2, -r * 0.45, r * 0.75, -r * 0.3)
        ctx.stroke()
      },
    },
    snow: {
      ink: '#ffffff', size: 3, share: 0.7, spin: 0.7, sway: 2, fall: true,
      draw: (ctx, r) => {
        ctx.lineWidth = Math.max(1.3, r * 0.2)
        ctx.beginPath()
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI) / 3
          ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
          ctx.lineTo(-Math.cos(a) * r, -Math.sin(a) * r)
        }
        ctx.stroke()
      },
    },
  }

  // Count-in motifs. (ctx, { open, colors }), drawn at the origin, ~40px tall.
  // open === 0 waits; 0 < open <= 1 is the beat animation. Palette only.
  const motifColors = (C) => {
    const m = C.motif || {}
    const core = m.core || ['#fff6e8', (C.sung && C.sung[1]) || '#e8b574']
    return {
      core0: core[0],
      core1: core[1] || core[0],
      ring: m.ring || (C.sung && C.sung[1]) || '#e8b574',
      ring2: m.ring2 || rgba(C.second || [255, 255, 255], 0.9),
      shade: (C.meter && C.meter[0]) || '#202830',
    }
  }
  const MOTIFS = {
    bud(g, { open, colors: C }) {
      if (open <= 0) {
        g.fillStyle = C.unsung
        g.strokeStyle = C.outline
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(0, -16)
        g.bezierCurveTo(12, -6, 10, 8, 0, 14)
        g.bezierCurveTo(-10, 8, -12, -6, 0, -16)
        g.closePath()
        g.fill()
        g.stroke()
        g.fillStyle = rgba(C.second, 1)
        g.beginPath()
        g.ellipse(0, -1, 4.5, 7, 0, 0, TAU)
        g.fill()
        return
      }
      for (let p = 0; p < 5; p++) {
        g.save()
        g.rotate((p / 5) * TAU)
        g.translate(0, -8 - 18 * open)
        g.fillStyle = p % 2 ? rgba(C.second, 0.95) : rgba(C.tint, 0.95)
        g.beginPath()
        g.ellipse(0, 0, 7, 3.5, 0, 0, TAU)
        g.fill()
        g.restore()
      }
    },
    // Worked example of a film-specific motif: a lit disc with a crescent shade, blooming into two rings.
    moon(g, { open, colors: C }) {
      const m = motifColors(C)
      if (open <= 0) {
        g.save()
        g.beginPath()
        g.arc(0, 0, 15, 0, TAU)
        const grad = g.createRadialGradient(-4, -4, 2, 0, 0, 16)
        grad.addColorStop(0, m.core0)
        grad.addColorStop(1, m.core1)
        g.fillStyle = grad
        g.fill()
        g.clip()
        g.globalAlpha *= 0.55
        g.fillStyle = m.shade
        g.beginPath()
        g.arc(7, -3, 13, 0, TAU)
        g.fill()
        g.restore()
        g.strokeStyle = C.outline
        g.lineWidth = 3
        g.beginPath()
        g.arc(0, 0, 15, 0, TAU)
        g.stroke()
        return
      }
      const k = open
      g.save()
      g.globalAlpha *= 1 - k * 0.7
      g.fillStyle = m.core0
      g.beginPath()
      g.arc(0, 0, 15 * (1 - k * 0.4), 0, TAU)
      g.fill()
      g.strokeStyle = m.ring
      g.lineWidth = 2.6 * (1 - k) + 0.8
      g.beginPath()
      g.arc(0, 0, 16 + 26 * k, 0, TAU)
      g.stroke()
      g.strokeStyle = m.ring2
      g.beginPath()
      g.arc(0, 0, 16 + 14 * k, 0, TAU)
      g.stroke()
      g.restore()
    },
    // Worked example of a film-specific motif: a drop falling into a ripple.
    drop(g, { open, colors: C }) {
      const m = motifColors(C)
      if (open <= 0) {
        g.beginPath()
        g.moveTo(0, -19)
        g.bezierCurveTo(8, -7, 12, 0, 12, 6)
        g.arc(0, 6, 12, 0, Math.PI, false)
        g.bezierCurveTo(-12, 0, -8, -7, 0, -19)
        g.closePath()
        const grad = g.createLinearGradient(0, -19, 0, 18)
        grad.addColorStop(0, m.core0)
        grad.addColorStop(1, m.core1)
        g.fillStyle = grad
        g.strokeStyle = C.outline
        g.lineWidth = 3
        g.fill()
        g.stroke()
        g.fillStyle = 'rgba(255,255,255,0.85)'
        g.beginPath()
        g.ellipse(-4, 4, 2.4, 4.2, -0.4, 0, TAU)
        g.fill()
        return
      }
      const k = open
      g.save()
      g.globalAlpha *= 1 - k * 0.6
      g.strokeStyle = m.ring
      g.lineWidth = 2.6 * (1 - k) + 0.8
      g.beginPath()
      g.ellipse(0, 12, 6 + 22 * k, 2.5 + 7 * k, 0, 0, TAU)
      g.stroke()
      g.strokeStyle = m.core0
      g.beginPath()
      g.ellipse(0, 12, 3 + 12 * k, 1.4 + 4 * k, 0, 0, TAU)
      g.stroke()
      g.fillStyle = m.core0
      for (let p = -1; p <= 1; p += 2) {
        g.beginPath()
        g.arc(p * (6 + 10 * k), 10 - 16 * k + 14 * k * k, 2.4 * (1 - k * 0.5), 0, TAU)
        g.fill()
      }
      g.restore()
    },
  }

  const countInStart = (firstFs, beat, fps = 24, K = DEFAULTS.K) =>
    Math.round((firstFs - 4 * beat - K.countAppear) * fps) / fps

  // Lines wider than one row: choose the fewest parts that fit and, among those,
  // break after the lyric's punctuation first, then where the singer pauses most. Returns { lineText: [wordIndex, ...] }.
  const PUNCT = /[,;:.!?…]$/
  const planSplits = (ctx, klines, o = {}) => {
    const px = o.px || DEFAULTS.K.px
    const maxW = (o.maxW || DEFAULTS.K.maxW) - 40
    const weight = o.weight || DEFAULTS.K.weight
    ctx.font = `${weight} ${px}px ${o.font || DEFAULTS.font}`
    ctx.letterSpacing = '1px'
    const gap = px * 0.3
    const plan = {}
    klines.forEach((L) => {
      const ws = L.w.map((wd) => ctx.measureText(String(wd.w).normalize('NFC')).width)
      const n = ws.length
      const span = (a, b) => ws.slice(a, b).reduce((x, y) => x + y, 0) + gap * Math.max(0, b - a - 1)
      if (span(0, n) <= maxW) return
      for (let k = 1; k <= 5; k++) {
        let best = null
        const pick = (cuts, from) => {
          if (cuts.length === k) {
            const c = [0, ...cuts, n]
            const ok = c.every((v, i) => i === c.length - 1 || (span(v, c[i + 1]) <= maxW && c[i + 1] - v >= Math.min(2, Math.floor(n / (k + 1)))))
            if (ok) {
              // Prefer the lyric's own punctuation (a comma ends a phrase), then the longest sung pause.
              const score = cuts.reduce((sum, x) => sum + (L.w[x].fs - L.w[x - 1].fe) + (PUNCT.test(L.w[x - 1].w) ? 2 : 0), 0)
              if (!best || score > best.score) best = { score, cuts: cuts.slice() }
            }
            return
          }
          for (let x = from; x < n; x++) { cuts.push(x); pick(cuts, x + 1); cuts.pop() }
        }
        pick([], 1)
        if (best) { plan[L.text] = best.cuts; break }
      }
    })
    ctx.letterSpacing = '0px'
    return plan
  }

  // klines [{ text, chorus, w:[{w,fs,fe}] }] + plan -> engine lines.
  const splitLines = (klines, plan = {}) => {
    const out = []
    klines.forEach((L, i) => {
      const cuts = [0, ...(plan[L.text] || []), L.w.length]
      const parts = cuts.length - 1
      const burst = !!L.chorus && !(klines[i + 1] && klines[i + 1].chorus)
      for (let p = 0; p < parts; p++) {
        const part = L.w.slice(cuts[p], cuts[p + 1])
        out.push({
          text: part.map((wd) => wd.w).join(' '),
          source: parts > 1 ? L.text : null,
          cont: p > 0,
          chorus: !!L.chorus,
          burst: burst && p === parts - 1,
          w: part.map((wd) => ({ w: wd.w, fs: wd.fs, fe: wd.fe })),
        })
      }
    })
    return out
  }

  // Preload the faces the band uses. Never rejects. Resolves { sans, mono }.
  const loadFonts = async (o = {}) => {
    const font = o.font || DEFAULTS.font
    const mono = o.mono || DEFAULTS.mono
    const weight = o.weight || DEFAULTS.K.weight
    const sample = 'Việt Nam ẫ ộ ữ ề ỷ'
    const res = { sans: false, mono: false }
    if (typeof document === 'undefined' || !document.fonts) return { sans: true, mono: true }
    const one = async (spec, text) => {
      try {
        await document.fonts.load(spec, text)
        return document.fonts.check(spec, text)
      } catch (e) {
        return false
      }
    }
    res.sans = await one(`${weight} 104px ${font}`, sample)
    res.mono = await one(`400 32px ${mono}`, 'B# Production')
    return res
  }

  const SEG = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter('vi', { granularity: 'grapheme' })
    : null
  const glyphs = (s) => {
    const text = String(s).normalize('NFC')
    return SEG ? [...SEG.segment(text)].map((g) => g.segment) : [...text]
  }

  const compile = (raw, beat, fps, K) => {
    const q = (t) => Math.round(t * fps) / fps
    const errors = []
    const countAt = Math.max(K.countGap, 4 * beat + K.countAppear)
    const lines = (raw || []).map((src, i) => {
      const w = (src.w || []).map((wd) => ({
        w: String(wd.w).normalize('NFC'),
        fs: +wd.fs,
        fe: wd.fe == null ? +wd.fs + 0.2 : +wd.fe,
      }))
      const text = (src.text != null ? String(src.text) : w.map((wd) => wd.w).join(' ')).normalize('NFC')
      if (w.length && w.map((wd) => wd.w).join(' ') !== text) {
        errors.push(`line ${i} words do not rebuild the text`)
      }
      return {
        text,
        w,
        source: src.source ? String(src.source).normalize('NFC') : null,
        slot: src.slot,
        a: src.a,
        c: src.c,
        e: src.e == null ? (w.length ? w[w.length - 1].fe : 0) : +src.e,
        cd: src.cd,
        flow: src.flow || null,
        chorus: !!src.chorus,
        ln: src.ln,
        cont: src.cont,
        burst: !!src.burst,
      }
    })

    lines.forEach((L, i) => {
      const prev = lines[i - 1]
      const on = L.w.length ? L.w[0].fs : L.e
      const prevEnd = prev ? prev.e : 0
      const gap = on - prevEnd
      if (L.cont == null) L.cont = false
      if (L.cd == null) L.cd = !L.cont && gap >= countAt
      const sectionStart = i === 0 || L.cd
      if (L.slot == null) L.slot = sectionStart || !prev ? 0 : 1 - prev.slot
      if (L.a == null) {
        let want = L.cd ? on - 4 * beat - K.countAppear : on - K.appear
        if (prev && L.cont) want = Math.min(want, prev.a)
        L.a = want
      }
      if (L.c == null) L.c = L.e + K.clear
      if (L.ln == null) {
        if (L.cont || gap < 0.6) L.ln = 0
        else L.ln = Math.max(1, Math.min(3, Math.floor((gap - 0.25) / beat)))
      }
      L.a = q(L.a)
      L.c = q(L.c)
      L.e = q(L.e)
      L.w.forEach((wd) => {
        wd.fs = q(wd.fs)
        wd.fe = q(Math.max(wd.fe, wd.fs + 0.12))
      })
    })

    // One line per row. The next line on a slot waits until the previous
    // line has finished its 0.3s fade, then 0.15s of empty row.
    const givenA = (raw || []).map((src) => src.a != null)
    const held = [null, null]
    lines.forEach((L, i) => {
      const prev = held[L.slot]
      if (!givenA[i] && prev) {
        const free = prev.c + 0.3 + 0.15
        if (L.a < free) L.a = q(free)
      }
      held[L.slot] = L
    })

    // Each split line is a run: a first part (cont false) and its continuations.
    // A repeated chorus has the same source text again, so group by run, not by text.
    const groups = []
    lines.forEach((L) => {
      if (!L.source) return
      const last = groups[groups.length - 1]
      if (L.cont && last && last.source === L.source) last.parts.push(L.text)
      else groups.push({ source: L.source, parts: [L.text] })
    })
    groups.forEach(({ parts, source }) => {
      if (parts.join(' ') !== source) errors.push(`split does not rebuild "${source}"`)
    })

    return { lines, errors }
  }

  // ---------------------------------------------------------------------------
  // Bottom equalizer (opt-in, section 14). One white spectrum line, edge to edge.
  // A pure function of t: short-time FFT of the decoded audio samples, so it is
  // identical live, paused, scrubbed (?t=) and in frame-by-frame export.
  // ---------------------------------------------------------------------------
  const EQ_DEFAULTS = {
    color: '#ffffff',
    lineWidth: 2.4,
    glow: 'rgba(255,255,255,0.55)',   // soft white glow; null / '' turns it off
    glowBlur: 8,
    alpha: 0.92,
    yBase: 1074,         // flat line in silence / before the audio has decoded (clears row 2 under-dots, ~1021)
    peakHeight: 23,      // loudest peaks rise to yBase - peakHeight (~1051)
    bars: 72,            // log-spaced analysis bands, 45 Hz .. 14 kHz, interpolated into one smooth line
    fMin: 45,
    fMax: 14000,
    fadeIn: [0.6, 1.8],              // seconds
    fadeOut: [5, 1.5],               // seconds before the end: fully faded at end - fadeOut[1]
    duration: 0,                     // film length; 0 = decoded audio length
    gain: 1,                         // >1 for taller peaks
    off: false,                      // true (or ?noeq=1) hides it
  }

  const makeEqualizer = (cfg, W) => {
    const Q = Object.assign({}, EQ_DEFAULTS, cfg && typeof cfg === 'object' ? cfg : {})
    const N = 2048, BARS = Q.bars, TAPS = 6, HOP = 0.02
    let pcm = null
    let sr = 44100
    let ref = null
    let edges = null
    let dur = 0
    const win = new Float32Array(N)
    const re = new Float32Array(N)
    const im = new Float32Array(N)
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))
    const rev = new Uint16Array(N)
    for (let i = 0, b = Math.log2(N); i < N; i++) {
      let r = 0
      for (let k = 0; k < b; k++) r |= ((i >> k) & 1) << (b - 1 - k)
      rev[i] = r
    }
    const cosT = new Float32Array(N / 2)
    const sinT = new Float32Array(N / 2)
    for (let i = 0; i < N / 2; i++) {
      cosT[i] = Math.cos((2 * Math.PI * i) / N)
      sinT[i] = -Math.sin((2 * Math.PI * i) / N)
    }
    const fft = () => {
      for (let i = 0; i < N; i++) {
        const j = rev[i]
        if (j > i) {
          let t = re[i]; re[i] = re[j]; re[j] = t
          t = im[i]; im[i] = im[j]; im[j] = t
        }
      }
      for (let size = 2; size <= N; size <<= 1) {
        const half = size >> 1
        const step = N / size
        for (let i = 0; i < N; i += size) {
          for (let j = 0, k = 0; j < half; j++, k += step) {
            const a = i + j
            const b = a + half
            const tr = re[b] * cosT[k] - im[b] * sinT[k]
            const ti = re[b] * sinT[k] + im[b] * cosT[k]
            re[b] = re[a] - tr; im[b] = im[a] - ti
            re[a] += tr; im[a] += ti
          }
        }
      }
    }
    const hz = (f) => (f * N) / sr
    // dB per band for the Hann window centred on tc seconds (zeros beyond the file)
    const bandsAt = (tc, out) => {
      const c = Math.round(tc * sr) - (N >> 1)
      for (let i = 0; i < N; i++) {
        const k = c + i
        re[i] = k >= 0 && k < pcm.length ? pcm[k] * win[i] : 0
        im[i] = 0
      }
      fft()
      for (let b = 0; b < BARS; b++) {
        const lo = edges[b]
        const hi = edges[b + 1]
        let p = 0
        let w = 0
        const i0 = Math.floor(lo)
        const i1 = Math.max(i0 + 1, Math.ceil(hi))
        for (let i = i0; i < i1; i++) {
          const ov = Math.min(hi, i + 1) - Math.max(lo, i)
          const wt = Math.max(ov, 0.25)
          p += (re[i] * re[i] + im[i] * im[i]) * wt
          w += wt
        }
        const mag = Math.sqrt(p / w) / (N / 4)   // ~1.0 for a full-scale sine
        out[b] = 20 * Math.log10(mag + 1e-7) + 3 * Math.log2((edges[b] + edges[b + 1]) / 2 / hz(1000))   // +3 dB/oct tilt
      }
    }
    const tmp = new Float32Array(BARS)
    const H = new Float32Array(BARS)
    const acc = new Float32Array(BARS)
    const cur = new Float32Array(BARS)
    const sm = new Float32Array(BARS)

    // Accepts an AudioBuffer, or { sampleRate, pcm: Float32Array } (already mono).
    const setAudioBuffer = (buf) => {
      try {
        if (!buf) { pcm = null; ref = null; return false }
        let m
        if (buf.pcm) {
          m = buf.pcm
          sr = buf.sampleRate || 44100
        } else {
          sr = buf.sampleRate
          const ch = buf.numberOfChannels
          const len = buf.length
          m = new Float32Array(len)
          for (let c = 0; c < ch; c++) {
            const d = buf.getChannelData(c)
            for (let i = 0; i < len; i++) m[i] += d[i] / ch
          }
        }
        pcm = m
        dur = m.length / sr
        edges = new Float32Array(BARS + 1)
        for (let b = 0; b <= BARS; b++) edges[b] = hz(Q.fMin * Math.pow(Q.fMax / Q.fMin, b / BARS))
        // fixed per-band reference from 160 windows spread over the whole file: one scaling for every t
        const R = new Float32Array(BARS)
        const n = 160
        const per = Array.from({ length: BARS }, () => [])
        for (let k = 0; k < n; k++) {
          bandsAt(((k + 0.5) / n) * dur, tmp)
          for (let b = 0; b < BARS; b++) per[b].push(tmp[b])
        }
        for (let b = 0; b < BARS; b++) {
          per[b].sort((x, y) => x - y)
          R[b] = per[b][Math.floor(0.9 * (n - 1))]
        }
        // 60% per band, 40% the all-band mean: keeps the song's spectral tilt
        let mean = 0
        for (let b = 0; b < BARS; b++) mean += R[b] / BARS
        for (let b = 0; b < BARS; b++) R[b] = 0.6 * R[b] + 0.4 * mean
        ref = R
        return true
      } catch (e) {
        pcm = null
        ref = null
        if (typeof console !== 'undefined') console.warn('[sing-along] equalizer disabled: ' + e.message)
        return false
      }
    }

    // Band heights 0..~1.15 at t (all zeros before the audio has decoded).
    const heights = (t) => {
      if (!pcm || !ref) { H.fill(0); return H }
      acc.fill(0)
      let wsum = 0
      for (let k = 0; k < TAPS; k++) {
        bandsAt(t - k * HOP, tmp)
        const w = Math.exp(-k / 2.2)
        wsum += w
        for (let b = 0; b < BARS; b++) {
          const v = clamp((tmp[b] - (ref[b] - 30)) / 32, 0, 1.2)
          if (k === 0) cur[b] = v
          acc[b] += v * w
        }
      }
      for (let b = 0; b < BARS; b++) sm[b] = Math.max(cur[b] * 0.9, acc[b] / wsum)   // fast attack, smoothed release
      for (let b = 0; b < BARS; b++) {
        const v = 0.25 * sm[Math.max(0, b - 1)] + 0.5 * sm[b] + 0.25 * sm[Math.min(BARS - 1, b + 1)]
        H[b] = Math.pow(clamp(v, 0, 1.15), 1.25)
      }
      return H
    }

    const hidden = () => Q.off || (typeof location !== 'undefined' && /[?&]noeq(=1|&|$)/.test(location.search || ''))

    // draw(ctx, t, alphaMul = 1): one smooth line from x = 0 to x = W.
    const draw = (ctx, t, alphaMul = 1) => {
      if (hidden()) return
      const end = Q.duration || dur || 0
      const fadeOut = end > 0 ? 1 - smooth(end - Q.fadeOut[0], end - Q.fadeOut[1], t) : 1
      const fade = Math.min(smooth(Q.fadeIn[0], Q.fadeIn[1], t), fadeOut) * alphaMul
      if (fade <= 0.01) return
      const h = heights(t)
      const P = 128
      const pts = []
      for (let j = 0; j <= P; j++) {
        const u = (j / P) * (BARS - 1)
        const i0 = Math.min(BARS - 2, Math.floor(u))
        const f = u - i0
        const v = (h[i0] * (1 - f) + h[i0 + 1] * f) * Q.gain
        pts.push([(j / P) * W, Q.yBase - Math.pow(clamp(v), 1.1) * Q.peakHeight])
      }
      ctx.save()
      ctx.globalAlpha = fade * Q.alpha
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = Q.color
      ctx.lineWidth = Q.lineWidth
      if (Q.glow) {
        ctx.shadowColor = Q.glow
        ctx.shadowBlur = Q.glowBlur
      }
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let j = 1; j < P; j++) {   // quadratic through midpoints: smooth and continuous
        ctx.quadraticCurveTo(pts[j][0], pts[j][1], (pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2)
      }
      ctx.lineTo(pts[P][0], pts[P][1])
      ctx.stroke()
      ctx.restore()
    }
    return { setAudioBuffer, heights, draw, ready: () => !!pcm, config: Q }
  }

  const create = (opts = {}) => {
    const W = opts.width || DEFAULTS.width
    const H = opts.height || DEFAULTS.height
    const fps = opts.fps || DEFAULTS.fps
    const beat = opts.beat > 0 ? opts.beat : 0.5
    const font = opts.font || DEFAULTS.font
    const mono = opts.mono || DEFAULTS.mono
    const brand = opts.brand != null ? opts.brand : DEFAULTS.brand
    // The bar's badge: { mascot, font, logo } where logo is an image or a function that returns one.
    const bar = opts.bar || {}
    const K = Object.assign({}, DEFAULTS.K, opts.K || {})
    const BALL = Object.assign({}, DEFAULTS.BALL, opts.ball || {})
    const C = Object.assign({}, DEFAULTS.colors, opts.colors || {})
    const rnd = opts.hash || hash
    const energy = opts.energy || (() => 0)
    const punch = opts.punch || (() => 0)
    const reduced = opts.reduced != null
      ? !!opts.reduced
      : (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
    const stepH = reduced ? 8 : BALL.step
    const compiled = compile(opts.lines, beat, fps, K)
    const lines = compiled.lines
    const instrumental = (opts.instrumental || []).map((I) => ({ a: +I.a, b: +I.b }))
    const errors = compiled.errors.slice()
    const warnings = []
    const qf = (t) => Math.round(t * fps) / fps
    const overlaps = (a, b) => instrumental.some((I) => I.a < b - 0.01 && I.b > a + 0.01)
    const firstLine = lines.find((L) => L.w.length)

    // Opt-in bottom equalizer: `equalizer: true` or an options object (see EQ_DEFAULTS). Omitted/false = nothing drawn.
    const eqOpt = opts.equalizer
    const eq = eqOpt ? makeEqualizer(eqOpt, W) : null
    if (eq && eqOpt && eqOpt.audioBuffer) eq.setAudioBuffer(eqOpt.audioBuffer)

    // Mandatory intro meter: from the end of the title card to the first line's appear time.
    const introOpt = opts.intro == null || opts.intro === false ? null : (typeof opts.intro === 'object' ? opts.intro : { from: +opts.intro })
    if (introOpt && firstLine) {
      const from = qf(+introOpt.from)
      const to = qf(firstLine.a)
      if (to - from < 0.6) errors.push(`intro meter would be ${(to - from).toFixed(2)}s: the title card covers the intro, shorten it in the karaoke copy`)
      else {
        if (to - from < 2.5) warnings.push(`intro meter is short (${(to - from).toFixed(2)}s)`)
        if (!overlaps(from, to)) instrumental.unshift({ a: from, b: to, intro: true })
      }
    } else if (!introOpt && !(firstLine && instrumental.some((I) => Math.abs(I.b - firstLine.a) <= 1.5 / fps && I.a < firstLine.a - 0.6))) {
      warnings.push('no intro meter: pass intro: { from } (the time the title card has cleared)')
    }

    // Optional: a meter for every gap that ends in a count-in.
    const breakOpt = opts.autoBreaks
    if (breakOpt) {
      const minLen = (typeof breakOpt === 'object' && breakOpt.min) || 3
      lines.forEach((L, i) => {
        if (!i || !L.cd || L.cont) return
        const prev = lines.slice(0, i).reduce((m, x) => (x.c > m.c ? x : m), lines[0])
        const a = qf(prev.c + 0.3 + 0.15)
        const b = qf(L.a)
        if (b - a >= minLen && !overlaps(a, b)) instrumental.push({ a, b, auto: true })
      })
      instrumental.sort((x, y) => x.a - y.a)
    }

    // Every meter ends as a line appears (the count-in start).
    instrumental.forEach((I) => {
      const hit = lines.some((L) => Math.abs(L.a - I.b) <= 1.5 / fps)
      if (!hit) warnings.push(`meter ${I.a.toFixed(2)}-${I.b.toFixed(2)} does not end as a count-in starts`)
    })

    const prov = opts.provenance || null
    if (!prov) warnings.push('no provenance: record which audio check_sung_onsets was run against')
    else if (prov.kind !== 'vocal-stem') warnings.push(`onset check ran on "${prov.kind || 'unknown'}", not a vocal stem`)

    const fontOk = () => {
      if (typeof document === 'undefined' || !document.fonts || !document.fonts.check) return true
      try { return document.fonts.check(`${K.weight} ${K.px}px ${font}`, 'Việt') } catch (e) { return true }
    }
    let widthsChecked = false

    const ballR = () => K.px * BALL.rEm
    const wipeLead = (L, i) => (i === 0 && !L.cont ? 0 : K.lead)
    const wipeStart = (L, i) => L.w[i].fs - wipeLead(L, i)
    const wordFill = (L, i, t) => {
      const a = wipeStart(L, i)
      const wd = L.w[i]
      return clamp((t - a) / Math.max(0.12, wd.fe - a))
    }
    /* flow, set per line by the film, scrolls the two rows instead of swapping lines in place:
       { enter, turn, move, leave, leaveFor }. The line comes in below over `enter` seconds from L.a,
       climbs to the top row at `turn`, and lifts away at `leave` as the next one climbs. */
    const lineVis = (L, t) => smooth(L.a, L.a + (L.flow?.enter || 0.28), t)
      * (1 - smooth(L.c, L.c + (L.flow?.leaveFor ? L.flow.leaveFor * 0.7 : 0.3), t))
    const lineY = (L, t) => {
      const F = L.flow
      if (!F) return K.slotY[L.slot]
      const [top, low] = K.slotY
      let y = top
      if (F.turn != null) y = lerp(low + 60 * (1 - smooth(L.a, L.a + F.enter, t)), top, smooth(F.turn, F.turn + F.move, t))
      return F.leave == null ? y : y - 150 * smooth(F.leave, F.leave + F.leaveFor, t)
    }

    // opts.lead: 'bar' runs a bar into the first word after a break. 'dots' counts beats instead. 'none' shows neither.
    const lead = opts.lead || 'dots'
    const runUp = new Map()
    if (lead === 'bar') {
      let sung = 0
      ;[...lines].filter((L) => L.w.length).sort((x, y) => x.w[0].fs - y.w[0].fs).forEach((L) => {
        runUp.set(L, leadTime(L.w[0].fs - sung, L.w[0].fs - L.a - 0.1, beat))
        sung = Math.max(sung, L.w[L.w.length - 1].fe)
      })
    }

    const events = []
    lines.forEach((L, li) => {
      L.w.forEach((wd, i) => {
        events.push({ li, i, land: wd.fs, phrase: i === 0 && !L.cont })
      })
    })

    const layoutLine = (ctx, L) => {
      if (L._lay) return L._lay
      const px = K.px
      ctx.font = `${K.weight} ${px}px ${font}`
      ctx.letterSpacing = '1px'
      const gap = px * 0.3
      let width = 0
      L.w.forEach((wd, i) => {
        wd._w = ctx.measureText(wd.w).width
        width += wd._w + (i ? gap : 0)
      })
      let x = (W - width) / 2
      L.w.forEach((wd) => {
        wd._x = x
        x += wd._w + gap
      })
      // Glyph extents of the first word, so lead-in dots can clear every diacritic.
      const first = L.w[0]
      if (first) {
        let acc = ''
        let x0 = 0
        first._g = glyphs(first.w).map((g) => {
          acc += g
          const x1 = ctx.measureText(acc).width
          const m = ctx.measureText(g)
          const o = { x0, x1, asc: m.actualBoundingBoxAscent || px * 0.72 }
          x0 = x1
          return o
        })
      }
      ctx.letterSpacing = '0px'
      if (!fontOk()) return { px, w: width, x0: (W - width) / 2 }
      if (width > K.maxW + 1) errors.push(`line wider than maxW (${Math.round(width)}): ${L.text}`)
      return (L._lay = { px, w: width, x0: (W - width) / 2 })
    }

    const linePose = (L, t) => {
      const on = L.w[0].fs
      const wakeAt = L.cont ? wipeStart(L, 0) - 0.3 : on - (L.cd ? 4 : Math.max(L.ln, 1)) * beat - 0.25
      const wake = smooth(wakeAt, wakeAt + 0.3, t)
      const started = t >= wipeStart(L, 0) - 0.02
      const done = t >= L.e
      const breathe = !reduced && started && !done ? 1 + 0.012 * energy(t) + (L.chorus ? 0.01 * punch(t) : 0) : 1
      const sc = (0.95 + 0.05 * wake) * breathe
      const dir = L.slot ? 1 : -1
      const rise = reduced || L.flow?.turn != null ? 0 : dir * (1 - smooth(L.a, L.a + 0.35, t)) * 18
      return { y: lineY(L, t), sc, rise, wake, wakeAt, on }
    }

    const screenPt = (pose, x, y) => {
      const sy = pose.y + pose.rise
      return [W / 2 + (x - W / 2) * pose.sc, sy + (y - pose.y) * pose.sc]
    }

    const wordRest = (ctx, ev, t) => {
      const L = lines[ev.li]
      layoutLine(ctx, L)
      const pose = linePose(L, t)
      const wd = L.w[ev.i]
      const top = pose.y - K.px * 0.92
      const [x] = screenPt(pose, wd._x + wd._w / 2, pose.y)
      const [, glyphTop] = screenPt(pose, wd._x, top)
      return [x, glyphTop - K.ballGap - ballR()]
    }

    const sungGrad = (ctx, y) => {
      const g = ctx.createLinearGradient(0, y - K.px * 0.9, 0, y + K.px * 0.15)
      const stops = C.sung
      g.addColorStop(0, stops[0])
      g.addColorStop(0.42, stops[1] || stops[0])
      g.addColorStop(1, stops[2] || stops[1] || stops[0])
      return g
    }

    const drawLine = (ctx, L, t) => {
      const vis = lineVis(L, t)
      if (vis < 0.004 || !L.w.length) return
      const lay = layoutLine(ctx, L)
      const pose = linePose(L, t)
      const px = K.px
      const y = pose.y
      ctx.save()
      ctx.globalAlpha = vis * (0.84 + 0.16 * pose.wake)
      ctx.translate(W / 2, y + pose.rise)
      ctx.scale(pose.sc, pose.sc)
      ctx.translate(-W / 2, -y)

      const run = runUp.get(L)
      if (run && t > pose.on - run && t < pose.on + 0.25) {
        const right = L.w[0]._x - px * 0.2
        const p = t < pose.on ? 1 - (pose.on - t) / run : 1 + (t - pose.on)
        leadBar(ctx, { right, y: y - px * 0.34, w: clamp(right - 30, 60, 300), h: px * 0.2, p, strength: vis, fill: C.lead || C.meter[1] || C.meter[0], back: C.outline })
      }

      if (lead === 'dots' && !L.cont && L.ln > 0 && t > pose.wakeAt - 0.2 && t < pose.on + 0.35) {
        const w0 = L.w[0]
        const ready = pose.on - L.ln * beat
        for (let k = 0; k < L.ln; k++) {
          const T = pose.on - k * beat
          const local = t - T
          if (t < ready || local > 0.16) continue
          const dx = w0._x + px * 0.14 + k * px * 0.4
          const dotR = px * 0.125
          const rel = dx - w0._x
          let asc = 0
          ;(w0._g || []).forEach((g) => {
            if (g.x1 > rel - dotR * 1.4 && g.x0 < rel + dotR * 1.4) asc = Math.max(asc, g.asc)
          })
          const dy = y - Math.max(px * (L.slot ? 0.98 : 1.12), asc + dotR + 8)
          ctx.save()
          ctx.globalAlpha = vis
          ctx.fillStyle = C.outline
          ctx.beginPath()
          ctx.arc(dx, dy, px * 0.125, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = local > 0 ? C.unsung : C.inner
          ctx.beginPath()
          ctx.arc(dx, dy, px * 0.09 * (local > 0 ? 1 + local * 4 : 1), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }

      ctx.font = `${K.weight} ${px}px ${font}`
      ctx.letterSpacing = '1px'
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'left'
      ctx.lineJoin = 'round'
      L.w.forEach((wd, i) => {
        const f = wordFill(L, i, t)
        const bumpT = clamp((t - wipeStart(L, i)) / 0.3)
        const scb = 1 + (reduced ? 0 : 0.055 * Math.sin(Math.PI * bumpT) * (f > 0 ? 1 : 0))
        const cx = wd._x + wd._w / 2
        ctx.save()
        ctx.translate(cx, y)
        ctx.scale(scb, scb)
        ctx.translate(-cx, -y)
        if (f < 1) {
          ctx.lineWidth = px * 0.11
          ctx.strokeStyle = C.outline
          ctx.strokeText(wd.w, wd._x, y)
          ctx.fillStyle = C.unsung
          ctx.fillText(wd.w, wd._x, y)
        }
        if (f > 0) {
          const wx = wd._x - px * 0.06 + (wd._w + px * 0.12) * f
          ctx.save()
          ctx.beginPath()
          ctx.rect(wd._x - px * 0.25, y - px * 1.25, Math.max(0, wx - (wd._x - px * 0.25)), px * 1.7)
          ctx.clip()
          if (!reduced) {
            ctx.shadowColor = C.glow
            ctx.shadowBlur = 18
          }
          ctx.lineWidth = px * 0.15
          ctx.strokeStyle = C.outline
          ctx.strokeText(wd.w, wd._x, y)
          ctx.shadowBlur = 0
          ctx.lineWidth = px * 0.07
          ctx.strokeStyle = C.inner
          ctx.strokeText(wd.w, wd._x, y)
          ctx.fillStyle = sungGrad(ctx, y)
          ctx.fillText(wd.w, wd._x, y)
          ctx.restore()
        }
        ctx.restore()

        drawTrail(ctx, { text: wd.w, seed: wd.fs, x: wd._x, y, w: wd._w, px, from: wipeStart(L, i), to: wd.fe, done: f, vis, low: !!L.slot, chorus: L.chorus }, t)
      })

      if (L.burst && t > L.e && t < L.e + 1.8 && !reduced) {
        const sweep = (t - L.e) / 0.7
        if (sweep < 1) {
          const sx = lay.x0 + (lay.w + 80) * sweep
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const g = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0)
          g.addColorStop(0, 'rgba(255,246,234,0)')
          g.addColorStop(0.5, 'rgba(255,246,234,0.45)')
          g.addColorStop(1, 'rgba(255,246,234,0)')
          ctx.fillStyle = g
          L.w.forEach((wd) => ctx.fillText(wd.w, wd._x, y))
          ctx.restore()
        }
        const p = (t - L.e) / 1.8
        for (let k = 0; dust && k < 16; k++) {
          const h1 = rnd(L.e * 7.3 + k)
          const h2 = rnd(L.e * 3.1 + k * 1.7)
          const ang = -Math.PI / 2 + (h1 - 0.5) * 2.2
          const sp = (90 + 140 * h2) * easeOut(p)
          const ox = lay.x0 + lay.w * (0.2 + 0.6 * h2)
          const oy = y - px * 0.4
          const bx = ox + Math.cos(ang) * sp
          const by = oy + Math.sin(ang) * sp + p * p * 36
          if (dust !== DUSTS.dust) {
            stamp(ctx, bx, by, (1 + h1) * 2.6 * dust.size, dustInk(k % 3 ? 0 : 1), vis * (1 - p) * 0.9, (dust.spin || dust.tilt || 0) * (p * 3 + k))
            continue
          }
          ctx.save()
          ctx.globalAlpha = vis * (1 - p) * 0.85
          ctx.translate(bx, by)
          ctx.rotate(ang + p * 3)
          ctx.fillStyle = k % 3 ? rgba(C.second, 1) : rgba(C.tint, 1)
          ctx.beginPath()
          ctx.ellipse(0, 0, 8 + 5 * h1, 4, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }
      ctx.letterSpacing = '0px'
      ctx.restore()
    }

    const dust = opts.dust === 'none' || opts.dust === false ? null : DUSTS[opts.dust] || DUSTS.dust
    const dustInk = (pick) => {
      if (dust.ink === 'tint') return rgba(pick > 0.8 ? C.second : C.tint, 1)
      if (dust.ink === 'ball') return C.ball || BALL.color
      return pick > 0.6 && dust.alt ? dust.alt : dust.ink
    }
    const stamp = (ctx, x, y, r, shade, strength, turn = 0) => {
      ctx.save()
      ctx.globalAlpha = clamp(strength)
      ctx.translate(x, y)
      if (turn) ctx.rotate(turn)
      ctx.fillStyle = shade
      ctx.strokeStyle = shade
      ctx.lineCap = 'round'
      dust.draw(ctx, r)
      ctx.restore()
    }

    /* The particles that lift off one word as it is sung. done is how much of it is sung, vis how visible its line is.
       film-runtime.js calls this for the animations it draws itself. */
    const drawTrail = (ctx, { text, seed, x, y, w, px, from, to, done, vis, low, chorus }, t) => {
      if (done <= 0 || vis <= 0 || reduced || !dust) return
      const n = Math.max(2, Math.round((Math.min(16, 6 + 2 * glyphs(text).length) + (chorus ? 3 : 0)) * dust.share))
      const life = 1.7
      const dur = Math.max(0.12, to - from)
      ctx.save()
      if (dust.glow) ctx.globalCompositeOperation = 'lighter'
      for (let k = 0; k < n; k++) {
        const h = rnd(seed * 13.7 + k * 3.1)
        const h2 = rnd(seed * 5.3 + k * 7.7)
        const h3 = rnd(seed * 2.1 + k * 1.3)
        const u = (k + 0.35 * h) / n
        if (u > done) continue
        const te = from + dur * u
        const age = (t - te) / (life * (0.75 + 0.5 * h2))
        if (age <= 0 || age >= 1) continue
        const rise = (low ? 16 + 18 * h : 70 + 55 * h) * (dust.lift || 1)
        const mx = x + w * u + Math.sin(age * 4.2 + k) * (5 + 7 * h2) * (dust.sway || 1)
        const climb = dust.fall ? 1 - age * 0.9 : easeOut(Math.min(1, age))
        const my = y - px * 0.92 - climb * rise
        const al = vis * Math.sin(Math.PI * Math.min(1, age * 1.5)) * (1 - age) * (0.4 + 0.5 * h2)
        const r = 1.1 + 2.6 * h
        const shade = dustInk(h3)
        if (dust.glow) {
          ctx.globalAlpha = al * 0.35
          ctx.fillStyle = shade
          ctx.beginPath()
          ctx.arc(mx, my, r * 2.4, 0, Math.PI * 2)
          ctx.fill()
        }
        const flicker = dust.twinkle ? 0.65 + 0.35 * Math.sin(t * 11 + k * 2.3) : 1
        const turn = (dust.spin || 0) * (t + k) + (dust.tilt || 0) * Math.sin(t * 2 + k)
        // Shapes need more body than specks of dust to read.
        stamp(ctx, mx, my, dust === DUSTS.dust ? r : (0.75 + 0.9 * h) * 3.2 * dust.size, shade, (dust.glow ? al : Math.min(1, al * 1.5)) * flicker, turn)
      }
      ctx.restore()
    }

    const motifFn = typeof opts.motif === 'function' ? opts.motif : (MOTIFS[opts.motif] || MOTIFS.bud)
    if (typeof opts.motif === 'string' && !MOTIFS[opts.motif]) warnings.push(`unknown motif "${opts.motif}", using bud`)
    const drawBud = (ctx, open) => {
      if (opts.drawMotif) {
        opts.drawMotif(ctx, { open, colors: C })
        return
      }
      motifFn(ctx, { open, colors: C })
    }

    const drawCountIn = (ctx, L, t) => {
      if (!L.cd || !L.w.length) return
      const on = L.w[0].fs
      const t0 = on - 4 * beat
      if (t < t0 - 0.12 || t > on + 0.22) return
      const a0 = smooth(t0 - 0.12, t0, t)
      const gap = 78
      const x0 = W / 2 - gap * 1.5
      for (let k = 0; k < 4; k++) {
        const T = on - k * beat
        const local = t - T
        if (local > 0.22) continue
        ctx.save()
        ctx.translate(x0 + k * gap, K.cdY)
        ctx.scale(1.35, 1.35)
        if (local <= 0) {
          const pulse = 1 + 0.06 * Math.sin((t * Math.PI * 2) / beat + k)
          ctx.globalAlpha = a0
          ctx.scale(pulse, pulse)
          drawBud(ctx, 0)
        } else {
          ctx.globalAlpha = (1 - local / 0.22) * a0
          drawBud(ctx, local / 0.22)
        }
        ctx.restore()
      }
    }

    const drawMeter = (ctx, I, t) => {
      const v = smooth(I.a, I.a + 0.6, t) * (1 - smooth(I.b - 0.5, I.b, t))
      if (v <= 0.01) return
      const p = clamp((t - I.a) / Math.max(1e-4, I.b - I.a))
      const w = Math.round(W * K.meterW)
      const x0 = W / 2 - w / 2
      const yy = K.meterY
      const th = K.meterTh
      ctx.save()
      ctx.globalAlpha = v
      ctx.fillStyle = C.meterBack
      ctx.beginPath()
      ctx.roundRect(x0 - 8, yy - th / 2 - 8, w + 16, th + 16, (th + 16) / 2)
      ctx.fill()
      ctx.fillStyle = C.track
      ctx.beginPath()
      ctx.roundRect(x0, yy - th / 2, w, th, th / 2)
      ctx.fill()
      const g = ctx.createLinearGradient(x0, 0, x0 + w, 0)
      g.addColorStop(0, C.meter[0])
      g.addColorStop(1, C.meter[1] || C.meter[0])
      ctx.shadowColor = C.meterGlow
      ctx.shadowBlur = reduced ? 0 : 16
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.roundRect(x0, yy - th / 2, Math.max(th, w * p), th, th / 2)
      ctx.fill()
      ctx.shadowBlur = 0
      const logo = typeof bar.logo === 'function' ? bar.logo() : bar.logo
      const mascot = bar.mascot || (brand ? 'fire' : 'none')
      const logoW = logo ? logo.naturalWidth || logo.width : 0
      const logoH = logo ? logo.naturalHeight || logo.height : 0
      const badge = brand || logoW
      let bx = x0 + clamp(w * p, th, w - th / 2)
      let top = yy - th / 2 - 6
      if (badge) {
        ctx.font = bar.font || `400 32px ${mono}`
        const tw = brand ? ctx.measureText(brand).width : 0
        const fit = logoW ? Math.min(44 / logoH, 220 / logoW) : 0
        const lw = logoW * fit
        const inner = lw + (lw && tw ? 14 : 0) + tw
        const bh = logoW ? 64 : 52
        const pw = inner + 36
        const lo = x0 + inner / 2 + 20
        const hi = x0 + w - inner / 2 - 20
        bx = lo <= hi ? clamp(x0 + w * p, lo, hi) : x0 + w / 2
        top = yy - bh / 2
        ctx.fillStyle = C.pill
        ctx.beginPath()
        ctx.roundRect(bx - pw / 2, top, pw, bh, bh / 2)
        ctx.fill()
        if (lw) ctx.drawImage(logo, bx - inner / 2, yy - (logoH * fit) / 2, lw, logoH * fit)
        if (brand) {
          ctx.fillStyle = C.pillText
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          ctx.fillText(brand, bx + inner / 2 - tw, yy)
        }
      }
      if (!reduced && mascot !== 'none' && window.KaraokeMascots) {
        ctx.save()
        ctx.translate(bx, top + 3)
        // The flame is an accent. The characters need to read from across a room.
        if (mascot !== 'fire') ctx.scale(1.5, 1.5)
        window.KaraokeMascots.draw(ctx, mascot, t, beat)
        ctx.restore()
      }
      ctx.restore()
    }

    const paintBall = (ctx, x, y, squash) => {
      const r = ballR()
      if (x < r + 8 || x > W - r - 8 || y < r || y > H - r) return
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(squash ? 1.16 : 1, squash ? 0.78 : 1)
      if (!reduced) {
        ctx.shadowColor = C.ballGlow || 'rgba(255,36,36,0.85)'
        ctx.shadowBlur = 16
      }
      ctx.fillStyle = C.ball || BALL.color
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.strokeStyle = C.ballEdge || 'rgba(40,0,0,0.8)'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.beginPath()
      ctx.arc(-r * 0.32, -r * 0.34, r * 0.28, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    const drawBall = (ctx, t) => {
      let prev = null
      let next = null
      for (const ev of events) {
        if (ev.land <= t + 1e-4) prev = ev
        else {
          next = ev
          break
        }
      }
      const toss = (a, b, u) => {
        const lift = 4 * stepH * u * (1 - u)
        return [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - lift]
      }
      const hopDur = (ev, nxt) => {
        const gap = nxt.land - ev.land
        if (gap <= 0.04) return 0
        return Math.min(BALL.hop, Math.max(0.12, gap * 0.55), gap * 0.82)
      }

      const puff = (x, y, land) => {
        const age = t - land
        if (age < 0 || age > 0.42 || reduced || !dust) return
        ctx.save()
        for (let k = 0; k < (dust === DUSTS.dust ? 12 : 6); k++) {
          const h = rnd(land * 19.7 + k * 3.1)
          const h2 = rnd(land * 6.3 + k * 8.9)
          const ang = -Math.PI * 0.5 + (h - 0.5) * Math.PI * 1.35
          const sp = (dust === DUSTS.dust ? 0 : 20) + (14 + 48 * h2) * easeOut(Math.min(1, age / 0.26))
          const px = x + Math.cos(ang) * sp
          const py = y + Math.sin(ang) * sp * 0.62 + 70 * age * age
          if (dust !== DUSTS.dust) {
            stamp(ctx, px, py, (1 + h) * 1.7 * dust.size, dustInk(h2), (1 - age / 0.42) * (0.5 + 0.5 * h2), (dust.tilt || dust.spin || 0) * k)
            continue
          }
          ctx.globalAlpha = (1 - age / 0.42) * (0.35 + 0.6 * h2)
          ctx.fillStyle = h > 0.62 ? rgba(C.tint, 0.95) : 'rgba(251,248,241,0.9)'
          ctx.beginPath()
          ctx.arc(px, py, (1.1 + 2.1 * h) * (1 - age * 0.8), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      if (!prev) return
      if (next && t < next.land) {
        const alive = lineVis(lines[prev.li], t) >= 0.04
        const dur = hopDur(prev, next)
        const start = next.land - dur
        if (dur > 0 && t >= start && (alive || !next.phrase)) {
          const u = clamp((t - start) / dur)
          const a = wordRest(ctx, prev, t)
          const b = wordRest(ctx, next, t)
          const [x, y] = toss(a, b, u)
          ctx.save()
          if (lines[prev.li].flow) ctx.globalAlpha = lerp(lineVis(lines[prev.li], t), 1, u)
          paintBall(ctx, x, y, u > 0.9)
          ctx.restore()
          return
        }
        if (!alive) return
        const held = wordRest(ctx, prev, t)
        ctx.save()
        if (lines[prev.li].flow) ctx.globalAlpha = lineVis(lines[prev.li], t)
        paintBall(ctx, held[0], held[1], false)
        ctx.restore()
        puff(held[0], held[1], prev.land)
        return
      }
      if (lineVis(lines[prev.li], t) < 0.04) return
      const rest = wordRest(ctx, prev, t)
      const landed = t - prev.land
      ctx.save()
      if (lines[prev.li].flow) ctx.globalAlpha = lineVis(lines[prev.li], t)
      paintBall(ctx, rest[0], rest[1], landed >= 0 && landed < 0.07)
      ctx.restore()
      puff(rest[0], rest[1], prev.land)
    }

    const drawScrim = (ctx, t) => {
      if (opts.scrim === false) return
      let s = 0
      lines.forEach((L) => { s = Math.max(s, lineVis(L, t)) })
      instrumental.forEach((I) => {
        s = Math.max(s, smooth(I.a, I.a + 0.6, t) * (1 - smooth(I.b - 0.5, I.b, t)))
      })
      if (s < 0.01) return
      const g = ctx.createLinearGradient(0, H * 0.48, 0, H)
      g.addColorStop(0, `rgba(${C.scrim},0)`)
      g.addColorStop(0.4, `rgba(${C.scrim},${0.4 * s})`)
      g.addColorStop(1, `rgba(${C.scrim},${0.7 * s})`)
      ctx.fillStyle = g
      ctx.fillRect(0, H * 0.48, W, H * 0.52)
    }

    const drawBrandMark = (ctx, t) => {
      const mark = opts.brandMark
      if (!mark || !mark.text) return
      const a = smooth(mark.from, mark.from + 0.8, t) * (mark.opacity == null ? 0.6 : mark.opacity)
      if (a < 0.02) return
      ctx.save()
      ctx.globalAlpha = a
      ctx.fillStyle = mark.color || C.unsung
      ctx.font = `400 18px ${mono}`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'top'
      ctx.fillText(mark.text, W - 48, 36)
      ctx.restore()
    }

    const render = (ctx, t) => {
      if (!widthsChecked) {
        widthsChecked = fontOk()
        lines.forEach((L) => { if (L.w.length) layoutLine(ctx, L) })
      }
      drawScrim(ctx, t)
      if (opts.underlay) opts.underlay(ctx, t)
      instrumental.forEach((I) => drawMeter(ctx, I, t))
      if (lead === 'dots') lines.forEach((L) => drawCountIn(ctx, L, t))
      lines.forEach((L) => drawLine(ctx, L, t))
      if (opts.ball !== false) drawBall(ctx, t)
      drawBrandMark(ctx, t)
      if (eq) eq.draw(ctx, t)
    }

    const bands = () => {
      const px = K.px
      const rows = K.slotY.map((y, i) => ({ name: `row${i}`, y0: y - px * 1.25, y1: y + px * 0.3 }))
      return rows.concat([
        { name: 'ball', y0: K.slotY[0] - px * 1.25 - 2 * ballR() - 2 * K.ballGap, y1: K.slotY[0] - px * 0.9 },
        { name: 'countin', y0: K.cdY - 40, y1: K.cdY + 40 },
        { name: 'meter', y0: K.meterY - K.meterTh / 2 - 32, y1: K.meterY + K.meterTh / 2 + 32 },
      ])
    }
    // QA overlay: draw after render() while checking faces and mouths.
    const debug = (ctx) => {
      ctx.save()
      ctx.font = `400 16px ${mono}`
      bands().forEach((b, i) => {
        ctx.fillStyle = `hsla(${(i * 67) % 360},90%,60%,0.14)`
        ctx.fillRect(0, b.y0, W, b.y1 - b.y0)
        ctx.fillStyle = `hsla(${(i * 67) % 360},90%,75%,0.9)`
        ctx.fillText(b.name, 8, b.y0 + 16)
      })
      ctx.restore()
    }

    return {
      render,
      debug,
      bands,
      // For films that draw their own lyrics and only want the progress bar.
      drawTrail,
      drawBreaks: (ctx, t) => instrumental.forEach((I) => drawMeter(ctx, I, t)),
      lines,
      instrumental,
      events,
      report: () => {
        const r = { errors: errors.slice(), warnings: warnings.slice(), provenance: prov, bands: bands() }
        if (eq) {
          r.equalizer = { ready: eq.ready() }
          if (!eq.ready()) r.warnings.push('equalizer enabled but no audio yet: call sing.setAudioBuffer(decodedAudioBuffer) once the audio has decoded')
        }
        return r
      },
      // Equalizer hooks (no-ops when `equalizer` was not passed).
      setAudioBuffer: (buf) => (eq ? eq.setAudioBuffer(buf) : false),
      drawEqualizer: (ctx, t, alpha) => { if (eq) eq.draw(ctx, t, alpha == null ? 1 : alpha) },
      eq: (t) => (eq ? Array.from(eq.heights(t)) : []),
    }
  }

  window.SingAlong = { create, compile, EQ_DEFAULTS, DEFAULTS, palette, motifs: MOTIFS, planSplits, splitLines, countInStart, leadBar, leadTime, loadFonts, version: 2 }
})()
