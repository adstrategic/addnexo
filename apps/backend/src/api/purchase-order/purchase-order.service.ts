import {
  AggregateType,
  EstadoPurchaseOrder,
  OutboxEventType,
  OutboxStatus,
  prisma,
  type Prisma,
  TipoPurchaseOrder,
} from "@repo/db";

import type {
  AddPurchaseOrderItemDto,
  CreatePurchaseOrderHeaderDto,
  IssuePurchaseOrderDto,
  ListPurchaseOrdersQuery,
  PurchaseOrderSortKey,
  UpdatePurchaseOrderDto,
  UpdatePurchaseOrderItemDto,
} from "./purchase-order.validator.js";

import {
  EntityNotFoundError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";
import { buildOrderBy, type SortMap } from "../../lib/list-sort.js";
import { withUniqueRetry } from "../../lib/unique-retry.js";
import { outboxProcessQueue } from "../../queue/queues.js";
import {
  mapPurchaseOrderGListToApi,
  mapPurchaseOrderGToApi,
  mapPurchaseOrderUListToApi,
} from "./purchase-order.mapper.js";

interface ListPurchaseOrdersOptions extends ListPurchaseOrdersQuery {
  limit: number;
  organizationId: string;
}

const headerInclude = {
  mproved: {
    include: { ciudad: { include: { estado: { include: { pais: true } } } } },
  },
  ciudad: {
    include: { estado: { include: { pais: true } } },
  },
  parent: true,
  // Secondary orders (freight, customs...) attached to this MAIN order.
  children: {
    include: {
      purchaseOrderU: {
        include: { catalogoGastos: true },
        orderBy: { POUNro: "asc" as const },
      },
    },
    orderBy: { POGNro: "asc" as const },
  },
  purchaseOrderU: {
    include: {
      invcaruni: { include: { unidadDeMedida: true } },
      catalogoGastos: true,
    },
    orderBy: { POUNro: "asc" as const },
  },
  payableInvoices: true,
  packageLists: {
    include: {
      packageListU: true,
      payableInvoice: {
        select: { PIGId: true, PIGNro: true, PIGOrgSecuencia: true },
      },
    },
    orderBy: { PLGFechaRecepcion: "asc" as const },
  },
} satisfies Prisma.PurchaseOrderGInclude;

const itemInclude = {
  invcaruni: { include: { unidadDeMedida: true } },
  catalogoGastos: true,
} satisfies Prisma.PurchaseOrderUInclude;

// ===== LISTADO Y CONSULTA =====

const PURCHASE_ORDER_SORT_MAP: SortMap<
  PurchaseOrderSortKey,
  Prisma.PurchaseOrderGOrderByWithRelationInput
> = {
  date: (o) => ({ POGFechaCreado: o }),
  number: (o) => ({ POGNro: o }),
  status: (o) => ({ POGEstado: o }),
  supplier: (o) => ({ mproved: { MPDescripcion: o } }),
  type: (o) => ({ POGTipo: o }),
};

export const listPurchaseOrders = async (
  options: ListPurchaseOrdersOptions,
) => {
  const {
    estado,
    estadoExcluido,
    dateFrom,
    dateTo,
    limit,
    organizationId,
    page,
    proveedorId,
    search,
    tipo,
    sortBy,
    sortOrder,
  } = options;

  const skip = (page - 1) * limit;

  const where: Prisma.PurchaseOrderGWhereInput = {
    POGOrganizationId: organizationId,
  };

  // An explicit status wins over an exclusion when both are supplied.
  if (estado) {
    where.POGEstado = estado;
  } else if (estadoExcluido) {
    where.POGEstado = { not: estadoExcluido };
  }
  if (tipo) where.POGTipo = tipo;
  if (proveedorId) where.POGProveedorId = proveedorId;

  if (dateFrom || dateTo) {
    where.POGFechaCreado = {
      ...(dateFrom ? { gte: dateFrom } : {}),
      ...(dateTo ? { lte: dateTo } : {}),
    };
  }

  if (search) {
    const searchNumber = Number.parseInt(search, 10);
    where.OR = [
      { mproved: { MPDescripcion: { contains: search, mode: "insensitive" } } },
      ...(Number.isNaN(searchNumber) ? [] : [{ POGNro: searchNumber }]),
    ];
  }

  const [purchaseOrders, total] = await prisma.$transaction([
    prisma.purchaseOrderG.findMany({
      where,
      skip,
      take: limit,
      orderBy: buildOrderBy(PURCHASE_ORDER_SORT_MAP, sortBy, sortOrder, {
        POGId: "desc",
      }),
      include: {
        mproved: true,
        parent: true,
        purchaseOrderU: true,
        payableInvoices: true,
        packageLists: { select: { PLGId: true, PLGEstado: true } },
      },
    }),
    prisma.purchaseOrderG.count({ where }),
  ]);

  return { purchaseOrders: mapPurchaseOrderGListToApi(purchaseOrders), total };
};

export const getPurchaseOrderBySecuencia = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  const purchaseOrder = await prisma.purchaseOrderG.findUnique({
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: orgSecuencia,
      },
    },
    include: headerInclude,
  });

  if (!purchaseOrder) {
    throw new EntityNotFoundError("Purchase order not found");
  }

  return mapPurchaseOrderGToApi(purchaseOrder);
};

