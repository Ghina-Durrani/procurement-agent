import { focusManager, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router'
import { MyRequestsPage } from '@/features/requests'
import { server } from '@/test/server'
import { safeReturnPath } from './LoginPage'
import { createAppQueryClient, LoginPage, RequireAuth, roleLabel, UserMenu } from '.'

const API = 'http://127.0.0.1:8000/api/v1'
const MANAGER = { email: 'demo.manager@example.test', full_name: 'Demo Manager', role: 'MANAGER' }
const SIGNED_OUT = { code: 'UNAUTHENTICATED', message: 'Please sign in.', field_errors: null }
const WRONG = {
  code: 'UNAUTHENTICATED',
  message: 'Email or password is incorrect. After several failed attempts, sign-in is paused.',
  field_errors: null,
}

/** The real guard, sign-in page and query client, around one inner page. */
function renderApp(path: string) {
  return render(
    <QueryClientProvider client={createAppQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route
              element={
                <>
                  <UserMenu />
                  <Link to="/">Home</Link>
                  <Outlet />
                </>
              }
            >
              <Route path="/" element={<MyRequestsPage />} />
              <Route path="/reviews" element={<p>Review page</p>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** A tiny server: /me answers by whether sign-in happened; sign-out ends it. */
function sessionServer(password = 'correct horse battery staple') {
  let signedIn = false
  const calls: string[] = []
  server.use(
    http.get(`${API}/me`, () =>
      signedIn ? HttpResponse.json(MANAGER) : HttpResponse.json(SIGNED_OUT, { status: 401 }),
    ),
    http.post(`${API}/auth/login`, async ({ request }) => {
      const body = (await request.json()) as { email: string; password: string }
      calls.push(`login ${body.email}`)
      if (body.password !== password) return HttpResponse.json(WRONG, { status: 401 })
      signedIn = true
      return HttpResponse.json(MANAGER)
    }),
    http.post(`${API}/auth/logout`, () => {
      calls.push('logout')
      signedIn = false
      return new HttpResponse(null, { status: 204 })
    }),
    http.get(`${API}/requests`, () =>
      signedIn
        ? HttpResponse.json({ items: [], total: 0 })
        : HttpResponse.json(SIGNED_OUT, { status: 401 }),
    ),
  )
  return {
    calls,
    endSession: () => {
      signedIn = false
    },
  }
}

describe('Sign-in', () => {
  it('sends a signed-out visitor to sign in, then back to the page they wanted', async () => {
    const { calls } = sessionServer()
    renderApp('/reviews')
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Review page')).not.toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Email'), '  demo.manager@example.test ')
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Review page')).toBeInTheDocument()
    expect(screen.getByText('Demo Manager')).toBeInTheDocument()
    expect(screen.getByText('· Manager')).toBeInTheDocument()
    expect(calls).toEqual(['login demo.manager@example.test'])
  })

  it('shows the server message on a wrong password and clears the password', async () => {
    sessionServer()
    renderApp('/')
    await userEvent.type(await screen.findByLabelText('Email'), 'demo.manager@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong password')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    expect(screen.getByLabelText('Email')).toHaveValue('demo.manager@example.test')
  })

  it('checks the form before calling the server', async () => {
    const { calls } = sessionServer()
    renderApp('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Enter your email.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(calls).toEqual([])
  })

  it('the password field hides what is typed and suits password managers', async () => {
    sessionServer()
    renderApp('/')
    const password = await screen.findByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username')
  })
})

describe('Signed in', () => {
  it('signs out and goes back to the sign-in page', async () => {
    const { calls } = sessionServer()
    renderApp('/')
    await userEvent.type(await screen.findByLabelText('Email'), 'demo.manager@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Demo Manager')).not.toBeInTheDocument()
    expect(calls).toContain('logout')
  })

  it('goes to sign-in when the session ends while using the app', async () => {
    const session = sessionServer()
    renderApp('/reviews')
    await userEvent.type(await screen.findByLabelText('Email'), 'demo.manager@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Review page')).toBeInTheDocument()

    // The server ends the session (idle timeout); the next page's call answers 401.
    session.endSession()
    await userEvent.click(screen.getByRole('link', { name: 'Home' }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Demo Manager')).not.toBeInTheDocument()
  })
})

describe('Coming back to the tab', () => {
  it('shows sign-in at once when the session ended elsewhere, without a reload', async () => {
    const session = sessionServer()
    renderApp('/reviews')
    await userEvent.type(await screen.findByLabelText('Email'), 'demo.manager@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Review page')).toBeInTheDocument()

    // The password is changed in another browser; this tab is in the background.
    session.endSession()
    act(() => focusManager.setFocused(false))
    act(() => focusManager.setFocused(true))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Review page')).not.toBeInTheDocument()
    act(() => focusManager.setFocused(undefined))
  })

  it('stays on the page when the session is still valid', async () => {
    sessionServer()
    renderApp('/reviews')
    await userEvent.type(await screen.findByLabelText('Email'), 'demo.manager@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Review page')).toBeInTheDocument()

    act(() => focusManager.setFocused(false))
    act(() => focusManager.setFocused(true))
    expect(await screen.findByText('Review page')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument()
    act(() => focusManager.setFocused(undefined))
  })
})

describe('helpers', () => {
  it.each([
    ['/requests/1', '/requests/1'],
    ['/reviews?x=1', '/reviews?x=1'],
    ['//evil.example', '/'],
    ['https://evil.example', '/'],
    [undefined, '/'],
    [42, '/'],
  ])('return path %s -> %s', (value, expected) => {
    expect(safeReturnPath(value)).toBe(expected)
  })

  it.each([
    ['MANAGER', 'Manager'],
    ['SENIOR_MANAGER', 'Senior Manager'],
    ['PROCUREMENT_OFFICER', 'Procurement Officer'],
    ['Requester', 'Requester'],
  ])('role %s reads as %s', (role, label) => {
    expect(roleLabel(role)).toBe(label)
  })
})
