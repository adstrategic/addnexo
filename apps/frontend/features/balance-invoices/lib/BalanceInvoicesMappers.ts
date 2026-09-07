import type { CreateBalanceInvoiceHeaderData } from "../schemas/BalanceInvoicesSchema";
import type { Factura, ServerBalanceInvoicesItem } from "../schemas/BalanceInvoicesResponseSchema";

/** Map API factura response → header-only react-hook-form values */
export function toHeaderFormValues(
  factura: Factura | undefined,
): CreateBalanceInvoiceHeaderData | undefined {
  if (!factura) return undefined;

  return {
    FGVendedorId: factura.FGVendedorId,
    FGNro: factura.FGNro,
    FGClienteId: factura.FGClienteId,
    FGPurchaseOrder: factura.FGPurchaseOrder ?? null,
    FGPago: factura.FGPago,
    FGValorTotal: Number(factura.FGValorTotalNeto),
    FGTelefono1: factura.FGTelefono1,
    FGTelefono2: factura.FGTelefono2 ?? null,
    FGCorreo1: factura.FGCorreo1,
    FGCorreo2: factura.FGCorreo2 ?? null,
    FGDireccionEntrega: factura.FGDireccionEntrega ?? "",
    FGCiudadId: factura.FGCiudadId,
    // Civil YYYY-MM-DD from API response — pass through as form strings.
    FGFechaCreado: factura.FGFechaCreado,
    FGFechaVencimiento: factura.FGFechaVencimiento,
    FGCondicion1: factura.FGCondicion1 ?? "",
    FGCondicion2: factura.FGCondicion2 ?? "",
    FGCondicion3: factura.FGCondicion3 ?? "",
  };
}

/** Map a single DB item → items form row. `FUId` is form-only row identity. */
export function serverItemToFormItem(item: ServerBalanceInvoicesItem) {
  return {
    FUId: item.FUId,
    FUInvcaruniId: item.FUInvcaruniId,
    FUVrUnitario: Number(item.FUVrUnitario),
  };
}

/** Map DB items array → items form rows */
export function serverItemsToFormItems(items: ServerBalanceInvoicesItem[] | undefined) {
  return (items ?? []).map(serverItemToFormItem);
}

/**
 * Header balance derived from the items, mirroring the server's
 * `updateSaldosFacturaItem`, which sets `facturag.FGSaldo` from the item's
 * `FUVrNeto`. Kept here so the optimistic patch and the server-confirm path in
 * `useUpdateBalanceInvoiceItem` can never compute it differently.
 */
export function sumFacturauSaldo(items: ServerBalanceInvoicesItem[]): number {
  return items.reduce(
    (total, item) => total + Number(item.FUVrNeto ?? item.FUVrUnitario ?? 0),
    0,
  );
}
