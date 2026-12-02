import { apiRequest } from '@/lib/api-client'
import type { components } from '@/types/api.generated'

export type RequestDetail = components['schemas']['RequestDetail']
export type RequestSummary = components['schemas']['RequestSummary']
export type RequestList = components['schemas']['RequestList']
export type RequestStatus = components['schemas']['RequestStatus']
export type Priority = components['schemas']['Priority']
export type ClarificationRound = components['schemas']['ClarificationRead']
export type ApprovalItem = components['schemas']['ApprovalRead']

const PATH = '/api/v1/requests'

export function submitRequest(message: string): Promise<RequestDetail> {
  return apiRequest<RequestDetail>(PATH, { method: 'POST', body: JSON.stringify({ message }) })
}

export type RequestStats = components['schemas']['RequestStats']

export const PAGE_SIZE = 20

/** One page of the user's own requests, newest first. */
export function listRequests(page = 0): Promise<RequestList> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) })
  return apiRequest<RequestList>(`${PATH}?${params.toString()}`)
}

/** The user's own requests counted by status (dashboard). */
export function getRequestStats(): Promise<RequestStats> {
  return apiRequest<RequestStats>(`${PATH}/stats`)
}

export function getRequest(id: string): Promise<RequestDetail> {
  return apiRequest<RequestDetail>(`${PATH}/${encodeURIComponent(id)}`)
}

export function answerClarification(id: string, answer: string): Promise<RequestDetail> {
  return apiRequest<RequestDetail>(`${PATH}/${encodeURIComponent(id)}/clarifications`, {
    method: 'POST',
    body: JSON.stringify({ answer }),
  })
}

export function withdrawRequest(id: string): Promise<RequestDetail> {
  return apiRequest<RequestDetail>(`${PATH}/${encodeURIComponent(id)}/withdraw`, {
    method: 'POST',
  })
}
