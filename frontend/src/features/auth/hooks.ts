import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ApiError, isSignedOutError } from '@/lib/api-client'
import { type CurrentUser, getMe, signIn, signOut, type SignInBody } from './api'

export const meKey = ['me'] as const

/** The signed-in user, or null when nobody is signed in. Other errors stay errors. */
export function useMe() {
  return useQuery<CurrentUser | null, ApiError>({
    queryKey: meKey,
    queryFn: async () => {
      try {
        return await getMe()
      } catch (error) {
        if (isSignedOutError(error)) return null
        throw error
      }
    },
    retry: false,
    staleTime: Infinity,
  })
}

/**
 * Forget everything cached for the previous user and mark nobody as signed in. The route
 * guard then shows the sign-in page. Used on sign-out and when the server says a session
 * has ended.
 */
export function forgetUser(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== meKey[0] })
  queryClient.setQueryData(meKey, null)
}

export function useSignIn() {
  const queryClient = useQueryClient()
  return useMutation<CurrentUser, ApiError, SignInBody>({
    mutationFn: signIn,
    onSuccess: (user) => {
      // Nothing cached before sign-in may leak into the new user's pages.
      queryClient.clear()
      queryClient.setQueryData(meKey, user)
    },
  })
}

export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation<void, ApiError, void>({
    mutationFn: signOut,
    // Even if the call fails, this browser stops showing the user's data.
    onSettled: () => forgetUser(queryClient),
  })
}
