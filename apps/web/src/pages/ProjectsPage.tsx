import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, clock } from '@/lib/api'

type Project = { id: string; title: string; artist: string; durationMs: number; accent: string | null; ink: string | null; lines: number; cover: string | null; exported: boolean; versions: number }

const stage = (project: Project) => {
  if (project.exported) return 'Exported'
  if (!project.durationMs) return 'Needs audio'
  return project.lines ? 'In progress' : 'Needs lyrics'
}

export const ProjectsPage = () => {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [doomed, setDoomed] = useState<Project | null>(null)
  const query = useQuery({ queryKey: ['projects'], queryFn: () => api<{ projects: Project[] }>('/api/projects') })
  const create = useMutation({
    mutationFn: (values: object) => api<{ id: string }>('/api/projects', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: ({ id }) => navigate(`/projects/${id}`),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/projects/${id}`, { method: 'DELETE' }),
    onSuccess: () => { setDoomed(null); queryClient.invalidateQueries({ queryKey: ['projects'] }) },
  })
  const projects = query.data?.projects || []

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Your songs</h1>
        <Button onClick={() => setCreating(true)}><PlusIcon className="size-5" /> New karaoke</Button>
      </div>

      {query.error ? <p role="alert" className="mt-8">{query.error.message}. <button type="button" className="font-semibold text-lyric" onClick={() => query.refetch()}>Try again</button></p> : null}
      {query.data && !projects.length ? (
        <button type="button" onClick={() => setCreating(true)} className="mt-8 w-full rounded-2xl border border-dashed border-line px-6 py-20 text-center hover:border-mute">
          <span className="block text-lg font-semibold">Make your first karaoke video</span>
          <span className="mt-1 block text-mute">Have your backing track and vocal stem ready, or just the full song.</span>
        </button>
      ) : null}

      <ul className="mt-8 grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((project) => (
          <li key={project.id} className="group relative">
            <Link to={`/projects/${project.id}`} className="block rounded-xl">
              <span className="relative block aspect-video overflow-hidden rounded-xl bg-raised">
                {project.cover
                  ? <img src={`/media/${project.id}/${project.cover}`} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  : <span className="grid size-full place-items-center px-6 text-center text-2xl font-bold" style={{ background: project.ink || undefined, color: project.accent || undefined }}>{project.title}</span>}
                {project.durationMs ? <span className="absolute right-2 bottom-2 rounded bg-ink/80 px-1.5 text-xs leading-5 tabular-nums">{clock(project.durationMs / 1000)}</span> : null}
              </span>
              <span className="mt-3 block truncate pr-10 font-semibold">{project.title}</span>
              <span className="block truncate text-sm text-mute">{[project.artist, stage(project), project.versions ? `${project.versions + 1} versions` : ''].filter(Boolean).join(' · ')}</span>
            </Link>
            <Button variant="ghost" size="icon" className="absolute right-0 bottom-1.5" aria-label={`Delete ${project.title}`} onClick={() => setDoomed(project)}><TrashIcon className="size-4" /></Button>
          </li>
        ))}
      </ul>

      <Dialog open={creating} onClose={() => setCreating(false)} className="relative z-50">
        <DialogBackdrop className="fixed inset-0 bg-black/65" />
        <div className="fixed inset-0 grid place-items-center p-4">
          <DialogPanel className="w-full max-w-sm rounded-2xl bg-panel p-6">
            <DialogTitle className="text-lg font-semibold">New karaoke</DialogTitle>
            <form className="mt-4 space-y-4" onSubmit={(event) => { event.preventDefault(); create.mutate(Object.fromEntries(new FormData(event.currentTarget))) }}>
              <label className="block space-y-1.5 text-sm"><span>Song title</span><Input name="title" required maxLength={200} autoFocus /></label>
              <label className="block space-y-1.5 text-sm"><span>Artist</span><Input name="artist" maxLength={200} /></label>
              {create.error ? <p role="alert" className="text-sm text-[#ff9d92]">{create.error.message}</p> : null}
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
                <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Opening' : 'Open the studio'}</Button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>

      <Dialog open={Boolean(doomed)} onClose={() => setDoomed(null)} className="relative z-50">
        <DialogBackdrop className="fixed inset-0 bg-black/65" />
        <div className="fixed inset-0 grid place-items-center p-4">
          <DialogPanel className="w-full max-w-sm rounded-2xl bg-panel p-6">
            <DialogTitle className="text-lg font-semibold">Delete {doomed?.title}?</DialogTitle>
            <p className="mt-2 text-sm text-mute">Its audio, pictures, lyrics and exported videos are removed for good.</p>
            {remove.error ? <p role="alert" className="mt-3 text-sm text-[#ff9d92]">{remove.error.message}</p> : null}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDoomed(null)}>Keep it</Button>
              <Button disabled={remove.isPending} onClick={() => doomed && remove.mutate(doomed.id)}>Delete song</Button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </>
  )
}
