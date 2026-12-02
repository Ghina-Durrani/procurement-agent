import { apiRequest } from '@/lib/api-client'
import type { components } from '@/types/api.generated'

export type HistoryEntry = components['schemas']['HistoryEntryRead']
export type RequestHistory = components['schemas']['RequestHistory']
export type AuditLog = components['schemas']['AuditLog']
export type AuditLogEntry = components['schemas']['AuditLogEntryRead']

export function getRequestHistory(requestId: string): Promise<RequestHistory> {
  return apiRequest<RequestHistory>(`/api/v1/requests/${encodeURIComponent(requestId)}/history`)
}

export type AuditLogQuery = { limit: number; offset: number; action: string | null }

export function getCompanyLog({ limit, offset, action }: AuditLogQuery): Promise<AuditLog> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (action) params.set('action', action)
  return apiRequest<AuditLog>(`/api/v1/audit?${params.toString()}`)
}
