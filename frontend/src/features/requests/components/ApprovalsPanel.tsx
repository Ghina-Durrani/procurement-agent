import { roleLabel } from '@/features/auth'
import type { ApprovalItem } from '../api'
import { formatDate } from '../labels'

const DECISION_TEXT: Record<ApprovalItem['decision'], string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
}

const DECISION_TONE: Record<ApprovalItem['decision'], string> = {
  PENDING:
    'rounded-full bg-outcome-review-bg px-2.5 py-0.5 text-xs font-medium text-outcome-review',
  APPROVED:
    'rounded-full bg-outcome-continue-bg px-2.5 py-0.5 text-xs font-medium text-outcome-continue',
  REJECTED: 'rounded-full bg-outcome-block-bg px-2.5 py-0.5 text-xs font-medium text-outcome-block',
}

/** Who must review the request and what they decided (D-065). Comments are plain text. */
export function ApprovalsPanel({ approvals }: { approvals: ApprovalItem[] }) {
  return (
    <section aria-labelledby="approvals-heading" className="flex flex-col gap-3">
      <h2 id="approvals-heading" className="text-lg font-semibold">
        Reviews
      </h2>
      <ul className="flex flex-col gap-2">
        {approvals.map((approval, index) => (
          <li
            key={`${approval.required_role}-${index}`}
            className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-3"
          >
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{roleLabel(approval.required_role)}</span>
              <span className={DECISION_TONE[approval.decision]}>
                {DECISION_TEXT[approval.decision]}
              </span>
            </p>
            {approval.decided_by && (
              <p className="text-sm text-muted-foreground">
                {DECISION_TEXT[approval.decision]} by {approval.decided_by}
                {approval.decided_at && ` on ${formatDate(approval.decided_at)}`}
              </p>
            )}
            {approval.comment && (
              <p className="break-words whitespace-pre-wrap text-sm">{approval.comment}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
