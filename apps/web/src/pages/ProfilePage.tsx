import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

type Credits = { monthlyCredits: number; usedCredits: number; remainingCredits: number }

export const ProfilePage = ({ user }: { user: { name: string; email: string; role?: string } }) => {
  const credits = useQuery({ queryKey: ['credits'], queryFn: () => api<Credits>('/api/credits') })

  return (
    <div>
      <div className="md:flex md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl/7 font-bold text-white sm:truncate sm:text-3xl sm:tracking-tight">Profile</h1>
        </div>
      </div>
      <div className="mt-8 divide-y divide-white/10">
        <div className="grid max-w-7xl grid-cols-1 gap-x-8 gap-y-10 py-10 md:grid-cols-3">
          <div>
            <h2 className="text-base/7 font-semibold text-white">Personal information</h2>
            <p className="mt-1 text-sm/6 text-gray-400">Your studio account details.</p>
          </div>
          <dl className="md:col-span-2">
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:max-w-xl sm:grid-cols-6">
              <div className="sm:col-span-3">
                <dt className="text-sm/6 font-medium text-white">Name</dt>
                <dd className="mt-2 text-sm/6 text-gray-300">{user.name}</dd>
              </div>
              <div className="sm:col-span-3">
                <dt className="text-sm/6 font-medium text-white">Role</dt>
                <dd className="mt-2 text-sm/6 text-gray-300">{user.role || 'user'}</dd>
              </div>
              <div className="col-span-full">
                <dt className="text-sm/6 font-medium text-white">Email address</dt>
                <dd className="mt-2 text-sm/6 text-gray-300">{user.email}</dd>
              </div>
            </div>
          </dl>
        </div>
        <div className="grid max-w-7xl grid-cols-1 gap-x-8 gap-y-10 py-10 md:grid-cols-3">
          <div>
            <h2 className="text-base/7 font-semibold text-white">AI credits</h2>
            <p className="mt-1 text-sm/6 text-gray-400">Grok production runs spend credits from this monthly allowance.</p>
          </div>
          <dl className="md:col-span-2">
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:max-w-xl sm:grid-cols-6">
              <div className="sm:col-span-2">
                <dt className="text-sm/6 font-medium text-white">Monthly credits</dt>
                <dd className="mt-2 text-sm/6 text-gray-300">{credits.data?.monthlyCredits ?? '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sm/6 font-medium text-white">Used this month</dt>
                <dd className="mt-2 text-sm/6 text-gray-300">{credits.data?.usedCredits ?? '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sm/6 font-medium text-white">Remaining</dt>
                <dd className="mt-2 text-sm/6 text-gray-300">{credits.data?.remainingCredits ?? '—'}</dd>
              </div>
            </div>
          </dl>
        </div>
      </div>
    </div>
  )
}
