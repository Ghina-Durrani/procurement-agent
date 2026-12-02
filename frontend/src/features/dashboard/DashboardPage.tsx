import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Plus,
  XCircle,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useMe } from '@/features/auth'
import { formatDate, StatusBadge, useMyRequests, useRequestStats } from '@/features/requests'
import { useReviewQueue } from '@/features/reviews'
import { cn } from '@/lib/utils'

type Counts = Partial<Record<string, number>>

/** Groups of statuses, in the words a requester thinks in. */
const GROUPS: { title: string; statuses: string[]; Icon: LucideIcon; tone: string }[] = [
  {
    title: 'Need your answer',
    statuses: ['NEEDS_CLARIFICATION'],
    Icon: HelpCircle,
    tone: 'text-status-info',
  },
  {
    title: 'Being reviewed',
    statuses: ['RECEIVED', 'AWAITING_APPROVAL', 'NEEDS_VERIFICATION'],
    Icon: Clock,
    tone: 'text-outcome-review',
  },
  {
    title: 'Approved',
    statuses: ['APPROVED', 'QUOTING', 'ORDERED'],
    Icon: CheckCircle2,
    tone: 'text-outcome-continue',
  },
  {
    title: 'Not approved',
    statuses: ['BLOCKED', 'REJECTED'],
    Icon: XCircle,
    tone: 'text-outcome-block',
  },
]

function sum(counts: Counts, statuses: string[]): number {
  return statuses.reduce((total, status) => total + (counts[status] ?? 0), 0)
}

function StatCard({
  title,
  value,
  Icon,
  tone,
}: {
  title: string
  value: number
  Icon: LucideIcon
  tone: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
      <Icon aria-hidden className={cn('size-8 shrink-0', tone)} />
      <div>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        <p className="text-sm text-muted-foreground">{title}</p>
      </div>
    </div>
  )
}

/** The landing page: where my requests stand, what waits for me, and what happened last. */
export function DashboardPage() {
  const me = useMe()
  const canReview = Boolean(me.data?.can_review)
  const stats = useRequestStats()
  const recent = useMyRequests(0)
  const queue = useReviewQueue(canReview)
  const counts: Counts = stats.data?.by_status ?? {}
  const waitingForMe = sum(counts, ['NEEDS_CLARIFICATION'])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Welcome{me.data ? `, ${me.data.full_name}` : ''}
          </h1>
          <p className="text-sm text-muted-foreground">Here is where your purchases stand.</p>
        </div>
        <Button asChild>
          <Link to="/requests/new">
            <Plus aria-hidden />
            New request
          </Link>
        </Button>
      </div>

      {waitingForMe > 0 && (
        <Link
          to="/requests"
          className="flex items-center justify-between gap-3 rounded-lg border border-status-info bg-status-info-bg p-4 text-status-info"
        >
          <span>
            {waitingForMe === 1
              ? 'One of your requests needs your answer.'
              : `${waitingForMe} of your requests need your answer.`}
          </span>
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      )}

      {canReview && queue.isSuccess && (
        <Link
          to="/reviews"
          className="flex items-center justify-between gap-3 rounded-lg border p-4 hover:bg-muted"
        >
          <span className="flex items-center gap-3">
            <ClipboardCheck aria-hidden className="size-8 text-primary" />
            <span>
              <span className="block text-2xl font-semibold tabular-nums">
                {queue.data.items.length}
              </span>
              <span className="text-sm text-muted-foreground">Waiting for your review</span>
            </span>
          </span>
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      )}

      <section aria-labelledby="summary-heading" className="flex flex-col gap-3">
        <h2 id="summary-heading" className="text-lg font-semibold">
          My requests
        </h2>
        {stats.isPending && <Skeleton aria-label="Loading summary" className="h-24 w-full" />}
        {stats.isError && (
          <p role="alert" className="text-destructive">
            Could not load the summary. {stats.error.message}
          </p>
        )}
        {stats.isSuccess && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {GROUPS.map((group) => (
              <StatCard
                key={group.title}
                title={group.title}
                value={sum(counts, group.statuses)}
                Icon={group.Icon}
                tone={group.tone}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="recent-heading" className="text-lg font-semibold">
            Recent requests
          </h2>
          <Link to="/requests" className="text-sm underline">
            See all
          </Link>
        </div>
        {recent.isSuccess && recent.data.items.length === 0 && (
          <p className="text-sm text-muted-foreground">No requests yet.</p>
        )}
        {recent.isSuccess && recent.data.items.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {recent.data.items.slice(0, 5).map((item) => (
              <li key={item.id}>
                <Link
                  to={`/requests/${item.id}`}
                  className="flex flex-col gap-1 p-3 hover:bg-muted sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  {/* Untrusted text, shown as plain text and cut by CSS only. */}
                  <span className="line-clamp-1 break-words">{item.message}</span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      {formatDate(item.submitted_at)}
                    </span>
                    <StatusBadge status={item.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
