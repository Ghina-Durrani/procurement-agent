import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/**
 * One MSW server for all tests; each test adds the handlers it needs. The request page also
 * loads the request's history (D-069); unless a test says otherwise it is empty.
 */
export const server = setupServer(
  http.get('http://127.0.0.1:8000/api/v1/requests/:id/history', () =>
    HttpResponse.json({ items: [] }),
  ),
)
