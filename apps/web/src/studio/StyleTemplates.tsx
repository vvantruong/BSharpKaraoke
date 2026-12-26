import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { StyleTemplate } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import type { Studio } from './useStudio'

type Answer = { id?: string; templates: StyleTemplate[] }
const URL = '/api/style-templates'
const item = 'block w-full rounded-lg px-3 py-2 text-left text-[13px] data-focus:bg-line'

/* Named styles for any song. The one marked for new songs is also what a bot's songs start with. */
export const StyleTemplates = ({ studio }: { studio: Studio }) => {
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: ['style-templates'], queryFn: () => api<Answer>(URL) })
  const [picked, setPicked] = useState('')
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)
  const [name, setName] = useState('')
  const templates = data?.templates || []
  const chosen = templates.find((one) => one.id === picked) || templates.find((one) => one.isDefault) || templates[0]

  const act = useMutation({
    mutationFn: async ({ run }: { run: () => Promise<Answer | void>; done?: string }) => run(),
    onSuccess: (answer, { done }) => {
      if (answer) queryClient.setQueryData(['style-templates'], answer)
      if (answer?.id) setPicked(answer.id)
      setNaming(null)
      if (done) studio.say(done)
    },
    onError: (error: Error) => studio.say(error.message, true),
  })
  const send = (method: string, path: string, body?: unknown) => api<Answer>(`${URL}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })

  const startNaming = (kind: 'new' | 'rename') => { setName(kind === 'rename' ? chosen?.name || '' : ''); setNaming(kind) }
  const saveName = () => {
    const wanted = name.trim()
    if (!wanted || act.isPending) return
    if (naming === 'rename' && chosen) act.mutate({ run: () => send('PATCH', `/${chosen.id}`, { name: wanted }), done: `Renamed to ${wanted}` })
    else act.mutate({ run: async () => { await studio.flush(); return send('POST', '', { projectId: studio.id, name: wanted }) }, done: `Saved the style template ${wanted}` })
  }
  const update = (one: StyleTemplate) => {
    if (!window.confirm(`Replace the style saved in ${one.name} with this song's style? Songs that already use it do not change.`)) return
    act.mutate({ run: async () => { await studio.flush(); return send('PUT', `/${one.id}/style`, { projectId: studio.id }) }, done: `${one.name} now has this song's style` })
  }
  const remove = (one: StyleTemplate) => {
    if (!window.confirm(`Delete the style template ${one.name}? Songs that use it do not change.${one.isDefault ? ' New songs will start with the standard style.' : ''}`)) return
    act.mutate({ run: () => send('DELETE', `/${one.id}`), done: `Deleted ${one.name}` })
  }
  const forNew = (one: StyleTemplate) => act.mutate({
    run: () => send('PATCH', `/${one.id}`, { isDefault: !one.isDefault }),
    done: one.isDefault ? 'New songs will start with the standard style' : `New songs will start with ${one.name}`,
  })

  return (
    <section aria-label="Style Template" className="border-b border-line/60 px-4 py-3">
      <div className="mb-2 flex h-6 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Style Template</h2>
        {data && !naming && templates.length ? <button type="button" className="text-[13px] text-mute underline hover:text-text" onClick={() => startNaming('new')}>Save as new</button> : null}
      </div>
      {naming ? (
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); saveName() }} onKeyDown={(event) => { if (event.key === 'Escape') setNaming(null) }}>
          <Input autoFocus maxLength={60} className="h-9 min-w-0 flex-1" aria-label={naming === 'rename' ? 'New name' : 'Name of the new style template'} placeholder="Name, such as Ballad" value={name} onChange={(event) => setName(event.target.value)} />
          <Button type="submit" size="sm" className="h-9" disabled={act.isPending || !name.trim()}>{naming === 'rename' ? 'Rename' : 'Save'}</Button>
          <Button type="button" size="sm" variant="ghost" className="h-9" onClick={() => setNaming(null)}>Cancel</Button>
        </form>
      ) : chosen ? (
        <div className="flex gap-2">
          <Select className="min-w-0 flex-1" aria-label="Style template" value={chosen.id} onChange={(event) => setPicked(event.target.value)}>
            {templates.map((one) => <option key={one.id} value={one.id}>{one.name}{one.isDefault ? ' (new songs)' : ''}</option>)}
          </Select>
          <Button size="sm" variant="outline" className="h-9" title="Give this song the chosen style, equalizer, brand and logo" disabled={act.isPending} onClick={() => act.mutate({ run: () => studio.applyTemplate(chosen.id) })}>Apply</Button>
          <Menu>
            <MenuButton as={Button} size="icon" variant="outline" className="size-9" aria-label={`More for ${chosen.name}`} disabled={act.isPending}><EllipsisHorizontalIcon className="size-5" /></MenuButton>
            <MenuItems anchor="bottom end" className="z-50 mt-1 w-60 rounded-xl border border-line bg-raised p-1 focus:outline-none">
              <MenuItem><button type="button" className={item} onClick={() => update(chosen)}>Update from this song</button></MenuItem>
              <MenuItem><button type="button" className={item} onClick={() => startNaming('rename')}>Rename</button></MenuItem>
              <MenuItem><button type="button" className={item} onClick={() => forNew(chosen)}>{chosen.isDefault ? 'Stop using for new songs' : 'Use for new songs'}</button></MenuItem>
              <MenuItem><button type="button" className={item} onClick={() => remove(chosen)}>Delete</button></MenuItem>
            </MenuItems>
          </Menu>
        </div>
      ) : data ? (
        <Button variant="outline" className="w-full text-[13px]" onClick={() => startNaming('new')}>Save this style as a template</Button>
      ) : null}
      {data && !templates.length ? <p className="mt-2 text-[13px] text-mute">Keeps the look, lyric animation, colours, equalizer, brand, logo and watermark, to use on any song.</p> : null}
    </section>
  )
}
