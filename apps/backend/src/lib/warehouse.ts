import type { Almacen, Prisma } from "@repo/db";

import { EntityValidationError } from "../errors/EntityErrors.js";

/**
 * The organization's default warehouse — the first one by ALOrgSecuencia.
 *
 * Every inventory flow in this project is single-warehouse by assumption:
 * dispatch orders, invoices and package-list receptions all resolve the
 * warehouse this way rather than taking it as input. Going multi-warehouse means
 * replacing this one function with an explicit `almacenId` on each flow's
 * request — doing it for one flow and not the others would leave receptions and
 * dispatches disagreeing about where the stock is.
 */
export async function getDefaultWarehouse(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<Almacen> {
  const almacen = await tx.almacen.findFirst({
    where: { ALOrganizationId: organizationId },
    orderBy: { ALOrgSecuencia: "asc" },
  });

  if (!almacen) {
    throw new EntityValidationError(
      "No warehouse registered for the organization was found. Please register at least one warehouse.",
    );
  }

  return almacen;
}