export const getNextPurchaseOrderNumber = async (organizationId: string) => {
  const ultimo = await prisma.purchaseOrderG.findFirst({
    where: { POGOrganizationId: organizationId },
    orderBy: { POGNro: "desc" },
    select: { POGNro: true },
  });
  return (ultimo?.POGNro ?? 0) + 1;
};

/**
 * Lists MAIN purchase orders, used to populate the parent selector when
 * creating a SECONDARY purchase order.
 */
export const listMainPurchaseOrders = async (
  organizationId: string,
  search?: string,
  limit = 20,
) => {
  const where: Prisma.PurchaseOrderGWhereInput = {
    POGOrganizationId: organizationId,
    POGTipo: TipoPurchaseOrder.MAIN,
  };

  if (search) {
    const searchNumber = Number.parseInt(search, 10);
    where.OR = [
      { mproved: { MPDescripcion: { contains: search, mode: "insensitive" } } },
      ...(Number.isNaN(searchNumber) ? [] : [{ POGNro: searchNumber }]),
    ];
  }

  const purchaseOrders = await prisma.purchaseOrderG.findMany({
    where,
    orderBy: { POGNro: "desc" },
    take: limit,
    include: { mproved: true },
  });

  return mapPurchaseOrderGListToApi(purchaseOrders);
};

// ===== CREACIÓN DE HEADER =====

/**
 * Creates a DRAFT purchase order header inside an open transaction. Shared by
 * the form flow (header only) and the voice flow (header + items in one tx).
 */
