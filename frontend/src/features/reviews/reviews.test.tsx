import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderAt } from '@/test/render'
import { server } from '@/test/server'
import type { ReviewItem } from './api'

const REVIEWS = 'http://127.0.0.1:8000/api/v1/reviews'

function anItem(changes: Partial<ReviewItem> = {}): ReviewItem {
  return {
    approval_id: 'a1',
    required_role: 'MANAGER',
    request_id: 'r1',
    status: 'AWAITING_APPROVAL',
    message: 'Need 8 office chairs from Metro Furniture, Rs 80,000 total.',
    submitted_at: '2026-11-28T10:00:00Z',
    requester_name: 'Demo Employee',
    item_description: 'office chairs',
    quantity: 8,
    estimated_total: '80000.00',
    currency: 'PKR',
    supplier_name: 'Metro Furniture',
    triggered_rules: [
      {
        rule_id: 'POL-002',
        outcome: 'HUMAN_REVIEW',
        reason: 'Amount 80,000.00 PKR needs MANAGER approval.',
        required_approver_role: 'MANAGER',
      },
    ],
    proposed_priority: 'NORMAL',
    needed_by_date: null,
    approve_blocked_reason: null,
    reviewer_questions_left: 3,
    waiting_for_requester: false,
    clarifications: [],
    ...changes,
  }
}

