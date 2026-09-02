import { MovCXCType } from "../schemas/invoices-response.schema";

/** Display labels for accounts-receivable movement kinds. */
export const MOV_CXC_TYPE_LABELS: Record<MovCXCType, string> = {
  [MovCXCType.PAYMENT]: "Payment",
  [MovCXCType.DEBIT_NOTE]: "Debit Note",
  [MovCXCType.CREDIT_NOTE]: "Credit Note",
  [MovCXCType.CREDIT_NOTE_WITH_RETURN]: "Credit Note with Return",
};
