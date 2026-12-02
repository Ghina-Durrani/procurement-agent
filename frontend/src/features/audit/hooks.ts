import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ApiError } from '@/lib/api-client'
import {
  type AuditLog,
  type AuditLogQuery,
  getCompanyLog,
  getRequestHistory,
  type RequestHistory,
} from './api'

export function useRequestHistory(requestId: string) {
  return useQuery<RequestHistory, ApiError>({
    // Under the request's own key, so anything that refreshes the request refreshes this too.
    queryKey: ['requests', requestId, 'history'],
    queryFn: () => getRequestHistory(requestId),
  })
}

export function useCompanyLog(query: AuditLogQuery) {
  return useQuery<AuditLog, ApiError>({
    queryKey: ['audit', query],
    queryFn: () => getCompanyLog(query),
    placeholderData: keepPreviousData, // no blank table while the next page loads
  })
}
