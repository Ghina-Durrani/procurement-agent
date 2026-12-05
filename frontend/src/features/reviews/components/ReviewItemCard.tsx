import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/domain/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { roleLabel } from '@/features/auth'
import {
  PRIORITY_TEXT,
  fieldName,
  formatDate,
  formatNeededBy,
  groupRules,
} from '@/features/requests'
import type { ReviewItem } from '../api'

type ClarificationRound = ReviewItem['clarifications'][number]
import { useAskForMoreDetails, useDecideReview } from '../hooks'

const MAX_COMMENT_CHARS = 1000
/** Mirrors the backend MAX_REVIEWER_QUESTION_CHARS; the server stays the authority. */
const MAX_QUESTION_CHARS = 500

/**
 * One request waiting for this reviewer. All request text is untrusted and shown as plain
 * text. The buttons are a convenience: the server checks role, POL-009 and state again.
 */
export function ReviewItemCard({ item }: { item: ReviewItem }) {
  const decide = useDecideReview(item.approval_id)
  const ask = useAskForMoreDetails(item.approval_id)
  const [mode, setMode] = useState<'idle' | 'rejecting' | 'asking'>('idle')
  const [text, setText] = useState('')
  const [confirmingApprove, setConfirmingApprove] = useState(false)
  const textId = `review-text-${item.approval_id}`
  const busy = decide.isPending || ask.isPending
  const error = decide.error ?? ask.error
  const open = (next: 'idle' | 'rejecting' | 'asking') => {
    setMode(next)
    setText('')
    decide.reset()
    ask.reset()
  }
  const isReviewerRound = (round: ClarificationRound) =>
    round.questions.some((q) => q.field === 'reviewer_question')
  const reviewerRounds = item.clarifications.filter(isReviewerRound)
  const systemRounds = item.clarifications.filter((round) => !isReviewerRound(round))
  const amount =
    item.estimated_total !== null ? `${item.estimated_total} ${item.currency ?? ''}`.trim() : null

  return (
    <article
      aria-label={`Review for ${item.requester_name}`}
      className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-sm md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          From <span className="font-medium">{item.requester_name}</span> ·{' '}
          {formatDate(item.submitted_at)}
        </span>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
          Needs: {roleLabel(item.required_role)} (or a higher role)
        </span>
      </div>
      <p className="rounded-lg bg-muted p-4 leading-relaxed break-words whitespace-pre-wrap">
        {item.message}
      </p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{fieldName('item_description')}</dt>
        <dd>{item.item_description ?? 'Not given'}</dd>
        <dt className="text-muted-foreground">{fieldName('quantity')}</dt>
        <dd>{item.quantity ?? 'Not given'}</dd>
        <dt className="text-muted-foreground">{fieldName('estimated_total')}</dt>
        <dd>{amount ?? 'Not given'}</dd>
        <dt className="text-muted-foreground">{fieldName('supplier_name')}</dt>
        <dd>{item.supplier_name ?? 'Not given'}</dd>
        {item.proposed_priority && (
          <>
            <dt className="text-muted-foreground">Priority</dt>
            <dd>{PRIORITY_TEXT[item.proposed_priority]}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{fieldName('delivery_deadline')}</dt>
        <dd>{item.needed_by_date ? formatNeededBy(item.needed_by_date) : 'Not given'}</dd>
      </dl>
      {item.triggered_rules.length > 0 && (
        <ul className="list-disc pl-6 text-sm">
          {groupRules(item.triggered_rules).map((group) => (
            <li key={group.ruleId}>
              <span className="font-mono">{group.ruleId}</span>: {group.reasons.join(' ')}
            </li>
          ))}
        </ul>
      )}
      {/* Kept apart (manual test round 3): the system's questions fill in missing details;
          a reviewer may still read the answers when a detail stayed unclear. */}
      <QuestionsSection title="System questions" rounds={systemRounds} />
      <QuestionsSection title="Reviewer questions" rounds={reviewerRounds} />
      <Link
        to={`/reviews/requests/${item.request_id}`}
        className="w-fit text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        View full details →
      </Link>
      {item.waiting_for_requester ? (
        <p className="text-sm text-muted-foreground">
          Waiting for {item.requester_name} to answer. You can decide once the answer is in.
        </p>
      ) : (
        item.approve_blocked_reason && (
          <p className="text-sm text-muted-foreground">{item.approve_blocked_reason}</p>
        )
      )}

      {mode !== 'idle' && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={textId}>
            {mode === 'rejecting' ? 'Why is it rejected?' : 'What do you need to know?'}
          </Label>
          <Textarea
            id={textId}
            rows={2}
            maxLength={mode === 'rejecting' ? MAX_COMMENT_CHARS : MAX_QUESTION_CHARS}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {mode === 'asking' && (
            <p className="text-sm text-muted-foreground">
              The request goes back to the requester. Their answer is checked again, and the request
              comes back for review.
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error.fieldErrors ? Object.values(error.fieldErrors).join(' ') : error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {mode === 'idle' && !item.waiting_for_requester && (
          <>
            <Button
              disabled={busy || Boolean(item.approve_blocked_reason)}
              onClick={() => setConfirmingApprove(true)}
            >
              Approve
            </Button>
            <Button variant="outline" onClick={() => open('rejecting')}>
              Reject
            </Button>
            <Button
              variant="outline"
              disabled={item.reviewer_questions_left === 0}
              onClick={() => open('asking')}
            >
              Ask for more details
            </Button>
            {item.reviewer_questions_left === 0 && (
              // Known before typing a question, not after (R3-4); the server checks again.
              <p className="basis-full text-sm text-muted-foreground">
                Reviewers already asked the most questions allowed. Approve or reject it.
              </p>
            )}
          </>
        )}
        {mode === 'rejecting' && (
          <Button
            variant="destructive"
            disabled={busy || !text.trim()}
            onClick={() =>
              decide.mutate(
                { decision: 'REJECTED', comment: text },
                { onSuccess: () => toast.success('Rejected. The requester can see your reason.') },
              )
            }
          >
            Confirm reject
          </Button>
        )}
        {mode === 'asking' && (
          <Button
            disabled={busy || !text.trim()}
            onClick={() =>
              ask.mutate(
                { question: text },
                {
                  onSuccess: () => toast.success('Sent back to the requester with your question.'),
                },
              )
            }
          >
            Send question
          </Button>
        )}
        {mode !== 'idle' && (
          <Button variant="outline" onClick={() => open('idle')}>
            Cancel
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmingApprove}
        onOpenChange={setConfirmingApprove}
        title="Approve this request?"
        description={`From ${item.requester_name}${amount ? `, ${amount}` : ''}. Your approval is recorded with your name and cannot be undone.`}
        confirmLabel="Yes, approve"
        pending={decide.isPending}
        onConfirm={() =>
          decide.mutate(
            { decision: 'APPROVED' },
            {
              onSuccess: () => toast.success('Approved.'),
              onSettled: () => setConfirmingApprove(false),
            },
          )
        }
      />
    </article>
  )
}

/** One group of questions with the requester's answers. People's words: plain text only. */
function QuestionsSection({ title, rounds }: { title: string; rounds: ClarificationRound[] }) {
  if (rounds.length === 0) return null
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {rounds.map((round) => (
        <div key={round.round_number} className="rounded-lg border p-3 text-sm">
          {round.questions.map((q) => (
            <p key={q.field} className="break-words whitespace-pre-wrap">
              <span className="text-muted-foreground">{q.asked_by ?? 'System'} asked: </span>
              {q.question}
            </p>
          ))}
          <p className="mt-1 break-words whitespace-pre-wrap">
            <span className="text-muted-foreground">Answer: </span>
            {round.answer ?? 'Not answered yet.'}
          </p>
        </div>
      ))}
    </section>
  )
}
