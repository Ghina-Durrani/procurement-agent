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
    tone: 'bg-status-info-bg text-status-info',
  },
  {
    title: 'Being reviewed',
    statuses: ['RECEIVED', 'AWAITING_APPROVAL', 'NEEDS_VERIFICATION'],
    Icon: Clock,
    tone: 'bg-outcome-review-bg text-outcome-review',
  },
  {
    title: 'Approved',
    statuses: ['APPROVED', 'QUOTING', 'ORDERED'],
    Icon: CheckCircle2,
    tone: 'bg-outcome-continue-bg text-outcome-continue',
  },
  {
    title: 'Not approved',
    statuses: ['BLOCKED', 'REJECTED'],
    Icon: XCircle,
    tone: 'bg-outcome-block-bg text-outcome-block',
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
    <div className="flex items-center gap-4 rounded-xl border bg-card p-5 shadow-sm">
      <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-xl', tone)}>
        <Icon aria-hidden className="size-6" />
      </span>
      <div>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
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
      <section
        aria-label="Welcome"
        className="relative overflow-hidden rounded-2xl bg-linear-to-br from-primary to-brand-deep p-6 text-primary-foreground shadow-md md:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
              Welcome{me.data ? `, ${me.data.full_name}` : ''}
            </h1>
            <p className="text-sm text-primary-foreground/85 md:text-base">
              Here is where your purchases stand. Every decision is checked against company rules.
            </p>
          </div>
          <Button asChild variant="secondary" className="shadow-sm">
            <Link to="/requests/new">
              <Plus aria-hidden />
              New request
            </Link>
          </Button>
        </div>
      </section>

      {waitingForMe > 0 && (
        <Link
          to="/requests"
          className="flex items-center justify-between gap-3 rounded-xl border border-status-info/30 bg-status-info-bg p-4 font-medium text-status-info shadow-sm"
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
          className="flex items-center justify-between gap-3 rounded-xl border bg-card p-5 shadow-sm transition-colors hover:bg-accent"
        >
          <span className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-xl bg-accent text-primary">
              <ClipboardCheck aria-hidden className="size-6" />
            </span>
            <span>
              <span className="block text-2xl font-semibold tabular-nums">
                {queue.data.items.filter((item) => !item.waiting_for_requester).length}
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
          <p className="rounded-xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
            No requests yet. Start with “New request”: write it the way you would in an email.
          </p>
        )}
        {recent.isSuccess && recent.data.items.length > 0 && (
          <ul className="divide-y rounded-xl border bg-card shadow-sm">
            {recent.data.items.slice(0, 5).map((item) => (
              <li key={item.id}>
                <Link
                  to={`/requests/${item.id}`}
                  className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted sm:flex-row sm:items-center sm:justify-between sm:gap-4"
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
