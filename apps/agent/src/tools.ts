import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import {
  autoScenes, backdropPresets, barMascotIds, barMascots, closeScenes, defaultBackdrop, defaultBar, defaultEqualizer, defaultPalette, defaultWatermark,
  equalizerIds, equalizers, exportFormat, exportFormatIds, kenBurns, leadInIds, leadIns, lyricDustIds, lyricDusts, lyricFontIds, lyricFonts, lyricPositionIds, lyricPositions, lyricStyleIds, lyricStyles,
  makeScene, MIN_SCENE, MIN_TITLE, shotMotions, templateIds, templates, titleCard, watermarkCornerIds, type DocPatch, type ExportFormatId, type ExportParams, type ProjectDoc, type SongVersion,
} from '@bsharp/shared'
import { z } from 'zod'
import { applyFixes, reviewLyrics, weakSpots } from './lyrics.js'
import { fileUrl, type Job, type Song, type Studio } from './studio.js'

const ids = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]])
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('Colour as #rrggbb')
const themed = z.union([z.literal(''), color]).describe('Colour as #rrggbb, or empty to follow the look')
const songId = z.string().describe('The song id from list_songs or create_song')
const versionId = z.string().optional().describe('Another key of the song, from get_song or create_version. Leave out for the song itself.')
const format = ids(exportFormatIds)
const templateName = z.string().trim().min(1).max(60).optional()

/* The owner knows style templates by name, so agents pick them that way too. */
const findTemplate = async (studio: Studio, name?: string) => {
  if (!name) return undefined
  const all = await studio.templates()
  const found = all.find((item) => item.name.toLowerCase() === name.normalize('NFC').toLowerCase())
  if (!found) throw new Error(all.length ? `There is no style template called ${name}. The owner has: ${all.map((item) => item.name).join(', ')}` : 'The owner has no style templates yet')
  return found.id
}
const revision = z.number().int().describe('The revision from your latest get_song or edit. The edit is refused if the song changed since.')

const instructions = `BSharp Karaoke turns a song into a karaoke video on the owner's own computer.

If list_media shows BOT-GUIDE.md among the shared files, read it first with read_media_text. It is the full guide to these tools.

Usual order:
1. list_media shows the owner's media folder: one subfolder per song, plus shared files. If the files for a new song wait in a folder without a song_id, pass that folder to create_song. Then add_media brings files into the song. For files on your own computer, use get_upload_link instead. A song needs either one full song (role "song"), or a backing track ("instrumental") and a voice track ("vocal").
2. If you uploaded a full song, run_audio_step "separate" to split voice and band. This takes a few minutes.
3. set_lyrics with the owner's lyrics (read_media_text opens a lyrics file); they are timed to the voice for you. Only without lyrics, run_audio_step "transcribe", and proofread the result.
4. review_lyrics, then fix_lyrics for weak spots.
5. set_style, unless create_song said the song has one of the owner's style templates: then change only what the owner asks for. Optionally upload pictures or videos (role "background") and call set_backgrounds.
6. Other keys, if the owner wants them: get_audio_link gives the backing track (and the vocal). Change its pitch on your own computer WITHOUT changing speed, length or start point, and save it as WAV or FLAC. For each key, create_version with a subtitle such as "Female key (+3)", then send its file with get_upload_link or add_media and the version_id.
7. preview_frames, for the song and for a version. Look at every frame, then show them to the owner.
8. export_video, for the song and once for each version that is ready, after the frames look right. Call check_job until it is done: it returns a link to the video. Give the owner every link, and tell them what to listen for, because you cannot hear the result. If the song is edited later, its earlier videos are out of date and need exporting again.

A version holds only its subtitle and audio. Lyrics, timing, backgrounds and style belong to the song, so one edit to the song changes every version. Finish the song before making versions, because replacing its audio means the versions need new audio too.

Slow steps return a job_id at once. Call check_job until it is done. One job runs at a time, so a job may wait its turn.
Edits need the song's current revision. If an edit is refused because the song changed, the owner may be editing it: call get_song and redo your edit on top of theirs.
Do not replace the lyrics or audio of a song you did not create unless the owner asks.`

const reply = (data: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 1) }] })

const guarded = <A>(run: (args: A) => Promise<CallToolResult>) => async (args: A): Promise<CallToolResult> => {
  try {
    return await run(args)
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] }
  }
}

