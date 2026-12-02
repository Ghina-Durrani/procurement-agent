/** Names for recorded actions, for the filter. The server writes each event's summary. */
export const ACTION_TEXT: Record<string, string> = {
  REQUEST_RECEIVED: 'Request submitted',
  EXTRACTION_COMPLETED: 'Request read by the system',
  POLICY_EVALUATED: 'Company rules checked',
  CLARIFICATION_ASKED: 'System asked for details',
  CLARIFICATION_ANSWERED: 'Requester answered',
  MORE_DETAILS_REQUESTED: 'Reviewer asked for details',
  REVIEW_DECIDED: 'Review decision',
  REVIEW_DECISION_REFUSED: 'Review action refused',
  REQUEST_WITHDRAWN: 'Request withdrawn',
  SIGNED_IN: 'Signed in',
  SIGNED_OUT: 'Signed out',
  SIGN_IN_FAILED: 'Sign-in failed',
  SIGN_IN_REFUSED_LOCKED: 'Sign-in refused (paused)',
  PASSWORD_CHANGED: 'Password changed',
  PASSWORD_CHANGE_FAILED: 'Password change failed',
}

/** "AWAITING_APPROVAL" -> "Awaiting approval". */
export function humanize(value: string): string {
  const text = value.toLowerCase().replaceAll('_', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function formatWhen(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** Recorded details as short "key: value" lines; values are data, shown as plain text. */
export function detailLines(details: Record<string, unknown> | null | undefined): string[] {
  if (!details) return []
  return Object.entries(details).map(([key, value]) => {
    const shown = Array.isArray(value) ? value.join(', ') : JSON.stringify(value)
    return `${humanize(key)}: ${typeof value === 'string' ? value : shown}`
  })
}
