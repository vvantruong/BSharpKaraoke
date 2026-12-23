import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Route, Routes } from 'react-router-dom'
import { api } from '@/lib/api'
import { AdminPage } from '@/pages/AdminPage'
import { AuthPage } from '@/pages/AuthPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { ProjectsPage } from '@/pages/ProjectsPage'
import { Shell } from '@/pages/Shell'
import { StudioPage } from '@/pages/StudioPage'

type Me = { user: { id: string; name: string; email: string; role?: string } }

export const App = () => {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/api/me'),
    retry: false,
  })

  if (me.isLoading) return <div className="grid h-full place-items-center text-sm text-mute">Opening the studio</div>
  if (!me.data?.user) {
    return (
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  const shell = (page: ReactNode) => <Shell user={me.data.user}>{page}</Shell>
  return (
    <Routes>
      <Route path="/" element={shell(<ProjectsPage />)} />
      <Route path="/projects/:id" element={<StudioPage />} />
      <Route path="/profile" element={shell(<ProfilePage user={me.data.user} />)} />
      <Route path="/admin" element={me.data.user.role === 'admin' ? shell(<AdminPage />) : <Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
