import { Navigate, Outlet, useLocation } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { useMe } from './hooks'

/**
 * Shows the inner pages only to a signed-in user; otherwise sends them to the sign-in page
 * and back here afterwards. UX only: the server checks the session on every call (D-011).
 */
export function RequireAuth() {
  const me = useMe()
  const location = useLocation()

  if (me.isPending) {
    return <Skeleton aria-label="Checking sign-in" className="m-6 h-24 max-w-3xl" />
  }
  if (me.isError) {
    return (
      <p role="alert" className="m-6 text-destructive">
        Could not reach the server. {me.error.message}
      </p>
    )
  }
  if (!me.data) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return <Outlet />
}
