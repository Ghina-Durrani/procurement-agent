import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/domain/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { useWithdrawRequest } from '../hooks'

/** The requester cancels their own request (D-066). A dialog asks first, so it is never a misclick. */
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
      <div>
        <Button variant="outline" onClick={() => setConfirming(true)}>
          Withdraw request
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Withdraw this request?"
        description="It stops here: no one will review it and it cannot be reopened. This cannot be undone."
        confirmLabel="Yes, withdraw"
        cancelLabel="Keep it"
        destructive
        pending={withdraw.isPending}
        onConfirm={() =>
          withdraw.mutate(undefined, {
            onSuccess: () => toast.success('Request withdrawn.'),
            onSettled: () => setConfirming(false),
          })
        }
      />
    </section>
  )
}
