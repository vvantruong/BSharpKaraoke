import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { BotAccess } from './BotAccess'

type Credits = { monthlyCredits: number; usedCredits: number; remainingCredits: number }

export const ProfilePage = ({ user }: { user: { name: string; email: string } }) => {
  const { data } = useQuery({ queryKey: ['credits'], queryFn: () => api<Credits>('/api/credits') })
  return (
    <div className="max-w-lg">
      <h1 className="text-3xl font-bold tracking-tight">{user.name}</h1>
      <p className="mt-1 text-mute">{user.email}</p>
      <section className="mt-10">
        <h2 className="font-semibold">AI credits this month</h2>
        <p className="mt-1 text-sm text-mute">Reading lyric sheets and directing films with AI use credits. Everything else is free.</p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full bg-lyric" style={{ width: `${data?.monthlyCredits ? (data.remainingCredits / data.monthlyCredits) * 100 : 0}%` }} /></div>
        <p className="mt-2 text-sm tabular-nums">{data ? `${data.remainingCredits} of ${data.monthlyCredits} left` : 'Checking'}</p>
      </section>
      <BotAccess />
    </div>
  )
}