const versionState = (version: SongVersion) => (
  version.problem === 'no-audio' ? 'needs a backing track'
    : version.problem === 'length' ? 'its audio is no longer the same length as the song, so it needs new audio'
      : version.problem === 'master-changed' ? 'the song\'s backing track changed after this audio was made, so make it again'
        : version.lateBy ? `check it: the audio seems to start ${Math.abs(version.lateBy).toFixed(2)} seconds ${version.lateBy > 0 ? 'late' : 'early'}` : 'ready'
)

const nextStep = ({ doc, jobs, versions }: Song) => {
  if (jobs.some((job) => job.status === 'queued' || job.status === 'running')) return 'A job is still working. Call check_job.'
  if (!doc.audio) return 'Add the audio with add_media, or upload it.'
  if (!doc.vocalStem) return 'Run the separate step, or upload a vocal track, so words can be timed.'
  if (!doc.lyrics.length) return 'Add lyrics with set_lyrics, or run the transcribe step.'
  const waiting = versions.find((version) => version.problem)
  if (waiting) return `Add audio to the version "${waiting.subtitle}": ${versionState(waiting)}`
  if (weakSpots(doc)) return 'Check the weak spots with review_lyrics.'
  return 'Set the style, add versions in other keys if wanted, preview frames, then export_video.'
}

const showJob = (job: Job) => ({
  job_id: job.id, type: job.type, status: job.status, progress: Math.round(job.progress * 100) / 100,
  ...(job.error ? { error: job.error } : {}),
})

/* What a finished export is, so a link is never handed over as the wrong kind. */
const showVideo = (job: Job) => {
  const params = (job.params || {}) as ExportParams
  const made = exportFormat(params.format)
  return {
    format: made.id, picture: `${made.width} x ${made.height}`, file_type: made.ext.slice(1),
    ...(params.bytes ? { bytes: params.bytes } : {}),
    ...(made.id === 'master' ? { sound: params.lossless ? 'lossless, identical to the backing track' : 'not lossless, because the backing track was already compressed' } : {}),
  }
}

const showSong = (song: Song) => {
  const { project, doc, assets, jobs } = song
  return {
    song_id: project.id,
    revision: project.revision,
    media_folder: project.mediaFolder,
    title: doc.title,
    artist: doc.artist,
    subtitle: doc.subtitle || '',
    language: doc.language,
    duration_seconds: Math.round(doc.duration * 10) / 10,
    audio: { full_song: Boolean(doc.originalAudio), vocal: Boolean(doc.vocalStem), backing_track: Boolean(doc.instrumentalStem) },
    versions: song.versions.map((version) => ({ version_id: version.id, subtitle: version.subtitle, state: versionState(version), backing_track: version.audio?.name || null, guide_vocal: version.vocal?.name || null })),
    lyrics: { lines: doc.lyrics.length, words_to_check: weakSpots(doc) },
    style: {
      look: doc.templateId, lyric_style: doc.lyricStyle, font: doc.lyricFont, text_scale: doc.lyricScale, lyric_position: doc.lyricPosition || 'bottom', dust: doc.lyricDust, lead_in: doc.leadIn,
      equalizer: { ...defaultEqualizer, ...doc.equalizer }, palette: { ...defaultPalette, ...doc.palette },
      brand: doc.brand, credits: doc.credits || '', progress_bar: { ...defaultBar, ...doc.bar }, watermark: { ...defaultWatermark, ...doc.watermark },
      ...(doc.templateId === 'blank' ? { backdrop: { ...defaultBackdrop, ...doc.backdrop } } : {}),
    },
    plays_ai_film: (doc.filmSource || (doc.produced ? 'ai' : 'studio')) === 'ai',
    files: assets.filter((asset) => ['still', 'clip', 'logo'].includes(asset.kind)).map((asset) => ({ asset_id: asset.id, kind: { still: 'picture', clip: 'video' }[asset.kind] || asset.kind, name: asset.originalName })),
    title_card: doc.hideTitle ? 'off' : titleCard(doc) || 'on, once the song has audio',
    scenes: doc.shots.map((shot) => ({ from: shot.from, to: shot.to, asset_id: shot.plate || null })),
    recent_jobs: jobs.slice(0, 5).map(showJob),
    next_step: nextStep(song),
  }
}