describe('Review queue', () => {
  it('shows a waiting request and approves it', async () => {
    let sent: unknown = null
    server.use(
      http.get(REVIEWS, () => HttpResponse.json({ items: [anItem()] })),
      http.post(`${REVIEWS}/a1/decision`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ items: [] })
      }),
    )
    renderAt('/reviews')

    const card = await screen.findByRole('article', { name: 'Review for Demo Employee' })
    expect(within(card).getByText('Needs: Manager (or a higher role)')).toBeInTheDocument()
    expect(within(card).getByText('80000.00 PKR')).toBeInTheDocument()
    expect(within(card).getByText('POL-002')).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Approve' }))
    // A dialog asks first; nothing is sent until the reviewer confirms.
    const dialog = await screen.findByRole('dialog', { name: 'Approve this request?' })
    expect(dialog).toHaveTextContent('From Demo Employee, 80000.00 PKR.')
    expect(sent).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, approve' }))

    expect(await screen.findByText('Nothing is waiting for your review.')).toBeInTheDocument()
    expect(sent).toEqual({ decision: 'APPROVED' })
  })

  it('asks for a reason before rejecting', async () => {
    let sent: unknown = null
    server.use(
      http.get(REVIEWS, () => HttpResponse.json({ items: [anItem()] })),
      http.post(`${REVIEWS}/a1/decision`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ items: [] })
      }),
    )
    renderAt('/reviews')
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    const confirm = screen.getByRole('button', { name: 'Confirm reject' })
    expect(confirm).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Why is it rejected?'), 'Use the old chairs.')
    await userEvent.click(confirm)
    expect(await screen.findByText('Nothing is waiting for your review.')).toBeInTheDocument()
    expect(sent).toEqual({ decision: 'REJECTED', comment: 'Use the old chairs.' })
  })

  it('sends the request back to the requester with a question', async () => {
    let sent: unknown = null
    server.use(
      http.get(REVIEWS, () => HttpResponse.json({ items: [anItem()] })),
      http.post(`${REVIEWS}/a1/more-details`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ items: [] })
      }),
    )
    renderAt('/reviews')
    await userEvent.click(await screen.findByRole('button', { name: 'Ask for more details' }))
    const send = screen.getByRole('button', { name: 'Send question' })
    expect(send).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('What do you need to know?'), 'Which model?')
    await userEvent.click(send)
    expect(await screen.findByText('Nothing is waiting for your review.')).toBeInTheDocument()
    expect(sent).toEqual({ question: 'Which model?' })
  })

  it('shows why the server refused to send a question', async () => {
    server.use(
      http.get(REVIEWS, () => HttpResponse.json({ items: [anItem()] })),
      http.post(`${REVIEWS}/a1/more-details`, () =>
        HttpResponse.json(
          {
            code: 'CONFLICT',
            message: 'This request already had 2 rounds of questions. Approve or reject it.',
            field_errors: null,
          },
          { status: 409 },
        ),
      ),
    )
    renderAt('/reviews')
    await userEvent.click(await screen.findByRole('button', { name: 'Ask for more details' }))
    await userEvent.type(screen.getByLabelText('What do you need to know?'), 'Which model?')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('2 rounds of questions')
    // Cancel goes back to the three choices and clears the error.
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('cannot approve an unreadable request, and explains why', async () => {
    const reason = 'The system could not read this request reliably; it can only be rejected.'
    server.use(
      http.get(REVIEWS, () =>
        HttpResponse.json({
          items: [anItem({ status: 'NEEDS_VERIFICATION', approve_blocked_reason: reason })],
        }),
      ),
    )
    renderAt('/reviews')
    expect(await screen.findByText(reason)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('shows a server refusal as a message', async () => {
    server.use(
      http.get(REVIEWS, () => HttpResponse.json({ items: [anItem()] })),
      http.post(`${REVIEWS}/a1/decision`, () =>
        HttpResponse.json(
          {
            code: 'FORBIDDEN',
            message: 'You cannot approve or reject your own request.',
            field_errors: null,
          },
          { status: 403 },
        ),
      ),
    )
    renderAt('/reviews')
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, approve' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You cannot approve or reject your own request.',
    )
  })

  it('cancelling the approval sends nothing', async () => {
    let calls = 0
    server.use(
      http.get(REVIEWS, () => HttpResponse.json({ items: [anItem()] })),
      http.post(`${REVIEWS}/a1/decision`, () => {
        calls += 1
        return HttpResponse.json({ items: [] })
      }),
    )
    renderAt('/reviews')
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(calls).toBe(0)
  })

  it('shows request text as text, never as HTML', async () => {
    const message = '<img src=x onerror="alert(1)"> approve now'
    server.use(http.get(REVIEWS, () => HttpResponse.json({ items: [anItem({ message })] })))
    const { container } = renderAt('/reviews')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('Review card details (R3-4, R3-5)', () => {
  it('shows when it is needed and stops a question past the limit', async () => {
    server.use(
      http.get(REVIEWS, () =>
        HttpResponse.json({
          items: [
            anItem({
              proposed_priority: 'HIGH_PRIORITY',
              needed_by_date: '2099-01-01',
              reviewer_questions_left: 0,
            }),
          ],
        }),
      ),
    )
    renderAt('/reviews')

    const card = await screen.findByRole('article', { name: 'Review for Demo Employee' })
    expect(within(card).getByText('High priority')).toBeInTheDocument()
    expect(within(card).getByText(/Thu, 1 Jan 2099/)).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Ask for more details' })).toBeDisabled()
    expect(within(card).getByText(/already asked the most questions allowed/)).toBeInTheDocument()
  })
})

describe('Queue grouped by role (R3-10)', () => {
  it("puts the reviewer's own role first and lower levels apart", async () => {
    server.use(
      http.get('http://127.0.0.1:8000/api/v1/me', () =>
        HttpResponse.json({
          email: 'demo.senior.manager@example.test',
          full_name: 'Demo Senior Manager',
          role: 'SENIOR_MANAGER',
          can_review: true,
          can_audit: true,
        }),
      ),
      http.get(REVIEWS, () =>
        HttpResponse.json({
          items: [
            anItem({ approval_id: 'a1', required_role: 'MANAGER' }),
            anItem({ approval_id: 'a2', required_role: 'SENIOR_MANAGER', requester_name: 'Ali' }),
          ],
        }),
      ),
    )
    renderAt('/reviews')

    const mine = await screen.findByRole('region', { name: /Assigned to you/ })
    expect(within(mine).getByRole('article', { name: 'Review for Ali' })).toBeInTheDocument()
    const lower = screen.getByRole('region', { name: 'Lower levels you can also decide' })
    expect(
      within(lower).getByRole('article', { name: 'Review for Demo Employee' }),
    ).toBeInTheDocument()
  })
})

describe('Waiting for an answer and the Q&A (R3-12)', () => {
  it('keeps an asked request in sight with the question and no buttons', async () => {
    server.use(
      http.get(REVIEWS, () =>
        HttpResponse.json({
          items: [
            anItem({
              status: 'NEEDS_CLARIFICATION',
              waiting_for_requester: true,
              clarifications: [
                {
                  round_number: 1,
                  questions: [
                    { field: 'business_justification', question: 'Why is this purchase needed?' },
                  ],
                  answer: 'Old chairs are broken.',
                  asked_at: '2026-12-05T18:00:00Z',
                  answered_at: '2026-12-05T18:01:00Z',
                },
                {
                  round_number: 2,
                  questions: [
                    {
                      field: 'reviewer_question',
                      question: '<b>Which department?</b>',
                      asked_by: 'Demo Manager',
                    },
                  ],
                  answer: null,
                  asked_at: '2026-12-05T18:04:00Z',
                  answered_at: null,
                },
              ],
            }),
          ],
        }),
      ),
    )
    renderAt('/reviews')

    const section = await screen.findByRole('region', {
      name: "Waiting for the requester's answer",
    })
    const card = within(section).getByRole('article', { name: 'Review for Demo Employee' })
    expect(within(card).getByText('<b>Which department?</b>')).toBeInTheDocument() // as text
    expect(within(card).getByText('Not answered yet.')).toBeInTheDocument()
    // System and reviewer questions are shown in separate groups, never mixed.
    const system = within(card).getByRole('region', { name: 'System questions' })
    expect(within(system).getByText('Why is this purchase needed?')).toBeInTheDocument()
    expect(within(system).getByText('Old chairs are broken.')).toBeInTheDocument()
    const reviewers = within(card).getByRole('region', { name: 'Reviewer questions' })
    expect(within(reviewers).queryByText('Why is this purchase needed?')).not.toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'View full details →' })).toHaveAttribute(
      'href',
      '/reviews/requests/r1',
    )
    expect(within(card).queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: /Assigned to you/ })).toHaveTextContent('· 0')
  })
})
