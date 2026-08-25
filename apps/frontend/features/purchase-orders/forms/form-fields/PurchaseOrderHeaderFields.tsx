"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Control,
  Controller,
  UseFormSetValue,
  useWatch,
} from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarIcon } from "lucide-react";
import { cn, formatearFecha } from "@/lib/utils";
import type { PurchaseOrderHeaderFormData } from "../../schemas/purchase-order-schema";
import { ProveedorSelector } from "@/components/shared/selectors/ProveedorSelector";
import { CiudadSelector } from "@/components/shared/selectors/CiudadSelector";
import type { PurchaseOrderResponse } from "../../schemas/purchase-order-response.schema";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { ParentPurchaseOrderSelect } from "../../components/ParentPurchaseOrderSelect";
import { usePeriod } from "@/lib/context/period-context";
import type { SupplierResponse } from "@/features/suppliers";
import type { Ciudad } from "@/features/geography";

interface PurchaseOrderHeaderFieldsProps {
  control: Control<PurchaseOrderHeaderFormData>;
  setValue: UseFormSetValue<PurchaseOrderHeaderFormData>;
  purchaseOrder?: PurchaseOrderResponse;
}

export function PurchaseOrderHeaderFields({
  control,
  setValue,
  purchaseOrder,
}: PurchaseOrderHeaderFieldsProps) {
  const { mes, ano } = usePeriod();
  const tipo = useWatch({ control, name: "POGTipo" });

  const [displayCiudad, setDisplayCiudad] = useState<Ciudad | null>(
    (purchaseOrder?.ciudad as Ciudad | null | undefined) ?? null,
  );

  const periodoBounds = useMemo(() => {
    const year = ano >= 100 ? ano : 2000 + ano;
    const monthIdx = mes - 1;
    return {
      fromDate: new Date(year, monthIdx, 1),
      toDate: new Date(year, mes, 0),
      defaultMonth: new Date(year, monthIdx, 1),
    };
  }, [mes, ano]);

  const handleSupplierSelect = useCallback(
    (supplier: SupplierResponse) => {
      setValue("POGCorreo1", supplier.MPCorreo1 || "", {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue("POGCorreo2", supplier.MPCorreo2 || null, {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue("POGTelefono1", supplier.MPTelefono1 || "", {
        shouldValidate: true,
        shouldDirty: true,
      });
      if (supplier.ciudad?.id) {
        setValue("POGCiudadId", supplier.ciudad.id, {
          shouldValidate: true,
          shouldDirty: true,
        });
        setDisplayCiudad(supplier.ciudad as Ciudad);
      }
    },
    [setValue],
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Controller
          control={control}
          name="POGTipo"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Type *</FieldLabel>
              <Select
                value={field.value}
                onValueChange={(v: "MAIN" | "SECONDARY") => {
                  field.onChange(v);
                  if (v === "MAIN") {
                    setValue("POGParentPurchaseOrderId", null, {
                      shouldDirty: true,
                    });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MAIN">Main</SelectItem>
                  <SelectItem value="SECONDARY">Secondary</SelectItem>
                </SelectContent>
              </Select>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGProveedorId"
          render={({ field, fieldState }) => (
            <ProveedorSelector
              field={field}
              fieldState={fieldState}
              initialSupplier={purchaseOrder?.mproved ?? null}
              onSupplierSelect={handleSupplierSelect}
            />
          )}
        />

        {tipo === "SECONDARY" && (
          <Controller
            control={control}
            name="POGParentPurchaseOrderId"
            render={({ field, fieldState }) => (
              <Field className="md:col-span-2">
                <FieldLabel>Main Purchase Order *</FieldLabel>
                <ParentPurchaseOrderSelect
                  value={field.value}
                  onChange={field.onChange}
                />
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
        )}

        <Controller
          control={control}
          name="POGFechaCreado"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Created Date *</FieldLabel>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full pl-3 text-left font-normal",
                      !field.value && "text-muted-foreground",
                    )}
                    type="button"
                  >
                    {field.value ? (
                      formatearFecha(field.value)
                    ) : (
                      <span>Select date</span>
                    )}
                    <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={field.value}
                    onSelect={field.onChange}
                    fromDate={periodoBounds.fromDate}
                    toDate={periodoBounds.toDate}
                    defaultMonth={periodoBounds.defaultMonth}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGCorreo1"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Primary Email *</FieldLabel>
              <Input
                type="email"
                placeholder="supplier@example.com"
                {...field}
                value={field.value ?? ""}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGCorreo2"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Secondary Email</FieldLabel>
              <Input
                type="email"
                placeholder="Optional secondary email..."
                {...field}
                value={field.value ?? ""}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGTelefono1"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Phone</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="Enter phone..."
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGContacto"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Contact Person</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="Who to reach at the supplier"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGCiudadId"
          render={({ field, fieldState }) => (
            <CiudadSelector
              field={{
                value: field.value ?? undefined,
                onChange: field.onChange,
              }}
              fieldState={fieldState}
              initialCiudad={displayCiudad}
              label="City"
            />
          )}
        />

        <div className="md:col-span-2 pt-2">
          <p className="text-sm font-medium">Negotiated Terms</p>
          <p className="text-xs text-muted-foreground">
            Printed on the purchase order sent to the supplier. Blank terms are
            left off the document.
          </p>
        </div>

        <Controller
          control={control}
          name="POGFechaEnvio"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Ship Date</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="e.g. 1 container every week"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGTerminosPago"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Pay Terms</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="e.g. 30 Days"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGTerminoVenta"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Sale Term</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="e.g. C.I.F"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGTerminosNegociacion"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Negotiation Terms</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="e.g. Open Price"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="POGObservaciones"
          render={({ field, fieldState }) => (
            <Field className="md:col-span-2">
              <FieldLabel>Notes</FieldLabel>
              <Input
                {...field}
                value={field.value ?? ""}
                placeholder="Optional notes..."
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
      </div>
    </div>
  );
}
