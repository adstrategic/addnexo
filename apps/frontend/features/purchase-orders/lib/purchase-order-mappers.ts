import type {
  CreatePurchaseOrderHeaderData,
  PurchaseOrderItem,
} from "../schemas/purchase-order-schema";
import type {
  PurchaseOrderItemResponse,
  PurchaseOrderResponse,
} from "../schemas/purchase-order-response.schema";

/** Map API purchase order → header-only react-hook-form values */
export function toHeaderFormValues(
  order: PurchaseOrderResponse | undefined,
): CreatePurchaseOrderHeaderData | undefined {
  if (!order) return undefined;

  const fecha =
    order.POGFechaCreado instanceof Date
      ? order.POGFechaCreado
      : new Date(order.POGFechaCreado);

  return {
    POGProveedorId: order.POGProveedorId,
    POGTipo: order.POGTipo,
    POGParentPurchaseOrderId: order.POGParentPurchaseOrderId ?? null,
    POGCorreo1: order.POGCorreo1,
    POGCorreo2: order.POGCorreo2 ?? null,
    POGTelefono1: order.POGTelefono1 ?? "",
    POGCiudadId: order.POGCiudadId ?? null,
    POGContacto: order.POGContacto ?? null,
    POGObservaciones: order.POGObservaciones ?? null,
    POGFechaCreado: fecha,
    POGFechaEnvio: order.POGFechaEnvio ?? null,
    POGTerminosPago: order.POGTerminosPago ?? null,
    POGTerminoVenta: order.POGTerminoVenta ?? null,
    POGTerminosNegociacion: order.POGTerminosNegociacion ?? null,
  };
}

/** Map parsed API item → editable row in the items form */
export function serverItemToFormItem(
  serverItem: PurchaseOrderItemResponse,
): PurchaseOrderItem {
  return {
    POUId: serverItem.POUId,
    POUInvcaruniId: serverItem.POUInvcaruniId ?? null,
    POUCatalogoGastosId: serverItem.POUCatalogoGastosId ?? null,
    POUDescripcion: serverItem.POUDescripcion ?? "",
    POUCantidad: serverItem.POUCantidad ?? null,
    POUValorUnitario: serverItem.POUValorUnitario ?? null,
  };
}

export function serverItemsToFormItems(
  items: PurchaseOrderItemResponse[] | undefined,
): PurchaseOrderItem[] {
  return (items ?? []).map(serverItemToFormItem);
}
