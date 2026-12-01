import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { server } from '@/test/server'
import { createAppQueryClient, RequireAuth, RequireReviewer } from '.'

const API = 'http://127.0.0.1:8000/api/v1'

function renderReviews(canReview: boolean) {
  server.use(
    http.get(`${API}/me`, () =>
      HttpResponse.json({
        email: 'someone@example.test',
        full_name: 'Someone',
        role: canReview ? 'MANAGER' : 'Requester',
        can_review: canReview,
      }),
    ),
  )
  return render(
    <QueryClientProvider client={createAppQueryClient()}>
      <MemoryRouter initialEntries={['/reviews']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route element={<RequireReviewer />}>
              <Route path="/reviews" element={<p>Queue items</p>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Review pages', () => {
  it('are shown to reviewers', async () => {
    renderReviews(true)
    expect(await screen.findByText('Queue items')).toBeInTheDocument()
  })

  it('explain themselves to requesters instead of showing an empty queue', async () => {
    renderReviews(false)
    expect(
      await screen.findByText('This page is for people who review requests.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Queue items')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to my requests' })).toHaveAttribute('href', '/')
  })
})
