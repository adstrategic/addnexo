/**
 * Names of the PDFs the system generates for a dispatch order (emit / re-emit).
 * Anything else attached to a dispatch order was uploaded by a user: the signed
 * proof of delivery.
 */
const AUTO_PDF_NAME = /^dispatch-order-\d+(-client)?\.pdf$/;

export function isDispatchOrderAutoPdfName(originalFileName: string): boolean {
  return AUTO_PDF_NAME.test(originalFileName);
}
