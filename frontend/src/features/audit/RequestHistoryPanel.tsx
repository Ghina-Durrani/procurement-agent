import { Skeleton } from '@/components/ui/skeleton'
import { useRequestHistory } from './hooks'
import { detailLines, formatWhen, humanize } from './labels'

/**
 * What happened to one request, oldest first (D-069). Requesters get fixed plain sentences;
 * reviewers also get the recorded details, which the server includes only for them.
 */
export function RequestHistoryPanel({ requestId }: { requestId: string }) {
  const history = useRequestHistory(requestId)
  return (
    <section aria-labelledby="history-heading" className="flex flex-col gap-3">
      <h2 id="history-heading" className="text-lg font-semibold">
        History
      </h2>
      {history.isPending && <Skeleton aria-label="Loading history" className="h-20 w-full" />}
      {history.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the history. {history.error.message}
        </p>
      )}
      {history.isSuccess && (
        <ol className="flex flex-col gap-3 border-l pl-4">
          {history.data.items.map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">
                {formatWhen(entry.at)} · {entry.actor}
              </span>
              <span>
                {entry.summary}
                {entry.status_after && (
                  <span className="text-muted-foreground">
                    {' '}
                    Status: {humanize(entry.status_after)}.
                  </span>
                )}
              </span>
              {detailLines(entry.details).length > 0 && (
                <ul className="text-xs text-muted-foreground">
                  {detailLines(entry.details).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
