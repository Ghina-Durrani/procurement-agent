import { zodResolver } from '@hookform/resolvers/zod'
import { type UseFormRegisterReturn, useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useChangePassword } from './hooks'
import {
  changePasswordSchema,
  type ChangePasswordValues,
  MAX_PASSWORD_CHARS,
  MIN_PASSWORD_CHARS,
} from './schemas'

type PasswordFieldProps = {
  id: string
  label: string
  autoComplete: 'current-password' | 'new-password'
  error?: string
  hint?: string
  registration: UseFormRegisterReturn
}

function PasswordField({ id, label, autoComplete, error, hint, registration }: PasswordFieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        autoComplete={autoComplete}
        maxLength={MAX_PASSWORD_CHARS}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...registration}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

const SERVER_FIELDS = ['current_password', 'new_password'] as const

export function ChangePasswordPage() {
  const change = useChangePassword()
  const navigate = useNavigate()
  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { current_password: '', new_password: '', confirm_password: '' },
  })
  const errors = form.formState.errors

  const onSubmit = form.handleSubmit((values) => {
    change.mutate(
      { current_password: values.current_password, new_password: values.new_password },
      {
        onSuccess: () => {
          form.reset()
          toast.success('Password changed. Any other device you were signed in on is signed out.')
          navigate('/', { replace: true })
        },
        onError: (error) => {
          // Passwords are never kept in the form after a failed attempt.
          form.resetField('current_password')
          for (const field of SERVER_FIELDS) {
            const message = error.fieldErrors?.[field]
            if (message) form.setError(field, { message })
          }
        },
      },
    )
  })

  const generalError =
    change.error && !SERVER_FIELDS.some((field) => change.error?.fieldErrors?.[field])
      ? change.error
      : null

  return (
    <div className="flex max-w-md flex-col gap-4">
      <Link to="/requests" className="text-sm underline">
        Back to my requests
      </Link>
      <h1 className="text-2xl font-semibold">Change password</h1>
      <p className="text-sm text-muted-foreground">
        After the change, any other device where you are signed in will be signed out.
      </p>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <PasswordField
          id="current_password"
          label="Current password"
          autoComplete="current-password"
          error={errors.current_password?.message}
          registration={form.register('current_password')}
        />
        <PasswordField
          id="new_password"
          label="New password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD_CHARS} characters. A short sentence is easy to remember and hard to guess.`}
          error={errors.new_password?.message}
          registration={form.register('new_password')}
        />
        <PasswordField
          id="confirm_password"
          label="Confirm new password"
          autoComplete="new-password"
          error={errors.confirm_password?.message}
          registration={form.register('confirm_password')}
        />
        {generalError && (
          <p role="alert" className="text-sm text-destructive">
            {generalError.message}
          </p>
        )}
        <div>
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? 'Changing…' : 'Change password'}
          </Button>
        </div>
      </form>
    </div>
  )
}
