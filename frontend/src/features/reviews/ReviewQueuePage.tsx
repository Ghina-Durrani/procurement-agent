import { PageHeader } from '@/components/domain/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { roleLabel, useMe } from '@/features/auth'
import type { ReviewItem } from './api'
import { ReviewItemCard } from './components/ReviewItemCard'
import { useReviewQueue } from './hooks'

/** Requests waiting for a decision that the current user's role may make (D-065). */
export function ReviewQueuePage() {
  const queue = useReviewQueue()
  const me = useMe()
  const role = me.data?.role.toUpperCase() ?? ''
  const items = queue.data?.items ?? []
  // Items for the reviewer's own role first; a higher role also sees lower levels (the
  // ladder, D-065), shown apart so the reviewer's own work is easy to find (R3-10).
  const ready = items.filter((item) => !item.waiting_for_requester)
  const mine = ready.filter((item) => item.required_role.toUpperCase() === role)
  const lower = ready.filter((item) => item.required_role.toUpperCase() !== role)
  // Asked a question and waiting for the answer: kept in sight, decided later (R3-12).
  const waiting = items.filter((item) => item.waiting_for_requester)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Review queue"
        description="Requests waiting for a decision your role can make. Your own requests never appear here."
      />
      {queue.isPending && (
        <div aria-label="Loading reviews" className="flex flex-col gap-3">
          <Skeleton className="h-32 w-full" />
        </div>
      )}
      {queue.isError && (
        <p role="alert" className="text-destructive">
          Could not load the review queue. {queue.error.message}
        </p>
      )}
      {queue.isSuccess && queue.data.items.length === 0 && (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          Nothing is waiting for your review.
        </p>
      )}
      {queue.isSuccess && items.length > 0 && (
        <>
          <QueueSection
            title={`Assigned to you${role ? ` (${roleLabel(role)})` : ''}`}
            empty="Nothing for your role right now."
            items={mine}
          />
          {lower.length > 0 && (
            <QueueSection
              title="Lower levels you can also decide"
              description="These need a lower role. As a higher role you may decide them too."
              items={lower}
            />
          )}
          {waiting.length > 0 && (
            <QueueSection
              title="Waiting for the requester's answer"
              description="A reviewer asked a question. These come back above when the answer is in."
              items={waiting}
            />
          )}
        </>
      )}
    </div>
  )
}

function QueueSection({
  title,
  description,
  empty,
  items,
}: {
  title: string
  description?: string
  empty?: string
  items: ReviewItem[]
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">
          {title} <span className="text-muted-foreground">· {items.length}</span>
        </h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {items.length === 0 && empty && <p className="text-sm text-muted-foreground">{empty}</p>}
      {items.map((item) => (
        <ReviewItemCard key={item.approval_id} item={item} />
      ))}
    </section>
  )
}
