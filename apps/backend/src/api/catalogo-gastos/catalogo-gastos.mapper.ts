import { mapDecimalFields } from "../../lib/mappers.js";

const CATALOGO_GASTOS_DECIMAL_FIELDS = ["CGPrecioPublico"] as const;

/** Map an expense-catalog item for API/JSON responses. */
export function mapCatalogoGastoToApi<T extends Record<string, unknown>>(
  gasto: T,
): T {
  return mapDecimalFields(gasto, CATALOGO_GASTOS_DECIMAL_FIELDS);
}

/** Map an array of expense-catalog items for API/JSON responses. */
export function mapCatalogoGastoListToApi<T extends Record<string, unknown>>(
  gastos: T[],
): T[] {
  return gastos.map(mapCatalogoGastoToApi);
}
