import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

type Project = { id: string; title: string; artist: string; status: string; updatedAt: string }

const initialsFor = (title: string) => title.trim().slice(0, 2).toUpperCase() || 'KS'

export const ProjectsPage = () => {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api<{ projects: Project[] }>('/api/projects') })
  const create = useMutation({
    mutationFn: () => api<{ id: string }>('/api/projects', { method: 'POST', body: JSON.stringify({ title, artist }) }),
    onSuccess: () => {
      setTitle('')
      setArtist('')
      queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })

  const handleCreate = (event: FormEvent) => {
    event.preventDefault()
    create.mutate()
  }

  return (
    <div>
      <div className="md:flex md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl/7 font-bold text-white sm:truncate sm:text-3xl sm:tracking-tight">Karaoke projects</h1>
          <p className="mt-2 text-sm text-gray-400">Open a film and follow the steps: stems, media, lyrics, Grok production, preview.</p>
        </div>
      </div>

      <form className="mt-8 grid grid-cols-1 gap-4 rounded-lg bg-gray-800/50 p-4 outline -outline-offset-1 outline-white/10 sm:grid-cols-[1fr_1fr_auto]" onSubmit={handleCreate}>
        <div>
          <label htmlFor="title" className="block text-sm/6 font-medium text-white">Song title</label>
          <div className="mt-2">
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
        </div>
        <div>
          <label htmlFor="artist" className="block text-sm/6 font-medium text-white">Artist</label>
          <div className="mt-2">
            <Input id="artist" value={artist} onChange={(e) => setArtist(e.target.value)} />
          </div>
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'New project'}</Button>
        </div>
      </form>

      <h2 className="mt-10 text-sm font-medium text-gray-400">Your films</h2>
      <ul role="list" className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
        {(projects.data?.projects || []).map((project) => (
          <li key={project.id} className="col-span-1 flex rounded-md shadow-none">
            <div className="flex w-16 shrink-0 items-center justify-center rounded-l-md bg-indigo-500 text-sm font-medium text-white">
              {initialsFor(project.title)}
            </div>
            <div className="flex flex-1 items-center justify-between truncate rounded-r-md border-t border-r border-b border-white/10 bg-gray-800/50">
              <div className="flex-1 truncate px-4 py-2 text-sm">
                <Link to={`/projects/${project.id}`} className="font-medium text-white hover:text-gray-200">{project.title}</Link>
                <p className="text-gray-400">{project.artist || 'Unknown artist'}</p>
              </div>
              <div className="shrink-0 pr-4">
                <Link to={`/projects/${project.id}`} className="text-sm font-semibold text-indigo-400 hover:text-indigo-300">Open</Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!projects.data?.projects.length ? <p className="mt-4 text-sm text-gray-400">No projects yet. Create one to start a karaoke film.</p> : null}
    </div>
  )
}
