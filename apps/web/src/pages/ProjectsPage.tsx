import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

type Project = { id: string; title: string; artist: string; status: string; updatedAt: string }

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
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl text-[#e8c484]">Karaoke projects</h1>
        <p className="text-sm text-[#cbb892]">Each project is a coded HTML film with synced lyrics.</p>
      </div>
      <Card>
        <form className="flex flex-wrap gap-3" onSubmit={handleCreate}>
          <Input className="max-w-xs" placeholder="Song title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <Input className="max-w-xs" placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} />
          <Button type="submit">New project</Button>
        </form>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {(projects.data?.projects || []).map((project) => (
          <Card key={project.id}>
            <h2 className="text-xl">{project.title}</h2>
            <p className="text-sm text-[#cbb892]">{project.artist || 'Unknown artist'}</p>
            <Link to={`/projects/${project.id}`} className="mt-4 inline-block text-[#e8c484]">Open editor</Link>
          </Card>
        ))}
      </div>
    </div>
  )
}
