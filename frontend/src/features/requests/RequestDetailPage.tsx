import { ArrowLeft } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { PageHeader } from '@/components/domain/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { RequestHistoryPanel } from '@/features/audit'
import { ApprovalsPanel } from './components/ApprovalsPanel'
import { ClarificationPanel } from './components/ClarificationPanel'
import { DecisionPanel } from './components/DecisionPanel'
import { FieldTable } from './components/FieldTable'
import { WithdrawPanel } from './components/WithdrawPanel'
import { useRequest } from './hooks'
import { formatDate, nothingRead } from './labels'

/** A white card around one part of the page. */
function Panel({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border bg-card p-5 shadow-sm md:p-6">{children}</div>
}

export function RequestDetailPage() {
  const { id = '' } = useParams()
  const request = useRequest(id)
  // A reviewer may read a colleague's request (R3-13): label it for them and lead back to
  // the review queue instead of "my requests".
  const mine = request.data?.viewer_is_requester ?? true
  // Opened as /requests/:id but not the reader's own (a typed or shared link): show it under
  // the review queue, so "My requests" is never highlighted for someone else's request.
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (!mine && location.pathname.startsWith('/requests/')) {
      void navigate(`/reviews/requests/${id}`, { replace: true })
    }
  }, [mine, location.pathname, id, navigate])
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Request details"
        back={
          <Link
            to={mine ? '/requests' : '/reviews'}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden className="size-4" />
            {mine ? 'Back to my requests' : 'Back to the review queue'}
          </Link>
        }
        description={
          request.isSuccess
            ? `${mine ? 'Sent' : `From ${request.data.requester_name ?? 'a colleague'} ·`} ${formatDate(request.data.submitted_at)}`
            : undefined
        }
      />
      {request.isPending && <Skeleton aria-label="Loading request" className="h-40 w-full" />}
      {request.isError && (
        <p role="alert" className="text-destructive">
          {request.error.code === 'NOT_FOUND'
            ? 'Request not found.'
            : `Could not load this request. ${request.error.message}`}
        </p>
      )}
      {request.isSuccess && (
        // Wide screens: what was asked on the left, where it stands on the right.
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex flex-col gap-6">
            <Panel>
              <section aria-labelledby="message-heading" className="flex flex-col gap-3">
                <h2 id="message-heading" className="text-lg font-semibold">
                  {mine ? 'Your message' : 'Message'}
                </h2>
                {/* The original text, exactly as written; plain text only. */}
                <p className="rounded-lg bg-muted p-4 leading-relaxed break-words whitespace-pre-wrap">
                  {request.data.message}
                </p>
              </section>
            </Panel>
            {request.data.clarifications.length > 0 && (
              <Panel>
                <ClarificationPanel request={request.data} />
              </Panel>
            )}
            {request.data.fields.length > 0 && !nothingRead(request.data.status) && (
              <Panel>
                <section aria-labelledby="fields-heading" className="flex flex-col gap-3">
                  <h2 id="fields-heading" className="text-lg font-semibold">
                    What the system read
                  </h2>
                  {request.data.read_by && (
                    <p className="text-xs text-muted-foreground">Read by: {request.data.read_by}</p>
                  )}
                  <FieldTable
                    fields={request.data.fields}
                    amountForApproval={request.data.amount_for_approval}
                  />
                </section>
              </Panel>
            )}
          </div>
          <div className="flex flex-col gap-6 lg:sticky lg:top-6">
            <Panel>
              <DecisionPanel request={request.data} />
            </Panel>
            {request.data.approvals.length > 0 && (
              <Panel>
                <ApprovalsPanel approvals={request.data.approvals} />
              </Panel>
            )}
            {request.data.can_withdraw && <WithdrawPanel requestId={request.data.id} />}
            <Panel>
              <RequestHistoryPanel requestId={request.data.id} />
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