const createHeaderInTx = async (
  tx: Prisma.TransactionClient,
  data: CreatePurchaseOrderHeaderDto,
  organizationId: string,
  usuario: string,
) => {
  // 1. Validar proveedor
  const proveedor = await tx.mproved.findFirst({
    where: { MPId: data.POGProveedorId, MPOrganizationId: organizationId },
  });
  if (!proveedor) {
    throw new EntityNotFoundError(
      "Supplier not found or does not belong to organization",
    );
  }

  // 2. Validar parent (solo para SECONDARY) — debe ser una MAIN existente
  if (data.POGTipo === TipoPurchaseOrder.SECONDARY) {
    if (!data.POGParentPurchaseOrderId) {
      throw new EntityValidationError(
        "A secondary purchase order requires a main purchase order",
      );
    }
    const parent = await tx.purchaseOrderG.findFirst({
      where: {
        POGId: data.POGParentPurchaseOrderId,
        POGOrganizationId: organizationId,
        POGTipo: TipoPurchaseOrder.MAIN,
      },
      select: { POGId: true },
    });
    if (!parent) {
      throw new EntityValidationError(
        "The selected main purchase order is invalid",
      );
    }
  }

  // 3. Siguiente secuencia / número. Read-modify-write; the unique
  //    constraint is the guard and withUniqueRetry handles the loser.
  const ultimo = await tx.purchaseOrderG.findFirst({
    where: { POGOrganizationId: organizationId },
    orderBy: { POGOrgSecuencia: "desc" },
    select: { POGOrgSecuencia: true },
  });
  const ultimoNro = await tx.purchaseOrderG.findFirst({
    where: { POGOrganizationId: organizationId },
    orderBy: { POGNro: "desc" },
    select: { POGNro: true },
  });

  return tx.purchaseOrderG.create({
    data: {
      POGOrganizationId: organizationId,
      POGProveedorId: data.POGProveedorId,
      POGCiudadId: data.POGCiudadId ?? proveedor.MPCiudadId,
      POGNro: (ultimoNro?.POGNro ?? 0) + 1,
      POGOrgSecuencia: (ultimo?.POGOrgSecuencia ?? 0) + 1,
      POGTipo: data.POGTipo,
      POGParentPurchaseOrderId:
        data.POGTipo === TipoPurchaseOrder.SECONDARY
          ? data.POGParentPurchaseOrderId
          : null,
      POGEstado: EstadoPurchaseOrder.DRAFT,
      POGFechaCreado: data.POGFechaCreado,
      // Supplier defaults, editable per purchase order.
      POGCorreo1: data.POGCorreo1 || proveedor.MPCorreo1,
      POGCorreo2: data.POGCorreo2 ?? proveedor.MPCorreo2,
      POGTelefono1: data.POGTelefono1 ?? proveedor.MPTelefono1,
      POGContacto: data.POGContacto ?? null,
      POGObservaciones: data.POGObservaciones ?? null,
      POGFechaEnvio: data.POGFechaEnvio ?? null,
      POGTerminosPago: data.POGTerminosPago ?? null,
      POGTerminoVenta: data.POGTerminoVenta ?? null,
      POGTerminosNegociacion: data.POGTerminosNegociacion ?? null,
      usuario,
    },
    include: headerInclude,
  });
};

export const createPurchaseOrderHeader = async (
  data: CreatePurchaseOrderHeaderDto,
  organizationId: string,
  usuario: string,
) => {
  const purchaseOrder = await withUniqueRetry(() =>
    prisma.$transaction((tx) =>
      createHeaderInTx(tx, data, organizationId, usuario),
    ),
  );

  return mapPurchaseOrderGToApi(purchaseOrder);
};

/** A MAIN product line already resolved and validated by the caller. */
export interface ResolvedMainItem {
  POUCantidad: number;
  POUInvcaruniId: number;
  POUValorUnitario: number;
}

/**
 * Creates a DRAFT MAIN purchase order and all of its product lines in ONE
 * transaction, so a failure part-way never leaves a header without items.
 * Used by create-by-voice; the form keeps its header-then-items flow.
 */
export const createPurchaseOrderWithItems = async (
  data: CreatePurchaseOrderHeaderDto,
  items: ResolvedMainItem[],
  organizationId: string,
  usuario: string,
) => {
  if (data.POGTipo !== TipoPurchaseOrder.MAIN) {
    throw new EntityValidationError(
      "Only main purchase orders can be created with items in one step",
    );
  }
  if (items.length === 0) {
    throw new EntityValidationError("At least one item is required");
  }

  return withUniqueRetry(() =>
    prisma.$transaction(async (tx) => {
      const header = await createHeaderInTx(tx, data, organizationId, usuario);

      // Same guard as addPurchaseOrderItem: every product must belong to the org.
      const productIds = [...new Set(items.map((i) => i.POUInvcaruniId))];
      const found = await tx.invcaruni.count({
        where: { CKId: { in: productIds }, CKOrganizationId: organizationId },
      });
      if (found !== productIds.length) {
        throw new EntityNotFoundError("Product not found");
      }

      await tx.purchaseOrderU.createMany({
        data: items.map((item, index) => ({
          POUOrganizationId: organizationId,
          POUPurchaseOrderGId: header.POGId,
          POUInvcaruniId: item.POUInvcaruniId,
          POUCatalogoGastosId: null,
          POUNro: index + 1,
          POUDescripcion: "",
          POUCantidad: item.POUCantidad,
          POUValorUnitario: item.POUValorUnitario,
          usuario,
        })),
      });

      return { POGNro: header.POGNro, POGOrgSecuencia: header.POGOrgSecuencia };
    }),
  );
};

