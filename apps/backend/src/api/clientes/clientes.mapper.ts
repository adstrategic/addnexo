import { toIsoDateOnly } from "../../lib/civil-date.js";
import { mapDecimalFields } from "../../lib/mappers.js";

/** Prisma Decimal fields on Cltemae (matches frontend clientResponseSchema). */
const CLTEMAE_DECIMAL_FIELDS = [
  "CDiasParaVencerFactura",
  "CRecordatorioPostVencido",
] as const;

type CltemaeLike = Record<string, unknown> & {
  CFechaIngreso?: Date | string;
};

/** Map a client row (or nested relation) for API/JSON responses. */
export function mapClienteToApi<T extends CltemaeLike>(
  cltemae: null | T | undefined,
): null | T | undefined {
  if (cltemae == null) {
    return cltemae;
  }
  const mapped = mapDecimalFields(cltemae, CLTEMAE_DECIMAL_FIELDS);
  if (mapped.CFechaIngreso != null) {
    mapped.CFechaIngreso = toIsoDateOnly(mapped.CFechaIngreso);
  }
  return mapped;
}

export function mapClienteListToApi<T extends CltemaeLike>(clientes: T[]): T[] {
  return clientes.map((c) => mapClienteToApi(c)!);
}
