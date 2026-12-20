import { Link, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

type ShellProps = {
  user: { name: string; email: string; role?: string }
  children: ReactNode
}

export const Shell = ({ user, children }: ShellProps) => {
  const navigate = useNavigate()
  const handleSignOut = async () => {
    await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include' })
    navigate('/login')
    window.location.reload()
  }

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-[#3a2e22] bg-[#16120d] px-6 py-3">
        <Link to="/" className="text-lg font-semibold tracking-wide text-[#e8c484]">BSharp Karaoke</Link>
        <nav className="flex items-center gap-3 text-sm">
          <Link to="/" className="hover:text-[#e8c484]">Projects</Link>
          <Link to="/profile" className="hover:text-[#e8c484]">Profile</Link>
          {user.role === 'admin' ? <Link to="/admin" className="hover:text-[#e8c484]">Users</Link> : null}
          <span className="text-[#cbb892]">{user.name}</span>
          <Button variant="outline" size="sm" onClick={handleSignOut}>Sign out</Button>
        </nav>
      </header>
      <main className="mx-auto max-w-7xl p-6">{children}</main>
    </div>
  )
}
