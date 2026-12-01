import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useWithdrawRequest } from '../hooks'

/** The requester cancels their own request (D-066). Two steps, so it is never a misclick. */
export function WithdrawPanel({ requestId }: { requestId: string }) {
  const withdraw = useWithdrawRequest(requestId)
  const [confirming, setConfirming] = useState(false)
  return (
    <section aria-labelledby="withdraw-heading" className="flex flex-col gap-2">
      <h2 id="withdraw-heading" className="sr-only">
        Withdraw
      </h2>
      {withdraw.error && (
        <p role="alert" className="text-sm text-destructive">
          {withdraw.error.message}
        </p>
      )}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Withdraw this request? This cannot be undone.</span>
          <Button
            variant="destructive"
            disabled={withdraw.isPending}
            onClick={() => withdraw.mutate()}
          >
            Yes, withdraw
          </Button>
          <Button variant="outline" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div>
          <Button variant="outline" onClick={() => setConfirming(true)}>
            Withdraw request
          </Button>
        </div>
      )}
    </section>
  )
}
