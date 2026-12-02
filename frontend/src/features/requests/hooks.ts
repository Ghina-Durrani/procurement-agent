import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type { ApiError } from '@/lib/api-client'
import {
  answerClarification,
  withdrawRequest,
  getRequest,
  getRequestStats,
  listRequests,
  submitRequest,
  type RequestDetail,
  type RequestList,
  type RequestStats,
} from './api'

export const requestKeys = {
  all: ['requests'] as const,
  page: (page: number) => ['requests', 'list', page] as const,
  stats: ['requests', 'stats'] as const,
  one: (id: string) => ['requests', id] as const,
}

export function useMyRequests(page = 0) {
  return useQuery<RequestList, ApiError>({
    queryKey: requestKeys.page(page),
    queryFn: () => listRequests(page),
    placeholderData: keepPreviousData, // no blank list while the next page loads
  })
}

export function useRequestStats() {
  return useQuery<RequestStats, ApiError>({ queryKey: requestKeys.stats, queryFn: getRequestStats })
}

/** After a change, lists and counts are stale; the changed request itself is already set. */
function refreshLists(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['requests', 'list'] })
  void queryClient.invalidateQueries({ queryKey: requestKeys.stats })
}

export function useRequest(id: string) {
  return useQuery<RequestDetail, ApiError>({
    queryKey: requestKeys.one(id),
    queryFn: () => getRequest(id),
  })
}

export function useSubmitRequest() {
  const queryClient = useQueryClient()
  return useMutation<RequestDetail, ApiError, string>({
    mutationFn: submitRequest,
    onSuccess: (created) => {
      queryClient.setQueryData(requestKeys.one(created.id), created)
      refreshLists(queryClient)
    },
  })
}

export function useAnswerClarification(id: string) {
  const queryClient = useQueryClient()
  return useMutation<RequestDetail, ApiError, string>({
    mutationFn: (answer) => answerClarification(id, answer),
    onSuccess: (updated) => {
      // The response is the request after it was processed again: show it right away.
      queryClient.setQueryData(requestKeys.one(id), updated)
      refreshLists(queryClient)
    },
  })
}

export function useWithdrawRequest(id: string) {
  const queryClient = useQueryClient()
  return useMutation<RequestDetail, ApiError, void>({
    mutationFn: () => withdrawRequest(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(requestKeys.one(id), updated)
      refreshLists(queryClient)
    },
  })
}
