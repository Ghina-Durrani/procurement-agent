import { PolicyOutcomeBadge } from '@/components/domain/PolicyOutcomeBadge'
import type { RequestDetail } from '../api'
import { StatusBadge } from './StatusBadge'
import {
  PRIORITY_TEXT,
  STATUS_TEXT,
  fieldName,
  formatDate,
  formatNeededBy,
  groupRules,
  nothingRead,
} from '../labels'

type DecisionPanelProps = { request: RequestDetail }

/**
 * Where the request stands and why. Everyone sees the status and plain reasons. Reviewers
 * also get the engine's exact result (rule IDs, limits, roles); for requesters the server
 * leaves it out of the answer altogether (D-067), so nothing here hides it.
 */
export function DecisionPanel({ request }: DecisionPanelProps) {
  const { decision } = request
  const status = STATUS_TEXT[request.status]
  return (
    <section aria-labelledby="decision-heading" className="flex flex-col gap-3">
      <h2 id="decision-heading" className="text-lg font-semibold">
        Status
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={request.status} />
      </div>
      <p>{status.next}</p>
      {request.proposed_priority && (
        <p className="text-sm">Priority: {PRIORITY_TEXT[request.proposed_priority]}</p>
      )}
      {request.needed_by_date && (
        <p className="text-sm">Needed by: {formatNeededBy(request.needed_by_date)}</p>
      )}
      {request.reasons.length > 0 && (
        <div>
          <h3 className="font-medium">Why</h3>
          <ul className="list-disc pl-6">
            {request.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
      {request.missing_fields.length > 0 && !nothingRead(request.status) && (
        <p className="text-sm">
          Missing details: {request.missing_fields.map((name) => fieldName(name)).join(', ')}
        </p>
      )}
      {decision && (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
          <h3 className="font-medium">Policy check (reviewers only)</h3>
          {/* The engine's result, kept apart from the request's status above (R3-7). */}
          <p className="flex flex-wrap items-center gap-2 text-sm">
            Policy decision: <PolicyOutcomeBadge outcome={decision.outcome} />
          </p>
          {decision.triggered_rules.length > 0 ? (
            <ul className="list-disc pl-6">
              {groupRules(decision.triggered_rules).map((group) => (
                <li key={group.ruleId}>
                  <span className="font-mono text-sm">{group.ruleId}</span>:{' '}
                  {group.reasons.length === 1 ? (
                    group.reasons[0]
                  ) : (
                    <ul className="list-[circle] pl-6">
                      {group.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">No rule was triggered.</p>
          )}
          {decision.required_approver_roles.length > 0 && (
            <p className="text-sm">
              Must be reviewed by: {decision.required_approver_roles.join(', ')}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Checked {formatDate(decision.evaluated_at)}
            {decision.policy_version ? ` against policy ${decision.policy_version}` : ''}.
          </p>
        </div>
      )}
    </section>
  )
}
