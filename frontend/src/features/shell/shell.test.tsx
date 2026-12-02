import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { createAppQueryClient, LoginPage, RequireAuth } from '@/features/auth'
import { server } from '@/test/server'
import { AppShell } from '.'

const API = 'http://127.0.0.1:8000/api/v1'

function serve(me: { role: string; can_review: boolean; can_audit: boolean }, queue = 0) {
  let signedIn = true
  server.use(
    http.get(`${API}/me`, () =>
      signedIn
        ? HttpResponse.json({ email: 'x@example.test', full_name: 'Demo Person', ...me })
        : HttpResponse.json(
            { code: 'UNAUTHENTICATED', message: 'Please sign in.', field_errors: null },
            { status: 401 },
          ),
    ),
    http.get(`${API}/reviews`, () =>
      HttpResponse.json({ items: Array.from({ length: queue }, () => ({})) }),
    ),
    http.post(`${API}/auth/logout`, () => {
      signedIn = false
      return new HttpResponse(null, { status: 204 })
    }),
  )
}

function renderShell(path = '/') {
  return render(
    <QueryClientProvider client={createAppQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppShell />}>
              <Route path="*" element={<p>Page body</p>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const navNames = () =>
  within(screen.getByRole('navigation', { name: 'Main' }))
    .getAllByRole('link')
    .map((link) => link.textContent)

describe('App shell', () => {
  it('shows a requester only their own pages', async () => {
    serve({ role: 'Requester', can_review: false, can_audit: false })
    renderShell()
    expect(await screen.findByText('Page body')).toBeInTheDocument()
    expect(navNames()).toEqual(['Dashboard', 'My requests', 'New request'])
    expect(screen.getByText('Demo Person')).toBeInTheDocument()
    expect(screen.getByText('Requester')).toBeInTheDocument()
  })

  it('adds the review queue with its count, and the audit log for auditors', async () => {
    serve({ role: 'SENIOR_MANAGER', can_review: true, can_audit: true }, 4)
    renderShell('/reviews')
    expect(await screen.findByLabelText('4 waiting')).toBeInTheDocument()
    expect(navNames()).toEqual([
      'Dashboard',
      'My requests',
      'New request',
      'Review queue4',
      'Audit log',
    ])
    expect(screen.getByRole('link', { name: /Review queue/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByText('Senior Manager')).toBeInTheDocument()
  })

  it('marks the current page, and a request page belongs to My requests', async () => {
    serve({ role: 'Requester', can_review: false, can_audit: false })
    renderShell('/requests/abc')
    await screen.findByText('Page body')
    expect(screen.getByRole('link', { name: 'My requests' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'New request' })).not.toHaveAttribute('aria-current')
  })

  it('opens and closes the menu on phones', async () => {
    serve({ role: 'Requester', can_review: false, can_audit: false })
    renderShell()
    const button = await screen.findByRole('button', { name: 'Open menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    await userEvent.click(screen.getByRole('link', { name: 'New request' }))
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument()
  })

  it('signs out from the sidebar', async () => {
    serve({ role: 'Requester', can_review: false, can_audit: false })
    renderShell()
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})
