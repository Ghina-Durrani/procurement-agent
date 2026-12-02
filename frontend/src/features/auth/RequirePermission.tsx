import { Link, Outlet } from 'react-router'
import type { CurrentUser } from './api'
import { useMe } from './hooks'

type GuardProps = { allowed: (me: CurrentUser) => boolean; title: string; message: string }

/**
 * Pages for some roles only. UX only: the server decides on every call what a user may see
 * and do (D-065, D-067, D-069); this avoids showing an empty or refused page.
 */
function RequirePermission({ allowed, title, message }: GuardProps) {
  const me = useMe()
  if (me.data && !allowed(me.data)) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p>{message}</p>
        <Link to="/requests" className="text-sm underline">
          Go to my requests
        </Link>
      </div>
    )
  }
  return <Outlet />
}

export function RequireReviewer() {
  return (
    <RequirePermission
      allowed={(me) => me.can_review}
      title="Review queue"
      message="This page is for people who review requests."
    />
  )
}

export function RequireAuditor() {
  return (
    <RequirePermission
      allowed={(me) => me.can_audit}
      title="Audit log"
      message="This page is for the company's auditors."
    />
  )
}