// ===== ACTUALIZACIÓN DE HEADER =====

export const updatePurchaseOrder = async (
  secuencia: number,
  data: UpdatePurchaseOrderDto,
  organizationId: string,
) => {
  const purchaseOrder = await prisma.$transaction(async (tx) => {
    const existing = await tx.purchaseOrderG.findUnique({
      where: {
        POGOrganizationId_POGOrgSecuencia: {
          POGOrganizationId: organizationId,
          POGOrgSecuencia: secuencia,
        },
      },
      select: {
        POGId: true,
        POGEstado: true,
        POGParentPurchaseOrderId: true,
      },
    });
    if (!existing) {
      throw new EntityNotFoundError("Purchase order not found");
    }
    if (existing.POGEstado !== EstadoPurchaseOrder.DRAFT) {
      throw new EntityValidationError(
        "Only draft purchase orders can be updated",
      );
    }

    const { POGParentPurchaseOrderId, POGTipo, ...rest } = data;

    return tx.purchaseOrderG.update({
      where: { POGId: existing.POGId },
      data: {
        ...rest,
        ...(POGTipo ? { POGTipo } : {}),
        // Switching to MAIN drops the parent; switching to SECONDARY keeps the
        // current one unless a new one was supplied.
        ...(POGTipo
          ? {
              POGParentPurchaseOrderId:
                POGTipo === TipoPurchaseOrder.SECONDARY
                  ? (POGParentPurchaseOrderId ??
                    existing.POGParentPurchaseOrderId)
                  : null,
            }
          : POGParentPurchaseOrderId !== undefined
            ? { POGParentPurchaseOrderId }
            : {}),
      },
      include: headerInclude,
    });
  });

  return mapPurchaseOrderGToApi(purchaseOrder);
};

export const deletePurchaseOrder = async (
  secuencia: number,
  organizationId: string,
) => {
  const purchaseOrder = await prisma.purchaseOrderG.findUnique({
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: secuencia,
      },
    },
    select: { POGId: true, POGEstado: true },
  });
  if (!purchaseOrder) {
    throw new EntityNotFoundError("Purchase order not found");
  }
  if (purchaseOrder.POGEstado !== EstadoPurchaseOrder.DRAFT) {
    throw new EntityValidationError(
      "Only draft purchase orders can be deleted",
    );
  }
  await prisma.purchaseOrderG.delete({ where: { POGId: purchaseOrder.POGId } });
};

// ===== ITEMS =====

/**
 * Loads a purchase order whose items may still be modified: DRAFT always, and
 * ISSUED only while no package list has been registered.
 *
 * A reception is COSTED from POUValorUnitario, so once goods have arrived
 * against this order the line that priced them can no longer move — the kardex
 * entry would no longer match the document it came from. Edits on an ISSUED
 * order should be followed by a re-issue so the supplier sees the same paper we
 * do; nothing forces that, it is a workflow convention.
 */
const loadEditablePurchaseOrder = async (
  tx: Prisma.TransactionClient,
  secuencia: number,
  organizationId: string,
) => {
  const purchaseOrder = await tx.purchaseOrderG.findUnique({
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: secuencia,
      },
    },
    select: {
      POGId: true,
      POGEstado: true,
      POGTipo: true,
      packageLists: { select: { PLGId: true } },
    },
  });
  if (!purchaseOrder) {
    throw new EntityNotFoundError("Purchase order not found");
  }
  // DRAFT and ISSUED are the only states a purchase order has, so there is no
  // third case to reject here. Receptions require an ISSUED order, so a package
  // list existing at all is what closes the window.
  if (purchaseOrder.packageLists.length > 0) {
    throw new EntityValidationError(
      "Items cannot be modified after a package list has been registered",
    );
  }
  return purchaseOrder;
};

const listItems = async (
  tx: Prisma.TransactionClient,
  purchaseOrderGId: number,
) => {
  const items = await tx.purchaseOrderU.findMany({
    where: { POUPurchaseOrderGId: purchaseOrderGId },
    include: itemInclude,
    orderBy: { POUNro: "asc" },
  });
  return mapPurchaseOrderUListToApi(items);
};

