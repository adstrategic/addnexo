"use client";

import { useState } from "react";
import { Loader2, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProductoSelector } from "@/components/shared/selectors/ProductoSelector";
import type { Producto } from "@/features/catalog";

export interface DispatchAsProduct {
  CKDescripcion: string;
  CKId: number;
}

interface DispatchAsProductCellProps {
  /** Currently saved substitution, or null when the line ships as itself. */
  currentProduct: DispatchAsProduct | null;
  disabled: boolean;
  isUpdating: boolean;
  /** Rejects on failure so the dialog stays open for a correction. */
  onSave: (productId: null | number) => Promise<void>;
  /** The line's real product: it cannot also be its own substitute. */
  ownProductId: number;
  ownProductName: string;
}

/**
 * "Pick this product, but print that one's description": the warehouse ships the real
 * product while the client's dispatch order and invoice show the chosen one.
 *
 * It is a catalog product rather than free text so client documents can merge lines on
 * product identity instead of matching strings.
 */
export function DispatchAsProductCell({
  currentProduct,
  disabled,
  isUpdating,
  onSave,
  ownProductId,
  ownProductName,
}: DispatchAsProductCellProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<DispatchAsProduct | null>(
    currentProduct,
  );
  const [isSaving, setIsSaving] = useState(false);

  const openDialog = () => {
    // Re-seed the draft every time, so cancelling truly discards.
    setSelected(currentProduct);
    setOpen(true);
  };

  const isOwnProduct = selected?.CKId === ownProductId;

  const save = async (productId: null | number) => {
    setIsSaving(true);
    try {
      await onSave(productId);
      setOpen(false);
    } catch {
      // The row already surfaced the error; keep the dialog open to correct it.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        onClick={openDialog}
        className="h-auto w-full justify-start px-2 py-1 text-left font-normal"
      >
        {isUpdating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : currentProduct ? (
          <span className="flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span className="truncate">{currentProduct.CKDescripcion}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Pick (optional)</span>
        )}
      </Button>

      <Dialog open={open} onOpenChange={(next) => !isSaving && setOpen(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dispatch as another product</DialogTitle>
            <DialogDescription>
              The warehouse still picks{" "}
              <span className="font-medium">{ownProductName}</span>. The
              client&apos;s dispatch order and invoice will show the product you
              choose here instead.
            </DialogDescription>
          </DialogHeader>

          <ProductoSelector
            key={open ? "open" : "closed"}
            field={{
              value: selected?.CKId,
              onChange: () => {
                // Selection is captured through onProductSelect, which carries the
                // whole product; this only satisfies the selector's field contract.
              },
            }}
            // The selector only reads the id and description of the initial product.
            initialProduct={currentProduct as Producto | null}
            onProductSelect={(producto) =>
              setSelected({
                CKDescripcion: producto.CKDescripcion,
                CKId: producto.CKId,
              })
            }
            label="Dispatch as"
            placeholder="Select product..."
            showLabel
          />

          {isOwnProduct && (
            <p className="text-sm text-destructive">
              Pick a different product: a line cannot be dispatched as itself.
            </p>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              disabled={!currentProduct || isSaving}
              onClick={() => void save(null)}
            >
              Remove substitution
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!selected || isOwnProduct || isSaving}
                onClick={() => selected && void save(selected.CKId)}
              >
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
