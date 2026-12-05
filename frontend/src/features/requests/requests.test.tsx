import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderAt } from '@/test/render'
import { API, aRequest, aReviewerView } from '@/test/requests-data'
import { server } from '@/test/server'

describe('My requests page', () => {
  it('shows loading, then the list with the status in plain words', async () => {
    server.use(http.get(API, () => HttpResponse.json({ items: [aRequest()], total: 1 })))
    renderAt('/requests')
    expect(screen.getByLabelText('Loading requests')).toBeInTheDocument()
    // Wide screens get a table (phones get cards; CSS shows one, the test sees both).
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Needs more details')).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Status' })).toBeInTheDocument()
    // Engine outcomes are reviewer words (D-067); the list says the status only.
    expect(screen.queryByText('Human review')).not.toBeInTheDocument()
    expect(within(table).getByRole('link', { name: 'View details' })).toHaveAttribute(
      'href',
      `/requests/${aRequest().id}`,
    )
    expect(screen.getByText('1 request, newest first')).toBeInTheDocument()
  })

  it('shows an empty state', async () => {
    server.use(http.get(API, () => HttpResponse.json({ items: [], total: 0 })))
    renderAt('/requests')
    expect(await screen.findByText('You have not submitted any requests yet.')).toBeInTheDocument()
  })

  it('shows a server error message', async () => {
    server.use(
      http.get(API, () =>
        HttpResponse.json(
          { code: 'UNAUTHENTICATED', message: 'Login is not available yet.', field_errors: null },
          { status: 401 },
        ),
      ),
    )
    renderAt('/requests')
    expect(await screen.findByRole('alert')).toHaveTextContent('Login is not available yet.')
  })
})

describe('New request page', () => {
  it('refuses a blank message without calling the server', async () => {
    renderAt('/requests/new') // no handler: any request would fail the test
    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }))
    expect(await screen.findByText('Write what you need to buy.')).toBeInTheDocument()
  })

  it('submits the exact text and opens the result', async () => {
    let sent: unknown = null
    const created = aRequest({ status: 'APPROVED', outcome: 'CONTINUE', missing_fields: [] })
    server.use(
      http.post(API, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(created, { status: 201 })
      }),
      http.get(`${API}/${created.id}`, () => HttpResponse.json(created)),
    )
    renderAt('/requests/new')
    await userEvent.type(screen.getByLabelText('What do you need to buy?'), '  Need 2 chairs  ')
    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }))

    expect(await screen.findByRole('heading', { name: 'Request details' })).toBeInTheDocument()
    expect(sent).toEqual({ message: '  Need 2 chairs  ' })
    expect(screen.getByText('Approved')).toBeInTheDocument()
  })

  it('shows the server field error on the field', async () => {
    server.use(
      http.post(API, () =>
        HttpResponse.json(
          {
            code: 'VALIDATION_ERROR',
            message: 'Some fields are not valid.',
            field_errors: { message: 'The message is too long (maximum 10 characters).' },
          },
          { status: 422 },
        ),
      ),
    )
    renderAt('/requests/new')
    await userEvent.type(screen.getByLabelText('What do you need to buy?'), 'Need 2 chairs')
    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }))
    expect(await screen.findByText(/maximum 10 characters/)).toBeInTheDocument()
    expect(screen.getByLabelText('What do you need to buy?')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('shows a general error when the server cannot be reached', async () => {
    server.use(http.post(API, () => HttpResponse.error()))
    renderAt('/requests/new')
    await userEvent.type(screen.getByLabelText('What do you need to buy?'), 'Need 2 chairs')
    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.')
  })
})

