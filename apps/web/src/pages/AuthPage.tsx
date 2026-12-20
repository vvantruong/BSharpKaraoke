import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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
    <div className="grid min-h-screen place-items-center p-6">
      <Card className="w-full max-w-md">
        <h1 className="mb-1 text-2xl text-[#e8c484]">{mode === 'login' ? 'Sign in' : 'Create account'}</h1>
        <p className="mb-5 text-sm text-[#cbb892]">Build karaoke music videos from audio, lyrics, and visuals.</p>
        <form className="space-y-3" onSubmit={handleSubmit}>
          {mode === 'signup' ? <Input placeholder="Display name" value={name} onChange={(e) => setName(e.target.value)} required /> : null}
          <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          {error ? <p className="text-sm text-[#e08080]">{error}</p> : null}
          <Button className="w-full" type="submit">{mode === 'login' ? 'Sign in' : 'Sign up'}</Button>
        </form>
        <p className="mt-4 text-sm">
          {mode === 'login' ? <Link to="/signup">Need an account?</Link> : <Link to="/login">Already have an account?</Link>}
        </p>
      </Card>
    </div>
  )
}