export const addPurchaseOrderItem = async (
  secuencia: number,
  data: AddPurchaseOrderItemDto,
  organizationId: string,
  usuario: string,
) => {
  return prisma.$transaction(async (tx) => {
    const purchaseOrder = await loadEditablePurchaseOrder(
      tx,
      secuencia,
      organizationId,
    );

    // MAIN orders only accept catalog products; SECONDARY only service lines.
    if (purchaseOrder.POGTipo === TipoPurchaseOrder.MAIN) {
      if (!data.POUInvcaruniId) {
        throw new EntityValidationError(
          "Main purchase orders require a catalog product",
        );
      }
      const producto = await tx.invcaruni.findFirst({
        where: { CKId: data.POUInvcaruniId, CKOrganizationId: organizationId },
        select: { CKId: true },
      });
      if (!producto) {
        throw new EntityNotFoundError("Product not found");
      }
    } else {
      if (data.POUInvcaruniId) {
        throw new EntityValidationError(
          "Secondary purchase orders only accept service lines",
        );
      }
      // A SECONDARY line is an expense-catalog item — its name/price come from
      // that catalog, so the link is required (no free-text service lines).
      if (!data.POUCatalogoGastosId) {
        throw new EntityValidationError(
          "Secondary purchase orders require an expense-catalog item",
        );
      }
      const gasto = await tx.catalogoGastos.findFirst({
        where: {
          CGId: data.POUCatalogoGastosId,
          CGOrganizationId: organizationId,
        },
        select: { CGId: true },
      });
      if (!gasto) {
        throw new EntityNotFoundError("Expense catalog item not found");
      }
    }

    const lastItem = await tx.purchaseOrderU.findFirst({
      where: { POUPurchaseOrderGId: purchaseOrder.POGId },
      orderBy: { POUNro: "desc" },
      select: { POUNro: true },
    });

    await tx.purchaseOrderU.create({
      data: {
        POUOrganizationId: organizationId,
        POUPurchaseOrderGId: purchaseOrder.POGId,
        POUInvcaruniId: data.POUInvcaruniId ?? null,
        POUCatalogoGastosId: data.POUCatalogoGastosId ?? null,
        POUNro: (lastItem?.POUNro ?? 0) + 1,
        POUDescripcion: data.POUDescripcion,
        POUCantidad: data.POUCantidad ?? null,
        POUValorUnitario: data.POUValorUnitario ?? null,
        usuario,
      },
    });

    return listItems(tx, purchaseOrder.POGId);
  });
};

