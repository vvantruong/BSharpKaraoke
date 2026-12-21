import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

type AdminUser = {
  id: string
  name: string
  email: string
  role: string
  banned: boolean
  monthlyCredits: number
  credits: { monthlyCredits: number; usedCredits: number; remainingCredits: number }
}

export const AdminPage = () => {
  const queryClient = useQueryClient()
  const users = useQuery({ queryKey: ['admin-users'], queryFn: () => api<{ users: AdminUser[] }>('/api/admin/users') })
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<AdminUser> & { monthlyCredits?: number } }) =>
      api(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  })

  const handleCreditSave = (user: AdminUser) => {
    const next = Number(drafts[user.id] ?? user.monthlyCredits)
    if (!Number.isFinite(next)) return
    update.mutate({ id: user.id, body: { monthlyCredits: next } })
  }

  return (
    <div>
      <div className="sm:flex sm:items-center">
        <div className="sm:flex-auto">
          <h1 className="text-base font-semibold text-white">Users</h1>
          <p className="mt-2 text-sm text-gray-300">Studio accounts, monthly AI credits, role, and status.</p>
        </div>
      </div>
      <div className="mt-8 flow-root">
        <div className="-mx-4 -my-2 overflow-x-auto sm:-mx-6 lg:-mx-8">
          <div className="inline-block min-w-full py-2 align-middle sm:px-6 lg:px-8">
            <div className="overflow-hidden shadow-none outline -outline-offset-1 outline-white/10 sm:rounded-lg">
              <table className="relative min-w-full divide-y divide-white/15">
                <thead className="bg-gray-800/75">
                  <tr>
                    <th scope="col" className="py-3.5 pr-3 pl-4 text-left text-sm font-semibold text-gray-200 sm:pl-6">Name</th>
                    <th scope="col" className="px-3 py-3.5 text-left text-sm font-semibold text-gray-200">Email</th>
                    <th scope="col" className="px-3 py-3.5 text-left text-sm font-semibold text-gray-200">Role</th>
                    <th scope="col" className="px-3 py-3.5 text-left text-sm font-semibold text-gray-200">Credits</th>
                    <th scope="col" className="px-3 py-3.5 text-left text-sm font-semibold text-gray-200">Status</th>
                    <th scope="col" className="py-3.5 pr-4 pl-3 sm:pr-6"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 bg-gray-800/50">
                  {(users.data?.users || []).map((user) => (
                    <tr key={user.id}>
                      <td className="py-4 pr-3 pl-4 text-sm font-medium whitespace-nowrap text-white sm:pl-6">{user.name}</td>
                      <td className="px-3 py-4 text-sm whitespace-nowrap text-gray-400">{user.email}</td>
                      <td className="px-3 py-4 text-sm whitespace-nowrap text-gray-400">{user.role}</td>
                      <td className="px-3 py-4 text-sm whitespace-nowrap text-gray-400">
                        <div className="flex items-center gap-2">
                          <Input
                            aria-label={`Monthly credits for ${user.name}`}
                            className="w-24"
                            value={drafts[user.id] ?? String(user.monthlyCredits)}
                            onChange={(event) => setDrafts((current) => ({ ...current, [user.id]: event.target.value }))}
                          />
                          <span>{user.credits.usedCredits} used · {user.credits.remainingCredits} left</span>
                          <Button size="sm" variant="outline" onClick={() => handleCreditSave(user)}>Save</Button>
                        </div>
                      </td>
                      <td className="px-3 py-4 text-sm whitespace-nowrap text-gray-400">{user.banned ? 'Disabled' : 'Active'}</td>
                      <td className="py-4 pr-4 pl-3 text-right text-sm font-medium whitespace-nowrap sm:pr-6">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => update.mutate({ id: user.id, body: { role: user.role === 'admin' ? 'user' : 'admin' } })}>
                            {user.role === 'admin' ? 'Make user' : 'Make admin'}
                          </Button>
                          <Button size="sm" variant={user.banned ? 'default' : 'danger'} onClick={() => update.mutate({ id: user.id, body: { banned: !user.banned } })}>
                            {user.banned ? 'Enable' : 'Disable'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
