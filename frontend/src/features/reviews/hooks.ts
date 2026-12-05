import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ApiError } from '@/lib/api-client'
import {
  askForMoreDetails,
  decideReview,
  getReviewQueue,
  type MoreDetails,
  type ReviewDecision,
  type ReviewQueue,
} from './api'

export const reviewKeys = { queue: ['reviews'] as const }

/** `enabled: false` for users who review nothing, so no call is made for them. */
export function useReviewQueue(enabled = true) {
  return useQuery<ReviewQueue, ApiError>({
    queryKey: reviewKeys.queue,
    queryFn: getReviewQueue,
    enabled,
    // Requests come back after a requester answers; keep an open queue current (R3-11).
    // Paused while the tab is hidden (React Query's default).
    refetchInterval: 30_000,
  })
}

export function useDecideReview(approvalId: string) {
  const queryClient = useQueryClient()
  return useMutation<ReviewQueue, ApiError, ReviewDecision>({
    mutationFn: (body) => decideReview(approvalId, body),
    onSuccess: (queue) => {
      // The server returns the updated queue; request pages are stale after a decision.
      queryClient.setQueryData(reviewKeys.queue, queue)
      void queryClient.invalidateQueries({ queryKey: ['requests'] })
    },
  })
}

export function useAskForMoreDetails(approvalId: string) {
  const queryClient = useQueryClient()
  return useMutation<ReviewQueue, ApiError, MoreDetails>({
    mutationFn: (body) => askForMoreDetails(approvalId, body),
    onSuccess: (queue) => {
      queryClient.setQueryData(reviewKeys.queue, queue)
      void queryClient.invalidateQueries({ queryKey: ['requests'] })
    },
  })
}
