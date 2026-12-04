import { zodResolver } from '@hookform/resolvers/zod'
import * as Dialog from '@radix-ui/react-dialog'
import { LoaderCircle, X } from 'lucide-react'
import { useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import { useRegister, useSignIn } from '../hooks/useAuth'
import { registerSchema, signInSchema, type CredentialsInput } from '../lib/validation'

type Mode = 'sign-in' | 'register'

interface AuthDialogProps {
  open: boolean
  reason: string | null
  onOpenChange: (open: boolean) => void
}

export function AuthDialog({ open, reason, onOpenChange }: AuthDialogProps) {
  const [mode, setMode] = useState<Mode>('sign-in')

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setMode('sign-in')
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog dialog--narrow">
          <div className="dialog__header">
            <div>
              <Dialog.Title className="dialog__title">{mode === 'sign-in' ? 'Sign in' : 'Create an account'}</Dialog.Title>
              <Dialog.Description className="dialog__description">
                {reason ?? 'Anyone can read the queue. Sign in to create, update or delete tickets.'}
              </Dialog.Description>
            </div>
          </div>

          {import.meta.env.MODE === 'demo' && (
            <p className="hint">Demo mode: any e-mail and a password of 8+ characters will work.</p>
          )}

          {/* Keyed so switching mode starts with a clean form. */}
          <CredentialsForm key={mode} mode={mode} onDone={() => onOpenChange(false)} />

          <p className="dialog__switch">
            {mode === 'sign-in' ? 'New to the team?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => setMode(mode === 'sign-in' ? 'register' : 'sign-in')}
            >
              {mode === 'sign-in' ? 'Create an account' : 'Sign in instead'}
            </button>
          </p>

          {/* Placed last so Radix moves focus to the first form field when the dialog opens. */}
          <Dialog.Close asChild>
            <button type="button" className="icon-button dialog__close" aria-label="Close">
              <X size={18} aria-hidden="true" />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function CredentialsForm({ mode, onDone }: { mode: Mode; onDone: () => void }) {
  const id = useId()
  const signIn = useSignIn()
  const register = useRegister()
  const {
    register: field,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CredentialsInput>({
    resolver: zodResolver(mode === 'sign-in' ? signInSchema : registerSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onTouched',
  })

  const submit = handleSubmit(async (values) => {
    try {
      const user = await (mode === 'sign-in' ? signIn : register).mutateAsync(values)
      toast.success(mode === 'sign-in' ? `Signed in as ${user.email}` : `Welcome, ${user.email}`)
      onDone()
    } catch (error) {
      if (error instanceof ApiError) {
        const emailError = error.fieldError('email')
        const passwordError = error.fieldError('password')
        if (emailError) setError('email', { message: emailError })
        if (passwordError) setError('password', { message: passwordError })
        if (!emailError && !passwordError) {
          setError('root.server', { message: error.detail ? `${error.title} ${error.detail}` : error.title })
        }
      } else {
        setError('root.server', { message: 'Something went wrong. Try again.' })
      }
    }
  })

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={`${id}-email`} className="field__label">
          E-mail
        </label>
        <input
          id={`${id}-email`}
          className="input"
          type="email"
          autoComplete="email"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${id}-email-error` : undefined}
          {...field('email')}
        />
        {errors.email && (
          <p id={`${id}-email-error`} className="field__error">
            {errors.email.message}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={`${id}-password`} className="field__label">
          Password
        </label>
        <input
          id={`${id}-password`}
          className="input"
          type="password"
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? `${id}-password-error` : undefined}
          {...field('password')}
        />
        {errors.password && (
          <p id={`${id}-password-error`} className="field__error">
            {errors.password.message}
          </p>
        )}
      </div>

      {errors.root?.server && (
        <p className="form__error" role="alert">
          {errors.root.server.message}
        </p>
      )}

      <div className="form__actions">
        <button type="submit" className="button button--primary button--wide" disabled={isSubmitting}>
          {isSubmitting && <LoaderCircle size={16} className="spin" aria-hidden="true" />}
          {mode === 'sign-in' ? (isSubmitting ? 'Signing in…' : 'Sign in') : isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </div>
    </form>
  )
}
