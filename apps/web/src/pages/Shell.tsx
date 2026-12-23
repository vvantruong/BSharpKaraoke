import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export const Shell = ({ user, children }: { user: { name: string; role?: string }; children: ReactNode }) => {
  const signOut = async () => {
    await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include' })
    window.location.assign('/login')
  }
  const item = 'block w-full rounded-md px-3 py-2 text-left text-sm data-focus:bg-line'
  return (
    <div className="min-h-full">
      <header className="flex h-16 items-center justify-between px-5 sm:px-10">
        <Link to="/" className="font-semibold">BSharp Karaoke</Link>
        <Menu>
          <MenuButton className="grid size-9 place-items-center rounded-full bg-raised text-sm font-semibold hover:bg-line" aria-label="Your account">{user.name.slice(0, 1).toUpperCase()}</MenuButton>
          <MenuItems anchor="bottom end" className="z-50 mt-2 w-48 rounded-xl border border-line bg-raised p-1 focus:outline-none">
            <MenuItem><Link to="/profile" className={item}>Account and credits</Link></MenuItem>
            {user.role === 'admin' ? <MenuItem><Link to="/admin" className={item}>Manage users</Link></MenuItem> : null}
            <MenuItem><button type="button" onClick={signOut} className={item}>Sign out</button></MenuItem>
          </MenuItems>
        </Menu>
      </header>
      <main className="mx-auto max-w-6xl px-5 pt-6 pb-16 sm:px-10">{children}</main>
    </div>
  )
}
