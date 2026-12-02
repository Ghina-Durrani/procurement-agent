import { apiRequest } from '@/lib/api-client'
import type { components } from '@/types/api.generated'

export type CurrentUser = components['schemas']['CurrentUserRead']
export type SignInBody = components['schemas']['SignInRequest']

export function getMe(): Promise<CurrentUser> {
  return apiRequest<CurrentUser>('/api/v1/me')
}

export function signIn(body: SignInBody): Promise<CurrentUser> {
  return apiRequest<CurrentUser>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export type ChangePasswordBody = components['schemas']['ChangePasswordRequest']

/** On success the server ends every other session and gives this browser a new cookie. */
export function changePassword(body: ChangePasswordBody): Promise<void> {
  return apiRequest<void>('/api/v1/auth/password', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function signOut(): Promise<void> {
  return apiRequest<void>('/api/v1/auth/logout', { method: 'POST' })
}
