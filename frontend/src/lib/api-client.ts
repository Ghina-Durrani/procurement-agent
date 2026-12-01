/**
 * The ONLY place that calls fetch. Every feature's API functions use this.
 * Errors are normalized into one shape so every screen handles them the same way.
 * The backend sends every error as {code, message, field_errors} (Handbook §3, Q-002).
 */
export type ApiError = {
  code: string
  message: string
  fieldErrors?: Record<string, string>
}

/**
 * Empty by default: the API is called on the page's own origin (the Vite dev server proxies
 * /api to the backend), so the browser sends the HttpOnly session cookie (D-011). The cookie
 * is never visible to this code.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''

/** True when the server says nobody is signed in, or the session has ended. */
export function isSignedOutError(error: unknown): boolean {
  return isApiError(error) && error.code === 'UNAUTHENTICATED'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

/** Turn any error response body into an ApiError, without trusting its shape. */
export function toApiError(status: number, body: unknown): ApiError {
  const code = isRecord(body) && typeof body.code === 'string' ? body.code : `HTTP_${status}`
  const message =
    isRecord(body) && typeof body.message === 'string' ? body.message : 'Something went wrong.'
  const fieldErrors = isRecord(body) ? stringRecord(body.field_errors) : undefined
  return fieldErrors ? { code, message, fieldErrors } : { code, message }
}

export function isApiError(value: unknown): value is ApiError {
  return isRecord(value) && typeof value.code === 'string' && typeof value.message === 'string'
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      // Never send the session cookie to another origin.
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
  } catch {
    throw { code: 'NETWORK_ERROR', message: 'Could not reach the server.' } satisfies ApiError
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    throw toApiError(response.status, body)
  }
  // 204 No Content (for example sign-out) has no body to read.
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
