// Types for Movement Types Module

/**
 * System wiring for inventory movement types. Mirrors the backend
 * `TipoPropositoMovkar` enum: it lets business code resolve "the movement type
 * this organization uses for dispatch orders" without hardcoding an id.
 *
 * Accounts-receivable and accounts-payable movement kinds are NOT here — they
 * never touch inventory and live as `MovCXCType` / `MovCXPType` on their own
 * ledger tables.
 */
export const TipoPropositoMovkar = {
  DISPATCH_ORDER: "DISPATCH_ORDER",
  DISPATCH_ORDER_DEVOLUCION: "DISPATCH_ORDER_DEVOLUCION",
  DISPATCH_ORDER_ANULACION: "DISPATCH_ORDER_ANULACION",
  FACTURA_DEVOLUCION: "FACTURA_DEVOLUCION",
  PURCHASE_ORDER: "PURCHASE_ORDER",
  PERDIDA_CALIDAD: "PERDIDA_CALIDAD",
} as const;
export type TipoPropositoMovkar =
  (typeof TipoPropositoMovkar)[keyof typeof TipoPropositoMovkar];

export interface TipoMovimiento {
  TId: number;
  TTipo: number;
  TClase: number;
  TOrgSecuencia: number;
  TDescripcion: string;
  TAbreviatura: string;
  TAfecta: boolean;
  TProv: boolean;
  TCliente: boolean;
  TRecalcular: boolean;
  TAjusteInventario: boolean;
  TProposito?: TipoPropositoMovkar | null;
}

export interface CrearTipoMovimientoData {
  TTipo: number;
  TClase: number;
  TDescripcion: string;
  TAbreviatura: string;
  TAfecta: boolean;
  TProv: boolean;
  TCliente: boolean;
  TRecalcular: boolean;
  TAjusteInventario: boolean;
  TProposito?: TipoPropositoMovkar | null;
}

export interface ActualizarTipoMovimientoData extends Partial<CrearTipoMovimientoData> {}

export interface TiposMovimientoResponse {
  data: TipoMovimiento[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}
