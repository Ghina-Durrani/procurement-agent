import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderAt } from '@/test/render'
import { API, aRequest } from '@/test/requests-data'
import { server } from '@/test/server'

const ANSWER_URL = `${API}/${aRequest().id}/clarifications`

describe('Follow-up questions', () => {
  it('shows the open question and sends the exact answer', async () => {
    const request = aRequest()
    const answered = aRequest({
      status: 'APPROVED',
      outcome: 'CONTINUE',
      missing_fields: [],
      clarifications: [
        {
          ...request.clarifications[0],
          answer: '  Rs 30,000 total ',
          answered_at: '2026-11-24T10:05:00Z',
        },
      ],
    })
    let sent: unknown = null
    server.use(
      http.get(`${API}/${request.id}`, () => HttpResponse.json(request)),
      http.post(ANSWER_URL, async ({ request: sentRequest }) => {
        sent = await sentRequest.json()
        return HttpResponse.json(answered)
      }),
    )
    renderAt(`/requests/${request.id}`)

    expect(
      await screen.findByText('What is the estimated total cost of the whole request?'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Round 1 of 2/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Your answer'), '  Rs 30,000 total ')
    await userEvent.click(screen.getByRole('button', { name: 'Send answer' }))

    expect(await screen.findByText('Approved')).toBeInTheDocument()
    expect(sent).toEqual({ answer: '  Rs 30,000 total ' })
    // The round is answered: its answer is shown and the form is gone.
    expect(screen.queryByRole('button', { name: 'Send answer' })).not.toBeInTheDocument()
  })

  it("shows a reviewer's question as text with who asked it", async () => {
    const question = '<b>Which model?</b> Is it only for the meeting room?'
    const request = aRequest({
      clarifications: [
        {
          round_number: 1,
          questions: [{ field: 'reviewer_question', question, asked_by: 'Demo Manager' }],
          answer: null,
          asked_at: '2026-11-24T10:00:01Z',
          answered_at: null,
        },
      ],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    const { container } = renderAt(`/requests/${request.id}`)

    expect(await screen.findByText(question)).toBeInTheDocument()
    expect(screen.getByText('(asked by Demo Manager)')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
    expect(screen.getByLabelText('Your answer')).toBeInTheDocument()
  })

  it('refuses a blank answer without calling the server', async () => {
    const request = aRequest()
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`) // no POST handler: any call would fail the test
    await userEvent.click(await screen.findByRole('button', { name: 'Send answer' }))
    expect(await screen.findByText('Write your answer.')).toBeInTheDocument()
  })

  it('warns on the last round', async () => {
    const request = aRequest({
      clarifications: [
        {
          ...aRequest().clarifications[0],
          answer: 'Not sure yet.',
          answered_at: '2026-11-24T10:05:00Z',
        },
        { ...aRequest().clarifications[0], round_number: 2 },
      ],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)
    expect(await screen.findByText(/This is the last round/)).toBeInTheDocument()
    expect(screen.getByText('Not sure yet.')).toBeInTheDocument()
  })

  it('shows a conflict from the server as a message', async () => {
    const request = aRequest()
    server.use(
      http.get(`${API}/${request.id}`, () => HttpResponse.json(request)),
      http.post(ANSWER_URL, () =>
        HttpResponse.json(
          {
            code: 'CONFLICT',
            message: 'This request is not waiting for more details.',
            field_errors: null,
          },
          { status: 409 },
        ),
      ),
    )
    renderAt(`/requests/${request.id}`)
    await userEvent.type(await screen.findByLabelText('Your answer'), 'Rs 30,000')
    await userEvent.click(screen.getByRole('button', { name: 'Send answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This request is not waiting for more details.',
    )
  })

  it('shows an answer as text, never as HTML, and no form once a person reviews', async () => {
    const request = aRequest({
      status: 'AWAITING_APPROVAL',
      clarifications: [
        {
          ...aRequest().clarifications[0],
          answer: '<img src=x onerror="alert(1)">',
          answered_at: '2026-11-24T10:05:00Z',
        },
      ],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    const { container } = renderAt(`/requests/${request.id}`)
    expect(await screen.findByText('<img src=x onerror="alert(1)">')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Send answer' })).not.toBeInTheDocument()
  })
})

describe('Reviews on the request page', () => {
  it('shows who decided and their comment', async () => {
    const request = aRequest({
      status: 'REJECTED',
      clarifications: [],
      approvals: [
        {
          required_role: 'MANAGER',
          decision: 'REJECTED',
          decided_by: 'Demo Manager',
          decided_at: '2026-11-28T10:00:00Z',
          comment: 'Use the existing chairs.',
        },
      ],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)
    expect(await screen.findByText(/Rejected by Demo Manager/)).toBeInTheDocument()
    expect(screen.getByText('Use the existing chairs.')).toBeInTheDocument()
  })
})

describe('Withdraw', () => {
  it('asks for confirmation, then withdraws', async () => {
    const request = aRequest({ status: 'AWAITING_APPROVAL', clarifications: [] })
    const withdrawn = aRequest({ status: 'WITHDRAWN', clarifications: [], can_withdraw: false })
    let calls = 0
    server.use(
      http.get(`${API}/${request.id}`, () => HttpResponse.json(request)),
      http.post(`${API}/${request.id}/withdraw`, () => {
        calls += 1
        return HttpResponse.json(withdrawn)
      }),
    )
    renderAt(`/requests/${request.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    expect(calls).toBe(0)
    await userEvent.click(screen.getByRole('button', { name: 'Yes, withdraw' }))
    expect(await screen.findByText('Withdrawn')).toBeInTheDocument()
    expect(calls).toBe(1)
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).not.toBeInTheDocument()
  })

  it('has no withdraw button when the request is closed', async () => {
    const request = aRequest({ status: 'REJECTED', clarifications: [], can_withdraw: false })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)
    expect(await screen.findByText('Rejected')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).not.toBeInTheDocument()
  })
})

describe('Rounds and reviewer questions (D-068 (2))', () => {
  it("labels a reviewer's question apart from the system's rounds", async () => {
    const base = aRequest()
    const request = aRequest({
      clarifications: [
        { ...base.clarifications[0], answer: 'Rs 30,000', answered_at: '2026-11-24T10:05:00Z' },
        {
          round_number: 2,
          questions: [
            {
              field: 'reviewer_question',
              question: 'Is there a quotation?',
              asked_by: 'Demo Manager',
            },
          ],
          answer: null,
          asked_at: '2026-11-24T11:00:00Z',
          answered_at: null,
        },
      ],
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(await screen.findByText(/Round 1 of 2/)).toBeInTheDocument()
    expect(screen.getByText(/Question from a reviewer/)).toBeInTheDocument()
    expect(screen.queryByText(/Round 2 of 2/)).not.toBeInTheDocument()
    expect(
      screen.getByText('Your answer is checked again and goes back to the reviewer.'),
    ).toBeInTheDocument()
  })
})

describe("A reviewer reading a colleague's request (R3-13)", () => {
  it('shows the exchange but no answer form or withdraw', async () => {
    const request = aRequest({
      viewer_is_requester: false,
      can_withdraw: false,
      requester_name: 'Demo Employee',
    })
    server.use(http.get(`${API}/${request.id}`, () => HttpResponse.json(request)))
    renderAt(`/requests/${request.id}`)

    expect(
      await screen.findByText('What is the estimated total cost of the whole request?'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send answer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Withdraw request/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to the review queue/ })).toBeInTheDocument()
    expect(screen.getByText(/From Demo Employee/)).toBeInTheDocument()
  })
})
