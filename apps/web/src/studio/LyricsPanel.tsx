import { ArrowUturnLeftIcon, Bars2Icon, DocumentArrowUpIcon, HandRaisedIcon, MicrophoneIcon, PlusIcon, SparklesIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { LyricLine, ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Input, Select, Textarea } from '@/components/ui/input'
import { clock } from '@/lib/api'
import { cn } from '@/lib/utils'
import { addLine, joinNext, lineStart, moveLine, moveWord, needsCheck, setLineText, splitLine, tapWord } from './lyrics-edit'
import { hasFiles, JobStrip, Section } from './parts'
import { useAt, type Transport } from './transport'
import type { Studio } from './useStudio'

export const LINE_TYPE = 'application/x-karaoke-line'
const WORD_TYPE = 'application/x-karaoke-word'
export type WordPick = { li: number; wi: number } | null

type Props = { studio: Studio; transport: Transport; ai: boolean; pick: WordPick; onPick: (pick: WordPick) => void }

const jobLabels = {
  parse: 'Tidying the lyrics and matching them to the vocal',
  align: 'Matching every word to the vocal',
  transcribe: 'Listening and writing the words down',
  separate: 'Splitting the song into stems',
  produce: 'The AI director is working',
  build: 'Building',
}

const PasteLyrics = ({ studio, ai, onDone }: { studio: Studio; ai: boolean; onDone?: () => void }) => {
  const doc = studio.doc as ProjectDoc
  const [text, setText] = useState('')
  const [useAi, setUseAi] = useState(ai)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    const ok = await studio.parseLyrics(text, useAi && ai)
    setBusy(false)
    if (ok) onDone?.()
  }
  const readFile = async (file?: File) => { if (file) setText(await file.text()) }
  return (
    <>
      <Section title="Paste the lyrics" aside={(
        <label className="flex items-center gap-1 text-[13px] font-semibold text-lyric focus-within:underline hover:underline">
          <DocumentArrowUpIcon className="size-4" /> Open file
          <input type="file" className="sr-only" accept=".txt,.lrc,text/plain" onChange={(event) => readFile(event.target.files?.[0])} />
        </label>
      )}>
        <Textarea
          rows={11}
          aria-label="Lyrics"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onDragOver={(event) => { if (hasFiles(event)) event.preventDefault() }}
          onDrop={(event) => { if (hasFiles(event)) { event.preventDefault(); readFile(event.dataTransfer.files[0]) } }}
          placeholder={'Paste straight from any lyric or chord site.\n\n[Chorus], chords, credits and timestamps are cleaned out, and long lines are broken where a singer breathes.'}
        />
        <label className={cn('mt-3 flex items-start gap-2.5 text-[13px]', !ai && 'text-mute')}>
          <input type="checkbox" className="mt-0.5 size-4 accent-ball" checked={useAi && ai} disabled={!ai} onChange={(event) => setUseAi(event.target.checked)} />
          <span>
            <span className="flex items-center gap-1 font-semibold"><SparklesIcon className="size-4 text-lyric" /> Let AI read the sheet</span>
            <span className="text-mute">{ai ? 'Finds choruses, fixes spelling and writes out repeats. Uses credits.' : 'Add XAI_API_KEY to .env to turn this on. The built-in rules still clean the sheet.'}</span>
          </span>
        </label>
        <Button className="mt-4 w-full" disabled={!text.trim() || busy || studio.lyricsLocked} onClick={submit}>
          {busy ? 'Reading' : doc.vocalStem ? 'Add and sync to the vocal' : 'Add lyrics'}
        </Button>
        {!doc.vocalStem ? <p className="mt-2 text-[13px] text-mute">Add a vocal stem in Audio and each word is timed for you.</p> : null}
        {onDone ? <Button variant="ghost" className="mt-1 w-full" onClick={onDone}>Keep the current lyrics</Button> : null}
      </Section>
      {doc.vocalStem ? (
        <Section title="No lyrics to hand?">
          <LanguagePick studio={studio} />
          <Button variant="outline" className="mt-3 w-full" disabled={studio.lyricsLocked} onClick={() => { studio.startJob('transcribe'); onDone?.() }}>
            <MicrophoneIcon className="size-4" /> Write them down from the vocal
          </Button>
        </Section>
      ) : null}
    </>
  )
}