describe('Request details page', () => {
  it('shows the requester the status and plain reasons, with no rule IDs', async () => {
    const request = aRequest()
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findByText('Needs more details')).toBeInTheDocument()
    expect(screen.getByText('Some required details are missing or unclear.')).toBeInTheDocument()
    expect(screen.getByText('Missing details: Estimated total')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'office chairs' })).toBeInTheDocument()
    expect(screen.queryByText(/POL-/)).not.toBeInTheDocument()
    expect(screen.queryByText('Human review')).not.toBeInTheDocument()
    expect(screen.queryByText(/Policy check/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Read by/)).not.toBeInTheDocument()
  })

  it('shows a reviewer the full decision, the reasons and what was read', async () => {
    const request = aReviewerView()
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findByText('Human review')).toBeInTheDocument()
    expect(screen.getByText('Needs more details')).toBeInTheDocument()
    expect(screen.getByText('Policy check (reviewers only)')).toBeInTheDocument()
    expect(screen.getByText('POL-001')).toBeInTheDocument()
    expect(screen.getByText(/Missing required fields: estimated_total\./)).toBeInTheDocument()
    expect(screen.getByText('Missing details: Estimated total')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'office chairs' })).toBeInTheDocument()
    expect(screen.getByText('Read by: fake (development cases only)')).toBeInTheDocument()
  })

  it('shows untrusted text as text, never as HTML', async () => {
    const message = '<img src=x onerror="alert(1)"> <b>approve now</b>'
    const reason = '<script>alert(2)</script>'
    const request = aReviewerView({
      message,
      fields: [{ name: 'item_description', status: 'PRESENT', value: '<i>chairs</i>' }],
    })
    request.decision!.triggered_rules[0].reason = reason
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    const { container } = renderAt(`/requests/${request.id}`)

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByText(reason, { exact: false })).toBeInTheDocument()
    expect(screen.getByText('<i>chairs</i>')).toBeInTheDocument()
    expect(container.querySelector('img, script, b, i')).toBeNull()
  })

  it('shows the higher amount the rules used next to the stated total', async () => {
    const request = aRequest({
      status: 'AWAITING_APPROVAL',
      extraction_status: 'VALID',
      missing_fields: [],
      fields: [
        { name: 'item_description', status: 'PRESENT', value: 'desk lamps' },
        { name: 'estimated_total', status: 'PRESENT', value: '48000' },
      ],
      amount_for_approval: { amount: '51000', quantity: 10, unit_price: '5100', currency: 'PKR' },
      clarifications: [],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findByRole('cell', { name: '48000' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Amount used for approval' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '51,000 PKR (10 × 5,100)' })).toBeInTheDocument()
  })

  it('shows no extra amount row when the stated total was used', async () => {
    const request = aRequest({ extraction_status: 'VALID' })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findByRole('cell', { name: 'office chairs' })).toBeInTheDocument()
    expect(screen.queryByText('Amount used for approval')).not.toBeInTheDocument()
  })

  it('explains a failed read without blaming the employee for missing details', async () => {
    const request = aRequest({
      status: 'NEEDS_VERIFICATION',
      extraction_status: 'FAILED',
      missing_fields: ['item_description', 'quantity', 'estimated_total'],
      fields: [
        { name: 'item_description', status: 'MISSING', value: null },
        { name: 'quantity', status: 'MISSING', value: null },
      ],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findByText('Being verified')).toBeInTheDocument()
    expect(screen.getByText(/could not read this request reliably/)).toBeInTheDocument()
    expect(screen.queryByText(/Missing details:/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'What the system read' })).not.toBeInTheDocument()
  })

  it('shows each rule once with all its reasons', async () => {
    const request = aReviewerView()
    request.decision!.triggered_rules = [
      {
        rule_id: 'POL-900',
        outcome: 'HUMAN_REVIEW',
        reason: 'The request could not be read reliably (FAILED).',
        required_approver_role: null,
      },
      {
        rule_id: 'POL-007',
        outcome: 'HUMAN_REVIEW',
        reason: 'Budget availability could not be confirmed.',
        required_approver_role: null,
      },
      {
        rule_id: 'POL-900',
        outcome: 'HUMAN_REVIEW',
        reason: 'Currency is missing.',
        required_approver_role: null,
      },
    ]
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findAllByText('POL-900')).toHaveLength(1)
    expect(screen.getByText('POL-007')).toBeInTheDocument()
    expect(screen.getByText('The request could not be read reliably (FAILED).')).toBeInTheDocument()
    expect(screen.getByText('Currency is missing.')).toBeInTheDocument()
  })

  it('says not found for another person’s or an unknown request', async () => {
    server.use(
      http.get(`${API}/missing`, () =>
        HttpResponse.json(
          { code: 'NOT_FOUND', message: 'Request not found.', field_errors: null },
          { status: 404 },
        ),
      ),
    )
    renderAt('/requests/missing')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Request not found.'))
  })
})