/* Moments that show the most: the title, the first line, the middle and a chorus. */
const goodTimes = (doc: ProjectDoc) => {
  const mid = (line?: ProjectDoc['lyrics'][number]) => (line?.w.length ? (line.w[0].fs + line.w[line.w.length - 1].fe) / 2 : undefined)
  const picks = [
    Math.min(2.5, doc.duration * 0.05),
    mid(doc.lyrics[0]),
    mid(doc.lyrics.find((line) => line.chorus)),
    mid(doc.lyrics[Math.floor(doc.lyrics.length / 2)]) ?? doc.duration / 2,
  ]
  return [...new Set(picks.filter((time): time is number => time !== undefined && time <= doc.duration).map((time) => Math.round(time * 100) / 100))].sort((a, b) => a - b)
}

export const buildServer = (studio: Studio) => {
  const server = new McpServer({ name: 'bsharp-karaoke', version: '0.1.0' }, { instructions })
  const look = { readOnlyHint: true, openWorldHint: false }
  const edit = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  const replace = { readOnlyHint: false, destructiveHint: true, openWorldHint: false }

  server.registerTool('list_songs', {
    title: 'List songs', description: 'Every karaoke song in the owner\'s studio, newest first.', inputSchema: {}, annotations: look,
  }, guarded(async () => reply((await studio.songs()).projects.map((song) => ({
    song_id: song.id, title: song.title, artist: song.artist, duration_seconds: Math.round(song.durationMs / 1000), lyric_lines: Number(song.lines), versions: song.versions, exported: song.exported, updated: song.updatedAt,
  })))))

  server.registerTool('get_song', {
    title: 'Get song', description: 'One song\'s revision, audio, style, files, scenes, recent jobs and suggested next step. Call it before editing.', inputSchema: { song_id: songId }, annotations: look,
  }, guarded(async ({ song_id }: { song_id: string }) => reply(showSong(await studio.song(song_id)))))

  server.registerTool('create_song', {
    title: 'Create song', description: 'Start a new karaoke song. It appears in the owner\'s studio, with the style template the owner chose for new songs, or the one you name.',
    inputSchema: {
      title: z.string().trim().min(1).max(200),
      artist: z.string().max(200).default(''),
      language: z.string().max(12).optional().describe('Language of the lyrics as a code such as en or vi. Leave out to detect it.'),
      media_folder: z.string().max(200).optional().describe('A folder from list_media that has no song yet. Left out, the song gets a folder named after its title.'),
      style_template: templateName.describe('A name from list_style_templates. Left out, the song gets the owner\'s template for new songs, if there is one.'),
    },
    annotations: edit,
  }, guarded(async (args: { title: string; artist: string; language?: string; media_folder?: string; style_template?: string }) => {
    const { id, styleTemplate } = await studio.create(args.title, args.artist, args.media_folder, await findTemplate(studio, args.style_template))
    if (args.language) await studio.save(id, (await studio.song(id)).project.revision, { language: args.language })
    return reply({ ...showSong(await studio.song(id)), ...(styleTemplate ? { style_template: styleTemplate, style_note: 'This song starts with one of the owner\'s style templates. Keep it unless the owner asks for something else.' } : {}) })
  }))

  server.registerTool('list_media', {
    title: 'List media', description: 'Files in the owner\'s media folder: one subfolder per song, and shared files at the top. "added" marks files already in that song.', inputSchema: {}, annotations: look,
  }, guarded(async () => reply(await studio.media())))

  server.registerTool('read_media_text', {
    title: 'Read media text', description: 'Read a text file, such as lyrics, from the media folder.', inputSchema: { path: z.string().min(1).max(1000).describe('The path from list_media, such as My Song/lyrics.txt') }, annotations: look,
  }, guarded(async ({ path }: { path: string }) => reply(await studio.mediaText(path))))

  server.registerTool('add_media', {
    title: 'Add media', description: 'Bring files from the media folder into a song. The originals stay in place. Adding song, vocal or instrumental again replaces that audio. With a version_id, only vocal and instrumental work, and they become that version\'s audio.',
    inputSchema: {
      song_id: songId, version_id: versionId,
      files: z.array(z.object({
        path: z.string().min(1).max(1000).describe('The path from list_media, such as My Song/song.mp3'),
        role: z.enum(['song', 'vocal', 'instrumental', 'background', 'logo']).describe('song: the full mix. vocal: voice only. instrumental: backing track. background: picture or video. logo: PNG, JPG or WebP.'),
      })).min(1).max(30),
    },
    annotations: edit,
  }, guarded(async (args: { song_id: string; version_id?: string; files: { path: string; role: string }[] }) => {
    const results = []
    for (const file of args.files) {
      results.push(await studio.addMedia(args.song_id, file.path, file.role, args.version_id).then(({ id }) => ({ ...file, asset_id: id }), (error: Error) => ({ ...file, error: error.message })))
    }
    const song = await studio.song(args.song_id)
    const version = song.versions.find((item) => item.id === args.version_id)
    return reply({ files: results, revision: song.project.revision, ...(version ? { version_state: versionState(version) } : {}) })
  }))

  server.registerTool('get_upload_link', {
    title: 'Get upload link', description: 'For a file on your own computer, not in the media folder. A link that takes one file for a song. It works once, for an hour. Send the file as the raw request body with PUT. Up to 100 MB; larger files have to go through the media folder.',
    inputSchema: {
      song_id: songId, version_id: versionId,
      filename: z.string().min(1).max(200).describe('Name with extension, such as song.mp3'),
      role: z.enum(['song', 'vocal', 'instrumental', 'background', 'logo']).describe('song: the full mix. vocal: voice only. instrumental: backing track. background: picture or video. logo: PNG, JPG or WebP.'),
    },
    annotations: edit,
  }, guarded(async (args: { song_id: string; version_id?: string; filename: string; role: string }) => {
    const { tokens, expires } = await studio.uploadLink(args.song_id, args.filename, args.role, args.version_id)
    const url = fileUrl(tokens[0])
    return reply({ url, method: 'PUT', expires: new Date(expires).toISOString(), example: `curl --fail-with-body -T ./YOUR_FILE '${url}'`, after: 'The answer holds the asset_id. Then call get_song.' })
  }))

  server.registerTool('get_audio_link', {
    title: 'Get audio link', description: 'A link, good for a day, to download the song\'s own backing track or vocal, to make other keys from it.',
    inputSchema: { song_id: songId, track: z.enum(['instrumental', 'vocal']).default('instrumental') }, annotations: look,
  }, guarded(async (args: { song_id: string; track: 'instrumental' | 'vocal' }) => {
    const { tokens, expires, bytes, seconds } = await studio.audioLink(args.song_id, args.track)
    return reply({ download_url: fileUrl(tokens[0]), bytes, song_seconds: seconds, link_expires: new Date(expires).toISOString(), note: 'Keep the length and start point exactly the same when you change the pitch.' })
  }))

  server.registerTool('create_version', {
    title: 'Create version', description: 'Add another key of the song. It shares everything with the song except its subtitle and audio. Then send its backing track with this version_id.',
    inputSchema: { song_id: songId, subtitle: z.string().trim().min(1).max(80).describe('Shown on the title card, such as Female key (+3)') }, annotations: edit,
  }, guarded(async (args: { song_id: string; subtitle: string }) => {
    const { id } = await studio.addVersion(args.song_id, args.subtitle)
    return reply({ version_id: id, revision: (await studio.song(args.song_id)).project.revision, next_step: 'Send its backing track with get_upload_link or add_media, role instrumental.' })
  }))

  server.registerTool('rename_version', {
    title: 'Rename version', description: 'Change the subtitle of a version.',
    inputSchema: { song_id: songId, version_id: z.string(), subtitle: z.string().trim().min(1).max(80) }, annotations: edit,
  }, guarded(async (args: { song_id: string; version_id: string; subtitle: string }) => {
    await studio.renameVersion(args.song_id, args.version_id, args.subtitle)
    return reply({ revision: (await studio.song(args.song_id)).project.revision })
  }))

  server.registerTool('run_audio_step', {
    title: 'Run audio step', description: 'Start slow audio work. separate: split a full song into voice and backing track. transcribe: write the lyrics down from the voice, REPLACING any lyrics. sync: time the current lyrics to the voice again, undoing manual timing.',
    inputSchema: { song_id: songId, revision, step: z.enum(['separate', 'transcribe', 'sync']) },
    annotations: replace,
  }, guarded(async (args: { song_id: string; revision: number; step: 'separate' | 'transcribe' | 'sync' }) => {
    const { jobId } = await studio.start(args.song_id, args.step === 'sync' ? 'align' : args.step, { revision: args.revision })
    return reply({ job_id: jobId, note: 'Call check_job until it is done.' })
  }))

  server.registerTool('set_lyrics', {
    title: 'Set lyrics', description: 'Replace the song\'s lyrics with pasted text, one sung line per row. Chords, headings and credits are removed. Words are then timed to the voice when there is a vocal track.',
    inputSchema: { song_id: songId, revision, text: z.string().min(1).max(60000) },
    annotations: replace,
  }, guarded(async (args: { song_id: string; revision: number; text: string }) => {
    const { jobId, revision: next, lyrics } = await studio.lyrics(args.song_id, args.revision, args.text)
    return reply({ revision: next, lines: lyrics.length, job_id: jobId, note: jobId ? 'Timing the words now. Call check_job, then review_lyrics.' : 'The times are only a guess because there is no vocal track yet. Add one, then run the sync step.' })
  }))

  server.registerTool('review_lyrics', {
    title: 'Review lyrics', description: 'Lyric lines with their times in seconds and any problems found. Long songs come in pages.',
    inputSchema: { song_id: songId, only_problems: z.boolean().default(false), from_line: z.number().int().min(1).default(1), count: z.number().int().min(1).max(100).default(60) },
    annotations: look,
  }, guarded(async (args: { song_id: string; only_problems: boolean; from_line: number; count: number }) => {
    const song = await studio.song(args.song_id)
    const lines = reviewLyrics(song.doc)
    const shown = lines.filter((line) => line.line >= args.from_line && (!args.only_problems || line.problems))
    const page = shown.slice(0, args.count)
    return reply({ revision: song.project.revision, total_lines: lines.length, lines_with_problems: lines.filter((line) => line.problems).length, lines: page, ...(shown.length > page.length ? { next_from_line: shown[page.length].line } : {}) })
  }))

  server.registerTool('fix_lyrics', {
    title: 'Fix lyrics', description: 'Correct lyric lines. Line and word numbers come from review_lyrics and always mean the numbers before this call. All fixes are saved together, or none are.',
    inputSchema: {
      song_id: songId, revision,
      fixes: z.array(z.object({
        line: z.number().int().min(1),
        text: z.string().trim().min(1).max(500).optional().describe('New words. The same number of words keeps each word\'s time.'),
        from: z.number().min(0).optional().describe('New start of the line in seconds. Without "to", the whole line moves.'),
        to: z.number().min(0).optional().describe('New end of the line. The words stretch to fit.'),
        words: z.array(z.object({ word: z.number().int().min(1), from: z.number().min(0), to: z.number().min(0) })).optional().describe('Exact times for single words'),
        chorus: z.boolean().optional(),
        remove: z.boolean().optional(),
      })).min(1).max(100),
    },
    annotations: edit,
  }, guarded(async (args: { song_id: string; revision: number; fixes: Parameters<typeof applyFixes>[1] }) => {
    const song = await studio.song(args.song_id)
    const lyrics = applyFixes(song.doc, args.fixes)
    const saved = await studio.save(args.song_id, args.revision, { lyrics })
    return reply({ revision: saved.revision, lines: lyrics.length, words_to_check: weakSpots({ ...song.doc, lyrics }) })
  }))

  server.registerTool('list_styles', {
    title: 'List styles', description: 'Every look, lyric animation, font and effect that set_style accepts.', inputSchema: {}, annotations: look,
  }, guarded(async () => {
    const names = (list: readonly { id: string; name: string }[]) => Object.fromEntries(list.map((item) => [item.id, item.name]))
    return reply({
      look: templates.map(({ id, name, description, palette }) => ({ id, name, description, palette })),
      lyric_style: lyricStyles, lyric_position: names(lyricPositions), font: names(lyricFonts), dust: names(lyricDusts), lead_in: names(leadIns),
      equalizer: names(equalizers), progress_bar_rider: names(barMascots), backdrop_ideas: backdropPresets,
    })
  }))

  server.registerTool('set_style', {
    title: 'Set style', description: 'Change how the video looks. Send only what should change. Choosing a look also applies its colours unless you send a palette.',
    inputSchema: {
      song_id: songId, revision,
      title: z.string().trim().min(1).max(200).optional(),
      artist: z.string().max(200).optional(),
      subtitle: z.string().max(80).optional().describe('For the song itself, such as Original key. Versions have their own.'),
      credits: z.string().max(200).optional().describe('One line under the artist on the title card'),
      title_card: z.boolean().optional().describe('Every song shows its title card at the start. Send false only if the owner wants none.'),
      title_time: z.object({ from: z.number().min(0), to: z.number().min(0) }).optional().describe(`When the title card shows, in seconds, at least ${MIN_TITLE} long. Without it, the first 8 seconds.`),
      look: ids(templateIds).optional(),
      lyric_style: ids(lyricStyleIds).optional(),
      font: ids(lyricFontIds).optional(),
      text_scale: z.number().min(0.6).max(1.3).optional(),
      lyric_position: ids(lyricPositionIds).optional().describe('Word pop and Full verse always use the middle of the screen'),
      dust: ids(lyricDustIds).optional(),
      lead_in: ids(leadInIds).optional(),
      palette: z.object({ ink: color, light: color, accent: color, ball: color }).partial().optional().describe('ink: background. light: waiting words. accent: sung words. ball: the ball.'),
      equalizer: z.object({ type: ids(equalizerIds), position: z.enum(['bottom', 'middle', 'top']), color: themed, size: z.number().min(0.3).max(2), opacity: z.number().min(0).max(1) }).partial().optional(),
      brand: z.string().max(60).optional().describe('Name on the progress bar and watermark'),
      logo_asset_id: z.string().optional().describe('An uploaded logo, or empty for none'),
      progress_bar: z.object({ mascot: ids(barMascotIds), font: z.enum(['mono', 'song']), hideBrand: z.boolean(), fill: themed, badge: themed, text: themed }).partial().optional(),
      watermark: z.object({ corner: ids(watermarkCornerIds), show: z.enum(['both', 'logo', 'name']), size: z.number().min(0.5).max(2), opacity: z.number().min(0).max(1) }).partial().optional(),
      backdrop: z.object({ kind: z.enum(['solid', 'linear', 'radial']), colors: z.array(color).min(1).max(3), angle: z.number().min(0).max(360), drift: z.boolean() }).partial().optional().describe('Only the blank look shows this'),
    },
    annotations: edit,
  }, guarded(async (args: StyleArgs) => {
    const { doc, assets } = await studio.song(args.song_id)
    if (args.logo_asset_id && !assets.some((asset) => asset.kind === 'logo' && asset.id === args.logo_asset_id)) throw new Error('That logo is not uploaded to this song')
    const chosen = templates.find((item) => item.id === args.look)
    const patch: DocPatch = {
      title: args.title, artist: args.artist, subtitle: args.subtitle, credits: args.credits, templateId: args.look, lyricStyle: args.lyric_style, lyricFont: args.font,
      lyricScale: args.text_scale, lyricPosition: args.lyric_position, lyricDust: args.dust, leadIn: args.lead_in, brand: args.brand, hideTitle: args.title_card === undefined ? undefined : !args.title_card, titleTime: args.title_time,
      ...(chosen ? { filmSource: 'studio' as const } : {}),
      ...(chosen || args.palette ? { palette: { ...(chosen ? chosen.palette : { ...defaultPalette, ...doc.palette }), ...args.palette } } : {}),
      ...(args.equalizer ? { equalizer: { ...defaultEqualizer, ...doc.equalizer, ...args.equalizer } } : {}),
      ...(args.progress_bar || args.logo_asset_id !== undefined ? { bar: { ...defaultBar, ...doc.bar, ...args.progress_bar, ...(args.logo_asset_id !== undefined ? { logo: args.logo_asset_id } : {}) } } : {}),
      ...(args.watermark ? { watermark: { ...defaultWatermark, ...doc.watermark, ...args.watermark } } : {}),
      ...(args.backdrop ? { backdrop: { ...defaultBackdrop, ...doc.backdrop, ...args.backdrop } } : {}),
    }
    if (!Object.values(patch).some((value) => value !== undefined)) throw new Error('Nothing to change')
    return reply({ revision: (await studio.save(args.song_id, args.revision, patch)).revision })
  }))

  server.registerTool('list_style_templates', {
    title: 'List style templates', description: 'The owner\'s own saved styles, by name. These are not the looks in list_styles: each one holds a look plus colours, lyric animation, equalizer, brand, logo and watermark.', inputSchema: {}, annotations: look,
  }, guarded(async () => reply((await studio.templates()).map((item) => ({ name: item.name, look: item.look, brand: item.brand, used_for_new_songs: item.isDefault, updated: item.updatedAt })))))

  server.registerTool('apply_style_template', {
    title: 'Apply style template', description: 'Give an existing song one of the owner\'s style templates: look, colours, lyric animation, equalizer, brand, logo and watermark. It replaces those settings, so use it only when the owner asks. Words, audio, backgrounds and title texts stay.',
    inputSchema: { song_id: songId, revision, style_template: templateName.describe('A name from list_style_templates. Left out, the template for new songs is used.') }, annotations: replace,
  }, guarded(async (args: { song_id: string; revision: number; style_template?: string }) => {
    const { name, revision: next, logoMissing } = await studio.applyTemplate(args.song_id, args.revision, await findTemplate(studio, args.style_template))
    return reply({ revision: next, style_template: name, ...(logoMissing ? { note: 'The saved logo could not be found, so the logo did not change. Tell the owner.' } : {}) })
  }))

  server.registerTool('set_backgrounds', {
    title: 'Set backgrounds', description: 'Replace the background scenes. Give asset_ids to spread pictures and videos across the song, cutting between lyric lines. Or give scenes with exact start times.',
    inputSchema: {
      song_id: songId, revision,
      asset_ids: z.array(z.string()).min(1).max(60).optional(),
      scenes: z.array(z.object({ asset_id: z.string().nullable().describe('null leaves this stretch without a picture'), from: z.number().min(0), motion: ids(shotMotions.map((item) => item.id)).optional() })).min(1).max(200).optional().describe('In time order. Each runs until the next one starts. The first one always starts the song. The title card lies over them at its own time.'),
    },
    annotations: replace,
  }, guarded(async (args: { song_id: string; revision: number; asset_ids?: string[]; scenes?: { asset_id: string | null; from: number; motion?: typeof shotMotions[number]['id'] }[] }) => {
    const { doc, assets } = await studio.song(args.song_id)
    if (Boolean(args.asset_ids) === Boolean(args.scenes)) throw new Error('Give either asset_ids or scenes')
    if (!doc.duration) throw new Error('Upload the audio first')
    const media = new Set(assets.filter((asset) => asset.kind === 'still' || asset.kind === 'clip').map((asset) => asset.id))
    const missing = (args.asset_ids || args.scenes!.map((scene) => scene.asset_id)).find((id) => id !== null && !media.has(id))
    if (missing) throw new Error(`${missing} is not a picture or video in this song`)
    let shots = args.asset_ids ? autoScenes(args.asset_ids, doc.lyrics, doc.duration) : []
    if (args.scenes) {
      const scenes = args.scenes
      scenes.forEach((scene, i) => {
        if (i && scene.from - scenes[i - 1].from < MIN_SCENE) throw new Error(`Scene ${i + 1} must start at least ${MIN_SCENE} seconds after the one before it`)
      })
      if (scenes[scenes.length - 1].from > doc.duration - MIN_SCENE) throw new Error(`The song ends at ${doc.duration.toFixed(1)} seconds`)
      const made = scenes.map((scene, i) => {
        const shot = makeScene(scene.asset_id || '', scene.from, doc.duration, i)
        return scene.motion ? { ...shot, motion: scene.motion, kb: kenBurns(scene.motion, [0.5, 0.5]) } : shot
      })
      shots = closeScenes(made, doc.duration)
    }
    const saved = await studio.save(args.song_id, args.revision, { shots })
    return reply({ revision: saved.revision, title_card: titleCard({ ...doc, shots }) || 'off', scenes: shots.map((shot) => ({ from: shot.from, to: shot.to, asset_id: shot.plate || null })) })
  }))

  server.registerTool('preview_frames', {
    title: 'Preview frames', description: 'Draw still frames from the finished video. Leave times out for the title, first line, chorus and middle. check_job returns the pictures.',
    inputSchema: { song_id: songId, version_id: versionId, times: z.array(z.number().min(0)).min(1).max(6).optional().describe('Moments in seconds') },
    annotations: edit,
  }, guarded(async (args: { song_id: string; version_id?: string; times?: number[] }) => {
    const times = args.times || goodTimes((await studio.song(args.song_id)).doc)
    return reply({ job_id: (await studio.start(args.song_id, 'preview', { times, versionId: args.version_id })).jobId, times })
  }))

  server.registerTool('export_video', {
    title: 'Export video', description: 'Make the finished video of a song, or of one version. Preview frames first. It can take several minutes, and much longer in 4K. check_job returns the download link when it is done. The video also appears in the owner\'s studio.',
    inputSchema: {
      song_id: songId, version_id: versionId,
      format: format.default('1080p').describe('master: 4K .mov with uncompressed sound, best for YouTube, a very large file. 4k: 4K MP4. 1080p: MP4, the smallest and quickest.'),
    },
    annotations: edit,
  }, guarded(async (args: { song_id: string; version_id?: string; format: ExportFormatId }) => {
    const { jobId } = await studio.start(args.song_id, 'export', { versionId: args.version_id, format: args.format })
    return reply({ job_id: jobId, format: args.format, note: 'Call check_job until it is done. An export of the same song or version in the same format that was already waiting or running is shared, not started twice.' })
  }))

  server.registerTool('check_job', {
    title: 'Check job', description: 'Progress of a job, waiting up to wait_seconds for it to finish. A finished preview returns pictures and a finished export returns a download link.',
    inputSchema: { job_id: z.string(), wait_seconds: z.number().int().min(0).max(25).default(20) },
    annotations: look,
  }, guarded(async (args: { job_id: string; wait_seconds: number }) => {
    const until = Date.now() + args.wait_seconds * 1000
    let job = await studio.job(args.job_id)
    while ((job.status === 'queued' || job.status === 'running') && Date.now() < until) {
      await new Promise((resolve) => { setTimeout(resolve, 1000) })
      job = await studio.job(args.job_id)
    }
    if (job.status === 'queued') return reply({ ...showJob(job), note: 'Waiting for its turn.' })
    if (job.status !== 'done') return reply(showJob(job))
    if (job.type !== 'preview' && job.type !== 'export') return reply({ ...showJob(job), note: 'Call get_song for the new revision.' })
    const { tokens, expires } = await studio.fileLinks(job.projectId, job.id)
    const good = new Date(expires).toISOString()
    if (job.type === 'export') return reply({ ...showJob(job), ...showVideo(job), download_url: fileUrl(tokens[0]), link_expires: good })
    const { times } = job.params as { times: number[] }
    const pictures = await Promise.all(tokens.map((token) => studio.picture(token)))
    return {
      content: [
        ...reply({ ...showJob(job), frames: tokens.map((token, i) => ({ at_seconds: times[i], url: fileUrl(token) })), links_expire: good }).content,
        ...pictures.map((data) => ({ type: 'image' as const, data, mimeType: 'image/jpeg' })),
      ],
    }
  }))

  server.registerTool('get_download_link', {
    title: 'Get download link', description: 'A fresh link, good for a day, to the newest exported video of a song or one of its versions. The answer says which format it is. Give a format to get the newest of that kind. If the song was edited after "exported", make a new one with export_video.', inputSchema: { song_id: songId, version_id: versionId, format: format.optional() }, annotations: look,
  }, guarded(async (args: { song_id: string; version_id?: string; format?: ExportFormatId }) => {
    const { jobs } = await studio.song(args.song_id)
    const job = jobs.find((item) => item.type === 'export' && item.status === 'done' && item.resultPath && ((item.params as ExportParams | null)?.versionId || '') === (args.version_id || '') && (!args.format || exportFormat((item.params as ExportParams | null)?.format).id === args.format))
    if (!job) throw new Error(`This has not been exported ${args.format ? `as ${args.format} ` : ''}yet. Use export_video.`)
    const { tokens, expires } = await studio.fileLinks(args.song_id, job.id)
    return reply({ ...showVideo(job), download_url: fileUrl(tokens[0]), exported: job.updatedAt, link_expires: new Date(expires).toISOString() })
  }))

  return server
}

type StyleArgs = {
  song_id: string
  revision: number
  title?: string
  artist?: string
  subtitle?: string
  credits?: string
  title_card?: boolean
  title_time?: { from: number; to: number }
  look?: typeof templateIds[number]
  lyric_style?: typeof lyricStyleIds[number]
  font?: typeof lyricFontIds[number]
  text_scale?: number
  lyric_position?: typeof lyricPositionIds[number]
  dust?: typeof lyricDustIds[number]
  lead_in?: typeof leadInIds[number]
  palette?: Partial<ProjectDoc['palette']>
  equalizer?: Partial<NonNullable<ProjectDoc['equalizer']>>
  brand?: string
  logo_asset_id?: string
  progress_bar?: Partial<NonNullable<ProjectDoc['bar']>>
  watermark?: Partial<NonNullable<ProjectDoc['watermark']>>
  backdrop?: Partial<NonNullable<ProjectDoc['backdrop']>>
}
