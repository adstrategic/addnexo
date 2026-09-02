import { useState, useCallback, useMemo } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  useExpenseCatalogs,
  type ExpenseCatalog,
} from "@/features/expenses-catalog";

export const useGastoSelector = (initialGasto: ExpenseCatalog | null) => {
  const [gastoQuery, setGastoQuery] = useState(
    initialGasto?.CGDescripcion || "",
  );
  const [openGastos, setOpenGastos] = useState(false);
  const [hasUserInteracted, setHasUserInteracted] = useState(false);
  const [selectedGasto, setSelectedGasto] = useState<ExpenseCatalog | null>(
    initialGasto || null,
  );

  const debouncedQuery = useDebouncedValue(gastoQuery, 300);

  const shouldFetch = hasUserInteracted && debouncedQuery === gastoQuery;

  const initialData =
    initialGasto && !hasUserInteracted
      ? {
          data: [initialGasto],
          pagination: {
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
          },
        }
      : undefined;

  const {
    data: gastosData,
    isFetching: loadingGastos,
    isFetched,
  } = useExpenseCatalogs({
    search: shouldFetch ? debouncedQuery : undefined,
    initialData,
  });

  const gastos = useMemo(() => gastosData?.data || [], [gastosData]);

  const handleGastoSearch = useCallback((query: string) => {
    setGastoQuery(query);
    setHasUserInteracted(true);
  }, []);

  const toggleGastoPopover = useCallback(
    (open: boolean) => {
      setOpenGastos(open);
      if (!open) {
        setGastoQuery(selectedGasto?.CGDescripcion || "");
      }
    },
    [selectedGasto],
  );

  const handleGastoSelect = useCallback((gasto: ExpenseCatalog | null) => {
    setSelectedGasto(gasto);
    setOpenGastos(false);
    setGastoQuery(gasto?.CGDescripcion || "");
  }, []);

  const clearSelectedGasto = useCallback(() => {
    setSelectedGasto(null);
    setGastoQuery("");
  }, []);

  return {
    gastoQuery,
    openGastos,
    gastos,
    loadingGastos,
    isFetched,
    hasUserInteracted,
    selectedGasto,
    handleGastoSearch,
    handleGastoSelect,
    clearSelectedGasto,
    toggleGastoPopover,
  };
};