export const updatePurchaseOrderItem = async (
  secuencia: number,
  itemId: number,
  data: UpdatePurchaseOrderItemDto,
  organizationId: string,
) => {
  return prisma.$transaction(async (tx) => {
    const purchaseOrder = await loadEditablePurchaseOrder(
      tx,
      secuencia,
      organizationId,
    );

    const item = await tx.purchaseOrderU.findFirst({
      where: { POUId: itemId, POUPurchaseOrderGId: purchaseOrder.POGId },
      select: { POUId: true },
    });
    if (!item) {
      throw new EntityNotFoundError("Item not found");
    }

    // Preserve the type invariant: a MAIN line is identified by its catalog
    // product and a SECONDARY line by its expense-catalog item. Neither may drop
    // its own link nor acquire the other's — this keeps the display name
    // resolvable from the relation (`invcaruni` / `catalogoGastos`) on every read.
    if (purchaseOrder.POGTipo === TipoPurchaseOrder.MAIN) {
      if (data.POUInvcaruniId === null) {
        throw new EntityValidationError(
          "Main purchase order items require a catalog product",
        );
      }
      if (data.POUCatalogoGastosId) {
        throw new EntityValidationError(
          "Main purchase orders only accept catalog products",
        );
      }
      if (data.POUInvcaruniId !== undefined) {
        const producto = await tx.invcaruni.findFirst({
          where: {
            CKId: data.POUInvcaruniId,
            CKOrganizationId: organizationId,
          },
          select: { CKId: true },
        });
        if (!producto) {
          throw new EntityNotFoundError("Product not found");
        }
      }
    } else {
      if (data.POUInvcaruniId) {
        throw new EntityValidationError(
          "Secondary purchase orders only accept service lines",
        );
      }
      if (data.POUCatalogoGastosId === null) {
        throw new EntityValidationError(
          "Secondary purchase order items require an expense-catalog item",
        );
      }
      if (data.POUCatalogoGastosId !== undefined) {
        const gasto = await tx.catalogoGastos.findFirst({
          where: {
            CGId: data.POUCatalogoGastosId,
            CGOrganizationId: organizationId,
          },
          select: { CGId: true },
        });
        if (!gasto) {
          throw new EntityNotFoundError("Expense catalog item not found");
        }
      }
    }

    // Only the keys the caller actually sent: a partial update must not null out
    // a price it never mentioned.
    await tx.purchaseOrderU.update({
      where: { POUId: itemId },
      data: {
        ...(data.POUInvcaruniId !== undefined
          ? { POUInvcaruniId: data.POUInvcaruniId }
          : {}),
        ...(data.POUCatalogoGastosId !== undefined
          ? { POUCatalogoGastosId: data.POUCatalogoGastosId }
          : {}),
        ...(data.POUDescripcion !== undefined
          ? { POUDescripcion: data.POUDescripcion }
          : {}),
        ...(data.POUCantidad !== undefined
          ? { POUCantidad: data.POUCantidad }
          : {}),
        ...(data.POUValorUnitario !== undefined
          ? { POUValorUnitario: data.POUValorUnitario }
          : {}),
      },
    });

    return listItems(tx, purchaseOrder.POGId);
  });
};

export const deletePurchaseOrderItem = async (
  secuencia: number,
  itemId: number,
  organizationId: string,
) => {
  return prisma.$transaction(async (tx) => {
    const purchaseOrder = await loadEditablePurchaseOrder(
      tx,
      secuencia,
      organizationId,
    );
    const item = await tx.purchaseOrderU.findFirst({
      where: { POUId: itemId, POUPurchaseOrderGId: purchaseOrder.POGId },
      select: { POUId: true },
    });
    if (!item) {
      throw new EntityNotFoundError("Item not found");
    }
    await tx.purchaseOrderU.delete({ where: { POUId: itemId } });

    return listItems(tx, purchaseOrder.POGId);
  });
};

// ===== EMISIÓN (ISSUE) =====

/**
 * Enqueues an outbox event, best-effort. A failed enqueue is logged and
 * swallowed: the row is already committed, so the cron sweep will pick it up.
 */
const enqueueOutboxEvent = (eventId: number, context: string) => {
  outboxProcessQueue
    .add("process-purchase-order-issued", { eventId })
    .catch((err: unknown) => {
      console.error(
        `[queue] Failed to enqueue ${context} outbox event, cron will retry:`,
        err,
      );
    });
};

const buildIssuedOutboxEvent = (
  purchaseOrder: {
    POGId: number;
    POGNro: number;
    POGOrgSecuencia: number;
    usuario: string;
  },
  organizationId: string,
  reissue: boolean,
  emails?: string[],
): Prisma.OutboxEventUncheckedCreateInput => ({
  organizationId,
  eventType: OutboxEventType.PURCHASE_ORDER_ISSUED,
  aggregateType: AggregateType.PURCHASE_ORDER,
  aggregateId: purchaseOrder.POGId,
  payload: {
    secuencia: purchaseOrder.POGOrgSecuencia,
    nro: purchaseOrder.POGNro,
    usuario: purchaseOrder.usuario,
    organizationId,
    ...(reissue ? { reissue: true } : {}),
    ...(emails?.length ? { emails } : {}),
  },
  status: OutboxStatus.PENDING,
  maxAttempts: 3,
});

/**
 * Issues a purchase order (DRAFT -> ISSUED) and queues PDF generation + supplier
 * email via the transactional outbox.
 *
 * Issuing does NOT touch inventory. Stock arrives later, when a package list is
 * registered against this order, and enters at the negotiated POUValorUnitario.
 */
