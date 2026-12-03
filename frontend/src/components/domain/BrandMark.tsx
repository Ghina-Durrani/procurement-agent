import { ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

type BrandMarkProps = { tone?: 'dark' | 'light'; className?: string }

/** The product's name with its mark. `dark` sits on the navy sidebar and sign-in panel. */
export function BrandMark({ tone = 'dark', className }: BrandMarkProps) {
  return (
    <span className={cn('flex items-center gap-3', className)}>
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
      >
        <ShieldCheck className="size-5" />
      </span>
      <span className="flex flex-col leading-tight">
        <span
          className={cn(
            'font-semibold tracking-tight',
            tone === 'dark' ? 'text-sidebar-accent-foreground' : 'text-foreground',
          )}
        >
          Procurement Agent
        </span>
        <span
          className={cn(
            'text-xs',
            tone === 'dark' ? 'text-sidebar-muted' : 'text-muted-foreground',
          )}
        >
          Policy-aware purchasing
        </span>
      </span>
    </span>
  )
}
