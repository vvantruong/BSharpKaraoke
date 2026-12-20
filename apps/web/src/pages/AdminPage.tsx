import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { api } from '@/lib/api'

type AdminUser = { id: string; name: string; email: string; role: string; banned: boolean }

export const AdminPage = () => {
  const queryClient = useQueryClient()
  const users = useQuery({ queryKey: ['admin-users'], queryFn: () => api<{ users: AdminUser[] }>('/api/admin/users') })
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<AdminUser> }) =>
      api(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  })

  return (
    <div className="space-y-4">
      <h1 className="text-3xl text-[#e8c484]">User management</h1>
      {(users.data?.users || []).map((user) => (
        <Card key={user.id} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">{user.name}</p>
            <p className="text-sm text-[#cbb892]">{user.email} · {user.role}{user.banned ? ' · disabled' : ''}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => update.mutate({ id: user.id, body: { role: user.role === 'admin' ? 'user' : 'admin' } })}>
              {user.role === 'admin' ? 'Make user' : 'Make admin'}
            </Button>
            <Button size="sm" variant={user.banned ? 'default' : 'danger'} onClick={() => update.mutate({ id: user.id, body: { banned: !user.banned } })}>
              {user.banned ? 'Enable' : 'Disable'}
            </Button>
          </div>
        </Card>
      ))}
    </div>
  )
}
