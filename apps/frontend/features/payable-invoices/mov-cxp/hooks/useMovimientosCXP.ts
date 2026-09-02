import { useQuery } from "@tanstack/react-query";
import { movCxpApi } from "../services/mov-cxp.service";
import { payableInvoiceKeys } from "../../services/payable-invoice-api";

export function useMovimientosCXP(secuencia: number, enabled = true) {
  return useQuery({
    queryKey: payableInvoiceKeys.movimientos(secuencia),
    queryFn: () => movCxpApi.getMovimientos(secuencia),
    enabled: enabled && Number.isFinite(secuencia),
  });
}
