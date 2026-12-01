import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ApiError, isSignedOutError } from '@/lib/api-client'
import {
  changePassword,
  type ChangePasswordBody,
  type CurrentUser,
  getMe,
  signIn,
  signOut,
  type SignInBody,
} from './api'

export const meKey = ['me'] as const

/** The signed-in user, or null when nobody is signed in. Other errors stay errors. */
export function useMe() {
  const queryClient = useQueryClient()
  return useQuery<CurrentUser | null, ApiError>({
    queryKey: meKey,
    queryFn: async () => {
      try {
        return await getMe()
      } catch (error) {
        if (!isSignedOutError(error)) throw error
        // The session has ended: no page may keep showing the previous user's data.
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== meKey[0] })
        return null
      }
    },
    retry: false,
    staleTime: Infinity,
    // Ask the server again each time the user comes back to this tab, so a session ended
    // elsewhere (sign-out, password change, timeout) closes the page at once. Only on return,
    // never on a timer: each check counts as activity and would defeat the idle timeout.
    refetchOnWindowFocus: 'always',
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

export function useChangePassword() {
  return useMutation<void, ApiError, ChangePasswordBody>({ mutationFn: changePassword })
}

export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation<void, ApiError, void>({
    mutationFn: signOut,
    // Even if the call fails, this browser stops showing the user's data.
    onSettled: () => forgetUser(queryClient),
  })
}
