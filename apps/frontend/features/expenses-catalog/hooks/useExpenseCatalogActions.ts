import type { UseFormSetError } from "react-hook-form";
import {
  useCreateExpenseCatalog,
  useUpdateExpenseCatalog,
  useDeleteExpenseCatalog,
} from "./useExpenseCatalogs";
import type {
  CreateExpenseCatalogDto,
  UpdateExpenseCatalogDto,
} from "../schemas/expense-catalog-response.schema";

export interface ExpenseCatalogMutationCallbacks {
  onSuccess?: () => void;
}

/**
 * Facade over expense-catalog mutations: consistent handler APIs and
 * aggregated loading state. Update/delete are keyed by `CGId`.
 */
export function useExpenseCatalogActions(
  setError?: UseFormSetError<CreateExpenseCatalogDto>,
) {
  const createMutation = useCreateExpenseCatalog(setError);
  const updateMutation = useUpdateExpenseCatalog(setError);
  const deleteMutation = useDeleteExpenseCatalog();

  const handleCreate = (
    data: CreateExpenseCatalogDto,
    callbacks?: ExpenseCatalogMutationCallbacks,
  ) => {
    createMutation.mutate(data, { onSuccess: callbacks?.onSuccess });
  };

  const handleUpdate = (
    id: number,
    data: UpdateExpenseCatalogDto,
    callbacks?: ExpenseCatalogMutationCallbacks,
  ) => {
    updateMutation.mutate({ id, data }, { onSuccess: callbacks?.onSuccess });
  };

  const handleDelete = (
    id: number,
    callbacks?: ExpenseCatalogMutationCallbacks,
  ) => {
    deleteMutation.mutate(id, { onSuccess: callbacks?.onSuccess });
  };

  return {
    handleCreate,
    handleUpdate,
    handleDelete,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isMutating: createMutation.isPending || updateMutation.isPending,
  };
}
