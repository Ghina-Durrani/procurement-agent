import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '@/test/server'
import type { AuditLogEntry, HistoryEntry } from './api'
import { AuditLogPage, RequestHistoryPanel } from '.'

const API = 'http://127.0.0.1:8000/api/v1'
const REQUEST_ID = '11111111-1111-4111-8111-111111111111'

function renderWithClient(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

function anEntry(changes: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    at: '2026-12-01T10:00:00Z',
    actor: 'System',
    action: 'POLICY_EVALUATED',
    summary: 'Company rules were checked.',
    status_after: 'AWAITING_APPROVAL',
    details: null,
    ...changes,
  }
}

function aLogEntry(id: number, changes: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    ...anEntry(),
    id,
    entity_type: 'procurement_request',
    entity_id: REQUEST_ID,
    details: { outcome: 'HUMAN_REVIEW', rules: ['POL-002'] },
    ...changes,
  }
}

describe('Request history', () => {
  it('shows what happened, in order, with plain words for the requester', async () => {
    server.use(
      http.get(`${API}/requests/${REQUEST_ID}/history`, () =>
        HttpResponse.json({
          items: [
            anEntry({
              action: 'REQUEST_RECEIVED',
              actor: 'Demo Employee',
              summary: 'Request submitted.',
              status_after: null,
            }),
            anEntry(),
            anEntry({
              action: 'REVIEW_DECIDED',
              actor: 'Demo Manager',
              summary: 'A reviewer approved it.',
              status_after: 'APPROVED',
            }),
          ],
        }),
      ),
    )
    renderWithClient(<RequestHistoryPanel requestId={REQUEST_ID} />)

    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('Demo Employee')
    expect(items[0]).toHaveTextContent('Request submitted.')
    expect(items[1]).toHaveTextContent('Status: Awaiting approval.')
    expect(items[2]).toHaveTextContent('A reviewer approved it.')
    expect(screen.queryByText(/POL-/)).not.toBeInTheDocument()
  })

  it('shows the recorded details when the server sends them (reviewers)', async () => {
    server.use(
      http.get(`${API}/requests/${REQUEST_ID}/history`, () =>
        HttpResponse.json({ items: [anEntry({ details: { rules: ['POL-002'], outcome: 'X' } })] }),
      ),
    )
    renderWithClient(<RequestHistoryPanel requestId={REQUEST_ID} />)
    expect(await screen.findByText('Rules: POL-002')).toBeInTheDocument()
    expect(screen.getByText('Outcome: X')).toBeInTheDocument()
  })

  it('shows recorded text as text, never as HTML', async () => {
    server.use(
      http.get(`${API}/requests/${REQUEST_ID}/history`, () =>
        HttpResponse.json({
          items: [anEntry({ actor: '<img src=x>', details: { note: '<script>x</script>' } })],
        }),
      ),
    )
    const { container } = renderWithClient(<RequestHistoryPanel requestId={REQUEST_ID} />)
    expect(await screen.findByText(/<img src=x>/)).toBeInTheDocument()
    expect(container.querySelector('img, script')).toBeNull()
  })
})

describe('Audit log page', () => {
  it('lists events, filters by event and pages through them', async () => {
    const asked: string[] = []
    server.use(
      http.get(`${API}/audit`, ({ request }) => {
        const url = new URL(request.url)
        asked.push(url.search)
        const offset = Number(url.searchParams.get('offset'))
        return HttpResponse.json({
          items: [aLogEntry(100 - offset, { actor: offset ? 'Second page' : 'Demo Manager' })],
          total: 30,
        })
      }),
    )
    renderWithClient(<AuditLogPage />)

    const table = await screen.findByRole('table')
    expect(within(table).getByText('Demo Manager')).toBeInTheDocument()
    expect(within(table).getByText('Company rules checked')).toBeInTheDocument()
    expect(within(table).getByText('Rules: POL-002')).toBeInTheDocument()
    expect(screen.getByText('30 events')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Second page')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Event'), 'SIGNED_IN')
    expect(asked).toEqual([
      '?limit=25&offset=0',
      '?limit=25&offset=25',
      '?limit=25&offset=0&action=SIGNED_IN',
    ])
  })

  it('shows the server refusal for non-auditors', async () => {
    server.use(
      http.get(`${API}/audit`, () =>
        HttpResponse.json(
          {
            code: 'FORBIDDEN',
            message: 'Only auditors can see the company audit log.',
            field_errors: null,
          },
          { status: 403 },
        ),
      ),
    )
    renderWithClient(<AuditLogPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Only auditors')
  })
})
