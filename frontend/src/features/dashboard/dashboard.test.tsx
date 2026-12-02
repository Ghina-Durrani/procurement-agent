import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { aRequest } from '@/test/requests-data'
import { server } from '@/test/server'
import { DashboardPage } from '.'

const API = 'http://127.0.0.1:8000/api/v1'

function serve({ canReview, queue = 0 }: { canReview: boolean; queue?: number }) {
  let queueCalls = 0
  server.use(
    http.get(`${API}/me`, () =>
      HttpResponse.json({
        email: 'demo.employee@example.test',
        full_name: 'Demo Employee',
        role: canReview ? 'MANAGER' : 'Requester',
        can_review: canReview,
        can_audit: false,
      }),
    ),
    http.get(`${API}/requests/stats`, () =>
      HttpResponse.json({
        by_status: {
          NEEDS_CLARIFICATION: 2,
          AWAITING_APPROVAL: 3,
          NEEDS_VERIFICATION: 1,
          APPROVED: 4,
          BLOCKED: 1,
          REJECTED: 1,
          WITHDRAWN: 5,
        },
        total: 17,
      }),
    ),
    http.get(`${API}/requests`, () =>
      HttpResponse.json({
        items: Array.from({ length: 7 }, (_, i) =>
          aRequest({ id: `id-${i}`, message: i === 0 ? '<b>bold?</b> chairs' : `Request ${i}` }),
        ),
        total: 7,
      }),
    ),
    http.get(`${API}/reviews`, () => {
      queueCalls += 1
      return HttpResponse.json({ items: Array.from({ length: queue }, () => ({})) })
    }),
  )
  return { queueCalls: () => queueCalls }
}

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Dashboard', () => {
  it('counts my requests in plain groups and shows the latest five', async () => {
    serve({ canReview: false })
    const { container } = renderDashboard()

    expect(await screen.findByText('Welcome, Demo Employee')).toBeInTheDocument()
    const summary = await screen.findByRole('region', { name: 'My requests' })
    const card = (title: string) => within(summary).getByText(title).parentElement!
    expect(card('Need your answer')).toHaveTextContent('2')
    expect(card('Being reviewed')).toHaveTextContent('4')
    expect(card('Approved')).toHaveTextContent('4')
    expect(card('Not approved')).toHaveTextContent('2')

    expect(screen.getByText('2 of your requests need your answer.')).toBeInTheDocument()
    const recent = screen.getByRole('region', { name: 'Recent requests' })
    expect(within(recent).getAllByRole('link', { name: /Needs more details/ })).toHaveLength(5)
    expect(within(recent).getByText('<b>bold?</b> chairs')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
  })

  it('shows reviewers how many items wait for them', async () => {
    serve({ canReview: true, queue: 3 })
    renderDashboard()
    const link = await screen.findByRole('link', { name: /Waiting for your review/ })
    expect(link).toHaveTextContent('3')
    expect(link).toHaveAttribute('href', '/reviews')
  })

  it('does not ask for the review queue for requesters', async () => {
    const calls = serve({ canReview: false })
    renderDashboard()
    await screen.findByText('Welcome, Demo Employee')
    await screen.findByRole('region', { name: 'Recent requests' })
    expect(screen.queryByText('Waiting for your review')).not.toBeInTheDocument()
    expect(calls.queueCalls()).toBe(0)
  })
})
