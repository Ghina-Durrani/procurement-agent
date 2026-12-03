import { PageHeader } from '@/components/domain/PageHeader'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCompanyLog } from './hooks'
import { ACTION_TEXT, detailLines, formatWhen, humanize } from './labels'

const PAGE_SIZE = 25

/** Every recorded event of the company, newest first (D-069). Auditors only. */
export function AuditLogPage() {
  const [action, setAction] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const log = useCompanyLog({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, action })
  const total = log.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Audit log"
        description="Every recorded action in your company: requests, decisions, reviews and sign-ins. Records cannot be changed or deleted."
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="action-filter">Event</Label>
          <select
            id="action-filter"
            className="h-8 rounded-lg border bg-background px-2 text-sm"
            value={action ?? ''}
            onChange={(event) => {
              setAction(event.target.value || null)
              setPage(0)
            }}
          >
            <option value="">All events</option>
            {Object.entries(ACTION_TEXT).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {log.isSuccess && (
          <p className="text-sm text-muted-foreground">
            {total} {total === 1 ? 'event' : 'events'}
          </p>
        )}
      </div>

      {log.isPending && <Skeleton aria-label="Loading audit log" className="h-40 w-full" />}
      {log.isError && (
        <p role="alert" className="text-destructive">
          Could not load the audit log. {log.error.message}
        </p>
      )}
      {log.isSuccess && log.data.items.length === 0 && <p>No events recorded.</p>}
      {log.isSuccess && log.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {log.data.items.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap">{formatWhen(entry.at)}</TableCell>
                  <TableCell>{entry.actor}</TableCell>
                  <TableCell>
                    <span className="font-medium">
                      {ACTION_TEXT[entry.action] ?? humanize(entry.action)}
                    </span>
                    <span className="block text-xs text-muted-foreground">{entry.summary}</span>
                  </TableCell>
                  <TableCell className="text-xs whitespace-normal text-muted-foreground">
                    {detailLines(entry.details).map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {log.isSuccess && total > PAGE_SIZE && (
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
