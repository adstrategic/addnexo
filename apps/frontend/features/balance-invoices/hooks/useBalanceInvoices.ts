import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { facturaApi } from "../service/BalanceInvoicesService";
import { sumFacturauSaldo } from "../lib/BalanceInvoicesMappers";
import type {
  CreateBalanceInvoiceHeaderData,
  UpdateBalanceInvoiceData,
} from "../schemas/BalanceInvoicesSchema";
import type {
  EstadoFacturaValue,
  Factura,
} from "../schemas/BalanceInvoicesResponseSchema";
import type { SortOrder } from "@/hooks/useListSort";
import type { InvoiceSortKey } from "@/features/invoices/schemas/invoices-response.schema";

const _all = ["saldos-facturas"] as const;

export const balanceInvoiceKeys = {
  all: _all,
  lists: () => [..._all, "list"] as const,
  list: (params?: {
    page?: number;
    estado?: EstadoFacturaValue;
    clienteId?: number;
    search?: string;
    sortBy?: InvoiceSortKey;
    sortOrder?: SortOrder;
  }) => [..._all, "list", params] as const,
  details: () => [..._all, "detail"] as const,
  detail: (secuencia: number) => [..._all, "detail", secuencia] as const,
  siguienteNumero: [..._all, "siguienteNumero"] as const,
};

export function useBalanceInvoices(params?: {
  page?: number;
  estado?: EstadoFacturaValue;
  clienteId?: number;
  vendedorId?: number;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  sortBy?: InvoiceSortKey;
  sortOrder?: SortOrder;
  enabled?: boolean;
}) {
  const { enabled = true, ...queryParams } = params || {};

  return useQuery({
    queryKey: balanceInvoiceKeys.list(queryParams),
    queryFn: () => facturaApi.obtenerFacturas(queryParams),
    enabled,
    staleTime: 30 * 1000,
    placeholderData: (previousData) => previousData,
  });
}

export function useBalanceInvoice(secuencia: number, enabled: boolean = true) {
  return useQuery({
    queryKey: balanceInvoiceKeys.detail(secuencia),
    queryFn: () => facturaApi.obtenerFactura(secuencia),
    enabled: enabled && !!secuencia,
    staleTime: 0,
    refetchOnMount: true,
  });
}

export function useNextFacturaNumber() {
  return useQuery({
    queryKey: balanceInvoiceKeys.siguienteNumero,
    queryFn: () => facturaApi.obtenerSiguienteNumero(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateBalanceInvoice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      sequence,
      data,
    }: {
      sequence: number;
      data: UpdateBalanceInvoiceData;
    }) => facturaApi.actualizarFactura(sequence, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: balanceInvoiceKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: balanceInvoiceKeys.detail(variables.sequence),
      });
    },
  });
}

export function useDeleteBalanceInvoice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => facturaApi.eliminarFactura(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: balanceInvoiceKeys.lists() });
    },
  });
}

export function useCreateBalanceInvoiceHeader() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateBalanceInvoiceHeaderData) =>
      facturaApi.crearFacturaHeader(data),
    onSuccess: (factura) => {
      queryClient.invalidateQueries({ queryKey: balanceInvoiceKeys.lists() });
      queryClient.setQueryData(
        balanceInvoiceKeys.detail(factura.FGOrgSecuencia),
        factura,
      );
    },
  });
}

type UpdateBalanceInvoiceItemVariables = {
  facturaId: number;
  itemId: number;
  updateData: { FUVrUnitario: number };
};

export function useUpdateBalanceInvoiceItem() {
  const queryClient = useQueryClient();

  return useOptimisticMutation({
    mutationFn: ({
      facturaId,
      itemId,
      updateData,
    }: UpdateBalanceInvoiceItemVariables) =>
      facturaApi.actualizarFacturaItem(facturaId, itemId, updateData),
    optimistic: [
      {
        queryKey: (vars) => balanceInvoiceKeys.detail(vars.facturaId),
        apply: (previous, vars) => {
          const prev = previous as Factura | undefined;
          if (!prev?.facturau) return previous;
          // The server writes FUVrNeto = FUVrBruto = FUVrUnitario, then derives
          // FGSaldo from FUVrNeto (updateSaldosFacturaItem). Mirror that here so
          // the Totals card stays live without a detail refetch.
          const facturau = prev.facturau.map((item) =>
            item.FUId === vars.itemId
              ? {
                  ...item,
                  ...vars.updateData,
                  FUVrNeto: vars.updateData.FUVrUnitario,
                  FUVrBruto: vars.updateData.FUVrUnitario,
                }
              : item,
          );
          return { ...prev, facturau, FGSaldo: sumFacturauSaldo(facturau) };
        },
      },
    ],
    onSuccess: (data, vars) => {
      queryClient.setQueryData(
        balanceInvoiceKeys.detail(vars.facturaId),
        (prev: Factura | undefined) => {
          if (!prev) return prev;
          // PUT /items/:itemId returns ONLY the updated item, not the full list —
          // merge by FUId rather than replacing the array. Items in `data` absent
          // from `prev` are deliberately not appended: an update cannot introduce
          // a row, and appending would duplicate one if `prev` were stale.
          const byId = new Map(data.map((item) => [item.FUId, item]));
          const facturau = prev.facturau.map(
            (item) => byId.get(item.FUId) ?? item,
          );
          return { ...prev, facturau, FGSaldo: sumFacturauSaldo(facturau) };
        },
      );
    },
    // List only — detail is already patched; invalidating it would refetch and
    // reseed the items form while the user is still typing.
    invalidateKeys: () => [balanceInvoiceKeys.lists()],
    // Field-level errors (toast + form.setError) are handled in the row catch.
  });
}

