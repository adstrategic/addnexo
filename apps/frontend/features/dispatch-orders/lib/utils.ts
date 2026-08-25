/**
 * Master switch for the dispatch-order → invoice conversion UI.
 * Backed end-to-end by the POST /invoices endpoint; flip to `false` to hide.
 */
export const INVOICE_CONVERSION_ENABLED = true;

export const dispatchOrderUtils = {
  obtenerEstadoLabel: (
    estado: "DRAFT" | "EMITTED" | "DISPATCHED" | "INVOICED" | "ANULATED",
  ): string => {
    switch (estado) {
      case "DRAFT":
        return "Unissued";
      case "EMITTED":
        return "Issued";
      case "DISPATCHED":
        return "Dispatched";
      case "INVOICED":
        return "Invoiced";
      case "ANULATED":
        return "Anulated";
      default:
        return estado;
    }
  },

  obtenerTipoPagoLabel: (tipo: "CONTADO" | "CANJE" | "CREDITO"): string => {
    if (tipo === "CONTADO") return "Cash";
    if (tipo === "CANJE") return "Exchange";
    return "Credit";
  },
};
