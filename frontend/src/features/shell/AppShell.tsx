import {
  ClipboardCheck,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  Menu,
  Plus,
  ScrollText,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { roleLabel, useMe, useSignOut } from '@/features/auth'
import { useReviewQueue } from '@/features/reviews'
import { cn } from '@/lib/utils'

type NavItem = {
  to: string
  label: string
  Icon: LucideIcon
  active: (path: string) => boolean
  count?: number
}

const APP_NAME = 'Procurement Agent'

/**
 * The signed-in layout: a sidebar on wide screens, a top bar with a menu button on phones.
 * Links for reviewers and auditors appear only for them; the server checks every call
 * anyway (D-067, D-069).
 */
export function AppShell() {
  const me = useMe()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const canReview = Boolean(me.data?.can_review)
  const queue = useReviewQueue(canReview)

  const items: NavItem[] = [
    { to: '/', label: 'Dashboard', Icon: LayoutDashboard, active: (p) => p === '/' },
    {
      to: '/requests',
      label: 'My requests',
      Icon: FileText,
      active: (p) => p === '/requests' || (p.startsWith('/requests/') && p !== '/requests/new'),
    },
    { to: '/requests/new', label: 'New request', Icon: Plus, active: (p) => p === '/requests/new' },
  ]
  if (canReview) {
    items.push({
      to: '/reviews',
      label: 'Review queue',
      Icon: ClipboardCheck,
      active: (p) => p === '/reviews',
      count: queue.data?.items.length,
    })
  }
  if (me.data?.can_audit) {
    items.push({
      to: '/audit',
      label: 'Audit log',
      Icon: ScrollText,
      active: (p) => p === '/audit',
    })
  }

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map(({ to, label, Icon, active, count }) => (
        <Link
          key={to}
          to={to}
          aria-current={active(pathname) ? 'page' : undefined}
          onClick={() => setMenuOpen(false)}
          className={cn(
            'flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent',
            active(pathname) && 'bg-sidebar-accent font-semibold',
          )}
        >
          <Icon aria-hidden className="size-4" />
          <span className="flex-1">{label}</span>
          {count !== undefined && count > 0 && (
            <span
              aria-label={`${count} waiting`}
              className="rounded-full bg-primary px-2 text-xs font-medium text-primary-foreground"
            >
              {count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  )

  const account = me.data && (
    <div className="flex flex-col gap-2 border-t pt-3">
      <div className="px-3 text-sm">
        <p className="font-medium">{me.data.full_name}</p>
        <p className="text-muted-foreground">{roleLabel(me.data.role)}</p>
      </div>
      <Link
        to="/account/password"
        aria-current={pathname === '/account/password' ? 'page' : undefined}
        onClick={() => setMenuOpen(false)}
        className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent"
      >
        <KeyRound aria-hidden className="size-4" />
        Change password
      </Link>
      <Button
        variant="ghost"
        className="justify-start gap-3 px-3"
        disabled={signOut.isPending}
        onClick={() =>
          signOut.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })
        }
      >
        <LogOut aria-hidden className="size-4" />
        Sign out
      </Button>
    </div>
  )

  return (
    <div className="min-h-svh md:grid md:grid-cols-[16rem_1fr]">
      {/* Phones: a top bar; the menu opens over the page. */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-background px-4 py-3 md:hidden">
        <span className="font-semibold">{APP_NAME}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
        </Button>
      </header>
      <aside
        id="sidebar"
        className={cn(
          'flex-col gap-4 border-r bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:flex md:h-svh',
          menuOpen ? 'fixed inset-x-0 top-[57px] bottom-0 z-20 flex overflow-y-auto' : 'hidden',
        )}
      >
        <Link to="/" className="hidden px-3 py-1 font-semibold md:block">
          {APP_NAME}
          <span className="block text-xs font-normal text-muted-foreground">
            Policy-aware purchasing
          </span>
        </Link>
        <div className="flex-1">{nav}</div>
        {account}
      </aside>
      <main className="mx-auto w-full max-w-5xl p-4 md:p-8">
        <Outlet />
      </main>
    </div>
  )
}
