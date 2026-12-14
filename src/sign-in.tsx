import { useState, type FormEvent } from 'react'
import { ChevronLeft, LoaderCircle } from 'lucide-react'
import { SIGN_IN_CODE_MINUTES } from '../shared/api'
import { requestSignInCode, verifySignInCode } from './api'
import { cachedProfile } from './profile'
import { Button } from '@/components/ui/button'

/** Email, then the 6-digit code sent to it. The same two steps sign up a new learner and sign in a returning one. */
export default function SignIn({ onSignedIn }: { onSignedIn(email: string): void }) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  // A learner whose session ran out finds their email already filled in.
  const [email, setEmail] = useState(() => cachedProfile()?.me.email ?? '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = (again: boolean) =>
    run(async () => {
      await requestSignInCode(email.trim())
      setCode('')
      setStep('code')
      if (again) setNotice('We sent a new code. Only the newest one works.')
    })

  const verify = (value: string) =>
    run(async () => {
      await verifySignInCode(email.trim(), value)
      onSignedIn(email.trim().toLowerCase())
    })

  const onCode = step === 'code'
  const ready = onCode ? code.length === 6 : email.trim().length > 0

  function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !ready) return
    if (step === 'email') void sendCode(false)
    else void verify(code)
  }

  // The iPhone number pad has no Return key and covers the Sign in button, so a full code signs in by itself.
  function changeCode(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6)
    setCode(digits)
    setError('')
    if (digits.length === 6 && !busy) void verify(digits)
  }

  // The keyboard covers the footer on iPhone, so errors sit under the field being typed in.
  const errorLine = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )

  return (
    <form onSubmit={submit} className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="flex h-[calc(env(safe-area-inset-top)+3.5rem)] items-end px-2 pb-1">
        {onCode && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 gap-1 px-3 text-base"
            disabled={busy}
            onClick={() => {
              setStep('email')
              setError('')
              setNotice('')
            }}
          >
            <ChevronLeft className="size-5" />
            Use a different email
          </Button>
        )}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <div className="space-y-6">
          <img src="/mascot.webp" alt="" className="size-20 motion-safe:animate-float" />
          {!onCode ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold">Sign in to Luter</h1>
                <p className="text-base text-muted-foreground">We'll email you a code. New here? The code creates your account.</p>
              </div>
              <label htmlFor="email" className="sr-only">
                Email
              </label>
              <input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="send"
                autoFocus
                required
                maxLength={254}
                value={email}
                readOnly={busy}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError('')
                }}
                placeholder="you@example.com"
                className="h-14 w-full rounded-xl border bg-background px-4 text-base"
              />
              {errorLine}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold">Check your email</h1>
                <p className="text-base text-muted-foreground">
                  We sent a 6-digit code to <span className="font-medium text-foreground">{email.trim()}</span>. It works for{' '}
                  {SIGN_IN_CODE_MINUTES} minutes.
                </p>
              </div>
              <label htmlFor="code" className="sr-only">
                Code
              </label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                maxLength={6}
                value={code}
                readOnly={busy}
                onChange={(e) => changeCode(e.target.value)}
                placeholder="123456"
                className="h-14 w-full rounded-xl border bg-background px-4 text-center text-2xl tracking-[0.4em] tabular-nums"
              />
              {errorLine}
              <Button type="button" variant="ghost" className="h-11 px-3 text-base" disabled={busy} onClick={() => void sendCode(true)}>
                Send a new code
              </Button>
              {notice && (
                <p role="status" className="text-sm text-muted-foreground">
                  {notice}
                </p>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="border-t px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <Button type="submit" className="h-14 w-full rounded-full text-base" disabled={!ready || busy}>
          {busy ? <LoaderCircle className="size-5 animate-spin" aria-label="Working" /> : onCode ? 'Sign in' : 'Email me a code'}
        </Button>
      </footer>
    </form>
  )
}
