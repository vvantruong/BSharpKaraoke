import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export const AuthPage = ({ mode }: { mode: 'login' | 'signup' }) => {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const url = mode === 'login' ? '/api/auth/sign-in/email' : '/api/auth/sign-up/email'
    const body = mode === 'login' ? { email, password } : { name, email, password }
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      setError(data.message || data.error || 'Could not sign in')
      return
    }
    navigate('/')
    window.location.reload()
  }

  return (
    <div className="flex min-h-full flex-col justify-center bg-gray-900 py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <p className="text-center text-sm/6 font-semibold text-indigo-400">BSharp Karaoke</p>
        <h2 className="mt-6 text-center text-2xl/9 font-bold tracking-tight text-white">
          {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
        </h2>
      </div>

      <div className="mt-10 sm:mx-auto sm:w-full sm:max-w-[480px]">
        <div className="bg-gray-800/50 px-6 py-12 shadow-none outline -outline-offset-1 outline-white/10 sm:rounded-lg sm:px-12">
          <form className="space-y-6" onSubmit={handleSubmit}>
            {mode === 'signup' ? (
              <div>
                <label htmlFor="name" className="block text-sm/6 font-medium text-white">Display name</label>
                <div className="mt-2">
                  <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
                </div>
              </div>
            ) : null}
            <div>
              <label htmlFor="email" className="block text-sm/6 font-medium text-white">Email address</label>
              <div className="mt-2">
                <Input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
              </div>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm/6 font-medium text-white">Password</label>
              <div className="mt-2">
                <Input id="password" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
              </div>
            </div>
            {error ? <p className="text-sm/6 text-red-400">{error}</p> : null}
            <Button className="flex w-full justify-center" type="submit">{mode === 'login' ? 'Sign in' : 'Sign up'}</Button>
          </form>
        </div>
        <p className="mt-10 text-center text-sm/6 text-gray-400">
          {mode === 'login' ? 'Need an account? ' : 'Already have an account? '}
          {mode === 'login' ? (
            <Link to="/signup" className="font-semibold text-indigo-400 hover:text-indigo-300">Create one</Link>
          ) : (
            <Link to="/login" className="font-semibold text-indigo-400 hover:text-indigo-300">Sign in</Link>
          )}
        </p>
      </div>
    </div>
  )
}
