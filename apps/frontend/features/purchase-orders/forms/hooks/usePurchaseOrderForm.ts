import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  createPurchaseOrderHeaderSchema,
  type UpdatePurchaseOrderData,
  type CreatePurchaseOrderHeaderData,
} from "../../schemas/purchase-order-schema";
import { useDirtyFields } from "@/hooks/useDirtyValues";
import type { PurchaseOrderResponse } from "../../schemas/purchase-order-response.schema";
import { toHeaderFormValues } from "../../lib/purchase-order-mappers";
import { usePeriod } from "@/lib/context/period-context";

interface UsePurchaseOrderFormProps {
  initialData?: PurchaseOrderResponse;
  mode: "create" | "edit" | "issue";
  isLoading?: boolean;
}

export function usePurchaseOrderForm({
  initialData,
  mode,
  isLoading = false,
}: UsePurchaseOrderFormProps) {
  const { todayIso } = usePeriod();
  const defaultValues: CreatePurchaseOrderHeaderData = {
    POGProveedorId: 0,
    POGTipo: "MAIN",
    POGParentPurchaseOrderId: null,
    POGCorreo1: "",
    POGCorreo2: null,
    POGTelefono1: "",
    POGCiudadId: null,
    POGContacto: null,
    POGObservaciones: null,
    POGFechaCreado: todayIso(),
    POGFechaEnvio: null,
    POGTerminosPago: null,
    POGTerminoVenta: null,
    POGTerminosNegociacion: null,
  };

  const form = useForm<CreatePurchaseOrderHeaderData>({
    resolver: zodResolver(
      createPurchaseOrderHeaderSchema,
    ) as Resolver<CreatePurchaseOrderHeaderData>,
    mode: "onSubmit",
    reValidateMode: "onChange",
    criteriaMode: "all",
    defaultValues,
    values: toHeaderFormValues(initialData),
  });

  const { getDirtyValues } = useDirtyFields(form);

  const processFormData = (
    data: CreatePurchaseOrderHeaderData,
  ): UpdatePurchaseOrderData | CreatePurchaseOrderHeaderData => {
    if (mode === "create") {
      return data;
    }

    return getDirtyValues(data) as UpdatePurchaseOrderData;
  };

  return {
    form,
    processFormData,
    isDirty: form.formState.isDirty,
    isValid: form.formState.isValid,
    errors: form.formState.errors,
    isLoading,
    setValue: form.setValue,
    getValues: form.getValues,
    watch: form.watch,
    clearErrors: form.clearErrors,
    setError: form.setError,
  };
}