export const issuePurchaseOrder = async (
  secuencia: number,
  { emails, ...data }: IssuePurchaseOrderDto,
  organizationId: string,
) => {
  const { outboxEventId, purchaseOrderIssued } = await prisma.$transaction(
    async (tx) => {
      const purchaseOrder = await tx.purchaseOrderG.findUnique({
        where: {
          POGOrganizationId_POGOrgSecuencia: {
            POGOrganizationId: organizationId,
            POGOrgSecuencia: secuencia,
          },
        },
        select: {
          POGId: true,
          POGEstado: true,
          POGTipo: true,
          POGParentPurchaseOrderId: true,
          purchaseOrderU: { select: { POUId: true } },
        },
      });

      if (!purchaseOrder) {
        throw new EntityNotFoundError("Purchase order not found");
      }
      if (purchaseOrder.POGEstado !== EstadoPurchaseOrder.DRAFT) {
        throw new EntityValidationError("Purchase order is already issued");
      }
      if (purchaseOrder.purchaseOrderU.length === 0) {
        throw new EntityValidationError("Purchase order has no items");
      }
      if (
        purchaseOrder.POGTipo === TipoPurchaseOrder.SECONDARY &&
        !purchaseOrder.POGParentPurchaseOrderId
      ) {
        throw new EntityValidationError(
          "A secondary purchase order requires a main purchase order",
        );
      }

      const purchaseOrderIssued = await tx.purchaseOrderG.update({
        where: { POGId: purchaseOrder.POGId },
        data: {
          ...data,
          POGEstado: EstadoPurchaseOrder.ISSUED,
          POGFechaEmision: new Date(),
        },
        include: headerInclude,
      });

      const outboxEvent = await tx.outboxEvent.create({
        data: buildIssuedOutboxEvent(
          purchaseOrderIssued,
          organizationId,
          false,
          emails,
        ),
      });

      return { purchaseOrderIssued, outboxEventId: outboxEvent.id };
    },
  );

  enqueueOutboxEvent(outboxEventId, "PURCHASE_ORDER_ISSUED");

  return mapPurchaseOrderGToApi(purchaseOrderIssued);
};

/**
 * Re-issues an already ISSUED purchase order: regenerates the PDF from the
 * CURRENT items and re-sends it to the supplier through the same outbox path as
 * the initial issue. Used after editing the items of an issued order.
 * POGFechaEmision is kept — this is a resend, not a new issue.
 *
 * A FRESH outbox event is created rather than replaying the old one. The
 * worker's emailSent/s3Uploaded guards are per-event, so a new event always
 * re-sends and always archives a new document version. Reusing the prior event
 * would silently stop the email.
 */
export const reissuePurchaseOrder = async (
  secuencia: number,
  organizationId: string,
  emails?: string[],
) => {
  const outboxEventId = await prisma.$transaction(async (tx) => {
    const purchaseOrder = await tx.purchaseOrderG.findUnique({
      where: {
        POGOrganizationId_POGOrgSecuencia: {
          POGOrganizationId: organizationId,
          POGOrgSecuencia: secuencia,
        },
      },
      select: {
        POGId: true,
        POGNro: true,
        POGOrgSecuencia: true,
        POGEstado: true,
        usuario: true,
        purchaseOrderU: { select: { POUId: true } },
      },
    });

    if (!purchaseOrder) {
      throw new EntityNotFoundError("Purchase order not found");
    }
    if (purchaseOrder.POGEstado !== EstadoPurchaseOrder.ISSUED) {
      throw new EntityValidationError(
        "Only issued purchase orders can be re-issued",
      );
    }
    if (purchaseOrder.purchaseOrderU.length === 0) {
      throw new EntityValidationError("Purchase order has no items");
    }

    const outboxEvent = await tx.outboxEvent.create({
      data: buildIssuedOutboxEvent(purchaseOrder, organizationId, true, emails),
    });

    return outboxEvent.id;
  });

  enqueueOutboxEvent(outboxEventId, "PURCHASE_ORDER_ISSUED (reissue)");

  return getPurchaseOrderBySecuencia(secuencia, organizationId);
};
