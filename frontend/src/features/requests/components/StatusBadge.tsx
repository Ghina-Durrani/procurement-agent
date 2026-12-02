import {
  FileText,
  CheckCircle2,
  CircleDot,
  Clock,
  HelpCircle,
  type LucideIcon,
  MinusCircle,
  OctagonX,
  PackageCheck,
  ScanSearch,
  XCircle,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { RequestStatus } from '../api'
import { STATUS_TEXT } from '../labels'

const TONES = {
  good: 'bg-outcome-continue-bg text-outcome-continue',
  bad: 'bg-outcome-block-bg text-outcome-block',
  waiting: 'bg-outcome-review-bg text-outcome-review',
  info: 'bg-status-info-bg text-status-info',
  closed: 'bg-status-closed-bg text-status-closed',
} as const

const STATUS_STYLE: Record<RequestStatus, { tone: keyof typeof TONES; Icon: LucideIcon }> = {
  RECEIVED: { tone: 'info', Icon: CircleDot },
  NEEDS_CLARIFICATION: { tone: 'info', Icon: HelpCircle },
  NEEDS_VERIFICATION: { tone: 'waiting', Icon: ScanSearch },
  AWAITING_APPROVAL: { tone: 'waiting', Icon: Clock },
  APPROVED: { tone: 'good', Icon: CheckCircle2 },
  BLOCKED: { tone: 'bad', Icon: OctagonX },
  REJECTED: { tone: 'bad', Icon: XCircle },
  WITHDRAWN: { tone: 'closed', Icon: MinusCircle },
  QUOTING: { tone: 'info', Icon: FileText },
  ORDERED: { tone: 'good', Icon: PackageCheck },
}

type StatusBadgeProps = { status: RequestStatus; className?: string }

/** A request's status in plain words with an icon, so colour is never the only signal. */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const { tone, Icon } = STATUS_STYLE[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {STATUS_TEXT[status].label}
    </span>
  )
}