const LanguagePick = ({ studio }: { studio: Studio }) => (
  <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
    <span className="text-mute">Sung in</span>
    <Select value={studio.doc?.language} onChange={(event) => studio.change({ language: event.target.value })}>
      {[['auto', 'Detect'], ['vi', 'Vietnamese'], ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese'], ['ko', 'Korean'], ['ja', 'Japanese'], ['zh', 'Chinese'], ['tl', 'Tagalog']].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </Select>
  </label>
)

/* Play the song and tap once per word. */
const TapTiming = ({ studio, transport, from, onClose, onPick }: { studio: Studio; transport: Transport; from: number; onClose: () => void; onPick: (pick: WordPick) => void }) => {
  const lines = (studio.doc as ProjectDoc).lyrics
  const [index, setIndex] = useState(from)
  const flat = lines.flatMap((line, li) => line.w.map((word, wi) => ({ word, li, wi })))
  const now = flat[index]
  const state = useRef({ index, lines })
  state.current = { index, lines }
  const { change } = studio

  const tap = () => {
    const { index: i, lines: current } = state.current
    if (!transport.playing) { transport.play().catch(() => undefined); return }
    const count = current.reduce((sum, line) => sum + line.w.length, 0)
    if (i >= count) return
    change({ lyrics: tapWord(current, i, transport.time) }, 'tap')
    state.current.index = i + 1
    setIndex(i + 1)
  }
  const tapRef = useRef(tap)
  tapRef.current = tap

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return }
      if (event.code !== 'Space' && event.key.toLowerCase() !== 't') return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) tapRef.current()
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [onClose])

  useEffect(() => {
    transport.seek(Math.max(0, (flat[from]?.word.fs || 0) - 3))
    transport.play().catch(() => undefined)
    return () => transport.pause()
    // Starts once, from the word that was picked.
  }, []) // eslint-disable-line

  useEffect(() => { if (now) onPick({ li: now.li, wi: now.wi }) }, [index]) // eslint-disable-line

  const line = now ? lines[now.li] : null
  return (
    <Section title="Tap timing" aside={<Button variant="ghost" size="sm" onClick={onClose}>Done</Button>}>
      <button type="button" onClick={tap} className="flex w-full flex-col items-center gap-3 rounded-xl bg-raised px-4 py-8 text-center hover:bg-line">
        {line && now ? (
          <span className="text-xl leading-relaxed font-semibold">
            {line.w.map((word, wi) => <span key={wi} className={cn('mr-1.5 inline-block', wi < now.wi && 'text-lyric', wi === now.wi && 'rounded bg-ball px-1 text-ball-deep')}>{word.w}</span>)}
          </span>
        ) : <span className="text-lg font-semibold">That was the last word</span>}
        <span className="text-[13px] text-mute">Press Space, or tap here, as the highlighted word begins</span>
      </button>
    </Section>
  )
}

