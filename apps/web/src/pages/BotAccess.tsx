import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

type Key = { id: string; name: string; createdAt: string; lastUsedAt: string | null }

const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/* Keys that let an outside agent, such as a Grok Bot, make videos in this account. */
export const BotAccess = () => {
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: ['agent-keys'], queryFn: () => api<{ keys: Key[] }>('/api/agent/keys') })
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState('')
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['agent-keys'] })
  const create = useMutation({
    mutationFn: (label: string) => api<{ key: string }>('/api/agent/keys', { method: 'POST', body: JSON.stringify({ name: label }) }),
    onSuccess: ({ key }, label) => { setFresh({ name: label, key }); setCopied(false); setName(''); refresh() },
  })
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/agent/keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => { setRemoving(''); setFresh(null); refresh() },
  })
  const error = create.error || remove.error

  const handleCreate = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim()) create.mutate(name.trim())
  }

  return (
    <section className="mt-10">
      <h2 className="font-semibold">Bot access</h2>
      <p className="mt-1 text-sm text-mute">A key lets a bot create, edit and export every song in this account. It cannot delete songs, use the AI director or change your account.</p>

      {data?.keys.length ? (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {data.keys.map((key) => (
            <li key={key.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{key.name}</p>
                <p className="text-xs text-mute">{key.lastUsedAt ? `Last used ${day(key.lastUsedAt)}` : `Created ${day(key.createdAt)}, not used yet`}</p>
              </div>
              {removing === key.id ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving('')}>Keep</Button>
                  <Button size="sm" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(key.id)}>Remove for good</Button>
                </>
              ) : <Button size="sm" variant="outline" aria-label={`Remove ${key.name}`} onClick={() => setRemoving(key.id)}>Remove</Button>}
            </li>
          ))}
        </ul>
      ) : null}

      {fresh ? (
        <div className="mt-4 rounded-lg border border-lyric/50 bg-raised p-4">
          <p className="text-sm font-medium">Key for {fresh.name}</p>
          <p className="mt-1 text-xs text-mute">Copy it now. It is not shown again. Treat it like a password.</p>
          <div className="mt-3 flex gap-2">
            <Input readOnly aria-label="New key" value={fresh.key} className="font-mono text-xs" onFocus={(event) => event.target.select()} />
            <Button variant="outline" onClick={() => navigator.clipboard.writeText(fresh.key).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : 'Copy'}</Button>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleCreate} className="mt-4 flex gap-2">
        <Input aria-label="Bot name" placeholder="Bot name" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
        <Button type="submit" disabled={!name.trim() || create.isPending}>Create key</Button>
      </form>
      {error ? <p role="alert" className="mt-2 text-sm text-[#ff9d92]">{error.message}</p> : null}
    </section>
  )
}
