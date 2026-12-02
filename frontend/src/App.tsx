import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import { AuditLogPage } from '@/features/audit'
import {
  ChangePasswordPage,
  createAppQueryClient,
  LoginPage,
  RequireAuditor,
  RequireAuth,
  RequireReviewer,
} from '@/features/auth'
import { DashboardPage } from '@/features/dashboard'
import { MyRequestsPage, NewRequestPage, RequestDetailPage } from '@/features/requests'
import { ReviewQueuePage } from '@/features/reviews'
import { AppShell } from '@/features/shell'

const queryClient = createAppQueryClient()

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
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
              </Route>
              <Route element={<RequireAuditor />}>
                <Route path="/audit" element={<AuditLogPage />} />
              </Route>
              <Route path="/account/password" element={<ChangePasswordPage />} />
              <Route path="*" element={<p>Page not found.</p>} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  )
}
