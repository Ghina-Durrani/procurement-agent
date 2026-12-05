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
import { BrandMark } from '@/components/domain/BrandMark'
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
      active: (p) => p === '/reviews' || p.startsWith('/reviews/'),
      // Only what can be decided now; requests waiting for an answer are not counted.
      count: queue.data?.items.filter((item) => !item.waiting_for_requester).length,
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

  const initials = (me.data?.full_name ?? '?')
    .split(' ')
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const linkClass = (active: boolean) =>
    cn(
      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
      active
        ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-sm ring-1 ring-sidebar-border'
        : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
    )

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map(({ to, label, Icon, active, count }) => (
        <Link
          key={to}
          to={to}
          aria-current={active(pathname) ? 'page' : undefined}
          onClick={() => setMenuOpen(false)}
          className={linkClass(active(pathname))}
        >
          <Icon
            aria-hidden
            className={cn(
              'size-4',
              active(pathname) ? 'text-sidebar-primary' : 'text-sidebar-muted',
            )}
          />
          <span className="flex-1">{label}</span>
          {count !== undefined && count > 0 && (
            <span
              aria-label={`${count} waiting`}
              className="rounded-full bg-sidebar-primary px-2 text-xs font-semibold text-sidebar-primary-foreground"
            >
              {count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  )

  const account = me.data && (
    <div className="flex flex-col gap-1 border-t border-sidebar-border pt-4">
      <div className="mb-2 flex items-center gap-3 px-2">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-sm font-semibold text-sidebar-primary"
        >
          {initials}
        </span>
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium text-sidebar-accent-foreground">{me.data.full_name}</p>
          <p className="truncate text-sidebar-muted">{roleLabel(me.data.role)}</p>
        </div>
      </div>
      <Link
        to="/account/password"
        aria-current={pathname === '/account/password' ? 'page' : undefined}
        onClick={() => setMenuOpen(false)}
        className={linkClass(pathname === '/account/password')}
      >
        <KeyRound aria-hidden className="size-4 text-sidebar-muted" />
        Change password
      </Link>
      <button
        type="button"
        disabled={signOut.isPending}
        onClick={() =>
          signOut.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })
        }
        className={cn(linkClass(false), 'w-full disabled:opacity-60')}
      >
        <LogOut aria-hidden className="size-4 text-sidebar-muted" />
        Sign out
      </button>
    </div>
  )

  return (
    <div className="min-h-svh bg-background md:grid md:grid-cols-[17rem_1fr]">
      {/* Phones: a top bar; the menu opens over the page. */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-sidebar px-4 py-3 md:hidden">
        <BrandMark />
        <Button
          variant="ghost"
          size="icon"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen(!menuOpen)}
          className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
        </Button>
      </header>
      <aside
        id="sidebar"
        className={cn(
          'flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:flex md:h-svh',
          menuOpen ? 'fixed inset-x-0 top-[60px] bottom-0 z-20 flex overflow-y-auto' : 'hidden',
        )}
      >
        <Link to="/" className="hidden rounded-lg px-2 py-2 md:block">
          <BrandMark />
        </Link>
        <div className="flex-1">
          <p className="mb-2 px-3 text-xs font-semibold tracking-wider text-sidebar-muted uppercase">
            Workspace
          </p>
          {nav}
        </div>
        {account}
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-10 md:py-10">
        <Outlet />
      </main>
    </div>
  )
}
