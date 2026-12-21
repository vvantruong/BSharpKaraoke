import { Dialog, DialogBackdrop, DialogPanel, Menu, MenuButton, MenuItem, MenuItems, TransitionChild } from '@headlessui/react'
import { Bars3Icon, XMarkIcon } from '@heroicons/react/24/outline'
import { ChevronDownIcon, FolderIcon, ShieldCheckIcon, UserIcon } from '@heroicons/react/20/solid'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'

type ShellProps = {
  user: { name: string; email: string; role?: string }
  children: ReactNode
}

export const Shell = ({ user, children }: ShellProps) => {
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const navigation = [
    { name: 'Projects', href: '/', icon: FolderIcon, current: location.pathname === '/' || location.pathname.startsWith('/projects/') },
    { name: 'Profile', href: '/profile', icon: UserIcon, current: location.pathname === '/profile' },
    ...(user.role === 'admin' ? [{ name: 'Users', href: '/admin', icon: ShieldCheckIcon, current: location.pathname === '/admin' }] : []),
  ]

  const handleSignOut = async () => {
    await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include' })
    navigate('/login')
    window.location.reload()
  }

  const handleCloseSidebar = () => setSidebarOpen(false)
  const handleOpenSidebar = () => setSidebarOpen(true)

  const sidebar = (
    <div className="relative flex grow flex-col gap-y-5 overflow-y-auto bg-gray-900 px-6 ring-1 ring-white/10 before:pointer-events-none before:absolute before:inset-0 before:bg-black/10">
      <div className="relative flex h-16 shrink-0 items-center">
        <Link to="/" className="text-sm/6 font-semibold text-white">BSharp Karaoke</Link>
      </div>
      <nav className="relative flex flex-1 flex-col">
        <ul role="list" className="flex flex-1 flex-col gap-y-7">
          <li>
            <ul role="list" className="-mx-2 space-y-1">
              {navigation.map((item) => (
                <li key={item.name}>
                  <Link
                    to={item.href}
                    onClick={handleCloseSidebar}
                    className={cn(
                      item.current ? 'bg-white/5 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white',
                      'group flex gap-x-3 rounded-md p-2 text-sm/6 font-semibold',
                    )}
                  >
                    <item.icon
                      aria-hidden="true"
                      className={cn(item.current ? 'text-white' : 'text-gray-400 group-hover:text-white', 'size-6 shrink-0')}
                    />
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
          <li className="-mx-6 mt-auto">
            <Link to="/profile" onClick={handleCloseSidebar} className="flex items-center gap-x-4 px-6 py-3 text-sm/6 font-semibold text-white hover:bg-white/5">
              <span className="flex size-8 items-center justify-center rounded-full bg-gray-800 text-xs font-medium text-white outline -outline-offset-1 outline-white/10">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="sr-only">Your profile</span>
              <span aria-hidden="true">{user.name}</span>
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  )

  return (
    <div className="min-h-full bg-gray-900">
      <Dialog open={sidebarOpen} onClose={setSidebarOpen} className="relative z-50 xl:hidden">
        <DialogBackdrop transition className="fixed inset-0 bg-gray-900/80 transition-opacity duration-300 ease-linear data-closed:opacity-0" />
        <div className="fixed inset-0 flex">
          <DialogPanel transition className="relative mr-16 flex w-full max-w-xs flex-1 transform transition duration-300 ease-in-out data-closed:-translate-x-full">
            <TransitionChild>
              <div className="absolute top-0 left-full flex w-16 justify-center pt-5 duration-300 ease-in-out data-closed:opacity-0">
                <button type="button" onClick={handleCloseSidebar} className="-m-2.5 p-2.5">
                  <span className="sr-only">Close sidebar</span>
                  <XMarkIcon aria-hidden="true" className="size-6 text-white" />
                </button>
              </div>
            </TransitionChild>
            {sidebar}
          </DialogPanel>
        </div>
      </Dialog>

      <div className="hidden xl:fixed xl:inset-y-0 xl:z-50 xl:flex xl:w-72 xl:flex-col">
        {sidebar}
      </div>

      <div className="xl:pl-72">
        <div className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b border-white/5 bg-gray-900 px-4 shadow-none sm:gap-x-6 sm:px-6 lg:px-8">
          <button type="button" onClick={handleOpenSidebar} className="-m-2.5 p-2.5 text-white xl:hidden">
            <span className="sr-only">Open sidebar</span>
            <Bars3Icon aria-hidden="true" className="size-5" />
          </button>
          <div className="flex flex-1 items-center justify-end gap-x-4 self-stretch lg:gap-x-6">
            <Menu as="div" className="relative">
              <MenuButton className="relative flex items-center">
                <span className="sr-only">Open user menu</span>
                <span className="flex size-8 items-center justify-center rounded-full bg-gray-800 text-xs font-medium text-white outline -outline-offset-1 outline-white/10">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden lg:flex lg:items-center">
                  <span aria-hidden="true" className="ml-4 text-sm/6 font-semibold text-white">{user.name}</span>
                  <ChevronDownIcon aria-hidden="true" className="ml-2 size-5 text-gray-400" />
                </span>
              </MenuButton>
              <MenuItems transition className="absolute right-0 z-10 mt-2.5 w-40 origin-top-right rounded-md bg-gray-800 py-2 shadow-lg outline -outline-offset-1 outline-white/10 transition data-closed:scale-95 data-closed:transform data-closed:opacity-0 data-enter:duration-100 data-enter:ease-out data-leave:duration-75 data-leave:ease-in">
                <MenuItem>
                  <Link to="/profile" className="block px-3 py-1 text-sm/6 text-white data-focus:bg-white/5 data-focus:outline-hidden">Your profile</Link>
                </MenuItem>
                <MenuItem>
                  <button type="button" onClick={handleSignOut} className="block w-full px-3 py-1 text-left text-sm/6 text-white data-focus:bg-white/5 data-focus:outline-hidden">Sign out</button>
                </MenuItem>
              </MenuItems>
            </Menu>
          </div>
        </div>
        <main className="py-10">
          <div className="px-4 sm:px-6 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  )
}
