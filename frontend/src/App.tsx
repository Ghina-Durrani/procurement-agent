import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import {
  ChangePasswordPage,
  createAppQueryClient,
  LoginPage,
  RequireAuditor,
  RequireAuth,
  RequireReviewer,
} from '@/features/auth'
import { AppShell } from '@/features/shell'

// Each area loads when first opened, so the sign-in page does not wait for every screen.
const DashboardPage = lazy(() =>
  import('@/features/dashboard').then((m) => ({ default: m.DashboardPage })),
)
const MyRequestsPage = lazy(() =>
  import('@/features/requests').then((m) => ({ default: m.MyRequestsPage })),
)
const NewRequestPage = lazy(() =>
  import('@/features/requests').then((m) => ({ default: m.NewRequestPage })),
)
const RequestDetailPage = lazy(() =>
  import('@/features/requests').then((m) => ({ default: m.RequestDetailPage })),
)
const ReviewQueuePage = lazy(() =>
  import('@/features/reviews').then((m) => ({ default: m.ReviewQueuePage })),
)
const AuditLogPage = lazy(() =>
  import('@/features/audit').then((m) => ({ default: m.AuditLogPage })),
)

const queryClient = createAppQueryClient()

const loading = <Skeleton aria-label="Loading page" className="h-40 w-full" />

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={loading}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/requests" element={<MyRequestsPage />} />
                <Route path="/requests/new" element={<NewRequestPage />} />
                <Route path="/requests/:id" element={<RequestDetailPage />} />
                <Route element={<RequireReviewer />}>
                  <Route path="/reviews" element={<ReviewQueuePage />} />
                  {/* A colleague's request opened from the queue, under "Review queue". */}
                  <Route path="/reviews/requests/:id" element={<RequestDetailPage />} />
                </Route>
                <Route element={<RequireAuditor />}>
                  <Route path="/audit" element={<AuditLogPage />} />
                </Route>
                <Route path="/account/password" element={<ChangePasswordPage />} />
                <Route path="*" element={<p>Page not found.</p>} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  )
}
