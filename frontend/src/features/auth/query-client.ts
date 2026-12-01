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
        refetchOnWindowFocus: false,
      },
    },
  })
  return queryClient
}
