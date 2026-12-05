import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/domain/ConfirmDialog'
import { Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWithdrawRequest } from '../hooks'

/** The requester cancels their own request (D-066). A dialog asks first, so it is never a misclick. */
export function WithdrawPanel({ requestId }: { requestId: string }) {
  const withdraw = useWithdrawRequest(requestId)
  const [confirming, setConfirming] = useState(false)
  return (
    // A visible card of its own, like the other panels (manual test R3-9: the small button
    // was easy to miss).
    <section
      aria-labelledby="withdraw-heading"
      className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm md:p-6"
    >
      <h2 id="withdraw-heading" className="text-lg font-semibold">
        Changed your mind?
      </h2>
      <p className="text-sm text-muted-foreground">
        You can withdraw this request while it is not decided yet.
      </p>
      {withdraw.error && (
        <p role="alert" className="text-sm text-destructive">
          {withdraw.error.message}
        </p>
      )}
      <Button
        variant="outline"
        size="lg"
        className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => setConfirming(true)}
      >
        <Undo2 aria-hidden className="size-4" />
        Withdraw request
      </Button>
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