export const LyricsPanel = ({ studio, transport, ai, pick, onPick }: Props) => {
  const doc = studio.doc as ProjectDoc
  const { lyrics } = doc
  const [replacing, setReplacing] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [tapping, setTapping] = useState(false)
  const [drop, setDrop] = useState<{ li: number; wi: number } | { line: number } | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const locked = studio.lyricsLocked
  const playing = useAt(transport, (time) => {
    let found = -1
    lyrics.forEach((line, i) => { if (lineStart(line) - 0.3 <= time) found = i })
    return found
  })

  useEffect(() => {
    const target = pick?.li ?? playing
    const box = list.current?.closest<HTMLElement>('[data-panel]')
    const row = list.current?.children[target] as HTMLElement | undefined
    if (!box || !row || editing !== null || drop) return
    const [a, b] = [box.getBoundingClientRect(), row.getBoundingClientRect()]
    if (b.top < a.top + 60 || b.bottom > a.bottom - 60) box.scrollTo({ top: box.scrollTop + b.top - a.top - a.height / 3, behavior: 'smooth' })
  }, [playing, pick?.li]) // eslint-disable-line

  const save = (next: LyricLine[], merge = '') => { if (!locked && next !== lyrics) studio.change({ lyrics: next }, merge) }
  const strip = <JobStrip studio={studio} types={Object.keys(jobLabels)} labels={jobLabels} />

  if (!lyrics.length || replacing) {
    return (
      <>
        {locked ? <div className="p-4 pb-0">{strip}</div> : null}
        <PasteLyrics studio={studio} ai={ai} onDone={lyrics.length ? () => setReplacing(false) : undefined} />
      </>
    )
  }

  if (tapping) {
    const from = pick ? lyrics.slice(0, pick.li).reduce((sum, line) => sum + line.w.length, 0) + pick.wi : 0
    return <TapTiming studio={studio} transport={transport} from={from} onPick={onPick} onClose={() => setTapping(false)} />
  }

  const selected = pick && lyrics[pick.li] ? pick : null
  const doubtful = lyrics.reduce((sum, line) => sum + line.w.filter((_, wi) => needsCheck(line, wi)).length, 0)

  const overRow = (event: DragEvent<HTMLLIElement>, li: number) => {
    if (locked) return
    if (event.dataTransfer.types.includes(LINE_TYPE)) {
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      setDrop({ line: event.clientY < box.top + box.height / 2 ? li : li + 1 })
    } else if (event.dataTransfer.types.includes(WORD_TYPE)) {
      event.preventDefault()
      const words = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-word]')]
      const at = words.findIndex((el) => {
        const box = el.getBoundingClientRect()
        return event.clientY < box.bottom && event.clientX < box.left + box.width / 2
      })
      setDrop({ li, wi: at < 0 ? words.length : at })
    }
  }

  const dropped = (event: DragEvent) => {
    event.preventDefault()
    const line = event.dataTransfer.getData(LINE_TYPE)
    const word = event.dataTransfer.getData(WORD_TYPE)
    if (line && drop && 'line' in drop) {
      const from = Number(line)
      const to = drop.line > from ? drop.line - 1 : drop.line
      save(moveLine(lyrics, from, to))
      onPick({ li: to, wi: 0 })
    } else if (word && drop && 'li' in drop) {
      const [li, wi] = word.split(':').map(Number)
      save(moveWord(lyrics, [li, wi], [drop.li, drop.wi]))
      onPick(null)
    }
    setDrop(null)
  }

  return (
    <>
      <Section title="Lyrics" aside={<Button variant="ghost" size="sm" disabled={locked} onClick={() => setReplacing(true)}><ArrowUturnLeftIcon className="size-4" /> Start over</Button>}>
        {strip}
        {!locked ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1" disabled={!doc.vocalStem} title={doc.vocalStem ? undefined : 'Add a vocal stem first'} onClick={() => studio.startJob('align')}><MicrophoneIcon className="size-4" /> Sync to vocal</Button>
            <Button variant="outline" size="sm" className="flex-1" disabled={!doc.audio} onClick={() => setTapping(true)}><HandRaisedIcon className="size-4" /> Tap timing</Button>
          </div>
        ) : null}
        {doubtful && !locked ? <p className="mt-3 text-[13px] text-mute"><span className="mr-1.5 inline-block size-2 rounded-full bg-ball" />{doubtful} {doubtful === 1 ? 'word is' : 'words are'} hard to hear. Check {doubtful === 1 ? 'its' : 'their'} timing.</p> : null}
        <p className="mt-3 text-[13px] text-mute">Drag words between lines, or drag a line by its handle. Drop a line on the timeline to move it there. Double-click to retype.</p>
      </Section>
      <ol ref={list} className={cn('pb-6', locked && 'pointer-events-none opacity-50')} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDrop(null) }} onDrop={dropped}>
        {lyrics.map((line, li) => {
          const chosen = selected?.li === li
          const mark = drop && 'line' in drop && (drop.line === li ? 'top' : drop.line === lyrics.length && li === lyrics.length - 1 ? 'bottom' : null)
          return (
            <li key={li} onDragOver={(event) => overRow(event, li)}
              className={cn('relative border-l-2 border-transparent py-1.5 pr-3 pl-1', chosen ? 'bg-raised' : 'hover:bg-raised/50', playing === li && 'border-lyric')}>
              {mark ? <span className={cn('pointer-events-none absolute inset-x-2 h-0.5 bg-ball', mark === 'top' ? '-top-px' : '-bottom-px')} /> : null}
              <div className="flex items-start gap-1">
                <button type="button" draggable aria-label={`Move line ${li + 1}. Use Alt and the arrow keys.`} className="grid h-7 w-6 shrink-0 cursor-grab place-items-center text-mute hover:text-text"
                  onDragStart={(event) => { event.dataTransfer.setData(LINE_TYPE, String(li)); event.dataTransfer.effectAllowed = 'move' }}
                  onDragEnd={() => setDrop(null)}
                  onClick={() => onPick({ li, wi: 0 })}
                  onKeyDown={(event) => {
                    const to = event.key === 'ArrowUp' ? li - 1 : event.key === 'ArrowDown' ? li + 1 : -1
                    if (!event.altKey || to < 0 || to >= lyrics.length) return
                    event.preventDefault()
                    save(moveLine(lyrics, li, to))
                    onPick({ li: to, wi: 0 })
                    ;(event.currentTarget.closest('ol')?.children[to]?.querySelector('button') as HTMLElement | null)?.focus()
                  }}>
                  <Bars2Icon className="size-4" />
                </button>
                <button type="button" className="mt-1 w-10 shrink-0 text-left text-xs leading-5 text-mute tabular-nums hover:text-text" aria-label={`Play from line ${li + 1}`} onClick={() => transport.seek(Math.max(0, lineStart(line) - 0.4))}>{clock(lineStart(line))}</button>
                {editing === li ? (
                  <Input autoFocus className="h-8" defaultValue={line.text} aria-label={`Line ${li + 1}`}
                    onBlur={(event) => { save(setLineText(lyrics, li, event.target.value)); setEditing(null) }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                      if (event.key === 'Escape') { event.currentTarget.value = line.text; event.currentTarget.blur() }
                    }} />
                ) : (
                  <div className="flex min-w-0 flex-1 flex-wrap gap-y-0.5" onDoubleClick={() => setEditing(li)}>
                    {line.w.map((word, wi) => {
                      const here = drop && 'li' in drop && drop.li === li
                      return (
                        <button key={wi} type="button" data-word draggable
                          className={cn('relative cursor-grab rounded px-1 text-left text-sm leading-7 hover:bg-line', line.chorus && 'font-semibold', chosen && selected?.wi === wi && 'bg-lyric text-ink hover:bg-lyric')}
                          onDragStart={(event) => { event.dataTransfer.setData(WORD_TYPE, `${li}:${wi}`); event.dataTransfer.effectAllowed = 'move' }}
                          onDragEnd={() => setDrop(null)}
                          onClick={() => { onPick({ li, wi }); if (!transport.playing) transport.seek(word.fs) }}>
                          {here && drop.wi === wi ? <span className="absolute inset-y-0.5 -left-px w-0.5 bg-ball" /> : null}
                          {here && drop.wi === wi + 1 && wi === line.w.length - 1 ? <span className="absolute inset-y-0.5 -right-px w-0.5 bg-ball" /> : null}
                          {word.w}
                          {needsCheck(line, wi) ? <span className="absolute top-0.5 right-0 size-1.5 rounded-full bg-ball" /> : null}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              {chosen && editing !== li ? (
                <div className="mt-1.5 ml-7 flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" aria-pressed={Boolean(line.chorus)} className={cn('h-7 px-2', line.chorus && 'bg-line text-text')} onClick={() => save(lyrics.map((item, i) => (i === li ? { ...item, chorus: !item.chorus } : item)))}>Chorus</Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditing(li)}>Retype</Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" disabled={!selected?.wi} title="Pick the word that should start the new line" onClick={() => { save(splitLine(lyrics, li, selected?.wi || 0)); onPick({ li: li + 1, wi: 0 }) }}>Split at word</Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" disabled={li === lyrics.length - 1} onClick={() => save(joinNext(lyrics, li))}>Join next</Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { save(addLine(lyrics, li, doc.duration)); setEditing(li + 1); onPick({ li: li + 1, wi: 0 }) }}><PlusIcon className="size-3.5" /> Line</Button>
                  <Button size="sm" variant="danger" className="h-7 px-2" aria-label={`Delete line ${li + 1}`} onClick={() => { save(lyrics.filter((_, i) => i !== li)); onPick(null) }}><TrashIcon className="size-4" /></Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
    </>
  )
}
