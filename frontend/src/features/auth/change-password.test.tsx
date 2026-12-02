import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { server } from '@/test/server'
import { ChangePasswordPage, createAppQueryClient, LoginPage, RequireAuth } from '.'

const API = 'http://127.0.0.1:8000/api/v1'
const ME = { email: 'demo.employee@example.test', full_name: 'Demo Employee', role: 'Requester' }
const OLD = 'correct horse battery staple'
const NEW = 'a brand new long passphrase'

function renderPage() {
  return render(
    <QueryClientProvider client={createAppQueryClient()}>
      <MemoryRouter initialEntries={['/account/password']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<Outlet />}>
              <Route path="/" element={<p>Home page</p>} />
              <Route path="/account/password" element={<ChangePasswordPage />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
      <Toaster />
    </QueryClientProvider>,
  )
}

/** /me answers as the employee until the server signs them out. */
function passwordServer(answer: (body: Record<string, string>) => Response) {
  const bodies: Record<string, string>[] = []
  let signedIn = true
  server.use(
    http.get(`${API}/me`, () =>
      signedIn
        ? HttpResponse.json(ME)
        : HttpResponse.json(
            { code: 'UNAUTHENTICATED', message: 'Please sign in.', field_errors: null },
            { status: 401 },
          ),
    ),
    http.post(`${API}/auth/password`, async ({ request }) => {
      const body = (await request.json()) as Record<string, string>
      bodies.push(body)
      const response = answer(body)
      if (response.status === 401) signedIn = false
      return response
    }),
  )
  return bodies
}

async function fill(current: string, next: string, confirm = next) {
  if (current) await userEvent.type(await screen.findByLabelText('Current password'), current)
  if (next) await userEvent.type(screen.getByLabelText('New password'), next)
  if (confirm) await userEvent.type(screen.getByLabelText('Confirm new password'), confirm)
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
}

const fieldError = (field: string, message: string) =>
  HttpResponse.json(
    {
      code: 'VALIDATION_ERROR',
      message: 'Some fields are not valid.',
      field_errors: { [field]: message },
    },
    { status: 422 },
  )

describe('Change password', () => {
  it('changes the password, confirms with a toast and goes home', async () => {
    const bodies = passwordServer(() => new HttpResponse(null, { status: 204 }))
    renderPage()
    await fill(OLD, NEW)

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(await screen.findByText(/Password changed/)).toBeInTheDocument()
    // The confirmation copy never leaves the browser.
    expect(bodies).toEqual([{ current_password: OLD, new_password: NEW }])
  })

  it('checks the form before calling the server', async () => {
    const bodies = passwordServer(() => new HttpResponse(null, { status: 204 }))
    renderPage()
    await fill(OLD, 'short', 'short')
    expect(screen.getByText('Use at least 12 characters.')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('New password'))
    await userEvent.clear(screen.getByLabelText('Confirm new password'))
    await userEvent.type(screen.getByLabelText('New password'), NEW)
    await userEvent.type(screen.getByLabelText('Confirm new password'), `${NEW}x`)
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(screen.getByText('The two new passwords do not match.')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('New password'))
    await userEvent.clear(screen.getByLabelText('Confirm new password'))
    await userEvent.type(screen.getByLabelText('New password'), OLD)
    await userEvent.type(screen.getByLabelText('Confirm new password'), OLD)
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(
      screen.getByText('Choose a password different from your current one.'),
    ).toBeInTheDocument()
    expect(bodies).toEqual([])
  })

  it('shows a wrong current password on its field and clears it', async () => {
    passwordServer(() => fieldError('current_password', 'The current password is not correct.'))
    renderPage()
    await fill('not my password', NEW)
    expect(await screen.findByText('The current password is not correct.')).toBeInTheDocument()
    expect(screen.getByLabelText('Current password')).toHaveValue('')
    expect(screen.getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the server reason for a weak new password', async () => {
    passwordServer(() =>
      fieldError('new_password', 'This password is too common. Choose something harder to guess.'),
    )
    renderPage()
    await fill(OLD, 'Password1234')
    expect(await screen.findByText(/too common/)).toBeInTheDocument()
  })

  it('goes to sign-in when the server signs everyone out after too many wrong passwords', async () => {
    passwordServer(() =>
      HttpResponse.json(
        { code: 'UNAUTHENTICATED', message: 'Too many wrong passwords.', field_errors: null },
        { status: 401 },
      ),
    )
    renderPage()
    await fill('not my password', NEW)
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('uses password fields that password managers understand', async () => {
    passwordServer(() => new HttpResponse(null, { status: 204 }))
    renderPage()
    const current = await screen.findByLabelText('Current password')
    expect(current).toHaveAttribute('type', 'password')
    expect(current).toHaveAttribute('autocomplete', 'current-password')
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute(
      'autocomplete',
      'new-password',
    )
  })
})
