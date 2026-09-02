import { Card, CardContent } from "@/components/ui/card";
import { Receipt } from "lucide-react";
import type { ExpenseCatalogResponse } from "../schemas/expense-catalog-response.schema";
import { ExpenseCatalogRowActions } from "./ExpenseCatalogRowActions";
import { formatearMoneda } from "@/lib/utils";

interface ExpenseCatalogMobileCardProps {
  expense: ExpenseCatalogResponse;
  onEdit: (sequence: number) => void;
  onDelete: (id: number, description: string) => void;
}

export function ExpenseCatalogMobileCard({
  expense,
  onEdit,
  onDelete,
}: ExpenseCatalogMobileCardProps) {
  return (
    <Card className="transition-colors hover:bg-muted/30">
      <CardContent className="flex items-start gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
          <Receipt className="size-5" aria-hidden />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="font-medium text-foreground">
                {expense.CGDescripcion}
              </p>
              <p className="text-sm tabular-nums text-muted-foreground">
                {formatearMoneda(Number(expense.CGPrecioPublico))}
              </p>
            </div>
            <ExpenseCatalogRowActions
              expense={expense}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
