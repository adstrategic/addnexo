import type { UseFormSetError } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMutationError } from "@/lib/errors/handle-error";
import { expenseCatalogService } from "../services/ExpenseCatalogServices";
import type {
  CreateExpenseCatalogDto,
  ExpenseCatalogsResponse,
  ListExpenseCatalogParams,
  UpdateExpenseCatalogDto,
} from "../schemas/expense-catalog-response.schema";

export type { ListExpenseCatalogParams } from "../schemas/expense-catalog-response.schema";

/**
 * Query key factory for expense catalog queries.
 */
export const expenseCatalogKeys = {
  all: ["expense-catalog"] as const,
  lists: () => [...expenseCatalogKeys.all, "list"] as const,
  list: (params?: Omit<ListExpenseCatalogParams, "enabled" | "initialData">) =>
    [...expenseCatalogKeys.lists(), params] as const,
  details: () => [...expenseCatalogKeys.all, "detail"] as const,
  detail: (id: number) => [...expenseCatalogKeys.details(), id] as const,
  bySequence: (sequence: number) =>
    [...expenseCatalogKeys.details(), "sequence", sequence] as const,
};

export function useExpenseCatalogs(
  params?: ListExpenseCatalogParams & {
    initialData?: ExpenseCatalogsResponse;
    enabled?: boolean;
  },
) {
  const { enabled = true, initialData, ...queryParams } = params ?? {};

  return useQuery({
    queryKey: expenseCatalogKeys.list(queryParams),
    queryFn: () => expenseCatalogService.list(queryParams),
    staleTime: 30 * 1000,
    placeholderData: (previousData) => previousData,
    enabled,
    initialData,
  });
}

export function useExpenseCatalogBySequence(
  sequence: number | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: expenseCatalogKeys.bySequence(sequence ?? 0),
    queryFn: () => expenseCatalogService.getBySequence(sequence!),
    enabled: enabled && sequence != null,
    staleTime: 5 * 60 * 1000,
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateExpenseCatalog(
  setError?: UseFormSetError<CreateExpenseCatalogDto>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateExpenseCatalogDto) =>
      expenseCatalogService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: expenseCatalogKeys.lists() });
      toast.success("Expense created", {
        description: "The expense has been added successfully.",
      });
    },
    onError: (err) => {
      handleMutationError(err, setError);
    },
  });
}

export function useUpdateExpenseCatalog(
  setError?: UseFormSetError<CreateExpenseCatalogDto>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: number;
      data: UpdateExpenseCatalogDto;
    }) => expenseCatalogService.update(id, data),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: expenseCatalogKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: expenseCatalogKeys.bySequence(updated.CGOrgSecuencia),
      });
      toast.success("Expense updated", {
        description: "The expense has been updated successfully.",
      });
    },
    onError: (err) => {
      handleMutationError(err, setError);
    },
  });
}

export function useDeleteExpenseCatalog() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => expenseCatalogService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: expenseCatalogKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: expenseCatalogKeys.details(),
      });
      toast.success("Expense deleted", {
        description: "The expense has been deleted successfully.",
      });
    },
    onError: (err) => {
      handleMutationError(err);
    },
  });
}
