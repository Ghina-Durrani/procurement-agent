import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { isSignedOutError } from '@/lib/api-client'
import { forgetUser } from './hooks'

/**
 * The app's query client. When any call says the session has ended (401), the cached data
 * is dropped and the route guard shows the sign-in page (D-011).
 */
export function createAppQueryClient(): QueryClient {
  const onError = (error: unknown) => {
    if (isSignedOutError(error)) forgetUser(queryClient)
  }
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // One retry for a passing network problem; never for "signed out", which will not
        // change by asking again.
        retry: (failures, error) => !isSignedOutError(error) && failures < 1,
        // Other people change requests (reviewers decide, requesters answer), so coming back
        // to a window loads fresh data instead of showing an old copy (manual test R3-11).
        refetchOnWindowFocus: true,
      },
    },
  })
  // React Query refetches when a tab becomes visible, but not when the user clicks between
  // two windows that are both visible (a requester and a reviewer side by side, R3-11).
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', () => {
      void queryClient.refetchQueries({ type: 'active', stale: true })
    })
  }
  return queryClient
}
