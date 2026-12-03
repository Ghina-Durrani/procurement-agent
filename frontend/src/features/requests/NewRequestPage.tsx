import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '@/components/domain/PageHeader'
import { Link, useNavigate } from 'react-router'
import { RequestForm } from './components/RequestForm'

export function NewRequestPage() {
  const navigate = useNavigate()
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        title="New request"
        description="Write it the way you would in an email. The system reads the details and checks them against company rules."
        back={
          <Link
            to="/requests"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Back to my requests
          </Link>
        }
      />
      <div className="rounded-xl border bg-card p-5 shadow-sm md:p-6">
        <RequestForm onSubmitted={(id) => navigate(`/requests/${id}`)} />
      </div>
      <p className="text-sm text-muted-foreground">
        Tip: mention what, how many, the total in rupees, the supplier and why it is needed. Missing
        details are asked for, never guessed.
      </p>
    </div>
  )
}
