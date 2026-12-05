import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/**
 * One MSW server for all tests; each test adds the handlers it needs. The request page also
 * loads the request's history (D-069); unless a test says otherwise it is empty. The review
 * queue asks who is signed in to group its items (R3-10): a manager unless a test says
 * otherwise.
 */
export const server = setupServer(
  http.get('http://127.0.0.1:8000/api/v1/me', () =>
    HttpResponse.json({
      email: 'demo.manager@example.test',
      full_name: 'Demo Manager',
      role: 'MANAGER',
      can_review: true,
      can_audit: false,
    }),
  ),
  http.get('http://127.0.0.1:8000/api/v1/requests/:id/history', () =>
    HttpResponse.json({ items: [] }),
  ),
)
