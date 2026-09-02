"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { handleMutationError } from "@/lib/errors/handle-error";
import { useFormScroll } from "@/hooks/useFormScroll";
import { usePayableInvoiceForm } from "./usePayableInvoiceForm";
import { useRegisterPayableInvoiceFromPackageLists } from "../../hooks/usePayableInvoices";
import type { RegisterPayableInvoiceFormData } from "../../schemas/payable-invoice-schema";
import type { RegisterFromPackageListsEntry } from "../../services/payable-invoice-api";

/**
 * Orchestrates the register-invoice form: selection state, submission through
 * the register mutation (which owns cache invalidation), error surfacing and
 * scroll-to-first-error.
 */
export function usePayableInvoiceFormLogic() {
  const router = useRouter();
  const registerInvoice = useRegisterPayableInvoiceFromPackageLists();
  const { scrollToField } = useFormScroll();

  const {
    form,
    fields,
    selectedPOs,
    selectedPlgIds,
    togglePurchaseOrder,
    togglePackageList,
  } = usePayableInvoiceForm();

  const handleSubmit = form.handleSubmit(
    async (data: RegisterPayableInvoiceFormData) => {
      const packageLists: RegisterFromPackageListsEntry[] =
        data.packageLists.map((group) => ({
          PLGId: group.PLGId,
          lineas: group.lineas.map((linea) => ({
            PLUId: linea.PLUId,
            vrUnitario: Number(linea.vrUnitario),
          })),
        }));

      try {
        const invoice = await registerInvoice.mutateAsync({
          PIGNroFactura: data.PIGNroFactura,
          PIGFechaCreado: data.PIGFechaCreado.toISOString(),
          PIGFechaVencimiento: data.PIGFechaVencimiento
            ? data.PIGFechaVencimiento.toISOString()
            : null,
          packageLists,
        });
        toast.success("Invoice registered and inventory costs updated");
        router.push(`/payable-invoices/${invoice.PIGOrgSecuencia}`);
      } catch (error) {
        handleMutationError(error, form.setError);
      }
    },
    (errors) => {
      const firstErrorField = Object.keys(errors)[0];
      if (firstErrorField) {
        scrollToField(firstErrorField);
      }
    },
  );

  return {
    form,
    fields,
    selectedPOs,
    selectedPlgIds,
    togglePurchaseOrder,
    togglePackageList,
    handleSubmit,
    isDirty: form.formState.isDirty,
    rootError: form.formState.errors.root,
    isSubmitting: registerInvoice.isPending,
  };
}
