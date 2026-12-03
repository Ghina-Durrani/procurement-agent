import { zodResolver } from '@hookform/resolvers/zod'
import { ClipboardCheck, ScanText, ScrollText } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { BrandMark } from '@/components/domain/BrandMark'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useMe, useSignIn } from './hooks'
import { MAX_PASSWORD_CHARS, signInSchema, type SignInValues } from './schemas'

const FEATURES = [
  {
    Icon: ScanText,
    title: 'AI reads the request',
    text: 'Write it like an email; every detail is backed by your own words.',
  },
  {
    Icon: ClipboardCheck,
    title: 'Company rules decide',
    text: 'Limits, suppliers and budgets are checked by code, the same way every time.',
  },
  {
    Icon: ScrollText,
    title: 'Every step is recorded',
    text: 'Reviews, decisions and sign-ins go into an audit log no one can edit.',
  },
]

/** Only a path inside this app may be used after sign-in (no open redirect). */
export function safeReturnPath(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/'
}

export function LoginPage() {
  const me = useMe()
  const signIn = useSignIn()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = safeReturnPath((location.state as { from?: unknown } | null)?.from)
  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  })
  const errors = form.formState.errors

  if (me.data) return <Navigate to={returnTo} replace />

  const onSubmit = form.handleSubmit((values) => {
    signIn.mutate(values, {
      onSuccess: () => navigate(returnTo, { replace: true }),
      // The password is never kept in the form after a failed attempt.
      onError: () => form.resetField('password'),
    })
  })

  return (
    <main className="grid min-h-svh bg-background lg:grid-cols-[1.1fr_1fr]">
      <section
        aria-label="About the system"
        className="relative hidden flex-col justify-between overflow-hidden bg-linear-to-br from-brand-night to-brand-deep p-12 text-sidebar-foreground lg:flex"
      >
        <BrandMark />
        <div className="flex max-w-lg flex-col gap-8">
          <h2 className="text-4xl leading-tight font-semibold tracking-tight text-sidebar-accent-foreground">
            Purchase requests, checked before they cost you.
          </h2>
          <ul className="flex flex-col gap-5">
            {FEATURES.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sidebar-accent text-sidebar-primary">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-medium text-sidebar-accent-foreground">{title}</span>
                  <span className="text-sm text-sidebar-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-sidebar-muted">FYP-I · Policy-Aware AI Procurement Agent</p>
      </section>

      <div className="flex items-center justify-center p-6">
        <div className="flex w-full max-w-sm flex-col gap-8">
          <BrandMark tone="light" className="lg:hidden" />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
            <p className="text-sm text-muted-foreground">Use your work email and password.</p>
          </div>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...form.register('email')}
              />
              {errors.email && (
                <p id="email-error" className="text-sm text-destructive">
                  {errors.email.message}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                maxLength={MAX_PASSWORD_CHARS}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...form.register('password')}
              />
              {errors.password && (
                <p id="password-error" className="text-sm text-destructive">
                  {errors.password.message}
                </p>
              )}
            </div>
            {signIn.error && (
              <p role="alert" className="text-sm text-destructive">
                {signIn.error.message}
              </p>
            )}
            <Button type="submit" disabled={signIn.isPending}>
              {signIn.isPending ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            Closing the browser signs you out. Five wrong passwords pause sign-in for a few minutes.
          </p>
        </div>
      </div>
    </main>
  )
}
