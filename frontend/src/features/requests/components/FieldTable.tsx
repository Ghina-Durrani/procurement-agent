import { Fragment } from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { RequestDetail } from '../api'
import { FIELD_STATUS_TEXT, fieldName } from '../labels'

type FieldTableProps = {
  fields: RequestDetail['fields']
  amountForApproval?: RequestDetail['amount_for_approval']
}

const AMOUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

function formatAmount(value: string): string {
  const number = Number(value)
  return Number.isFinite(number) ? AMOUNT.format(number) : value
}

/** "51,000 PKR (10 × 5,100)": the amount the rules used, worked out by our code (D-072). */
export function amountForApprovalText(
  check: NonNullable<RequestDetail['amount_for_approval']>,
): string {
  const currency = check.currency ? ` ${check.currency}` : ''
  return `${formatAmount(check.amount)}${currency} (${check.quantity} × ${formatAmount(check.unit_price)})`
}

/** What the AI read, after our evidence checks. Values are untrusted text. */
export function FieldTable({ fields, amountForApproval }: FieldTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Detail</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {fields.map((field) => (
          <Fragment key={field.name}>
            <TableRow>
              <TableCell>{fieldName(field.name)}</TableCell>
              <TableCell>{FIELD_STATUS_TEXT[field.status] ?? field.status}</TableCell>
              <TableCell className="break-words whitespace-normal">{field.value ?? '—'}</TableCell>
            </TableRow>
            {field.name === 'estimated_total' && amountForApproval && (
              <TableRow>
                <TableCell>Amount used for approval</TableCell>
                <TableCell>Checked</TableCell>
                <TableCell className="break-words whitespace-normal">
                  {amountForApprovalText(amountForApproval)}
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  )
}
