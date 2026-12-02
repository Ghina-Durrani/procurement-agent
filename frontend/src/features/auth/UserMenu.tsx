import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useMe, useSignOut } from './hooks'

/** "SENIOR_MANAGER" -> "Senior Manager". Role names come from the company settings. */
export function roleLabel(role: string): string {
  return role
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** Who is signed in, and the sign-out button. */
export function UserMenu() {
  const me = useMe()
  const signOut = useSignOut()
  const navigate = useNavigate()
  if (!me.data) return null

  return (
    <div className="flex items-center gap-3 text-sm">
      <span>
        <span className="font-medium">{me.data.full_name}</span>
        <span className="text-muted-foreground"> · {roleLabel(me.data.role)}</span>
      </span>
      <Link to="/account/password" className="underline">
        Change password
      </Link>
      <Button
        variant="outline"
        size="sm"
        disabled={signOut.isPending}
        onClick={() =>
          signOut.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })
        }
      >
        Sign out
      </Button>
    </div>
  )
}
