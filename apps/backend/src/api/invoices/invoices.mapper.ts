import { toIsoDateOnly } from "../../lib/civil-date.js";
import { mapDecimalFields } from "../../lib/mappers.js";
import { mapFacturagToApi } from "../balance-invoices/balance-invoices.mapper.js";

const MOV_CXC_DECIMAL_FIELDS = ["MCValor"] as const;

/** Map a CXC movement for API/JSON responses. */
export function mapMovCXCToApi<T extends Record<string, unknown>>(mov: T): T {
  const mapped = mapDecimalFields(mov, MOV_CXC_DECIMAL_FIELDS) as T & {
    checkPayment?: null | { CHPFechaCheque?: Date | null | string };
    MCFecha?: Date | null | string;
  };

  if (mapped.MCFecha != null) {
    mapped.MCFecha = toIsoDateOnly(mapped.MCFecha);
  }

  if (mapped.checkPayment?.CHPFechaCheque != null) {
    mapped.checkPayment.CHPFechaCheque = toIsoDateOnly(
      mapped.checkPayment.CHPFechaCheque,
    );
  }

  return mapped;
}

type FacturaGLike = Parameters<typeof mapFacturagToApi>[0] & {
  movCXC?: Record<string, unknown>[];
};

/** Map a sales invoice header (+ relations) for API/JSON responses. */
export function mapFacturaGToApi<T extends FacturaGLike>(factura: T): T {
  const mapped = mapFacturagToApi(factura);

  if (Array.isArray(mapped.movCXC)) {
    mapped.movCXC = mapped.movCXC.map(mapMovCXCToApi);
  }

  return mapped;
}

/** Map an array of sales invoices for API/JSON responses. */
export function mapFacturaGListToApi<T extends FacturaGLike>(
  facturas: T[],
): T[] {
  return facturas.map(mapFacturaGToApi);
}
