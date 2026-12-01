import { Link, Outlet } from 'react-router'
import { useMe } from './hooks'

/**
 * Pages for people who review requests. UX only: the server decides on every call what a
 * user may see and do (D-065, D-067); this only avoids showing an empty, confusing page.
 */
export function RequireReviewer() {
  const me = useMe()
  if (me.data && !me.data.can_review) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Review queue</h1>
        <p>This page is for people who review requests.</p>
        <Link to="/" className="text-sm underline">
          Go to my requests
        </Link>
      </div>
    )
  }
  return <Outlet />
}
