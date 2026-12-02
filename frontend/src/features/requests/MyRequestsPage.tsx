import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { PAGE_SIZE } from './api'
import { RequestList } from './components/RequestList'
import { useMyRequests } from './hooks'

export function MyRequestsPage() {
  const [page, setPage] = useState(0)
  const requests = useMyRequests(page)
  const total = requests.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">My requests</h1>
          {requests.isSuccess && total > 0 && (
            <p className="text-sm text-muted-foreground">
              {total} {total === 1 ? 'request' : 'requests'}, newest first
            </p>
          )}
        </div>
        <Button asChild>
          <Link to="/requests/new">
            <Plus aria-hidden />
            New request
          </Link>
        </Button>
      </div>
      {requests.isPending && (
        <div aria-label="Loading requests" className="flex flex-col gap-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}
      {requests.isError && (
        <p role="alert" className="text-destructive">
          Could not load your requests. {requests.error.message}
        </p>
      )}
      {requests.isSuccess && total === 0 && (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-6">
          <p className="font-medium">You have not submitted any requests yet.</p>
          <p className="text-sm text-muted-foreground">
            Write what you need in your own words; the system checks it against company rules.
          </p>
        </div>
      )}
      {requests.isSuccess && requests.data.items.length > 0 && (
        <RequestList items={requests.data.items} />
      )}
      {requests.isSuccess && total > PAGE_SIZE && (
        <div className="flex items-center gap-3">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="text-sm">
            Page {page + 1} of {pages}
          </span>
          <Button variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  )
}
