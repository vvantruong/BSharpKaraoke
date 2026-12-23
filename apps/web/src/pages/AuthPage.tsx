import { useState, type CSSProperties, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const headline = ['Drop', 'in', 'your', 'stems.', 'Watch', 'the', 'words', 'light', 'up.']

export const AuthPage = ({ mode }: { mode: 'login' | 'signup' }) => {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const login = mode === 'login'

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const response = await fetch(login ? '/api/auth/sign-in/email' : '/api/auth/sign-up/email', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      if (response.ok) { window.location.assign('/'); return }
      const data = await response.json().catch(() => ({}))
      setError(data.message || data.error || 'The studio server is not responding. Try again in a moment.')
    } catch {
      setError('The studio server is not responding. Try again in a moment.')
    }
    setBusy(false)
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.25fr_1fr]">
      <div className="flex flex-col justify-between gap-12 px-6 pt-8 pb-10 sm:px-12 lg:py-12">
        <p className="font-semibold">BSharp Karaoke</p>
        <h1 key={mode} className="max-w-[11ch] text-5xl leading-[1.15] font-bold tracking-tight sm:text-7xl" aria-label={headline.join(' ')}>
          {headline.map((word, i) => (
            <span key={i} aria-hidden="true"><span className="sing-word" style={{ '--at': `${0.5 + i * 0.42}s`, '--len': '0.4s' } as CSSProperties}>{word}</span> </span>
          ))}
        </h1>
        <p className="hidden max-w-md text-mute lg:block">Lyrics are matched to the voice word by word. Drag anything that feels off, pick a look, and export the video.</p>
      </div>
      <div className="flex items-start justify-center bg-panel px-6 py-10 sm:px-12 lg:items-center">
        <form className="w-full max-w-sm space-y-5" onSubmit={submit}>
          <h2 className="text-2xl font-semibold">{login ? 'Sign in' : 'Create your account'}</h2>
          {!login ? <label className="block space-y-1.5 text-sm"><span>Your name</span><Input name="name" required autoComplete="name" /></label> : null}
          <label className="block space-y-1.5 text-sm"><span>Email</span><Input name="email" type="email" required autoComplete="email" /></label>
          <label className="block space-y-1.5 text-sm">
            <span>Password</span>
            <Input name="password" type="password" required minLength={8} autoComplete={login ? 'current-password' : 'new-password'} />
            {!login ? <span className="block text-[13px] text-mute">At least 8 characters</span> : null}
          </label>
          {error ? <p role="alert" className="text-sm text-[#ff9d92]">{error}</p> : null}
          <Button className="w-full" type="submit" disabled={busy}>{busy ? 'One moment' : login ? 'Sign in' : 'Create account'}</Button>
          <p className="text-sm text-mute">
            {login ? 'New here? ' : 'Already have an account? '}
            <Link to={login ? '/signup' : '/login'} className="font-semibold text-lyric hover:underline">{login ? 'Create an account' : 'Sign in'}</Link>
          </p>
        </form>
      </div>
    </div>
  )
}
