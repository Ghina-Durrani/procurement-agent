import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, NavLink, Outlet, Route, Routes } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import {
  ChangePasswordPage,
  createAppQueryClient,
  LoginPage,
  RequireAuditor,
  RequireAuth,
  RequireReviewer,
  UserMenu,
  useMe,
} from '@/features/auth'
import { AuditLogPage } from '@/features/audit'
import { MyRequestsPage, NewRequestPage, RequestDetailPage } from '@/features/requests'
import { ReviewQueuePage } from '@/features/reviews'

const queryClient = createAppQueryClient()

function AppShell() {
  const me = useMe()
  return (
    <main className="mx-auto w-full max-w-3xl p-6">
      <header className="mb-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">
            Policy-Aware Procurement Agent
          </p>
          <UserMenu />
        </div>
        <nav aria-label="Main" className="flex gap-4 text-sm">
          <NavLink to="/" end className="aria-[current=page]:font-semibold">
            My requests
          </NavLink>
          {me.data?.can_review && (
            <NavLink to="/reviews" className="aria-[current=page]:font-semibold">
              Review queue
            </NavLink>
          )}
          {me.data?.can_audit && (
            <NavLink to="/audit" className="aria-[current=page]:font-semibold">
              Audit log
            </NavLink>
          )}
        </nav>
      </header>
      <Outlet />
    </main>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppShell />}>
              <Route path="/" element={<MyRequestsPage />} />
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
      <Toaster position="top-center" />
    </QueryClientProvider>
  )
}
