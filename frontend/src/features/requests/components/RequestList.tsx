import { Link } from 'react-router'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { RequestSummary } from '../api'
import { formatDate } from '../labels'
import { StatusBadge } from './StatusBadge'

type RequestListProps = { items: RequestSummary[] }

/**
 * The user's requests: a table on wide screens, cards on phones. The status says it in
 * plain words; engine outcomes are for reviewers (D-067). Message text is untrusted and is
 * shown as plain text, shortened by CSS only.
 */
export function RequestList({ items }: RequestListProps) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border bg-card shadow-sm md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-40">Submitted</TableHead>
              <TableHead>Request</TableHead>
              <TableHead className="w-48">Status</TableHead>
              <TableHead className="w-24">
                <span className="sr-only">Open</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="text-muted-foreground">
                  {formatDate(item.submitted_at)}
                </TableCell>
                <TableCell className="max-w-0 whitespace-normal">
                  <p className="line-clamp-2 break-words">{item.message}</p>
                </TableCell>
                <TableCell>
                  <StatusBadge status={item.status} />
                </TableCell>
                <TableCell>
                  <Link to={`/requests/${item.id}`} className="text-sm font-medium underline">
                    View details
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {items.map((item) => (
          <li key={item.id} className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">{formatDate(item.submitted_at)}</span>
              <StatusBadge status={item.status} />
            </div>
            <p className="mt-2 line-clamp-2 break-words">{item.message}</p>
            <Link to={`/requests/${item.id}`} className="mt-2 inline-block text-sm underline">
              View details
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
