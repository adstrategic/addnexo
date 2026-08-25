import {
  useMutation,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
  type UseMutationResult,
} from "@tanstack/react-query";

/**
 * Describes one cache entry to optimistically patch. `apply` must be pure and
 * tolerate `previous === undefined` (return `undefined` / no-op).
 */
export type OptimisticTarget<TVariables> = {
  queryKey: (variables: TVariables) => QueryKey;
  apply: (previous: unknown, variables: TVariables) => unknown;
};

type OptimisticContext = {
  snapshots: Array<{ queryKey: QueryKey; previous: unknown }>;
};

export type UseOptimisticMutationOptions<
  TData,
  TError,
  TVariables,
  TContext = unknown,
> = {
  mutationFn: (variables: TVariables) => Promise<TData>;
  /** Cache entries to cancel, snapshot, and patch before the request. */
  optimistic: OptimisticTarget<TVariables>[];
  /**
   * Query keys to invalidate after settle (success or error). Prefer list keys
   * over the detail you already patched, to avoid refetch churn while typing.
   */
  invalidateKeys?: (
    variables: TVariables,
    data: TData | undefined,
  ) => QueryKey[];
  onSuccess?: (
    data: TData,
    variables: TVariables,
    context: OptimisticContext & TContext,
  ) => void | Promise<void>;
  onError?: (
    error: TError,
    variables: TVariables,
    context: OptimisticContext & TContext,
  ) => void | Promise<void>;
  /** Extra context merged into the optimistic context (e.g. form snapshots). */
  onMutateExtra?: (
    variables: TVariables,
  ) => TContext | Promise<TContext>;
} & Omit<
  UseMutationOptions<TData, TError, TVariables, OptimisticContext & TContext>,
  | "mutationFn"
  | "onMutate"
  | "onError"
  | "onSuccess"
  | "onSettled"
>;

/**
 * Thin wrapper over `useMutation` that implements the canonical optimistic
 * lifecycle: cancel → snapshot → patch → (request) → rollback | confirm → settle.
 *
 * Feature code supplies cache-shape-specific `apply` functions; this hook owns
 * the cancel/snapshot/rollback/invalidate plumbing so it can be reused across
 * autosave fields (dispatch items, purchase-order items, etc.).
 */
export function useOptimisticMutation<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  options: UseOptimisticMutationOptions<TData, TError, TVariables, TContext>,
): UseMutationResult<
  TData,
  TError,
  TVariables,
  OptimisticContext & TContext
> {
  const queryClient = useQueryClient();
  const {
    mutationFn,
    optimistic,
    invalidateKeys,
    onSuccess,
    onError,
    onMutateExtra,
    ...rest
  } = options;

  return useMutation<TData, TError, TVariables, OptimisticContext & TContext>({
    ...rest,
    mutationFn,
    onMutate: async (variables) => {
      const snapshots: OptimisticContext["snapshots"] = [];

      for (const target of optimistic) {
        const queryKey = target.queryKey(variables);
        await queryClient.cancelQueries({ queryKey });
        const previous = queryClient.getQueryData(queryKey);
        snapshots.push({ queryKey, previous });
        queryClient.setQueryData(queryKey, (prev: unknown) =>
          target.apply(prev, variables),
        );
      }

      const extra = onMutateExtra
        ? await onMutateExtra(variables)
        : ({} as TContext);

      return { snapshots, ...extra };
    },
    onError: (error, variables, context) => {
      if (context?.snapshots) {
        for (const { queryKey, previous } of context.snapshots) {
          queryClient.setQueryData(queryKey, previous);
        }
      }
      void onError?.(error, variables, context as OptimisticContext & TContext);
    },
    onSuccess: (data, variables, context) => {
      void onSuccess?.(
        data,
        variables,
        context as OptimisticContext & TContext,
      );
    },
    onSettled: (_data, _error, variables) => {
      if (!invalidateKeys) return;
      const keys = invalidateKeys(variables, _data);
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
