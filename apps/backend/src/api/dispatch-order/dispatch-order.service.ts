/* eslint-disable @typescript-eslint/restrict-template-expressions */
import {
  DispatchOrderU,
  DocumentType,
  EstadoDispatchOrder,
  EstadoReserva,
  Invcaruni,
  Prisma,
  prisma,
  TipoPropositoMovkar,
} from "@repo/db";

import type {
  ActualizarDispatchOrderDto,
  CrearDispatchOrderHeaderDto,
  DispatchOrderItemDto,
  DispatchOrderSortKey,
  EmitirDispatchOrderDto,
} from "./dispatch-order.validator.js";

import CustomError from "../../errors/CustomError.js";
import {
  EntityNotFoundError,
  EntityValidationError,
  FieldValidationError,
  InsufficientStockError,
  InternalError,
} from "../../errors/EntityErrors.js";
import { addCalendarDays, toPrismaDateOnly } from "../../lib/civil-date.js";
import {
  assertEmailDelivered,
  sendDispatchOrderEmailBatch,
  sendDispatchOrderIssuedClientEmailBatch,
} from "../../lib/email.service.js";
import { buildOrderBy, type SortMap, type SortOrder } from "../../lib/list-sort.js";
import {
  getOrganizationToday,
  getOrganizationTodayDateOnly,
} from "../../lib/organization-clock.js";
import { withUniqueRetry } from "../../lib/unique-retry.js";
import { getDefaultWarehouse } from "../../lib/warehouse.js";
import { outboxProcessQueue } from "../../queue/queues.js";
import { normalizeDispatchRecipientEmails } from "../../workers/outbox-worker.helpers.js";
import {
  deleteS3ObjectsBestEffort,
  dispatchOrderEmittedAutoPdfWhere,
  findDispatchOrderIdsWithSignedDocument,
  putDispatchOrderEmittedAutoPdfBufferToS3,
  uploadDocument,
} from "../documents/documents.service.js";
import {
  crearMovimientoConTx,
  obtenerCostoPromedioProducto,
  obtenerKardexDelPeriodo,
  obtenerLoteParaDevolucion,
  obtenerLotesParaSalida,
} from "../movkar/movkar.service.js";
import { buildPeriodLabel, type Period } from "../period/period.service.js";
import {
  consumeReservationsForDispatchOrder,
  getReservedQuantityByLote,
} from "../reservations/reservations.service.js";
import {
  mapDispatchOrderGToApi,
  mapDispatchOrderUListToApi,
} from "./dispatch-order.mapper.js";
import {
  calculateRequestedTotalForLot,
  computeItemsSignature,
  sumReturnsByOriginalItemId,
} from "./dispatch-order.utils.js";
import {
  generateDispatchOrderDocument,
  generateDispatchOrderPDF,
} from "./pdf/dispatch-order-pdf.service.js";
import {
  getOrganizationMemberEmails,
  getOrgBranding,
} from "../../lib/org-branding.js";

// ===== INTERFACES =====

interface CalculatedTotals {
  dispatchOrderU: {
    cantidad: number;
    descuento: number;
    precioBruto: number;
    precioNeto: number;
    precioUnitario: number;
    productoId: number;
    tieneIva: boolean;
  }[];
  valorTotalBruto: number;
  valorTotalNeto: number;
}

interface ListDispatchOrdersOptions {
  clienteId?: number;
  dateFrom?: Date;
  dateTo?: Date;
  estado?: EstadoDispatchOrder;
  limit: number;
  organizationId: string;
  page: number;
  search?: string;
  sortBy?: DispatchOrderSortKey;
  sortOrder?: SortOrder;
  vendedorId?: number;
}
// ===== SERVICIOS DE LISTADO Y CONSULTA =====

const DISPATCH_ORDER_SORT_MAP: SortMap<
  DispatchOrderSortKey,
  Prisma.DispatchOrderGOrderByWithRelationInput
> = {
  date: (o) => ({ DOGFechaCreado: o }),
  number: (o) => ({ DOGNro: o }),
  client: (o) => ({ cltemae: { CRazonSocial: o } }),
  vendor: (o) => ({ vendedor: { VNombre: o } }),
  total: (o) => ({ DOGValorTotalNeto: o }),
  status: (o) => ({ DOGEstado: o }),
};

/**
 * Lista todas las dispatch orders con paginación y filtros
 */
export const listDispatchOrders = async (
  options: ListDispatchOrdersOptions,
) => {
  const {
    page,
    limit,
    search,
    estado,
    clienteId,
    vendedorId,
    dateFrom,
    dateTo,
    organizationId,
    sortBy = "date",
    sortOrder = "desc",
  } = options;

  const skip = (page - 1) * limit;

  const where: Prisma.DispatchOrderGWhereInput = {
    DOGOrganizationId: organizationId,
  };

  if (estado) {
    where.DOGEstado = estado;
  }

  if (clienteId) {
    where.DOGClienteId = clienteId;
  }

  if (vendedorId) {
    where.DOGVendedorId = vendedorId;
  }

  if (dateFrom || dateTo) {
    where.DOGFechaCreado = {};
    if (dateFrom) {
      where.DOGFechaCreado.gte = dateFrom;
    }
    if (dateTo) {
      where.DOGFechaCreado.lte = dateTo;
    }
  }

  if (search) {
    const searchNumber = parseInt(search);
    const isNumber = !isNaN(searchNumber);
    where.OR = [
      { DOGPurchaseOrder: { contains: search, mode: "insensitive" } },
      { cltemae: { CRazonSocial: { contains: search, mode: "insensitive" } } },
      {
        vendedor: { VNombre: { contains: search, mode: "insensitive" } },
      },
      ...(isNumber ? [{ DOGNro: searchNumber }] : []),
    ];
  }

  const [dispatchOrders, total] = await prisma.$transaction([
    prisma.dispatchOrderG.findMany({
      where,
      skip,
      take: limit,
      orderBy: buildOrderBy(DISPATCH_ORDER_SORT_MAP, sortBy, sortOrder, {
        DOGId: "desc",
      }),
      include: {
        cltemae: true,
        vendedor: true,
        dispatchOrderU: {
          include: {
            invcaruni: true,
            dispatchAsInvcaruni: true,
          },
          orderBy: [
            { invcaruni: { CKDescripcion: "asc" } },
            { DOULote: "asc" },
            { DOUId: "asc" },
          ],
        },
      },
    }),
    prisma.dispatchOrderG.count({ where }),
  ]);

  const withSignedDocument = await findDispatchOrderIdsWithSignedDocument(
    dispatchOrders.map((order) => order.DOGId),
    organizationId,
  );

  return {
    dispatchOrders: dispatchOrders.map((order) => ({
      ...mapDispatchOrderGToApi(order),
      hasSignedDocument: withSignedDocument.has(order.DOGId),
    })),
    total,
  };
};

/**
 * Obtiene una dispatch order por su secuencia en la organización
 * Resta las cantidades de devoluciones de los items originales para evitar duplicados
 */
export const getDispatchOrderBySecuencia = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  // 1. Obtener dispatch order con todos los items
  const dispatchOrder = await prisma.dispatchOrderG.findUnique({
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: organizationId,
        DOGOrgSecuencia: orgSecuencia,
      },
    },
    include: {
      cltemae: true,
      vendedor: true,
      ciudad: {
        include: {
          estado: {
            include: {
              pais: true,
            },
          },
        },
      },
      dispatchOrderU: {
        include: {
          tipoMovimiento: true,
          invcaruni: {
            include: {
              grupo: true,
              unidadDeMedida: true,
            },
          },
          // "Dispatch as" substitute: the PDFs, emails and detail page need its name.
          dispatchAsInvcaruni: true,
        },
        orderBy: [
          { invcaruni: { CKDescripcion: "asc" } },
          { DOULote: "asc" },
          { DOUId: "asc" },
        ],
      },
    },
  });

  if (!dispatchOrder) {
    throw new EntityNotFoundError("Dispatch order not found");
  }

  // 3. Separar items originales (salida) de devoluciones (entrada)
  const itemsOriginales = dispatchOrder.dispatchOrderU.filter(
    (item) => item.tipoMovimiento.TTipo === 2,
  );
  const itemsDevolucion = dispatchOrder.dispatchOrderU.filter(
    (item) =>
      item.tipoMovimiento.TProposito ===
      TipoPropositoMovkar.DISPATCH_ORDER_DEVOLUCION,
  );

  const originalsConLote = itemsOriginales
    .filter((item) => item.DOULote != null && item.DOUNroDocumento != null)
    .map((item) => ({
      ...item,
      DOUCantidad: Number(item.DOUCantidad),
      DOUVrBruto: Number(item.DOUVrBruto),
      DOUVrNeto: Number(item.DOUVrNeto),
    }));

  const returnedByOriginalId = sumReturnsByOriginalItemId(
    originalsConLote.map((item) => ({
      DOUId: item.DOUId,
      DOUInvcaruniId: item.DOUInvcaruniId,
      DOULote: item.DOULote,
      DOUNroDocumento: item.DOUNroDocumento,
      DOUCantidad: item.DOUCantidad,
    })),
    itemsDevolucion
      .filter((item) => item.DOULote != null && item.DOUNroDocumento != null)
      .map((item) => ({
        DOUOriginalItemId: item.DOUOriginalItemId ?? null,
        DOUInvcaruniId: item.DOUInvcaruniId,
        DOULote: item.DOULote,
        DOUNroDocumento: item.DOUNroDocumento,
        DOUCantidad: Number(item.DOUCantidad),
      })),
  );

  const itemsAjustados = itemsOriginales.map((item) => {
    const returnedQty = returnedByOriginalId.get(item.DOUId) ?? 0;
    const originalQty = Number(item.DOUCantidad);
    const originalWeightKg = Number(item.DOUPesoTotalKg);
    const netQty = Math.max(originalQty - returnedQty, 0);
    if (netQty === originalQty) {
      return item;
    }

    if (netQty === 0) {
      return {
        ...item,
        DOUCantidad: 0,
        DOUVrBruto: 0,
        DOUVrNeto: 0,
        DOUPesoTotalKg: 0,
      };
    }

    const ratio = netQty / originalQty;
    return {
      ...item,
      DOUCantidad: netQty,
      DOUVrBruto: Number(item.DOUVrBruto) * ratio,
      DOUVrNeto: Number(item.DOUVrNeto) * ratio,
      DOUPesoTotalKg: roundWeightKg(originalWeightKg * ratio),
    };
  });

  // 6. Retornar dispatch order con items ajustados (solo items originales con cantidades netas)
  // y items de devolución para mostrar en el frontend
  const withSignedDocument = await findDispatchOrderIdsWithSignedDocument(
    [dispatchOrder.DOGId],
    organizationId,
  );

  return {
    ...mapDispatchOrderGToApi({
      ...dispatchOrder,
      dispatchOrderU: itemsAjustados,
      dispatchOrderReturns: itemsDevolucion,
    }),
    hasSignedDocument: withSignedDocument.has(dispatchOrder.DOGId),
  };
};

// ===== FUNCIONES AUXILIARES PARA MOVKAR =====

/**
 * Obtiene el tipo de movimiento de salida configurado para facturas/dispatch orders
 */
const obtenerTipoMovimientoFactura = async (
  organizationId: string,
  tx: Prisma.TransactionClient,
) => {
  // Same pick as obtenerTipoMovimientoDispatchOrder (items are created with that
  // one): with several DISPATCH_ORDER types both must agree on the first.
  const tipoMovimiento = await tx.tmovkar.findFirst({
    orderBy: { TOrgSecuencia: "asc" },
    where: {
      TOrganizationId: organizationId,
      TProposito: TipoPropositoMovkar.DISPATCH_ORDER,
    },
  });

  if (!tipoMovimiento) {
    throw new EntityValidationError(
      "No outbound movement type configured for invoices was found. Please configure a movement type with purpose DISPATCH_ORDER.",
    );
  }

  return tipoMovimiento;
};

/**
 * Obtiene el tipo de movimiento de salida configurado para facturas/dispatch orders
 */
const obtenerTipoMovimientoDispatchOrder = async (
  organizationId: string,
  tx: Prisma.TransactionClient,
) => {
  // Try to find by purpose first
  const tipoMovimiento = await tx.tmovkar.findFirst({
    where: {
      TOrganizationId: organizationId,
      TProposito: TipoPropositoMovkar.DISPATCH_ORDER,
    },
    orderBy: {
      TOrgSecuencia: "asc",
    },
  });

  if (!tipoMovimiento) {
    throw new EntityValidationError(
      "No outbound movement type configured for invoices/dispatch orders was found. Please configure a movement type with purpose DISPATCH_ORDER.",
    );
  }

  return tipoMovimiento;
};

/** Local alias for the shared single-warehouse resolver. */
const obtenerAlmacenParaFactura = (
  organizationId: string,
  tx: Prisma.TransactionClient,
) => getDefaultWarehouse(tx, organizationId);

/**
 * Calculates all order totals from items
 * Returns: { valorTotalBruto, totalDescuento, totalIVA, valorTotalNeto }
 *
 * IMPORTANT: This must match the exact calculation logic used when creating/updating items
 * The calculation matches the pattern used in addDispatchOrderItem (lines 1324-1342)
 */
function calculateOrderTotalsFromItems(
  items: (DispatchOrderU & {
    invcaruni: Invcaruni;
    tipoMovimiento: { TProposito: null | TipoPropositoMovkar };
  })[],
): {
  totalDescuento: number;
  totalIVA: number;
  valorTotalBruto: number;
  valorTotalNeto: number;
} {
  let valorTotalBruto = 0;
  let totalDescuento = 0;
  let totalIVA = 0;

  for (const item of items) {
    // Use pre-calculated DOUVrBruto which already has correct sign
    // (positive for original items, negative for return items)
    const itemBruto = Number(item.DOUVrBruto);
    const descuento = Number(item.DOUDescuento);
    const ivaRate = Number(item.invcaruni.CKIva);

    valorTotalBruto += itemBruto;

    // Descuento = bruto × (descuento / 100)
    // For returns, itemBruto is negative, so itemDescuento will be negative too
    // This correctly "returns" the discount amount
    const itemDescuento = itemBruto * (descuento / 100);
    totalDescuento += itemDescuento;

    // IVA = (bruto - descuento) × (ivaRate / 100) if item has tax
    // For returns, subtotal is negative, so IVA will be negative too
    if (item.DOUTieneImpuesto && ivaRate > 0) {
      const subtotalAfterDiscount = itemBruto - itemDescuento;
      const itemIVA = subtotalAfterDiscount * (ivaRate / 100);
      totalIVA += itemIVA;
    }
  }

  // Neto = (bruto - descuento) + IVA
  const valorTotalNeto = valorTotalBruto - totalDescuento + totalIVA;

  return { valorTotalBruto, totalDescuento, totalIVA, valorTotalNeto };
}

function roundWeightKg(value: number): number {
  return Math.round(value * 100) / 100;
}

async function recalculateDispatchOrderTotals(
  tx: Prisma.TransactionClient,
  options: {
    dispatchOrderGId: number;
    dispatchOrderNro: number;
    organizationId: string;
    updateWeightSnapshots: boolean;
  },
) {
  const {
    dispatchOrderGId,
    dispatchOrderNro,
    organizationId,
    updateWeightSnapshots,
  } = options;

  const allItems = await tx.dispatchOrderU.findMany({
    where: {
      DOUNro: dispatchOrderNro,
      DOUOrganizationId: organizationId,
    },
    include: {
      invcaruni: true,
      dispatchAsInvcaruni: true,
      tipoMovimiento: {
        select: {
          TProposito: true,
        },
      },
    },
    orderBy: [
      { invcaruni: { CKDescripcion: "asc" } },
      { DOULote: "asc" },
      { DOUId: "asc" },
    ],
  });

  const totals = calculateOrderTotalsFromItems(allItems);

  let totalWeightKg = 0;
  if (updateWeightSnapshots) {
    for (const item of allItems) {
      const isReturnOrAnnulment =
        item.tipoMovimiento.TProposito ===
          TipoPropositoMovkar.DISPATCH_ORDER_DEVOLUCION ||
        item.tipoMovimiento.TProposito ===
          TipoPropositoMovkar.DISPATCH_ORDER_ANULACION;
      const signedQuantity = isReturnOrAnnulment
        ? -Number(item.DOUCantidad)
        : Number(item.DOUCantidad);
      const itemWeightKg = roundWeightKg(
        signedQuantity * Number(item.invcaruni.CKPesoPromedioKg),
      );
      totalWeightKg += itemWeightKg;

      await tx.dispatchOrderU.update({
        where: { DOUId: item.DOUId },
        data: {
          DOUPesoTotalKg: itemWeightKg,
        },
      });
    }

    totalWeightKg = roundWeightKg(totalWeightKg);
  }

  await tx.dispatchOrderG.update({
    where: { DOGId: dispatchOrderGId },
    data: {
      DOGValorTotalBruto: totals.valorTotalBruto,
      DOGTotalDescuento: totals.totalDescuento,
      DOGTotalIVA: totals.totalIVA,
      DOGValorTotalNeto: totals.valorTotalNeto,
      ...(updateWeightSnapshots ? { DOGPesoTotalKg: totalWeightKg } : {}),
    },
  });

  return allItems;
}

/**
 * Obtiene el tipo de movimiento de entrada configurado para devoluciones
 * Busca por propósito DISPATCH_ORDER_DEVOLUCION primero, luego fallback a boolean flags
 */
const obtenerTipoMovimientoDevolucion = async (
  organizationId: string,
  tx: Prisma.TransactionClient,
) => {
  // Try to find by purpose first
  const tipoMovimiento = await tx.tmovkar.findFirst({
    where: {
      TOrganizationId: organizationId,
      TProposito: TipoPropositoMovkar.DISPATCH_ORDER_DEVOLUCION,
    },
  });

  if (!tipoMovimiento) {
    throw new EntityValidationError(
      "No inbound movement type configured for returns was found. " +
        "Please configure a movement type with purpose DISPATCH_ORDER_DEVOLUCION or with TTipo=1 (Inbound) and TAfecta=true.",
    );
  }

  return tipoMovimiento;
};

/**
 * Obtiene el tipo de movimiento de entrada configurado para anulacion
 * Busca por propósito ANULACION_DISPATCH_ORDER
 */
const obtenerTipoMovimientoAnulacion = async (
  organizationId: string,
  tx: Prisma.TransactionClient,
) => {
  // Try to find by purpose first
  const tipoMovimiento = await tx.tmovkar.findFirst({
    where: {
      TOrganizationId: organizationId,
      TProposito: TipoPropositoMovkar.DISPATCH_ORDER_ANULACION,
    },
  });

  if (!tipoMovimiento) {
    throw new EntityValidationError(
      "No movement type configured for dispatch order cancellation was found. " +
        "Please configure a movement type with purpose DISPATCH_ORDER_ANULACION.",
    );
  }

  return tipoMovimiento;
};

// ===== HELPER FUNCTIONS PARA RESERVAS =====

/**
 * The lot row (lot + document) of `period`. Stock is stored per month, and
 * inventory only moves in the active period: a product or lot with no record
 * in that period has nothing to dispatch, whatever older months show.
 */
async function findLotInPeriod(
  tx: Prisma.TransactionClient,
  params: {
    almacenId: number;
    invcaruniId: number;
    lote: string;
    nroDocumento: string;
    organizationId: string;
    period: Period;
    productLabel?: string;
  },
) {
  const { almacenId, invcaruniId, lote, nroDocumento, organizationId, period } =
    params;
  const periodLabel = buildPeriodLabel(period.mes, period.ano);
  const product = params.productLabel ?? "this product";

  const kardex = await obtenerKardexDelPeriodo(tx, {
    almacenId,
    invcaruniId,
    organizationId,
    period,
  });
  if (!kardex) {
    throw new InsufficientStockError(
      `No stock for ${product} in ${periodLabel}.`,
    );
  }

  const kardexLote = await tx.kardexLote.findFirst({
    where: {
      KLAno: period.ano,
      KLKardexId: kardex.KId,
      KLLote: lote,
      KLMes: period.mes,
      KLNroDocumento: nroDocumento,
      KLOrganizationId: organizationId,
    },
  });
  if (!kardexLote) {
    throw new EntityNotFoundError(
      `Lot ${lote} (Doc: ${nroDocumento}) has no stock record for ${product} in ${periodLabel}.`,
    );
  }
  return kardexLote;
}

/**
 * KardexLoteId of a lot + document in the active period (reservations attach
 * to the period's row; period close moves them forward).
 */
async function getKardexLoteIdByLoteAndDocument(
  lote: string,
  nroDocumento: string,
  invcaruniId: number,
  almacenId: number,
  organizationId: string,
  tx: Prisma.TransactionClient,
  period: Period,
): Promise<number> {
  const kardexLote = await findLotInPeriod(tx, {
    almacenId,
    invcaruniId,
    lote,
    nroDocumento,
    organizationId,
    period,
  });
  return kardexLote.KLId;
}

/**
 * Obtiene o crea la configuración de reservas para una organización
 */
async function getOrCreateReservationConfig(
  organizationId: string,
  tx: Prisma.TransactionClient,
) {
  let config = await tx.reservationConfig.findUnique({
    where: { RCOrganizationId: organizationId },
  });

  config ??= await tx.reservationConfig.create({
    data: {
      RCOrganizationId: organizationId,
      RCDiasExpiracion: 3,
      RCNotificarAntes: 1,
      RCAutoLiberarExpiradas: true,
      usuario: "system",
    },
  });

  return config;
}

/**
 * Crea una reserva para un item de dispatch order
 * Si falla, lanza error para hacer rollback de la transacción
 */
async function createReservationForItem(
  dispatchOrderUId: number,
  invcaruniId: number,
  lote: string,
  nroDocumento: string,
  cantidad: number,
  almacenId: number,
  organizationId: string,
  usuario: string,
  tx: Prisma.TransactionClient,
  period: Period,
) {
  // 1. Obtener kardexLoteId (lot + document number) del periodo activo
  const kardexLoteId = await getKardexLoteIdByLoteAndDocument(
    lote,
    nroDocumento,
    invcaruniId,
    almacenId,
    organizationId,
    tx,
    period,
  );

  // Lock the lot so two orders can't both see the same "available" stock.
  await lockKardexLotes(tx, [kardexLoteId]);

  // 2. Obtener o crear config
  const config = await getOrCreateReservationConfig(organizationId, tx);

  // 3. Validar stock disponible (considerando otras reservas)
  const kardexLote = await tx.kardexLote.findUnique({
    where: { KLId: kardexLoteId },
  });

  if (!kardexLote) {
    throw new EntityNotFoundError("KardexLote not found");
  }

  const reservedQty = await getReservedQuantityByLote(
    kardexLoteId,
    organizationId,
    tx,
    undefined, // excludeDispatchOrderGId - not excluding by order
    dispatchOrderUId, // exclude this item's reservation if it exists
  );

  const onHand = Number(kardexLote.KLExistenciaFin);
  const existenciaDisponible = onHand - reservedQty;

  if (cantidad > existenciaDisponible) {
    throw new InsufficientStockError(
      `Not enough stock for this item. Available: ${existenciaDisponible}.`,
    );
  }

  // 4. Calcular fecha de expiración
  const hoy = await getOrganizationToday(organizationId, tx);

  // 5. Obtener siguiente secuencia
  const ultimoSecuencial = await tx.inventoryReservation.findFirst({
    where: { IROrganizationId: organizationId },
    orderBy: { IROrgSecuencia: "desc" },
  });
  const siguienteSecuencial = (ultimoSecuencial?.IROrgSecuencia ?? 0) + 1;

  // 6. Crear reserva
  await tx.inventoryReservation.create({
    data: {
      IROrganizationId: organizationId,
      IRDispatchOrderUId: dispatchOrderUId,
      IRInvcaruniId: invcaruniId,
      IRKardexLoteId: kardexLoteId,
      IRCantidadReservada: cantidad,
      IRFechaReserva: toPrismaDateOnly(hoy),
      IRFechaExpiracion: toPrismaDateOnly(
        addCalendarDays(hoy, config.RCDiasExpiracion),
      ),
      IREstado: EstadoReserva.ACTIVE,
      IROrgSecuencia: siguienteSecuencial,
      usuario,
    },
  });

  // 7. Actualizar DOUReservado flag
  await tx.dispatchOrderU.update({
    where: { DOUId: dispatchOrderUId },
    data: { DOUReservado: true },
  });
}

// ===== CONCURRENCIA, ESTADOS Y RESERVAS DE ÓRDENES EMITIDAS =====

/**
 * Row lock on the order header. Every operation that changes an order (emit, dispatch,
 * item edits, re-emit, void, returns, header update) takes it first, so two of them on
 * the same order run one after the other instead of both reading the old state (e.g. a
 * double click on "Dispatch" discharging the inventory twice).
 */
async function lockDispatchOrder(
  tx: Prisma.TransactionClient,
  organizationId: string,
  sequence: number,
): Promise<void> {
  await tx.$queryRaw`SELECT "DOGId" FROM "business"."dispatch_order_g"
    WHERE "DOGOrganizationId" = ${organizationId} AND "DOGOrgSecuencia" = ${sequence}
    FOR UPDATE`;
}

/**
 * Row locks on the lots an operation is about to validate or move (and their parent
 * kardex), always kardex first and in ascending id order so concurrent operations
 * can't deadlock. Prevents two orders from both seeing the same "available" stock.
 */
async function lockKardexLotes(
  tx: Prisma.TransactionClient,
  kardexLoteIds: number[],
): Promise<void> {
  const ids = [...new Set(kardexLoteIds)].sort((a, b) => a - b);
  if (ids.length === 0) return;
  const lots = await tx.kardexLote.findMany({
    select: { KLKardexId: true },
    where: { KLId: { in: ids } },
  });
  const kardexIds = [...new Set(lots.map((l) => l.KLKardexId))].sort(
    (a, b) => a - b,
  );
  for (const id of kardexIds) {
    await tx.$queryRaw`SELECT "KId" FROM "business"."kardex" WHERE "KId" = ${id} FOR UPDATE`;
  }
  for (const id of ids) {
    await tx.$queryRaw`SELECT "KLId" FROM "business"."kardex_lote" WHERE "KLId" = ${id} FOR UPDATE`;
  }
}

/**
 * Items can be edited while the order is a DRAFT and, items only, while it is EMITTED
 * (the header stays locked; see updateDispatchOrder). A real change on an EMITTED order
 * must be re-emitted before it can be dispatched.
 */
const ITEM_EDITABLE_STATES: EstadoDispatchOrder[] = [
  EstadoDispatchOrder.DRAFT,
  EstadoDispatchOrder.EMITTED,
];

const LEGACY_EMITTED_MESSAGE =
  "This order was emitted before inventory moved to dispatch time: its stock already left the warehouse. Dispatch it as is, or void it and create a new one.";

/**
 * Orders emitted before inventory moved to dispatch time already discharged their stock
 * at emit: they have no items signature and their exit movements exist. They keep the
 * old behaviour (dispatch only changes the state, void restores stock) and their items
 * can't be edited or re-emitted.
 */
async function isLegacyEmittedOrder(
  tx: Prisma.TransactionClient,
  order: {
    DOGClienteId: number;
    DOGEmittedItemsSignature: null | string;
    DOGEstado: EstadoDispatchOrder;
    DOGNro: number;
    DOGOrganizationId: string;
  },
): Promise<boolean> {
  if (
    order.DOGEstado !== EstadoDispatchOrder.EMITTED ||
    order.DOGEmittedItemsSignature !== null
  ) {
    return false;
  }
  const tipoMovimiento = await obtenerTipoMovimientoFactura(
    order.DOGOrganizationId,
    tx,
  );
  const exits = await tx.movkar.count({
    where: {
      MVClienteId: order.DOGClienteId,
      MVNroDocumento: order.DOGNro.toString(),
      MVOrganizationId: order.DOGOrganizationId,
      MVTipoMovimientoId: tipoMovimiento.TId,
    },
  });
  return exits > 0;
}

/** Item edits are only allowed in DRAFT and (non-legacy) EMITTED orders. */
async function assertItemsEditable(
  tx: Prisma.TransactionClient,
  order: Parameters<typeof isLegacyEmittedOrder>[1],
  action: "add" | "delete" | "update",
): Promise<void> {
  if (!ITEM_EDITABLE_STATES.includes(order.DOGEstado)) {
    const verb = { add: "add", delete: "delete", update: "update" }[action];
    throw new EntityValidationError(
      `Can only ${verb} items in DRAFT or EMITTED dispatch orders`,
    );
  }
  if (await isLegacyEmittedOrder(tx, order)) {
    throw new EntityValidationError(LEGACY_EMITTED_MESSAGE);
  }
}

/**
 * Validations shared by emit, re-emit and dispatch: there must be items, every price
 * above 0 and every item with a lot assigned.
 */
function assertItemsReadyToEmit(
  items: {
    DOULote: null | string;
    DOUVrUnitario: unknown;
    invcaruni: { CKDescripcion: string };
  }[],
): void {
  if (items.length === 0) {
    throw new EntityValidationError("Dispatch order has no items");
  }
  if (items.some((item) => Number(item.DOUVrUnitario) === 0)) {
    throw new EntityValidationError("Unit price cannot be 0");
  }
  for (const item of items) {
    if (!item.DOULote) {
      throw new EntityValidationError(
        `Item ${item.invcaruni.CKDescripcion} does not have a lot assigned. All items must have a lot before emitting.`,
      );
    }
  }
}

/**
 * Makes the ACTIVE reservations of an order match its current items: one reservation
 * per item for exactly its quantity, on the active period's lot row. Reservations that
 * already match are kept (no churn); the rest are released and re-created, which
 * re-validates the available stock. Used when emitting and after any item edit on an
 * EMITTED order, so an emitted order's stock stays held until it is dispatched.
 */
async function syncReservationsWithItems(
  tx: Prisma.TransactionClient,
  dispatchOrderGId: number,
  organizationId: string,
  usuario: string,
  period: Period,
): Promise<void> {
  const items = await tx.dispatchOrderU.findMany({
    include: { invcaruni: { select: { CKDescripcion: true } } },
    orderBy: { DOUId: "asc" },
    where: {
      DOUDispatchOrderGId: dispatchOrderGId,
      DOUOrganizationId: organizationId,
    },
  });
  if (items.length === 0) return;

  const almacen = await obtenerAlmacenParaFactura(organizationId, tx);
  const active = await tx.inventoryReservation.findMany({
    where: {
      IRDispatchOrderUId: { in: items.map((i) => i.DOUId) },
      IREstado: EstadoReserva.ACTIVE,
      IROrganizationId: organizationId,
    },
  });

  // 1. Resolve each item's lot row and decide which reservations still match.
  const keep = new Set<number>();
  const lotIdByItem = new Map<number, number>();
  for (const item of items) {
    if (!item.DOULote || !item.DOUNroDocumento) {
      throw new EntityValidationError(
        `Item ${item.invcaruni.CKDescripcion} does not have a lot and package list assigned`,
      );
    }
    const kardexLote = await findLotInPeriod(tx, {
      almacenId: almacen.ALId,
      invcaruniId: item.DOUInvcaruniId,
      lote: item.DOULote,
      nroDocumento: item.DOUNroDocumento,
      organizationId,
      period,
      productLabel: item.invcaruni.CKDescripcion,
    });
    lotIdByItem.set(item.DOUId, kardexLote.KLId);
    const mine = active.filter((r) => r.IRDispatchOrderUId === item.DOUId);
    const match = mine.find(
      (r) =>
        r.IRKardexLoteId === kardexLote.KLId &&
        Number(r.IRCantidadReservada) === Number(item.DOUCantidad),
    );
    if (match && mine.length === 1) keep.add(item.DOUId);
  }
  await lockKardexLotes(tx, [...lotIdByItem.values()]);

  // 2. Release every reservation that no longer matches its item.
  const toRelease = active.filter((r) => !keep.has(r.IRDispatchOrderUId));
  if (toRelease.length > 0) {
    await tx.inventoryReservation.updateMany({
      data: {
        IREstado: EstadoReserva.RELEASED,
        IRFechaLiberacion: await getOrganizationTodayDateOnly(
          organizationId,
          tx,
        ),
        IRMotivo: "Released: dispatch order items changed",
      },
      where: { IRId: { in: toRelease.map((r) => r.IRId) } },
    });
  }

  // 3. Create the missing ones (validates stock against everything still reserved).
  for (const item of items) {
    if (keep.has(item.DOUId)) continue;
    await createReservationForItem(
      item.DOUId,
      item.DOUInvcaruniId,
      item.DOULote ?? "",
      item.DOUNroDocumento ?? "",
      Number(item.DOUCantidad),
      almacen.ALId,
      organizationId,
      usuario,
      tx,
      period,
    );
  }
}

/**
 * Runs after any item add/update/delete. For EMITTED orders it re-syncs the reservations
 * (more quantity reserves more and re-validates stock; less frees it for other orders
 * at once) and recomputes whether the items really differ from the last emission (so
 * 5 -> 6 -> 5 is NOT a change). No-op for any other state. Returns whether it ran.
 */
async function refreshEmittedOrderAfterItemChange(
  tx: Prisma.TransactionClient,
  dispatchOrderSequence: number,
  organizationId: string,
  usuario: string,
  period: Period,
): Promise<boolean> {
  const order = await tx.dispatchOrderG.findUnique({
    include: { dispatchOrderU: true },
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: organizationId,
        DOGOrgSecuencia: dispatchOrderSequence,
      },
    },
  });
  if (order?.DOGEstado !== EstadoDispatchOrder.EMITTED) return false;

  await syncReservationsWithItems(
    tx,
    order.DOGId,
    organizationId,
    usuario,
    period,
  );

  await tx.dispatchOrderG.update({
    data: {
      DOGEmittedPdfNeedsWarehouseRefresh:
        computeItemsSignature(order.dispatchOrderU) !==
        order.DOGEmittedItemsSignature,
    },
    where: { DOGId: order.DOGId },
  });
  return true;
}

/** Every item of an order, shaped like the item-mutation responses. */
async function readOrderItemsForApi(
  tx: Prisma.TransactionClient,
  dispatchOrderNro: number,
  organizationId: string,
) {
  const items = await tx.dispatchOrderU.findMany({
    include: {
      dispatchAsInvcaruni: true,
      invcaruni: true,
      tipoMovimiento: { select: { TProposito: true } },
    },
    orderBy: [
      { invcaruni: { CKDescripcion: "asc" } },
      { DOULote: "asc" },
      { DOUId: "asc" },
    ],
    where: { DOUNro: dispatchOrderNro, DOUOrganizationId: organizationId },
  });
  return mapDispatchOrderUListToApi(items);
}

// ===== CÁLCULOS DE TOTALES =====

/**
 * Calcula totales de dispatch order según lógica COBOL
 * Basado en COBOL lines 631-670
 */
export const calculateInvoiceTotals = async (
  tx: Prisma.TransactionClient,
  items: DispatchOrderItemDto[],
  organizationId: string,
  isManual: boolean,
): Promise<CalculatedTotals> => {
  const calculatedItems = [];
  let valorTotalNeto = 0;
  let valorTotalBruto = 0;

  // Collect all unique product IDs
  const productIds = [...new Set(items.map((item) => item.DOUInvcaruniId))];

  // Fetch all products in a single query
  const productos = await tx.invcaruni.findMany({
    where: {
      CKId: { in: productIds },
      CKOrganizationId: organizationId,
    },
  });

  // Create a Map for O(1) product lookup
  const productosMap = new Map(productos.map((p) => [p.CKId, p]));

  for (const item of items) {
    // Look up product from the Map
    const producto = productosMap.get(item.DOUInvcaruniId);

    if (!producto) {
      throw new EntityNotFoundError(
        `Product with ID ${item.DOUInvcaruniId} not found`,
      );
    }

    // Always use DOUCantidad for both manual and automatic modes
    const cantidadProducto = item.DOUCantidad;

    if (cantidadProducto === 0) {
      throw new EntityValidationError(
        `Quantity is required for product ${producto.CKDescripcion}`,
      );
    }

    // Validar descuento contra tope permitido (COBOL lines 563-569)
    if (Number(producto.CKPorcenMargenTopeDesc) > 0) {
      if (item.DOUDescuento > Number(producto.CKPorcenMargenTopeDesc)) {
        throw new EntityValidationError(
          `Discount ${item.DOUDescuento}% exceeds maximum allowed ${producto.CKPorcenMargenTopeDesc}% for ${producto.CKDescripcion}`,
        );
      }
    }

    let subtotalBrutoItem = cantidadProducto * item.DOUVrUnitario;

    // Calcular descuento
    if (item.DOUDescuento > 0) {
      const valorDescuento = item.DOUVrUnitario * (item.DOUDescuento / 100);

      // Determinar precio según tipo de pago (COBOL lines 366-369)
      const precio = item.DOUVrUnitario - valorDescuento;
      subtotalBrutoItem = cantidadProducto * precio;
    }

    // Calcular precio sin IVA si el producto tiene IVA (COBOL lines 639-642)
    const productoTieneIva = Number(producto.CKIva) > 0;
    // Calcular IVA (COBOL lines 652-663)
    let valorIva = 0;
    if (productoTieneIva && item.DOUTieneImpuesto) {
      valorIva = subtotalBrutoItem * (Number(producto.CKIva) / 100);
    }

    // Total del item
    const totalBrutoItem = subtotalBrutoItem + valorIva;

    calculatedItems.push({
      productoId: item.DOUInvcaruniId,
      cantidad: cantidadProducto,
      precioNeto: item.DOUVrUnitario * cantidadProducto,
      precioBruto: totalBrutoItem,
      precioUnitario: item.DOUVrUnitario,
      descuento: item.DOUDescuento,
      tieneIva: item.DOUTieneImpuesto && productoTieneIva,
    });

    valorTotalNeto += item.DOUVrUnitario * cantidadProducto;
    valorTotalBruto += totalBrutoItem;
  }

  return {
    dispatchOrderU: calculatedItems,
    valorTotalNeto,
    valorTotalBruto,
  };
};

// ===== CREACIÓN Y ACTUALIZACIÓN =====

/**
 * Actualiza una dispatch order en estado DRAFT
 */
export const updateDispatchOrder = async (
  id: number,
  data: ActualizarDispatchOrderDto,
  organizationId: string,
) => {
  return prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, id);
    // 1. Buscar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: id,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    // 2. Validar que esté en DRAFT (an emitted order's header is locked)
    if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.DRAFT) {
      throw new EntityValidationError("Can only update DRAFT dispatch orders");
    }

    // Drop the fields that don't change anything: the client may send them all.
    const sameValue = (current: unknown, next: unknown) => {
      if (current instanceof Date) {
        return new Date(next as Date | string).getTime() === current.getTime();
      }
      return (current ?? null) === (next ?? null);
    };
    const updateHeaderData = Object.fromEntries(
      Object.entries(data).filter(
        ([key, value]) =>
          value !== undefined &&
          !sameValue((dispatchOrder as Record<string, unknown>)[key], value),
      ),
    ) as typeof data;

    if (Object.keys(updateHeaderData).length === 0) {
      return getDispatchOrderBySecuencia(id, organizationId);
    }

    // 4. Actualizar header
    const dispatchOrderActualizada = await tx.dispatchOrderG.update({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: id,
        },
      },
      data: updateHeaderData,
      include: {
        cltemae: true,
        vendedor: true,
        dispatchOrderU: {
          include: {
            invcaruni: true,
            dispatchAsInvcaruni: true,
          },
          orderBy: [
            { invcaruni: { CKDescripcion: "asc" } },
            { DOULote: "asc" },
            { DOUId: "asc" },
          ],
        },
      },
    });

    return mapDispatchOrderGToApi(dispatchOrderActualizada);
  });
};

/**
 * Emits a dispatch order (DRAFT -> EMITTED). Emitting only freezes the document: it
 * reserves the stock of every item, stores the items signature and sends the PDF.
 * NO inventory movement is created here: stock leaves the warehouse when the order is
 * dispatched (see `dispatchOrder`).
 */
export const emitInvoice = async (
  sequence: number,
  organizationId: string,
  data: Omit<EmitirDispatchOrderDto, "emails">,
  period: Period,
  emails?: string[],
) => {
  const { outboxEventId } = await prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, sequence);
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      include: {
        dispatchOrderU: {
          include: { invcaruni: true },
          orderBy: [
            { invcaruni: { CKDescripcion: "asc" } },
            { DOULote: "asc" },
            { DOUId: "asc" },
          ],
        },
      },
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: sequence,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }
    if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.DRAFT) {
      throw new EntityValidationError("Dispatch order is already emitted");
    }

    const { dispatchOrderU: _items, ...updateHeaderData } = data;
    assertItemsReadyToEmit(dispatchOrder.dispatchOrderU);

    // Final weight snapshot before emitting.
    await recalculateDispatchOrderTotals(tx, {
      dispatchOrderGId: dispatchOrder.DOGId,
      dispatchOrderNro: dispatchOrder.DOGNro,
      organizationId,
      updateWeightSnapshots: true,
    });

    const emitted = await tx.dispatchOrderG.update({
      data: {
        ...updateHeaderData,
        DOGEmittedItemsSignature: computeItemsSignature(
          dispatchOrder.dispatchOrderU,
        ),
        DOGEmittedPdfNeedsWarehouseRefresh: false,
        DOGEstado: EstadoDispatchOrder.EMITTED,
        DOGFechaEmision: new Date(),
      },
      where: { DOGId: dispatchOrder.DOGId },
    });

    // Hold the stock of EVERY item until dispatch. This also validates availability
    // (against other orders' reservations): if it is gone, the whole emit fails.
    await syncReservationsWithItems(
      tx,
      dispatchOrder.DOGId,
      organizationId,
      emitted.usuario,
      period,
    );

    // Outbox: PDF, S3 and emails run after the commit.
    const outboxEvent = await tx.outboxEvent.create({
      data: {
        aggregateId: emitted.DOGId,
        aggregateType: "DISPATCH_ORDER",
        eventType: "DISPATCH_ORDER_EMITTED",
        maxAttempts: 3,
        organizationId,
        payload: {
          nro: emitted.DOGNro,
          organizationId,
          secuencia: emitted.DOGOrgSecuencia,
          usuario: emitted.usuario,
          ...(emails?.length ? { emails } : {}),
        },
        status: "PENDING",
      },
    });

    return { outboxEventId: outboxEvent.id };
  });

  outboxProcessQueue
    .add("process-dispatch-order-emitted", { eventId: outboxEventId })
    .catch((err: unknown) => {
      console.error(
        "[queue] Failed to enqueue DISPATCH_ORDER_EMITTED outbox event, cron will retry:",
        err,
      );
    });

  // Re-fetch through the read path so the response shape matches what the client
  // schema expects (relations and netted returns).
  return getDispatchOrderBySecuencia(sequence, organizationId);
};

/**
 * Takes the stock of an emitted order out of the warehouse: one exit movement per item
 * on its lot of the active period, with the average cost stored on the item (the
 * invoice copies it). Locks every lot first; each item may use its own order's
 * reservation, never another order's.
 */
async function dischargeInventoryForDispatch(
  tx: Prisma.TransactionClient,
  order: {
    DOGCiudadId: number;
    DOGClienteId: number;
    DOGId: number;
    DOGNro: number;
    dispatchOrderU: (Prisma.DispatchOrderUGetPayload<{
      include: { invcaruni: true };
    }> & { DOULote: null | string; DOUNroDocumento: null | string })[];
  },
  tipoMovimientoId: number,
  organizationId: string,
  usuario: string,
  period: Period,
): Promise<void> {
  const almacen = await obtenerAlmacenParaFactura(organizationId, tx);
  const fechaDespacho = await getOrganizationTodayDateOnly(organizationId, tx);

  // 1. Resolve and lock every lot this order discharges.
  const lotIdByItem = new Map<number, number>();
  for (const item of order.dispatchOrderU) {
    const kardexLote = await findLotInPeriod(tx, {
      almacenId: almacen.ALId,
      invcaruniId: item.DOUInvcaruniId,
      lote: item.DOULote ?? "",
      nroDocumento: item.DOUNroDocumento ?? "",
      organizationId,
      period,
      productLabel: item.invcaruni.CKDescripcion,
    });
    lotIdByItem.set(item.DOUId, kardexLote.KLId);
  }
  await lockKardexLotes(tx, [...lotIdByItem.values()]);

  // 2. Guard against discharging the same order twice.
  const existingExits = await tx.movkar.count({
    where: {
      MVClienteId: order.DOGClienteId,
      MVNroDocumento: order.DOGNro.toString(),
      MVOrganizationId: organizationId,
      MVTipoMovimientoId: tipoMovimientoId,
    },
  });
  if (existingExits > 0) {
    throw new EntityValidationError(
      "Inventory movements already exist for this dispatch order. It cannot be dispatched again.",
    );
  }

  // 3. One exit per item. Stock is re-read per item, so two lines of this order on
  // the same lot see each other's exits.
  for (const item of order.dispatchOrderU) {
    const product = item.invcaruni.CKDescripcion;
    const kardexLoteId = lotIdByItem.get(item.DOUId);
    const kardexLote =
      kardexLoteId === undefined
        ? null
        : await tx.kardexLote.findUnique({ where: { KLId: kardexLoteId } });
    if (!kardexLote) {
      throw new EntityNotFoundError(
        `Lot ${item.DOULote ?? ""} (PL: ${item.DOUNroDocumento ?? ""}) not found for product ${product}`,
      );
    }

    const reservedByOthers = await getReservedQuantityByLote(
      kardexLote.KLId,
      organizationId,
      tx,
      order.DOGId,
    );
    const onHand = Number(kardexLote.KLExistenciaFin);
    const available = onHand - reservedByOthers;
    if (Number(item.DOUCantidad) > available) {
      throw new InsufficientStockError(
        `Insufficient stock in lot ${item.DOULote ?? ""} for product ${product}: on-hand ${String(onHand)}, reserved ${String(reservedByOthers)}, available ${String(available)}`,
      );
    }

    const { costoPromedio } = await obtenerCostoPromedioProducto(
      organizationId,
      item.DOUInvcaruniId,
      almacen.ALId,
      period,
      tx,
    );
    await tx.dispatchOrderU.update({
      data: { DOUCostoPromedio: costoPromedio },
      where: { DOUId: item.DOUId },
    });

    try {
      await crearMovimientoConTx(
        tx,
        {
          almacenId: almacen.ALId,
          ciudadId: order.DOGCiudadId,
          // This order's own reservation is what the dispatch consumes.
          excludeReservationsOfDispatchOrderGId: order.DOGId,
          invcaruniId: item.DOUInvcaruniId,
          lotesManual: [
            {
              cantidad: Number(item.DOUCantidad),
              lote: item.DOULote ?? "",
              nroDocumento: item.DOUNroDocumento ?? "",
            },
          ],
          modoSalida: "manual", // every item already has its lot
          MVCantidad: Number(item.DOUCantidad),
          MVClienteId: order.DOGClienteId,
          MVCostoPrecio: Number(item.DOUVrUnitario),
          MVCostoSalida: costoPromedio,
          MVDescuento: Number(item.DOUDescuento),
          MVEsCostoTemporalCero: false,
          MVFecha: fechaDespacho,
          MVImpuesto: item.DOUTieneImpuesto ? Number(item.invcaruni.CKIva) : 0,
          MVNroDocumento: order.DOGNro.toString(),
          MVProveedorId: null,
          MVTipoMovimientoId: tipoMovimientoId,
          organizationId,
        },
        usuario,
        false,
        period,
      );
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      // Keep business errors (stock, closed period...) as 4xx, with the product.
      if (error instanceof CustomError) {
        throw new EntityValidationError(`${product}: ${msg}`);
      }
      throw new InternalError(
        `Error creating inventory movement for product ${product}: ${msg}`,
      );
    }
  }
}

/**
 * Dispatches an order (EMITTED -> DISPATCHED). This is where the inventory leaves the
 * warehouse: exit movements, average cost per item and the reservations consumed. The
 * signed documents are uploaded last, so any failure rolls everything back.
 *
 * Legacy orders (emitted before this change) already discharged at emit: dispatching
 * them only changes the state, as before.
 */
export const dispatchOrder = async (
  sequence: number,
  files: Express.Multer.File[],
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  const result = await prisma.$transaction(
    async (tx) => {
      await lockDispatchOrder(tx, organizationId, sequence);
      const order = await tx.dispatchOrderG.findUnique({
        include: {
          dispatchOrderU: {
            include: { invcaruni: true },
            orderBy: [
              { invcaruni: { CKDescripcion: "asc" } },
              { DOULote: "asc" },
              { DOUId: "asc" },
            ],
          },
        },
        where: {
          DOGOrganizationId_DOGOrgSecuencia: {
            DOGOrganizationId: organizationId,
            DOGOrgSecuencia: sequence,
          },
        },
      });

      if (!order) {
        throw new EntityNotFoundError("Dispatch order not found");
      }
      if (order.DOGEstado !== EstadoDispatchOrder.EMITTED) {
        throw new EntityValidationError(
          `Cannot dispatch order in ${order.DOGEstado} state. Order must be EMITTED.`,
        );
      }

      if (!(await isLegacyEmittedOrder(tx, order))) {
        const changed =
          order.DOGEmittedPdfNeedsWarehouseRefresh ||
          // Defense in depth: the flag could be stale, so compare the content too.
          (order.DOGEmittedItemsSignature !== null &&
            computeItemsSignature(order.dispatchOrderU) !==
              order.DOGEmittedItemsSignature);
        if (changed) {
          throw new EntityValidationError(
            "The items changed after the last emission. Re-emit the dispatch order before dispatching.",
          );
        }
        assertItemsReadyToEmit(order.dispatchOrderU);

        const tipoMovimiento = await obtenerTipoMovimientoFactura(
          organizationId,
          tx,
        );
        await dischargeInventoryForDispatch(
          tx,
          order,
          tipoMovimiento.TId,
          organizationId,
          order.usuario,
          period,
        );
        // The stock is physically out: the reservations are done.
        await consumeReservationsForDispatchOrder(
          order.DOGId,
          organizationId,
          tx,
        );
      }

      const dispatched = await tx.dispatchOrderG.update({
        data: {
          DOGEstado: EstadoDispatchOrder.DISPATCHED,
          DOGFechaDespacho: new Date(),
        },
        include: {
          cltemae: true,
          dispatchOrderU: {
            include: { dispatchAsInvcaruni: true, invcaruni: true },
            orderBy: [
              { invcaruni: { CKDescripcion: "asc" } },
              { DOULote: "asc" },
              { DOUId: "asc" },
            ],
          },
          vendedor: true,
        },
        where: { DOGId: order.DOGId },
      });

      // Signed documents last: if the upload fails everything rolls back.
      const documents =
        files.length > 0
          ? await uploadDocument(
              files,
              DocumentType.DISPATCH_ORDER,
              order.DOGId,
              organizationId,
              usuario,
            )
          : [];

      return { dispatchOrder: dispatched, documents };
    },
    { maxWait: 10_000, timeout: 60_000 },
  );

  // The client already received the document when the order was emitted, so
  // dispatching sends no email.
  return {
    dispatchOrder: mapDispatchOrderGToApi(result.dispatchOrder),
    documents: result.documents,
  };
};

/**
 * Re-emits an EMITTED order whose items changed: re-validates and re-syncs the
 * reservations, regenerates the document, replaces the auto-generated S3 rows and
 * emails the warehouse (pick list) and the client. The items signature is the source of
 * truth: re-emit is rejected when nothing really changed since the last emission.
 */
export const regenerateEmittedDispatchOrderPdf = async (
  sequence: number,
  organizationId: string,
  usuario: string,
  period: Period,
  emails?: string[],
) => {
  const dispatchOrder = await prisma.dispatchOrderG.findUnique({
    include: {
      cltemae: { select: { CNombreCliente: true, CRazonSocial: true } },
      dispatchOrderU: { include: { invcaruni: true } },
    },
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: organizationId,
        DOGOrgSecuencia: sequence,
      },
    },
  });

  if (!dispatchOrder) {
    throw new EntityNotFoundError("Dispatch order not found");
  }
  if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.EMITTED) {
    throw new EntityValidationError(
      "Can only re-emit a dispatch order that is in EMITTED state.",
    );
  }
  if (await isLegacyEmittedOrder(prisma, dispatchOrder)) {
    throw new EntityValidationError(LEGACY_EMITTED_MESSAGE);
  }
  assertItemsReadyToEmit(dispatchOrder.dispatchOrderU);

  const sentSignature = computeItemsSignature(dispatchOrder.dispatchOrderU);
  if (sentSignature === dispatchOrder.DOGEmittedItemsSignature) {
    throw new EntityValidationError(
      "There are no changes since the last emission. Nothing to re-emit.",
    );
  }

  // Refresh weight snapshots and re-validate the reservations (and so the stock).
  await prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, sequence);
    await recalculateDispatchOrderTotals(tx, {
      dispatchOrderGId: dispatchOrder.DOGId,
      dispatchOrderNro: dispatchOrder.DOGNro,
      organizationId,
      updateWeightSnapshots: true,
    });
    await syncReservationsWithItems(
      tx,
      dispatchOrder.DOGId,
      organizationId,
      usuario,
      period,
    );
  });

  // The single document (client variant) + the warehouse pick list for the email body.
  const { pdfBuffer, pickList } = await generateDispatchOrderDocument(
    sequence,
    organizationId,
  );

  const autoPdfWhere = dispatchOrderEmittedAutoPdfWhere(
    dispatchOrder.DOGId,
    dispatchOrder.DOGNro,
    organizationId,
  );
  const previousAutoPdfKeys = (
    await prisma.document.findMany({
      select: { DOCFileKey: true },
      where: autoPdfWhere,
    })
  ).map((d) => d.DOCFileKey);

  const uploadMeta = await putDispatchOrderEmittedAutoPdfBufferToS3(
    pdfBuffer,
    dispatchOrder.DOGId,
    dispatchOrder.DOGNro,
    organizationId,
    usuario,
  );

  try {
    await prisma.$transaction(async (tx) => {
      await tx.document.deleteMany({ where: autoPdfWhere });
      await tx.document.create({
        data: {
          DOCDocumentId: dispatchOrder.DOGId,
          DOCDocumentType: DocumentType.DISPATCH_ORDER,
          DOCFileKey: uploadMeta.s3Key,
          DOCFileName: uploadMeta.systemFileName,
          DOCFileSize: uploadMeta.DOCFileSize,
          DOCMimeType: uploadMeta.DOCMimeType,
          DOCOrganizationId: organizationId,
          DOCOriginalFileName: uploadMeta.DOCOriginalFileName,
          DOCUploadedBy: usuario,
        },
      });
    });
  } catch (err) {
    await deleteS3ObjectsBestEffort([uploadMeta.s3Key]);
    throw err;
  }
  await deleteS3ObjectsBestEffort(previousAutoPdfKeys);

  const [warehouseManagerEmails, branding] = await Promise.all([
    getOrganizationMemberEmails(organizationId, "warehouse_manager"),
    getOrgBranding(organizationId),
  ]);
  const clientName =
    dispatchOrder.cltemae.CRazonSocial?.trim() ||
    dispatchOrder.cltemae.CNombreCliente;
  const warehouseEmails = normalizeDispatchRecipientEmails(
    warehouseManagerEmails,
  );
  const clientEmails = normalizeDispatchRecipientEmails(
    emails?.length
      ? emails
      : [dispatchOrder.DOGCorreo1, dispatchOrder.DOGCorreo2],
  );

  // Same document to both; the warehouse also gets the pick list in the body. Send to
  // both before failing, so a problem on one side doesn't leave the other uninformed.
  const [warehouseResult, clientResult] = await Promise.all([
    warehouseEmails.length > 0
      ? sendDispatchOrderEmailBatch(
          warehouseEmails,
          dispatchOrder.DOGNro,
          pdfBuffer,
          { ...pickList, clientName },
          branding,
          // Internal copies ride on the client copy: one copy per order.
          { revised: true, skipInternalCopy: true },
        )
      : null,
    clientEmails.length > 0
      ? sendDispatchOrderIssuedClientEmailBatch(
          clientEmails,
          dispatchOrder.DOGNro,
          clientName,
          pdfBuffer,
          branding,
          { revised: true },
        )
      : null,
  ]);

  const transientFailures = [
    ...(warehouseResult?.transientFailures ?? []),
    ...(clientResult?.transientFailures ?? []),
  ];
  if (transientFailures.length > 0) {
    throw new InternalError(
      `Email delivery had transient failures: ${transientFailures
        .map((f) => `${f.email} (${f.error})`)
        .join(", ")}`,
    );
  }

  // Only once the emails went out: the content just sent becomes the last emitted one.
  // If someone edited the items while the document was being generated and sent, the
  // flag stays on, so the newest content still has to be re-emitted.
  await prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, sequence);
    const latestItems = await tx.dispatchOrderU.findMany({
      where: { DOUDispatchOrderGId: dispatchOrder.DOGId },
    });
    await tx.dispatchOrderG.update({
      data: {
        DOGEmittedItemsSignature: sentSignature,
        DOGEmittedPdfNeedsWarehouseRefresh:
          computeItemsSignature(latestItems) !== sentSignature,
      },
      where: { DOGId: dispatchOrder.DOGId },
    });
  });

  return getDispatchOrderBySecuencia(sequence, organizationId);
};

/**
 * Uploads the signed document of an order dispatched without it. The state does
 * not change.
 */
export const uploadSignedDocument = async (
  sequence: number,
  files: Express.Multer.File[],
  organizationId: string,
  usuario: string,
) => {
  const dispatchOrder = await prisma.dispatchOrderG.findUnique({
    select: { DOGEstado: true, DOGId: true },
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: organizationId,
        DOGOrgSecuencia: sequence,
      },
    },
  });
  if (!dispatchOrder) {
    throw new EntityNotFoundError("Dispatch order not found");
  }
  if (
    dispatchOrder.DOGEstado !== EstadoDispatchOrder.DISPATCHED &&
    dispatchOrder.DOGEstado !== EstadoDispatchOrder.INVOICED
  ) {
    throw new EntityValidationError(
      `Cannot upload the signed document for an order in ${dispatchOrder.DOGEstado} state. Order must be DISPATCHED or INVOICED.`,
    );
  }
  if (files.length === 0) {
    throw new EntityValidationError("At least one document is required");
  }
  return uploadDocument(
    files,
    DocumentType.DISPATCH_ORDER,
    dispatchOrder.DOGId,
    organizationId,
    usuario,
  );
};

/**
 * Sends the current client copy of the dispatch order to the chosen recipients,
 * synchronously (no internal copies). Fails listing every address that did not
 * get it.
 */
export const resendDispatchOrder = async (
  sequence: number,
  organizationId: string,
  emails: string[],
) => {
  const dispatchOrder = await prisma.dispatchOrderG.findUnique({
    include: {
      cltemae: { select: { CNombreCliente: true, CRazonSocial: true } },
    },
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: organizationId,
        DOGOrgSecuencia: sequence,
      },
    },
  });
  if (!dispatchOrder) {
    throw new EntityNotFoundError("Dispatch order not found");
  }
  if (
    dispatchOrder.DOGEstado === EstadoDispatchOrder.DRAFT ||
    dispatchOrder.DOGEstado === EstadoDispatchOrder.ANULATED
  ) {
    throw new EntityValidationError(
      "Only emitted dispatch orders can be sent by email.",
    );
  }

  const pdfBuffer = await generateDispatchOrderPDF(
    sequence,
    organizationId,
    "client",
  );
  const clientName =
    dispatchOrder.cltemae.CRazonSocial?.trim() ||
    dispatchOrder.cltemae.CNombreCliente;
  const result = await sendDispatchOrderIssuedClientEmailBatch(
    emails,
    dispatchOrder.DOGNro,
    clientName,
    pdfBuffer,
    await getOrgBranding(organizationId),
    { skipInternalCopy: true },
  );
  assertEmailDelivered(result, emails);
  return {
    message: `Dispatch order sent to ${emails.join(", ")}.`,
  };
};

// ===== NUEVAS FUNCIONES PARA PERSISTENCIA EN TIEMPO REAL =====

/**
 * Creates a DRAFT dispatch order header inside an open transaction. Shared by
 * the form flow (header only) and the voice flow (header + items in one tx).
 */
const createDispatchOrderHeaderInTx = async (
  tx: Prisma.TransactionClient,
  data: CrearDispatchOrderHeaderDto,
  organizationId: string,
  usuario: string,
) => {
  // 1. Validar que el cliente existe
  const cliente = await tx.cltemae.findUnique({
    where: { CId: data.DOGClienteId },
  });
  if (cliente?.COrganizationId !== organizationId) {
    throw new EntityNotFoundError(
      "Customer not found or does not belong to organization",
    );
  }

  // 2. Validar vendedor si se proporciona
  if (data.DOGVendedorId) {
    const vendedor = await tx.vendedor.findUnique({
      where: { VId: data.DOGVendedorId },
    });
    if (vendedor?.VOrganizationId !== organizationId) {
      throw new EntityNotFoundError(
        "Vendor not found or does not belong to organization",
      );
    }
  }

  // 3. Pick-up address: the one given, or the first warehouse's address. A missing
  // warehouse must not block creating the order, so this is not getDefaultWarehouse.
  let pickup = data.DOGPickup?.trim() ? data.DOGPickup.trim() : null;
  if (!pickup) {
    const firstWarehouse = await tx.almacen.findFirst({
      orderBy: { ALOrgSecuencia: "asc" },
      select: { ALDireccion: true },
      where: { ALOrganizationId: organizationId },
    });
    pickup = firstWarehouse?.ALDireccion.trim().slice(0, 200) ?? null;
  }

  // 4. Calcular siguiente secuencia
  const ultimoSecuencial = await tx.dispatchOrderG.findFirst({
    where: { DOGOrganizationId: organizationId },
    orderBy: { DOGOrgSecuencia: "desc" },
  });
  const siguienteSecuencial = (ultimoSecuencial?.DOGOrgSecuencia ?? 0) + 1;

  // 5. Crear dispatch order header
  return tx.dispatchOrderG.create({
    data: {
      DOGOrganizationId: organizationId,
      DOGNro: siguienteSecuencial,
      DOGOrgSecuencia: siguienteSecuencial,
      DOGClienteId: data.DOGClienteId,
      DOGVendedorId: data.DOGVendedorId,
      DOGPurchaseOrder: data.DOGPurchaseOrder,
      DOGTipo: data.DOGTipo,
      DOGZona: data.DOGZona,
      DOGValorTotalNeto: 0,
      DOGValorTotalBruto: 0,
      DOGTotalDescuento: 0,
      DOGTotalIVA: 0,
      DOGAprobado: "",
      DOGDespachado: "",
      DOGFechaCreado: data.DOGFechaCreado,
      DOGTelefono1: data.DOGTelefono1,
      DOGTelefono2: data.DOGTelefono2 ?? null,
      DOGCorreo1: data.DOGCorreo1,
      DOGCorreo2: data.DOGCorreo2 ?? null,
      DOGDireccionEntrega: data.DOGDireccionEntrega,
      DOGPickup: pickup || null,
      DOGCiudadId: data.DOGCiudadId,
      DOGCondicion1: data.DOGCondicion1 ?? null,
      DOGCondicion2: data.DOGCondicion2 ?? null,
      DOGCondicion3: data.DOGCondicion3 ?? null,
      DOGEstado: EstadoDispatchOrder.DRAFT,
      usuario,
    },
    include: {
      cltemae: true,
      vendedor: true,
      dispatchOrderU: true,
      ciudad: {
        include: {
          estado: {
            include: {
              pais: true,
            },
          },
        },
      },
    },
  });
};

/**
 * Crea solo el encabezado (header) de una dispatch order en estado DRAFT
 */
export const createDispatchOrderHeader = async (
  data: CrearDispatchOrderHeaderDto,
  organizationId: string,
  usuario: string,
) => {
  const dispatchOrder = await prisma.$transaction((tx) =>
    createDispatchOrderHeaderInTx(tx, data, organizationId, usuario),
  );
  return mapDispatchOrderGToApi(dispatchOrder);
};

export interface AddDispatchOrderItemInput {
  DOUCantidad: number;
  DOUDescuento: number;
  DOUInvcaruniId: number;
  DOULote?: string; // lot / PO ref — manual mode & Kardex KLLote
  DOUNroDocumento?: string;
  DOUReservar?: boolean; // Checkbox para reservar
  DOUTieneImpuesto: boolean;
  DOUVrUnitario: number;
}

/**
 * Adds an item inside an open transaction (see addDispatchOrderItem). Also
 * returns the rows it created, so callers can report which lots were used.
 */
const addDispatchOrderItemInTx = async (
  tx: Prisma.TransactionClient,
  dispatchOrderId: number,
  item: AddDispatchOrderItemInput,
  modoSalida: "AUTOMATICO" | "MANUAL",
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  // 1. Validar que la dispatch order existe y está en DRAFT
  const dispatchOrder = await tx.dispatchOrderG.findUnique({
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: organizationId,
        DOGOrgSecuencia: dispatchOrderId,
      },
    },
    include: {
      dispatchOrderU: true,
    },
  });

  if (!dispatchOrder) {
    throw new EntityNotFoundError("Dispatch order not found");
  }

  await assertItemsEditable(tx, dispatchOrder, "add");

  // 2. Validar que el producto existe
  const producto = await tx.invcaruni.findFirst({
    where: {
      CKId: item.DOUInvcaruniId,
      CKOrganizationId: organizationId,
    },
  });

  if (!producto) {
    throw new EntityNotFoundError("Product not found");
  }

  // 3. Obtener almacén (necesario para validar lotes)
  const almacen = await obtenerAlmacenParaFactura(organizationId, tx);

  // Obtener tipo de movimiento de dispatch order
  const tipoMovimiento = await obtenerTipoMovimientoDispatchOrder(
    organizationId,
    tx,
  );

  // 4. Obtener costo promedio del producto para almacenar en el item
  const { costoPromedio } = await obtenerCostoPromedioProducto(
    organizationId,
    item.DOUInvcaruniId,
    almacen.ALId,
    period,
    tx,
  );

  // 5. Procesar según modo
  const itemsACrear: {
    DOUCantidad: number;
    DOUCostoPromedio: number;
    DOUDescuento: number;
    DOUDetalle: string;
    DOUDispatchOrderGId: number;
    DOUInvcaruniId: number;
    DOULote: string;
    DOUModoSalida: "AUTOMATICO" | "MANUAL";
    DOUNro: number;
    DOUNroDocumento: string;
    DOUOrganizationId: string;
    DOUReservado: boolean;
    DOUTieneImpuesto: boolean;
    DOUTipoMovimientoId: number;
    DOUVrBruto: number;
    DOUVrNeto: number;
    DOUVrUnitario: number;
    usuario: string;
  }[] = [];

  if (modoSalida === "AUTOMATICO") {
    // Modo automático: usar FIFO para determinar lotes
    const distribucionLotes = await obtenerLotesParaSalida(
      tx,
      organizationId,
      item.DOUInvcaruniId,
      almacen.ALId,
      period,
      item.DOUCantidad,
      // Units this order already takes from each lot (its other lines of the same
      // product): a lot it already uses can still supply its free rest.
      dispatchOrder.dispatchOrderU
        .filter((line) => line.DOUInvcaruniId === item.DOUInvcaruniId)
        .map((line) => ({
          cantidad: Number(line.DOUCantidad),
          lote: line.DOULote,
          nroDocumento: line.DOUNroDocumento,
        })),
      dispatchOrder.DOGId, // this order's reservations are counted as its lines
    );

    // Calcular valores financieros
    const productoTieneIva = Number(producto.CKIva) > 0;
    const precioUnitario = item.DOUVrUnitario;
    const descuento = item.DOUDescuento;

    // Crear un DispatchOrderU por cada lote usado
    for (const { lote, nroDocumento, cantidad } of distribucionLotes) {
      // Calcular net price (before discount and tax)
      const precioBruto = cantidad * precioUnitario;

      // Calculate subtotal with discount applied
      let subtotalNeto = precioBruto;
      if (descuento > 0) {
        const valorDescuento = precioUnitario * (descuento / 100);
        const precioConDescuento = precioUnitario - valorDescuento;
        subtotalNeto = cantidad * precioConDescuento;
      }

      // Calculate IVA if applicable
      let valorIva = 0;
      if (productoTieneIva && item.DOUTieneImpuesto) {
        valorIva = subtotalNeto * (Number(producto.CKIva) / 100);
      }

      // Calculate total price (with tax)
      const precioNeto = subtotalNeto + valorIva;

      itemsACrear.push({
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUInvcaruniId: item.DOUInvcaruniId,
        DOUDispatchOrderGId: dispatchOrder.DOGId,
        DOUTipoMovimientoId: tipoMovimiento.TId,
        DOUCantidad: cantidad,
        DOUVrBruto: precioBruto,
        DOUVrNeto: precioNeto,
        DOUVrUnitario: precioUnitario,
        DOUDescuento: descuento,
        DOUTieneImpuesto: item.DOUTieneImpuesto,
        DOUDetalle: "",
        DOUReservado: false,
        DOULote: lote,
        DOUNroDocumento: nroDocumento || "",
        DOUModoSalida: modoSalida,
        DOUCostoPromedio: costoPromedio,
        usuario,
      });
    }
  } else {
    // Modo manual: validar lote específico
    if (!item.DOULote || !item.DOUNroDocumento) {
      throw new EntityValidationError(
        "Lot and document number are required for manual mode",
      );
    }

    // Intentional behavior: allow repeated product+lot+document lines so users can
    // split commercial conditions (price/quantity/discount) across independent rows.
    // Stock validation below remains the source of truth for availability safety.

    // Validar que el lote tiene suficiente stock en el periodo activo
    const kardexLote = await findLotInPeriod(tx, {
      almacenId: almacen.ALId,
      invcaruniId: item.DOUInvcaruniId,
      lote: item.DOULote,
      nroDocumento: item.DOUNroDocumento,
      organizationId,
      period,
      productLabel: producto.CKDescripcion,
    });

    // Available = on hand minus OTHER orders' reservations. This order's own lines
    // (reserved or not) are counted in the requested total below, never twice.
    const reservedQty = await getReservedQuantityByLote(
      kardexLote.KLId,
      organizationId,
      tx,
      dispatchOrder.DOGId,
    );
    const onHand = Number(kardexLote.KLExistenciaFin);
    const existenciaDisponible = onHand - reservedQty;
    const requestedTotal = calculateRequestedTotalForLot({
      existingItems: dispatchOrder.dispatchOrderU.map((row) => ({
        DOUId: row.DOUId,
        DOUInvcaruniId: row.DOUInvcaruniId,
        DOULote: row.DOULote,
        DOUNroDocumento: row.DOUNroDocumento,
        DOUCantidad: Number(row.DOUCantidad),
      })),
      invcaruniId: item.DOUInvcaruniId,
      lote: item.DOULote,
      nroDocumento: item.DOUNroDocumento,
      requestedQuantity: item.DOUCantidad,
    });
    if (requestedTotal > existenciaDisponible) {
      throw new InsufficientStockError(
        `Not enough stock in lot ${item.DOULote} (Doc: ${item.DOUNroDocumento}). Available: ${existenciaDisponible}, requested in this order: ${requestedTotal}.`,
      );
    }

    // Calcular valores financieros
    const productoTieneIva = Number(producto.CKIva) > 0;
    const precioUnitario = item.DOUVrUnitario;
    const descuento = item.DOUDescuento;

    // Calcular net price (before discount and tax)
    const precioBruto = item.DOUCantidad * precioUnitario;

    // Calculate subtotal with discount applied
    let subtotalNeto = precioBruto;
    if (descuento > 0) {
      const valorDescuento = precioUnitario * (descuento / 100);
      const precioConDescuento = precioUnitario - valorDescuento;
      subtotalNeto = item.DOUCantidad * precioConDescuento;
    }

    // Calculate IVA if applicable
    let valorIva = 0;
    if (productoTieneIva && item.DOUTieneImpuesto) {
      valorIva = subtotalNeto * (Number(producto.CKIva) / 100);
    }

    // Calculate total price (with tax)
    const precioNeto = subtotalNeto + valorIva;

    itemsACrear.push({
      DOUNro: dispatchOrder.DOGNro,
      DOUOrganizationId: organizationId,
      DOUInvcaruniId: item.DOUInvcaruniId,
      DOUDispatchOrderGId: dispatchOrder.DOGId,
      DOUTipoMovimientoId: tipoMovimiento.TId,
      DOUCantidad: item.DOUCantidad,
      DOUVrBruto: precioBruto,
      DOUVrNeto: precioNeto,
      DOUVrUnitario: precioUnitario,
      DOUDescuento: descuento,
      DOUTieneImpuesto: item.DOUTieneImpuesto,
      DOUDetalle: "",
      DOUReservado: false,
      DOULote: item.DOULote,
      DOUNroDocumento: item.DOUNroDocumento,
      DOUModoSalida: modoSalida,
      DOUCostoPromedio: costoPromedio,
      usuario,
    });
  }

  // 5. Crear los items usando createMany para insertar en bloque
  await tx.dispatchOrderU.createMany({
    data: itemsACrear,
  });

  // 6. Crear reservas si DOUReservar === true
  // if (item.DOUReservar === true) {
  //   // Obtener items recién creados
  //   const itemsCreados = await tx.dispatchOrderU.findMany({
  //     where: {
  //       DOUNro: dispatchOrder.DOGNro,
  //       DOUOrganizationId: organizationId,
  //       DOUInvcaruniId: item.DOUInvcaruniId,
  //     },
  //     orderBy: { DOUId: "asc" }, // El primero es el original
  //   });

  //   if (modoSalida === "MANUAL") {
  //     // Solo hay un item, crear reserva
  //     const itemCreado = itemsCreados[0];
  //     if (itemCreado.DOULote) {
  //       await createReservationForItem(
  //         itemCreado.DOUId,
  //         itemCreado.DOUInvcaruniId,
  //         itemCreado.DOULote,
  //         itemCreado.DOUCantidad,
  //         almacen.ALId,
  //         organizationId,
  //         usuario,
  //         tx
  //       );
  //     }
  //   } else {
  //     // Modo AUTOMATICO: solo el primer item (original) tiene reserva
  //     const itemOriginal = itemsCreados[0];
  //     if (itemOriginal.DOULote) {
  //       await createReservationForItem(
  //         itemOriginal.DOUId,
  //         itemOriginal.DOUInvcaruniId,
  //         itemOriginal.DOULote,
  //         itemOriginal.DOUCantidad,
  //         almacen.ALId,
  //         organizationId,
  //         usuario,
  //         tx
  //       );
  //     }
  //   }
  // }

  // 7. Recalcular totales del header y snapshots de peso (solo DRAFT)
  const todosLosItems = await recalculateDispatchOrderTotals(tx, {
    dispatchOrderGId: dispatchOrder.DOGId,
    dispatchOrderNro: dispatchOrder.DOGNro,
    organizationId,
    updateWeightSnapshots: true,
  });

  // Normalize Prisma Decimal fields to numbers before returning to the
  // controller, matching every other dispatch-order mutation/read path.
  // Without this the raw Decimals serialize as strings and the client's
  // strict z.number() schema rejects the (already-committed) response.
  return {
    created: itemsACrear,
    items: mapDispatchOrderUListToApi(todosLosItems),
  };
};

/**
 * Agrega un item a una dispatch order existente
 * Auto mode: usa FIFO para determinar lotes y puede crear múltiples DispatchOrderU
 * Manual mode: valida lote específico y crea un solo DispatchOrderU
 */
export const addDispatchOrderItem = async (
  dispatchOrderId: number,
  item: AddDispatchOrderItemInput,
  modoSalida: "AUTOMATICO" | "MANUAL",
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  return prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, dispatchOrderId);
    const { created, items } = await addDispatchOrderItemInTx(
      tx,
      dispatchOrderId,
      item,
      modoSalida,
      organizationId,
      usuario,
      period,
    );
    // EMITTED: reserve the new lines and flag the order for re-emit.
    const refreshed = await refreshEmittedOrderAfterItemChange(
      tx,
      dispatchOrderId,
      organizationId,
      usuario,
      period,
    );
    const nro = created[0]?.DOUNro;
    return refreshed && nro !== undefined
      ? readOrderItemsForApi(tx, nro, organizationId)
      : items;
  });
};

// ===== CREACIÓN CON ITEMS (voz) =====

/**
 * For a lot the user named without a document number: picks the oldest
 * reception (KLNroDocumento) of that lot that can cover the quantity, using
 * the same stock rule as manual mode (on hand − reserved − already requested
 * on this order).
 */
export const pickLotDocumentForQuantity = async (
  tx: Prisma.TransactionClient,
  params: {
    almacenId: number;
    cantidad: number;
    dispatchOrderGId: number;
    lote: string;
    organizationId: string;
    period: Period;
    productId: number;
  },
): Promise<string> => {
  const {
    almacenId,
    cantidad,
    dispatchOrderGId,
    lote,
    organizationId,
    period,
    productId,
  } = params;
  const periodLabel = buildPeriodLabel(period.mes, period.ano);

  // Only the active period's records count, as in manual mode.
  const kardex = await obtenerKardexDelPeriodo(tx, {
    almacenId,
    invcaruniId: productId,
    organizationId,
    period,
  });
  if (!kardex) {
    throw new InsufficientStockError(
      `No stock for this product in ${periodLabel}.`,
    );
  }

  const lotRows = await tx.kardexLote.findMany({
    orderBy: [{ KLFechaUltimaEntrada: "asc" }, { KLId: "asc" }],
    where: {
      KLAno: period.ano,
      KLKardexId: kardex.KId,
      KLLote: lote,
      KLMes: period.mes,
      KLOrganizationId: organizationId,
    },
  });
  if (lotRows.length === 0) {
    throw new EntityNotFoundError(
      `Lot ${lote} has no stock record for this product in ${periodLabel}`,
    );
  }

  const existingLines = await tx.dispatchOrderU.findMany({
    select: {
      DOUCantidad: true,
      DOUId: true,
      DOUInvcaruniId: true,
      DOULote: true,
      DOUNroDocumento: true,
    },
    where: { DOUDispatchOrderGId: dispatchOrderGId },
  });
  const existingItems = existingLines.map((row) => ({
    ...row,
    DOUCantidad: Number(row.DOUCantidad),
  }));

  let bestAvailable = 0;
  for (const row of lotRows) {
    const reserved = await getReservedQuantityByLote(
      row.KLId,
      organizationId,
      tx,
    );
    const available = Number(row.KLExistenciaFin) - reserved;
    const requested = calculateRequestedTotalForLot({
      existingItems,
      invcaruniId: productId,
      lote,
      nroDocumento: row.KLNroDocumento,
      requestedQuantity: cantidad,
    });
    if (requested <= available) return row.KLNroDocumento;
    bestAvailable = Math.max(bestAvailable, available - (requested - cantidad));
  }

  throw new InsufficientStockError(
    `Not enough stock in lot ${lote}. Available: ${Math.max(0, bestAvailable)}, requested: ${cantidad}.`,
  );
};

export interface VoiceDispatchItemRequest {
  /** Spoken position, used to key failures for the UI. */
  index: number;
  item: AddDispatchOrderItemInput;
  /** How the item is named in failure reasons (its spoken text). */
  label: string;
  /** Lot the user named; null means automatic FIFO allocation. */
  lote: null | string;
  /** Document number the user named, if any (manual mode only). */
  nroDocumento: null | string;
}

export type VoiceDispatchItemOutcome =
  | {
      index: number;
      lots: { cantidad: number; lote: string; nroDocumento: string }[];
      mode: "AUTOMATICO" | "MANUAL";
      ok: true;
    }
  | { index: number; ok: false; reason: string };

/**
 * Creates a DRAFT dispatch order and adds every item it can, in ONE
 * transaction. Each item runs inside a savepoint: a business failure (stock,
 * unknown lot...) rolls back only that item and is reported; the others are
 * kept. If no item can be added the whole order is rolled back.
 *
 * Items without a lot use AUTOMATICO (FIFO, may split across lots); items with
 * a lot use MANUAL on that lot, picking the oldest document that can cover the
 * quantity when none was given.
 */
export const createDispatchOrderWithItems = async (
  header: CrearDispatchOrderHeaderDto,
  requests: VoiceDispatchItemRequest[],
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  if (requests.length === 0) {
    throw new EntityValidationError("At least one item is required");
  }

  return withUniqueRetry(() =>
    prisma.$transaction(async (tx) => {
      const order = await createDispatchOrderHeaderInTx(
        tx,
        header,
        organizationId,
        usuario,
      );
      const almacen = await obtenerAlmacenParaFactura(organizationId, tx);

      const outcomes: VoiceDispatchItemOutcome[] = [];
      for (const request of requests) {
        await tx.$executeRaw`SAVEPOINT voice_item`;
        try {
          const modo = request.lote ? "MANUAL" : "AUTOMATICO";
          const nroDocumento =
            request.lote && !request.nroDocumento
              ? await pickLotDocumentForQuantity(tx, {
                  almacenId: almacen.ALId,
                  cantidad: request.item.DOUCantidad,
                  dispatchOrderGId: order.DOGId,
                  lote: request.lote,
                  organizationId,
                  period,
                  productId: request.item.DOUInvcaruniId,
                })
              : request.nroDocumento;

          const { created } = await addDispatchOrderItemInTx(
            tx,
            order.DOGOrgSecuencia,
            {
              ...request.item,
              DOULote: request.lote ?? undefined,
              DOUNroDocumento: nroDocumento ?? undefined,
            },
            modo,
            organizationId,
            usuario,
            period,
          );
          await tx.$executeRaw`RELEASE SAVEPOINT voice_item`;
          outcomes.push({
            index: request.index,
            lots: created.map((row) => ({
              cantidad: row.DOUCantidad,
              lote: row.DOULote,
              nroDocumento: row.DOUNroDocumento,
            })),
            mode: modo,
            ok: true,
          });
        } catch (err) {
          await tx.$executeRaw`ROLLBACK TO SAVEPOINT voice_item`;
          if (!(err instanceof CustomError)) throw err;
          outcomes.push({
            index: request.index,
            ok: false,
            reason: `${request.label}: ${err.message}`,
          });
        }
      }

      if (!outcomes.some((o) => o.ok)) {
        throw new FieldValidationError({
          fields: Object.fromEntries(
            outcomes.map((o) => [
              `items.${String(o.index)}`,
              [o.ok ? "" : o.reason],
            ]),
          ),
          message:
            "No dispatch order was created. None of the items could be added.",
          statusCode: 400,
        });
      }

      return {
        DOGNro: order.DOGNro,
        DOGOrgSecuencia: order.DOGOrgSecuencia,
        outcomes,
      };
    }),
  );
};

/**
 * Actualiza un item existente
 * Puede actualizar: cantidad, precio, descuento, impuesto, lote (manual), detalle
 * Si es modo automático y cambia la cantidad, puede dividirse en múltiples items
 */
type UpdateDispatchOrderItemData = Parameters<
  typeof updateDispatchOrderItemInTx
>[3];

/**
 * Updates one item (DRAFT or EMITTED order) under the order's row lock. On an EMITTED
 * order the reservations follow the new quantities and the order is flagged for
 * re-emit when its content really changed.
 */
export const updateDispatchOrderItem = async (
  dispatchOrderId: number,
  itemId: number,
  updateData: UpdateDispatchOrderItemData,
  organizationId: string,
  usuario: string,
  period: Period,
) =>
  prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, dispatchOrderId);
    const result = await updateDispatchOrderItemInTx(
      tx,
      dispatchOrderId,
      itemId,
      updateData,
      organizationId,
      usuario,
      period,
    );
    if (result.unchanged) {
      return { items: result.items, warnings: result.warnings };
    }
    const refreshed = await refreshEmittedOrderAfterItemChange(
      tx,
      dispatchOrderId,
      organizationId,
      usuario,
      period,
    );
    return {
      items: refreshed
        ? await readOrderItemsForApi(
            tx,
            result.dispatchOrderNro,
            organizationId,
          )
        : result.items,
      warnings: result.warnings,
    };
  });

const updateDispatchOrderItemInTx = async (
  tx: Prisma.TransactionClient,
  dispatchOrderId: number,
  itemId: number,
  updateData: {
    DOUCantidad?: number;
    DOUDescuento?: number;
    DOUDetalle?: string;
    DOUDispatchAsInvcaruniId?: null | number;
    DOUReservar?: boolean;
    DOUTieneImpuesto?: boolean;
    DOUVrUnitario?: number;
  },
  organizationId: string,
  usuario: string,
  period: Period,
): Promise<{
  dispatchOrderNro: number;
  items: ReturnType<typeof mapDispatchOrderUListToApi>;
  unchanged?: boolean;
  warnings?: { field: string; message: string; type: string }[];
}> => {
  {
    // 1. Validar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    await assertItemsEditable(tx, dispatchOrder, "update");
    const isEmitted = dispatchOrder.DOGEstado === EstadoDispatchOrder.EMITTED;

    // 2. Obtener item actual
    const itemActual = await tx.dispatchOrderU.findUnique({
      where: {
        DOUId: itemId,
      },
      include: {
        invcaruni: true,
      },
    });

    if (!itemActual) {
      throw new EntityNotFoundError("Item not found");
    }

    if (
      itemActual.DOUNro !== dispatchOrder.DOGNro ||
      itemActual.DOUOrganizationId !== organizationId
    ) {
      throw new EntityValidationError(
        "Item does not belong to this dispatch order",
      );
    }

    // 2.1. No-op guard: if every field sent equals the stored value, write nothing.
    // Numbers compare by value ("5" equals 5). On EMITTED the reserve flag is ignored:
    // every line of an emitted order is reserved.
    const unchanged =
      (
        [
          ["DOUCantidad", itemActual.DOUCantidad],
          ["DOUVrUnitario", itemActual.DOUVrUnitario],
          ["DOUDescuento", itemActual.DOUDescuento],
        ] as const
      ).every(
        ([key, stored]) =>
          updateData[key] === undefined ||
          Number(updateData[key]) === Number(stored),
      ) &&
      (updateData.DOUTieneImpuesto === undefined ||
        updateData.DOUTieneImpuesto === itemActual.DOUTieneImpuesto) &&
      (updateData.DOUDetalle === undefined ||
        updateData.DOUDetalle === itemActual.DOUDetalle) &&
      (updateData.DOUDispatchAsInvcaruniId === undefined ||
        updateData.DOUDispatchAsInvcaruniId ===
          itemActual.DOUDispatchAsInvcaruniId) &&
      (isEmitted ||
        updateData.DOUReservar === undefined ||
        updateData.DOUReservar === itemActual.DOUReservado);
    if (unchanged) {
      return {
        dispatchOrderNro: dispatchOrder.DOGNro,
        items: await readOrderItemsForApi(
          tx,
          dispatchOrder.DOGNro,
          organizationId,
        ),
        unchanged: true,
      };
    }

    const modoSalida = itemActual.DOUModoSalida;

    // 2.5. Verificar reservas activas del item
    const reservasActivas = await tx.inventoryReservation.findMany({
      where: {
        IRDispatchOrderUId: itemId,
        IREstado: EstadoReserva.ACTIVE,
      },
    });
    const tieneReserva = reservasActivas.length > 0;

    // Si el usuario envía explícitamente DOUReservar, usar ese valor
    // Si no envía nada (undefined), mantener el estado actual del item
    // Every line of an EMITTED order stays reserved until dispatch.
    const quiereReservar = isEmitted
      ? true
      : (updateData.DOUReservar ?? itemActual.DOUReservado);

    // 3. Determinar valores finales (usar nuevos valores o mantener actuales)
    const nuevaCantidad =
      updateData.DOUCantidad ?? Number(itemActual.DOUCantidad);
    const nuevoPrecioUnitario =
      updateData.DOUVrUnitario ?? Number(itemActual.DOUVrUnitario);
    const nuevoDescuento =
      updateData.DOUDescuento ?? Number(itemActual.DOUDescuento);
    const nuevoTieneImpuesto =
      updateData.DOUTieneImpuesto ?? itemActual.DOUTieneImpuesto;
    const nuevoDetalle = updateData.DOUDetalle ?? itemActual.DOUDetalle;
    // null is a real value here (it removes the substitution), so `??` can't be used.
    const nuevoDispatchAsInvcaruniId =
      updateData.DOUDispatchAsInvcaruniId !== undefined
        ? updateData.DOUDispatchAsInvcaruniId
        : itemActual.DOUDispatchAsInvcaruniId;

    // "Dispatch as" must be another product of this organization.
    if (
      updateData.DOUDispatchAsInvcaruniId !== undefined &&
      updateData.DOUDispatchAsInvcaruniId !== null
    ) {
      if (updateData.DOUDispatchAsInvcaruniId === itemActual.DOUInvcaruniId) {
        throw new FieldValidationError({
          fields: {
            DOUDispatchAsInvcaruniId: [
              "Choose a different product than the one being shipped",
            ],
          },
          message:
            "Dispatch-as product must be different from the product being shipped",
          statusCode: 400,
        });
      }
      const dispatchAsProducto = await tx.invcaruni.findFirst({
        select: { CKId: true },
        where: {
          CKId: updateData.DOUDispatchAsInvcaruniId,
          CKOrganizationId: organizationId,
        },
      });
      if (!dispatchAsProducto) {
        throw new FieldValidationError({
          fields: { DOUDispatchAsInvcaruniId: ["Product not found"] },
          message: "Dispatch-as product not found",
          statusCode: 400,
        });
      }
    }

    // 4. Validar descuento contra tope permitido del producto
    if (updateData.DOUDescuento !== undefined) {
      const producto = itemActual.invcaruni;
      if (Number(producto.CKPorcenMargenTopeDesc) > 0) {
        if (nuevoDescuento > Number(producto.CKPorcenMargenTopeDesc)) {
          throw new EntityValidationError(
            `Discount ${nuevoDescuento}% exceeds maximum allowed ${producto.CKPorcenMargenTopeDesc}% for ${producto.CKDescripcion}`,
          );
        }
      }
    }

    // 5. Obtener almacén
    const almacen = await obtenerAlmacenParaFactura(organizationId, tx);

    // 5.5. Check for price warning if unit price is being updated
    const warnings: { field: string; message: string; type: string }[] = [];
    if (updateData.DOUVrUnitario !== undefined) {
      const costoPromedioData = await obtenerCostoPromedioProducto(
        organizationId,
        itemActual.DOUInvcaruniId,
        almacen.ALId,
        period,
        tx,
      );
      const costoPromedio = costoPromedioData.costoPromedio;

      // Only show warning if average cost is greater than 0 and price is below cost
      if (costoPromedio > 0 && nuevoPrecioUnitario < costoPromedio) {
        warnings.push({
          field: "DOUVrUnitario",
          message: `Unit price is less than average cost (${costoPromedio.toFixed(2)})`,
          type: "price_below_cost",
        });
      }
    }

    // Obtener tipo de movimiento de dispatch order
    const tipoMovimiento = await obtenerTipoMovimientoDispatchOrder(
      organizationId,
      tx,
    );

    // 6. Manejar validación de lotes según modo
    if (modoSalida === "AUTOMATICO") {
      // Modo automático: si cambió la cantidad, recalcular FIFO
      if (updateData.DOUCantidad !== undefined) {
        // 1. Obtener distribución FIFO para la nueva cantidad total
        const distribucionLotes = await obtenerLotesParaSalida(
          tx,
          organizationId,
          itemActual.DOUInvcaruniId,
          almacen.ALId,
          period,
          nuevaCantidad,
          // Units this order's other lines of the same product already take.
          (
            await tx.dispatchOrderU.findMany({
              select: {
                DOUCantidad: true,
                DOULote: true,
                DOUNroDocumento: true,
              },
              where: {
                DOUDispatchOrderGId: dispatchOrder.DOGId,
                DOUId: { not: itemActual.DOUId },
                DOUInvcaruniId: itemActual.DOUInvcaruniId,
              },
            })
          ).map((line) => ({
            cantidad: Number(line.DOUCantidad),
            lote: line.DOULote,
            nroDocumento: line.DOUNroDocumento,
          })),
          dispatchOrder.DOGId, // this order's reservations are counted as its lines
        );

        // 2. Buscar el lote original del item en la distribución
        const loteOriginal = itemActual.DOULote;
        const nroDocumentoOriginal = itemActual.DOUNroDocumento;
        if (!loteOriginal || !nroDocumentoOriginal) {
          throw new EntityValidationError(
            "Item does not have a lot and document number assigned",
          );
        }

        const distribucionLoteOriginal = distribucionLotes.find(
          (d) =>
            d.lote === loteOriginal && d.nroDocumento === nroDocumentoOriginal,
        );

        // 3. Si el lote original no está en la distribución, lanzar error
        if (!distribucionLoteOriginal) {
          throw new EntityValidationError(
            `Lot ${loteOriginal} (Doc: ${nroDocumentoOriginal}) no longer has available stock. Please remove the item and add a new one.`,
          );
        }

        // 4. Separar la distribución: lote original vs lotes adicionales
        const lotesAdicionales = distribucionLotes.filter(
          (d) =>
            d.lote !== loteOriginal || d.nroDocumento !== nroDocumentoOriginal,
        );

        // 5. Calcular valores financieros para el item original
        const productoTieneIva = Number(itemActual.invcaruni.CKIva) > 0;
        const cantidadItemOriginal = distribucionLoteOriginal.cantidad;

        // VrBruto = valor antes de descuento (cantidad × precio unitario)
        const valorBrutoOriginal = cantidadItemOriginal * nuevoPrecioUnitario;
        // VrNeto = valor después de descuento + IVA
        let subtotalConDescuento = valorBrutoOriginal;
        if (nuevoDescuento > 0) {
          const valorDescuento = nuevoPrecioUnitario * (nuevoDescuento / 100);
          const precioConDescuento = nuevoPrecioUnitario - valorDescuento;
          subtotalConDescuento = cantidadItemOriginal * precioConDescuento;
        }
        let valorIvaOriginal = 0;
        if (productoTieneIva && nuevoTieneImpuesto) {
          valorIvaOriginal =
            subtotalConDescuento * (Number(itemActual.invcaruni.CKIva) / 100);
        }
        const valorNetoOriginal = subtotalConDescuento + valorIvaOriginal;

        // 6. ACTUALIZAR el item original (NO eliminarlo)
        await tx.dispatchOrderU.update({
          where: { DOUId: itemId },
          data: {
            DOUCantidad: cantidadItemOriginal,
            DOUVrUnitario: nuevoPrecioUnitario,
            DOUDescuento: nuevoDescuento,
            DOUTieneImpuesto: nuevoTieneImpuesto,
            DOUDetalle: nuevoDetalle,
            DOUDispatchAsInvcaruniId: nuevoDispatchAsInvcaruniId,
            DOUVrBruto: valorBrutoOriginal,
            DOUVrNeto: valorNetoOriginal,
            // Mantiene DOULote, DOUModoSalida, DOUReservado
          },
          include: { invcaruni: true },
        });

        // 7. CREAR items adicionales (si hay más lotes en la distribución)
        if (lotesAdicionales.length > 0) {
          const { costoPromedio: costoPromedioItem } =
            await obtenerCostoPromedioProducto(
              organizationId,
              itemActual.DOUInvcaruniId,
              almacen.ALId,
              period,
              tx,
            );

          const itemsAdicionalesData = lotesAdicionales.map(
            ({ lote, nroDocumento, cantidad }) => {
              // VrBruto = valor antes de descuento (cantidad × precio unitario)
              const valorBruto = cantidad * nuevoPrecioUnitario;
              // VrNeto = valor después de descuento + IVA
              let subtotalConDescuento = valorBruto;
              if (nuevoDescuento > 0) {
                const valorDescuento =
                  nuevoPrecioUnitario * (nuevoDescuento / 100);
                const precioConDescuento = nuevoPrecioUnitario - valorDescuento;
                subtotalConDescuento = cantidad * precioConDescuento;
              }
              let valorIva = 0;
              if (productoTieneIva && nuevoTieneImpuesto) {
                valorIva =
                  subtotalConDescuento *
                  (Number(itemActual.invcaruni.CKIva) / 100);
              }
              const valorNeto = subtotalConDescuento + valorIva;

              return {
                DOUNro: dispatchOrder.DOGNro,
                DOUOrganizationId: organizationId,
                DOUInvcaruniId: itemActual.DOUInvcaruniId,
                DOUDispatchOrderGId: itemActual.DOUDispatchOrderGId,
                DOUCantidad: cantidad,
                DOUVrBruto: valorBruto,
                DOUVrNeto: valorNeto,
                DOUVrUnitario: nuevoPrecioUnitario,
                DOUDescuento: nuevoDescuento,
                DOUTieneImpuesto: nuevoTieneImpuesto,
                DOUDetalle: nuevoDetalle,
                DOUDispatchAsInvcaruniId: nuevoDispatchAsInvcaruniId,
                DOUReservado: false,
                DOULote: lote,
                DOUNroDocumento: nroDocumento || "",
                DOUModoSalida: "MANUAL" as const,
                DOUTipoMovimientoId: tipoMovimiento.TId,
                DOUCostoPromedio: costoPromedioItem,
                usuario,
              };
            },
          );

          await tx.dispatchOrderU.createMany({
            data: itemsAdicionalesData,
          });
        }

        // 8. MANEJAR RESERVA del item original
        if (quiereReservar) {
          if (tieneReserva) {
            // Actualizar cantidad de la reserva existente
            const reserva = reservasActivas[0]!;
            await tx.inventoryReservation.update({
              where: { IRId: reserva.IRId },
              data: {
                IRCantidadReservada: cantidadItemOriginal,
                usuario: usuario,
              },
            });
          } else {
            // Crear nueva reserva
            await createReservationForItem(
              itemId,
              itemActual.DOUInvcaruniId,
              loteOriginal,
              nroDocumentoOriginal,
              cantidadItemOriginal,
              almacen.ALId,
              organizationId,
              usuario,
              tx,
              period,
            );
          }
        } else if (tieneReserva) {
          // Liberar reserva existente
          const fechaLiberacion = await getOrganizationTodayDateOnly(
            organizationId,
            tx,
          );
          for (const reserva of reservasActivas) {
            await tx.inventoryReservation.update({
              where: { IRId: reserva.IRId },
              data: {
                IREstado: EstadoReserva.RELEASED,
                IRFechaLiberacion: fechaLiberacion,
                IRMotivo: "Reservation deactivated by user",
              },
            });
          }
          await tx.dispatchOrderU.update({
            where: { DOUId: itemId },
            data: { DOUReservado: false },
          });
        }

        // 9. Obtener todos los items y recalcular totales + snapshots de peso
        const todosLosItems = await recalculateDispatchOrderTotals(tx, {
          dispatchOrderGId: dispatchOrder.DOGId,
          dispatchOrderNro: dispatchOrder.DOGNro,
          organizationId,
          updateWeightSnapshots: true,
        });

        // Return EVERY item of the order, not just the touched row and its new
        // FIFO siblings. The client replaces its cached item list with this
        // payload, so a partial list makes the untouched rows disappear.
        return {
          dispatchOrderNro: dispatchOrder.DOGNro,
          items: mapDispatchOrderUListToApi(todosLosItems),
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      } else {
        // No cambió cantidad, solo actualizar otros campos
        const productoTieneIva = Number(itemActual.invcaruni.CKIva) > 0;
        const cantidadActual = Number(itemActual.DOUCantidad);

        // Recalcular valores financieros
        // VrBruto = valor antes de descuento (cantidad × precio unitario)
        const valorBruto = cantidadActual * nuevoPrecioUnitario;

        // VrNeto = valor después de descuento + IVA
        let subtotalConDescuento = valorBruto;
        if (nuevoDescuento > 0) {
          const valorDescuento = nuevoPrecioUnitario * (nuevoDescuento / 100);
          const precioConDescuento = nuevoPrecioUnitario - valorDescuento;
          subtotalConDescuento = cantidadActual * precioConDescuento;
        }

        let valorIva = 0;
        if (productoTieneIva && nuevoTieneImpuesto) {
          valorIva =
            subtotalConDescuento * (Number(itemActual.invcaruni.CKIva) / 100);
        }

        const valorNeto = subtotalConDescuento + valorIva;

        // Actualizar item
        const itemActualizado = await tx.dispatchOrderU.update({
          where: {
            DOUId: itemId,
          },
          data: {
            DOUVrUnitario: nuevoPrecioUnitario,
            DOUDescuento: nuevoDescuento,
            DOUTieneImpuesto: nuevoTieneImpuesto,
            DOUDetalle: nuevoDetalle,
            DOUDispatchAsInvcaruniId: nuevoDispatchAsInvcaruniId,
            DOUVrBruto: valorBruto,
            DOUVrNeto: valorNeto,
          },
          include: {
            invcaruni: true,
          },
        });

        // Manejar reservas después de actualizar el item (modo AUTOMATICO sin cambio de cantidad)
        if (!quiereReservar && tieneReserva) {
          // Liberar todas las reservas activas
          const fechaLiberacion = await getOrganizationTodayDateOnly(
            organizationId,
            tx,
          );
          for (const reserva of reservasActivas) {
            await tx.inventoryReservation.update({
              where: { IRId: reserva.IRId },
              data: {
                IREstado: EstadoReserva.RELEASED,
                IRFechaLiberacion: fechaLiberacion,
                IRMotivo: "Reservation deactivated by user",
              },
            });
          }
          // Actualizar flag
          await tx.dispatchOrderU.update({
            where: { DOUId: itemId },
            data: { DOUReservado: false },
          });
        } else if (quiereReservar && !tieneReserva) {
          // Crear nueva reserva si no existe
          const loteFinal = itemActual.DOULote;
          if (loteFinal && itemActual.DOUNroDocumento) {
            await createReservationForItem(
              itemId,
              itemActual.DOUInvcaruniId,
              loteFinal,
              itemActual.DOUNroDocumento,
              cantidadActual,
              almacen.ALId,
              organizationId,
              usuario,
              tx,
              period,
            );
          }
        }

        const todosLosItems = await recalculateDispatchOrderTotals(tx, {
          dispatchOrderGId: dispatchOrder.DOGId,
          dispatchOrderNro: dispatchOrder.DOGNro,
          organizationId,
          updateWeightSnapshots: true,
        });

        // Full list — see note above: the client replaces its item cache with
        // this payload. It is also fresher than `itemActualizado`, which was
        // read before the weight snapshots were written.
        return {
          dispatchOrderNro: dispatchOrder.DOGNro,
          items: mapDispatchOrderUListToApi(todosLosItems),
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      }
    } else {
      // Modo manual: lot and document are read-only; use item actual values
      const nuevoLote = itemActual.DOULote;
      const nuevoNroDocumento = itemActual.DOUNroDocumento;

      if (!nuevoLote || !nuevoNroDocumento) {
        throw new EntityValidationError(
          "Lot and document number are required for manual mode",
        );
      }

      // Validar stock del lote en el periodo activo
      const kardexLote = await findLotInPeriod(tx, {
        almacenId: almacen.ALId,
        invcaruniId: itemActual.DOUInvcaruniId,
        lote: nuevoLote,
        nroDocumento: nuevoNroDocumento,
        organizationId,
        period,
        productLabel: itemActual.invcaruni.CKDescripcion,
      });

      // Calculate available stock considering reservations (exclude current item's reservation)
      const reservedQty = await getReservedQuantityByLote(
        kardexLote.KLId,
        organizationId,
        tx,
        // Other orders' reservations only: this order's lines (siblings included)
        // are counted in requestedTotal below.
        dispatchOrder.DOGId,
      );

      const siblingsInOrder = await tx.dispatchOrderU.findMany({
        where: {
          DOUOrganizationId: organizationId,
          DOUDispatchOrderGId: dispatchOrder.DOGId,
          DOUInvcaruniId: itemActual.DOUInvcaruniId,
          DOULote: nuevoLote,
          DOUNroDocumento: nuevoNroDocumento,
        },
        select: {
          DOUId: true,
          DOUInvcaruniId: true,
          DOULote: true,
          DOUNroDocumento: true,
          DOUCantidad: true,
        },
      });

      const onHand = Number(kardexLote.KLExistenciaFin);
      const existenciaDisponible = onHand - reservedQty;
      const requestedTotal = calculateRequestedTotalForLot({
        existingItems: siblingsInOrder.map((row) => ({
          ...row,
          DOUCantidad: Number(row.DOUCantidad),
        })),
        invcaruniId: itemActual.DOUInvcaruniId,
        lote: nuevoLote,
        nroDocumento: nuevoNroDocumento,
        requestedQuantity: nuevaCantidad,
        excludeItemId: itemActual.DOUId,
      });
      if (requestedTotal > existenciaDisponible) {
        throw new InsufficientStockError(
          `Not enough stock in lot ${nuevoLote} (Doc: ${nuevoNroDocumento}). Available: ${existenciaDisponible}, requested in this order: ${requestedTotal}.`,
        );
      }

      // Recalcular valores financieros
      const productoTieneIva = Number(itemActual.invcaruni.CKIva) > 0;
      // VrBruto = valor antes de descuento (cantidad × precio unitario)
      const valorBruto = nuevaCantidad * nuevoPrecioUnitario;

      // VrNeto = valor después de descuento + IVA
      let subtotalConDescuento = valorBruto;
      if (nuevoDescuento > 0) {
        const valorDescuento = nuevoPrecioUnitario * (nuevoDescuento / 100);
        const precioConDescuento = nuevoPrecioUnitario - valorDescuento;
        subtotalConDescuento = nuevaCantidad * precioConDescuento;
      }

      let valorIva = 0;
      if (productoTieneIva && nuevoTieneImpuesto) {
        valorIva =
          subtotalConDescuento * (Number(itemActual.invcaruni.CKIva) / 100);
      }

      const valorNeto = subtotalConDescuento + valorIva;

      // Preparar datos de actualización
      const updateDataFinal: Prisma.DispatchOrderUUncheckedUpdateInput = {
        DOUCantidad: nuevaCantidad,
        DOUVrUnitario: nuevoPrecioUnitario,
        DOUDescuento: nuevoDescuento,
        DOUTieneImpuesto: nuevoTieneImpuesto,
        DOUDetalle: nuevoDetalle,
        DOUDispatchAsInvcaruniId: nuevoDispatchAsInvcaruniId,
        DOUVrBruto: valorBruto,
        DOUVrNeto: valorNeto,
      };

      // En modo MANUAL, siempre preservar el lote (usar nuevoLote que ya tiene el valor correcto)
      // nuevoLote y nuevoNroDocumento se calculan arriba
      updateDataFinal.DOULote = nuevoLote;
      updateDataFinal.DOUNroDocumento = nuevoNroDocumento;

      // Actualizar item
      const itemActualizado = await tx.dispatchOrderU.update({
        where: {
          DOUId: itemId,
        },
        data: updateDataFinal,
        include: {
          invcaruni: true,
        },
      });

      // Manejar reservas después de actualizar el item
      if (!quiereReservar && tieneReserva) {
        // Liberar todas las reservas activas
        const fechaLiberacion = await getOrganizationTodayDateOnly(
          organizationId,
          tx,
        );
        for (const reserva of reservasActivas) {
          await tx.inventoryReservation.update({
            where: { IRId: reserva.IRId },
            data: {
              IREstado: EstadoReserva.RELEASED,
              IRFechaLiberacion: fechaLiberacion,
              IRMotivo: "Reserva desactivada por usuario",
            },
          });
        }
        // Actualizar flag
        await tx.dispatchOrderU.update({
          where: { DOUId: itemId },
          data: { DOUReservado: false },
        });
      } else if (quiereReservar) {
        const loteFinal = nuevoLote ?? itemActual.DOULote;
        const nroDocumentoFinal =
          nuevoNroDocumento ?? itemActual.DOUNroDocumento;

        if (!loteFinal || !nroDocumentoFinal) {
          throw new EntityValidationError(
            "Lot and document number are required to create reservation",
          );
        }

        if (tieneReserva && reservasActivas[0]) {
          // Actualizar cantidad de reserva existente si cambió
          const reserva = reservasActivas[0];
          if (updateData.DOUCantidad !== undefined) {
            const kardexLoteId = reserva.IRKardexLoteId;
            const kardexLote = await tx.kardexLote.findUnique({
              where: { KLId: kardexLoteId },
            });

            if (!kardexLote) {
              throw new EntityNotFoundError("KardexLote not found");
            }

            const reservedQty = await getReservedQuantityByLote(
              kardexLoteId,
              organizationId,
              tx,
              undefined, // excludeDispatchOrderGId
              itemId, // exclude this item's reservation
            );
            const onHand = Number(kardexLote.KLExistenciaFin);
            const existenciaDisponible = onHand - reservedQty;

            if (nuevaCantidad > existenciaDisponible) {
              throw new InsufficientStockError(
                `Not enough stock for this item. Requested: ${nuevaCantidad}, available: ${existenciaDisponible}.`,
              );
            }

            await tx.inventoryReservation.update({
              where: { IRId: reserva.IRId },
              data: {
                IRCantidadReservada: nuevaCantidad,
              },
            });
          }
        } else {
          // Crear nueva reserva
          await createReservationForItem(
            itemId,
            itemActual.DOUInvcaruniId,
            loteFinal,
            nroDocumentoFinal,
            nuevaCantidad,
            almacen.ALId,
            organizationId,
            usuario,
            tx,
            period,
          );
        }
      }

      const todosLosItems = await recalculateDispatchOrderTotals(tx, {
        dispatchOrderGId: dispatchOrder.DOGId,
        dispatchOrderNro: dispatchOrder.DOGNro,
        organizationId,
        updateWeightSnapshots: true,
      });

      // Full list — see note above: the client replaces its item cache with
      // this payload.
      return {
        dispatchOrderNro: dispatchOrder.DOGNro,
        items: mapDispatchOrderUListToApi(todosLosItems),
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    }
  }
};

/**
 * Elimina un item específico de una dispatch order
 */
export const deleteDispatchOrderItem = async (
  dispatchOrderId: number,
  itemId: number,
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  return prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, dispatchOrderId);
    // 1. Validar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    await assertItemsEditable(tx, dispatchOrder, "delete");

    if (dispatchOrder.DOGEstado === EstadoDispatchOrder.EMITTED) {
      const itemCount = await tx.dispatchOrderU.count({
        where: { DOUDispatchOrderGId: dispatchOrder.DOGId },
      });
      if (itemCount <= 1) {
        throw new EntityValidationError(
          "An emitted dispatch order must keep at least one item. Void the order instead.",
        );
      }
    }

    // 2. Validar item
    const item = await tx.dispatchOrderU.findUnique({
      where: {
        DOUId: itemId,
      },
    });

    if (!item) {
      throw new EntityNotFoundError("Item not found");
    }

    if (
      item.DOUNro !== dispatchOrder.DOGNro ||
      item.DOUOrganizationId !== organizationId
    ) {
      throw new EntityValidationError(
        "Item does not belong to this dispatch order",
      );
    }

    // 3. Eliminar TODAS las reservas asociadas antes de eliminar el item
    // (necesario para evitar FK constraint)
    await tx.inventoryReservation.deleteMany({
      where: {
        IRDispatchOrderUId: itemId,
      },
    });

    // 4. Eliminar item
    await tx.dispatchOrderU.delete({
      where: {
        DOUId: itemId,
      },
    });

    await recalculateDispatchOrderTotals(tx, {
      dispatchOrderGId: dispatchOrder.DOGId,
      dispatchOrderNro: dispatchOrder.DOGNro,
      organizationId,
      updateWeightSnapshots: true,
    });

    // EMITTED: the deleted line's stock is free again and the order needs a re-emit.
    await refreshEmittedOrderAfterItemChange(
      tx,
      dispatchOrderId,
      organizationId,
      usuario,
      period,
    );
  });
};

/**
 * Elimina una dispatch order en estado DRAFT
 */
export const deleteDispatchOrder = async (
  id: number,
  organizationId: string,
) => {
  return prisma.$transaction(async (tx) => {
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: id,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.DRAFT) {
      throw new EntityValidationError("Can only delete DRAFT dispatch orders");
    }

    // Eliminar items primero
    await tx.dispatchOrderU.deleteMany({
      where: {
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
      },
    });

    // Eliminar dispatch order
    await tx.dispatchOrderG.delete({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: id,
        },
      },
    });
  });
};

/**
 * Actualiza la cantidad devuelta de un item (temporal para tiempo real)
 * Solo permite actualizar cuando el dispatch está en estado DISPATCHED
 */
export const updateCantidadDevuelta = async (
  dispatchOrderId: number,
  itemId: number,
  cantidadDevuelta: number,
  organizationId: string,
  usuario: string,
) => {
  return prisma.$transaction(async (tx) => {
    // 1. Validar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    // 2. Validar que esté en estado DISPATCHED
    if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.DISPATCHED) {
      throw new EntityValidationError(
        "Can only update returned quantity for DISPATCHED dispatch orders",
      );
    }

    // 3. Obtener item actual
    const itemActual = await tx.dispatchOrderU.findUnique({
      where: {
        DOUId: itemId,
      },
    });

    if (!itemActual) {
      throw new EntityNotFoundError("Item not found");
    }

    if (
      itemActual.DOUNro !== dispatchOrder.DOGNro ||
      itemActual.DOUOrganizationId !== organizationId
    ) {
      throw new EntityValidationError(
        "Item does not belong to this dispatch order",
      );
    }

    // 4. Validar que cantidad devuelta no exceda cantidad despachada
    const cantidadDespachada = Number(itemActual.DOUCantidad);
    if (cantidadDevuelta > cantidadDespachada) {
      throw new EntityValidationError(
        `Returned quantity (${cantidadDevuelta}) cannot exceed dispatched quantity (${cantidadDespachada})`,
      );
    }

    // 5. Actualizar cantidad devuelta
    await tx.dispatchOrderU.update({
      where: {
        DOUId: itemId,
      },
      data: {
        usuario,
        creadoOModificado: new Date(),
      },
    });

    // 6. Obtener items actualizados
    const items = await tx.dispatchOrderU.findMany({
      where: {
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
      },
      include: {
        invcaruni: {
          include: {
            grupo: true,
            unidadDeMedida: true,
          },
        },
      },
      orderBy: [
        { invcaruni: { CKDescripcion: "asc" } },
        { DOULote: "asc" },
        { DOUId: "asc" },
      ],
    });

    return mapDispatchOrderUListToApi(items);
  });
};

/**
 * Obtiene los movimientos de salida (Movkar) para un dispatch order
 * Estos movimientos se crearon al emitir el dispatch order
 */
export const obtenerMovimientosSalida = async (
  dispatchOrderId: number,
  organizationId: string,
) => {
  return prisma.$transaction(async (tx) => {
    // 1. Obtener dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    // 2. Obtener tipo de movimiento de salida para facturas
    const tipoMovimientoSalida = await obtenerTipoMovimientoFactura(
      organizationId,
      tx,
    );

    // 3. Buscar movimientos de salida por número de documento
    const movimientos = await tx.movkar.findMany({
      where: {
        MVOrganizationId: organizationId,
        MVNroDocumento: dispatchOrder.DOGNro.toString(),
        MVTipoMovimientoId: tipoMovimientoSalida.TId,
        MVClienteId: dispatchOrder.DOGClienteId,
      },
      include: {
        invcaruni: {
          select: {
            CKId: true,
            CKDescripcion: true,
          },
        },
      },
      orderBy: { MVSecuencial: "asc" },
    });

    return movimientos;
  });
};

/**
 * Obtiene los items de un dispatch order que están disponibles para devolución
 * Solo disponible para dispatch orders en estado DISPATCHED
 * Calcula: cantidad disponible = cantidad original - cantidad ya devuelta
 */
export const obtenerItemsDisponiblesParaDevolucion = async (
  dispatchOrderId: number,
  organizationId: string,
) => {
  return prisma.$transaction(async (tx) => {
    // 1. Validar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    // 2. Only DISPATCHED orders: an emitted order has not left the warehouse yet
    // (edit its items and re-emit instead).
    if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.DISPATCHED) {
      throw new EntityValidationError(
        "Returns can only be created for DISPATCHED dispatch orders",
      );
    }

    // 3. Obtener tipo de movimiento de salida (para identificar items originales)
    const tipoMovimientoSalida = await obtenerTipoMovimientoFactura(
      organizationId,
      tx,
    );

    // 4. Obtener items originales (solo items de salida, no devoluciones)
    const itemsOriginales = await tx.dispatchOrderU.findMany({
      where: {
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUTipoMovimientoId: tipoMovimientoSalida.TId, // Solo items de salida
      },
      include: {
        invcaruni: {
          include: {
            grupo: true,
            unidadDeMedida: true,
          },
        },
      },
      orderBy: [
        { invcaruni: { CKDescripcion: "asc" } },
        { DOULote: "asc" },
        { DOUId: "asc" },
      ],
    });

    // 5. Obtener tipo de movimiento de entrada para devoluciones
    const tipoMovimientoEntrada = await obtenerTipoMovimientoDevolucion(
      organizationId,
      tx,
    );

    // 6. Obtener items de devolución existentes (para calcular cantidad ya devuelta)
    const itemsDevolucion = await tx.dispatchOrderU.findMany({
      where: {
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUTipoMovimientoId: tipoMovimientoEntrada.TId,
      },
    });

    const devolucionesAsignadasPorDOUId = sumReturnsByOriginalItemId(
      itemsOriginales
        .filter((item) => item.DOULote && item.DOUNroDocumento)
        .map((item) => ({
          DOUId: item.DOUId,
          DOUInvcaruniId: item.DOUInvcaruniId,
          DOULote: item.DOULote,
          DOUNroDocumento: item.DOUNroDocumento,
          DOUCantidad: Number(item.DOUCantidad),
        })),
      itemsDevolucion
        .filter((item) => item.DOULote && item.DOUNroDocumento)
        .map((item) => ({
          DOUOriginalItemId:
            (item as { DOUOriginalItemId?: null | number }).DOUOriginalItemId ??
            null,
          DOUInvcaruniId: item.DOUInvcaruniId,
          DOULote: item.DOULote,
          DOUNroDocumento: item.DOUNroDocumento,
          DOUCantidad: Number(item.DOUCantidad),
        })),
    );

    // 8. Calcular cantidad disponible para cada item original
    const itemsDisponibles = itemsOriginales
      .map((item) => {
        if (!item.DOULote || !item.DOUNroDocumento) {
          return null; // Items sin lote o documento no se pueden devolver
        }

        const cantidadYaDevuelta =
          devolucionesAsignadasPorDOUId.get(item.DOUId) ?? 0;
        const cantidadDisponible =
          Number(item.DOUCantidad) - cantidadYaDevuelta;

        // Solo incluir items que tienen cantidad disponible > 0
        if (cantidadDisponible <= 0) {
          return null;
        }

        return {
          DOUId: item.DOUId,
          producto: {
            CKId: item.invcaruni.CKId,
            CKDescripcion: item.invcaruni.CKDescripcion,
            CKPesoPromedioKg: item.invcaruni.CKPesoPromedioKg,
            grupo: item.invcaruni.grupo,
            unidadDeMedida: item.invcaruni.unidadDeMedida,
          },
          lote: item.DOULote,
          loteDocumento: item.DOUNroDocumento,
          cantidadOriginal: item.DOUCantidad,
          cantidadYaDevuelta,
          cantidadDisponible,
          precioUnitario: item.DOUVrUnitario,
          tieneImpuesto: item.DOUTieneImpuesto,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return itemsDisponibles;
  });
};

/**
 * Crea items de devolución en un dispatch order y crea los movimientos de inventario inmediatamente
 * Solo disponible para dispatch orders en estado DISPATCHED
 * Al confirmar se crean los items Y los movimientos de entrada
 */
export const crearDevoluciones = async (
  dispatchOrderId: number,
  devoluciones: {
    DOUCantidad: number; // Cantidad a devolver
    DOUId: number; // ID del item original
  }[],
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  // The route guard only lets inventory change in the current, open period.
  const fechaDevolucion = await getOrganizationTodayDateOnly(organizationId);
  const targetPeriod = period;

  return prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, dispatchOrderId);
    // 1. Validar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    // 2. Only DISPATCHED orders: on EMITTED nothing has left the warehouse yet
    // (edit the items and re-emit instead).
    if (dispatchOrder.DOGEstado !== EstadoDispatchOrder.DISPATCHED) {
      throw new EntityValidationError(
        "Returns can only be created for DISPATCHED dispatch orders",
      );
    }

    // 3. Obtener tipos de movimiento
    const tipoMovimientoSalida = await obtenerTipoMovimientoFactura(
      organizationId,
      tx,
    );
    const tipoMovimientoEntrada = await obtenerTipoMovimientoDevolucion(
      organizationId,
      tx,
    );

    // 4. Obtener almacén
    const almacen = await obtenerAlmacenParaFactura(organizationId, tx);

    // 5. Obtener items originales y validar
    const itemsOriginales = await tx.dispatchOrderU.findMany({
      where: {
        DOUId: { in: devoluciones.map((d) => d.DOUId) },
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUTipoMovimientoId: tipoMovimientoSalida.TId,
      },
      include: {
        invcaruni: true,
      },
    });

    if (itemsOriginales.length !== devoluciones.length) {
      throw new EntityNotFoundError(
        "Some items were not found or are not valid",
      );
    }

    // 6. Obtener devoluciones existentes para calcular cantidad disponible
    const itemsDevolucionExistentes = await tx.dispatchOrderU.findMany({
      where: {
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUTipoMovimientoId: tipoMovimientoEntrada.TId,
      },
    });

    const devolucionesAsignadasPorDOUId = sumReturnsByOriginalItemId(
      itemsOriginales
        .filter((item) => item.DOULote && item.DOUNroDocumento)
        .map((item) => ({
          DOUId: item.DOUId,
          DOUInvcaruniId: item.DOUInvcaruniId,
          DOULote: item.DOULote,
          DOUNroDocumento: item.DOUNroDocumento,
          DOUCantidad: Number(item.DOUCantidad),
        })),
      itemsDevolucionExistentes
        .filter((item) => item.DOULote && item.DOUNroDocumento)
        .map((item) => ({
          DOUOriginalItemId:
            (item as { DOUOriginalItemId?: null | number }).DOUOriginalItemId ??
            null,
          DOUInvcaruniId: item.DOUInvcaruniId,
          DOULote: item.DOULote,
          DOUNroDocumento: item.DOUNroDocumento,
          DOUCantidad: Number(item.DOUCantidad),
        })),
    );

    // 7. Validar y preparar items de devolución
    const itemsACrear: {
      DOUCantidad: number;
      DOUCostoPromedio: number;
      DOUDescuento: number;
      DOUDetalle: string;
      DOUDispatchOrderGId: number;
      DOUInvcaruniId: number;
      DOULote: string;
      DOUModoSalida: "MANUAL";
      DOUNro: number;
      DOUNroDocumento: string;
      DOUOrganizationId: string;
      DOUOriginalItemId: number;
      DOUReservado: boolean;
      DOUTieneImpuesto: boolean;
      DOUTipoMovimientoId: number;
      DOUVrBruto: number;
      DOUVrNeto: number;
      DOUVrUnitario: number;
      usuario: string;
    }[] = [];

    const movimientosACrear: {
      cantidad: number;
      itemOriginal: (typeof itemsOriginales)[0];
      lote: string;
    }[] = [];

    for (const devolucion of devoluciones) {
      const itemOriginal = itemsOriginales.find(
        (item) => item.DOUId === devolucion.DOUId,
      );

      if (!itemOriginal) {
        throw new EntityNotFoundError(
          `Original item ${devolucion.DOUId} not found`,
        );
      }

      if (!itemOriginal.DOULote || !itemOriginal.DOUNroDocumento) {
        throw new EntityValidationError(
          `Item ${itemOriginal.invcaruni.CKDescripcion} does not have a lot and document number assigned`,
        );
      }

      // Validar cantidad disponible
      const cantidadYaDevuelta =
        devolucionesAsignadasPorDOUId.get(itemOriginal.DOUId) ?? 0;
      const cantidadDisponible =
        Number(itemOriginal.DOUCantidad) - cantidadYaDevuelta;

      if (devolucion.DOUCantidad > cantidadDisponible) {
        throw new EntityValidationError(
          `Return quantity (${devolucion.DOUCantidad}) exceeds available quantity (${cantidadDisponible}) for product ${itemOriginal.invcaruni.CKDescripcion}, lot ${itemOriginal.DOULote} (Doc: ${itemOriginal.DOUNroDocumento})`,
        );
      }

      if (devolucion.DOUCantidad <= 0) {
        throw new EntityValidationError(
          `Return quantity must be greater than 0 for product ${itemOriginal.invcaruni.CKDescripcion}`,
        );
      }

      // Calcular valores financieros (usar los mismos del item original)
      const precioUnitario = Number(itemOriginal.DOUVrUnitario);
      const descuento = Number(itemOriginal.DOUDescuento);
      const productoTieneIva = Number(itemOriginal.invcaruni.CKIva) > 0;

      const precioBruto = devolucion.DOUCantidad * precioUnitario;
      let subtotalNeto = precioBruto;
      if (descuento > 0) {
        const valorDescuento = precioUnitario * (descuento / 100);
        const precioConDescuento = precioUnitario - valorDescuento;
        subtotalNeto = devolucion.DOUCantidad * precioConDescuento;
      }

      let valorIva = 0;
      if (productoTieneIva && itemOriginal.DOUTieneImpuesto) {
        valorIva = subtotalNeto * (Number(itemOriginal.invcaruni.CKIva) / 100);
      }

      const precioNeto = subtotalNeto + valorIva;

      itemsACrear.push({
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUInvcaruniId: itemOriginal.DOUInvcaruniId,
        DOUDispatchOrderGId: dispatchOrder.DOGId,
        DOUTipoMovimientoId: tipoMovimientoEntrada.TId, // Tipo de entrada
        DOUCantidad: devolucion.DOUCantidad,
        DOUVrBruto: -precioBruto, // NEGATIVO para que reste del total
        DOUVrNeto: -precioNeto, // NEGATIVO para que reste del total
        DOUVrUnitario: precioUnitario, // Already converted to number above
        DOUDescuento: descuento, // Already converted to number above
        DOUTieneImpuesto: itemOriginal.DOUTieneImpuesto,
        DOUDetalle: `Return of item ${itemOriginal.invcaruni.CKDescripcion}`,
        DOUReservado: false,
        DOULote: itemOriginal.DOULote,
        DOUNroDocumento: itemOriginal.DOUNroDocumento,
        DOUModoSalida: "MANUAL",
        DOUOriginalItemId: itemOriginal.DOUId,
        DOUCostoPromedio: Number(itemOriginal.DOUCostoPromedio),
        usuario,
      });

      // Guardar información para crear movimientos
      movimientosACrear.push({
        itemOriginal,
        cantidad: devolucion.DOUCantidad,
        lote: itemOriginal.DOULote,
      });
    }

    // 8. Crear items de devolución
    await tx.dispatchOrderU.createMany({
      data: itemsACrear,
    });

    // 9. Crear movimientos de inventario de ENTRADA inmediatamente
    for (const movimiento of movimientosACrear) {
      const { itemOriginal, cantidad, lote } = movimiento;

      // Lot row of this period, or the latest earlier one: a lot that sold
      // out last month is not carried forward, but goods can return into it.
      const kardexLote = await obtenerLoteParaDevolucion(tx, {
        almacenId: almacen.ALId,
        invcaruniId: itemOriginal.DOUInvcaruniId,
        lote: itemOriginal.DOULote,
        nroDocumento: itemOriginal.DOUNroDocumento,
        organizationId,
        period: targetPeriod,
      });

      if (!kardexLote) {
        throw new EntityNotFoundError(
          `Lot ${lote} not found for product ${itemOriginal.invcaruni.CKDescripcion}`,
        );
      }

      // Calcular MVImpuesto
      const mvImpuesto = itemOriginal.DOUTieneImpuesto
        ? Number(itemOriginal.invcaruni.CKIva)
        : 0;

      // Crear movimiento de ENTRADA
      await crearMovimientoConTx(
        tx,
        {
          MVTipoMovimientoId: tipoMovimientoEntrada.TId,
          MVCantidad: cantidad,
          MVClienteId: null,
          MVProveedorId: null,
          MVNroDocumento: dispatchOrder.DOGNro.toString(),
          MVFecha: fechaDevolucion,
          MVCostoPrecio: Number(itemOriginal.DOUVrUnitario),
          // Use historical dispatch cost stored on the original dispatch item.
          MVCostoSalida: Number(itemOriginal.DOUCostoPromedio),
          MVDescuento: Number(itemOriginal.DOUDescuento),
          MVImpuesto: mvImpuesto,
          MVEsCostoTemporalCero: false,
          MVLote: lote,
          MVLoteNroDocumento: itemOriginal.DOUNroDocumento,
          invcaruniId: itemOriginal.DOUInvcaruniId,
          almacenId: almacen.ALId,
          organizationId: organizationId,
          ciudadId: kardexLote.KLCiudadId,
        },
        usuario,
        true, // Activar opcion de devolucion
        targetPeriod,
      );
    }

    // 10. Recalcular totales del dispatch order. The weight snapshot is historical
    // (what was dispatched) and is never recalculated on a return.
    const todosLosItems = await recalculateDispatchOrderTotals(tx, {
      dispatchOrderGId: dispatchOrder.DOGId,
      dispatchOrderNro: dispatchOrder.DOGNro,
      organizationId,
      updateWeightSnapshots: false,
    });

    // 10.5. Check if all items are fully returned and mark as ANULATED if so
    // Reuse todosLosItems instead of fetching again
    const todosLosItemsOriginales = todosLosItems.filter(
      (item) => item.DOUTipoMovimientoId === tipoMovimientoSalida.TId,
    );

    const todosLosItemsDevolucion = todosLosItems.filter(
      (item) => item.DOUTipoMovimientoId === tipoMovimientoEntrada.TId,
    );

    // Group returns by product+lote+document to calculate total returned per item
    const devolucionesAsignadasCheckPorDOUId = sumReturnsByOriginalItemId(
      todosLosItemsOriginales
        .filter((item) => item.DOULote && item.DOUNroDocumento)
        .map((item) => ({
          DOUId: item.DOUId,
          DOUInvcaruniId: item.DOUInvcaruniId,
          DOULote: item.DOULote,
          DOUNroDocumento: item.DOUNroDocumento,
          DOUCantidad: Number(item.DOUCantidad),
        })),
      todosLosItemsDevolucion
        .filter((item) => item.DOULote && item.DOUNroDocumento)
        .map((item) => ({
          DOUOriginalItemId:
            (item as { DOUOriginalItemId?: null | number }).DOUOriginalItemId ??
            null,
          DOUInvcaruniId: item.DOUInvcaruniId,
          DOULote: item.DOULote,
          DOUNroDocumento: item.DOUNroDocumento,
          DOUCantidad: Number(item.DOUCantidad),
        })),
    );

    // Check if all original items are fully returned
    let allItemsFullyReturned = true;
    for (const itemOriginal of todosLosItemsOriginales) {
      // Skip items without lot/document (they can't be returned)
      if (!itemOriginal.DOULote || !itemOriginal.DOUNroDocumento) {
        continue; // These items don't count towards cancellation check
      }

      const cantidadDevuelta =
        devolucionesAsignadasCheckPorDOUId.get(itemOriginal.DOUId) ?? 0;
      const cantidadOriginal = Number(itemOriginal.DOUCantidad);

      // If any item is not fully returned, set flag to false
      if (cantidadDevuelta < cantidadOriginal) {
        allItemsFullyReturned = false;
        break;
      }
    }

    // If all items are fully returned, mark dispatch order as ANULATED
    if (allItemsFullyReturned && todosLosItemsOriginales.length > 0) {
      await tx.dispatchOrderG.update({
        where: { DOGId: dispatchOrder.DOGId },
        data: {
          DOGEstado: EstadoDispatchOrder.ANULATED,
          DOGEmittedPdfNeedsWarehouseRefresh: false,
        },
      });
    }

    // 11. Retornar items creados
    const itemsCreados = await tx.dispatchOrderU.findMany({
      where: {
        DOUNro: dispatchOrder.DOGNro,
        DOUOrganizationId: organizationId,
        DOUTipoMovimientoId: tipoMovimientoEntrada.TId,
      },
      include: {
        invcaruni: true,
      },
      orderBy: { DOUId: "desc" },
      take: itemsACrear.length,
    });

    return mapDispatchOrderUListToApi(itemsCreados);
  });
};

/**
 * Anula una dispatch order (EMITTED o DISPATCHED -> ANULATED)
 * Crea movimientos de entrada para revertir todos los movimientos de salida
 * No recalcula el costo promedio
 */
export const anularDispatchOrder = async (
  dispatchOrderId: number,
  organizationId: string,
  usuario: string,
  period: Period,
  razonAnulacion?: string,
) => {
  // The route guard only lets inventory change in the current, open period.
  const fechaAnulacion = new Date();
  const diaAnulacion = await getOrganizationTodayDateOnly(organizationId);
  const targetPeriod = period;

  return prisma.$transaction(async (tx) => {
    await lockDispatchOrder(tx, organizationId, dispatchOrderId);
    // 1. Validar dispatch order
    const dispatchOrder = await tx.dispatchOrderG.findUnique({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: organizationId,
          DOGOrgSecuencia: dispatchOrderId,
        },
      },
      include: {
        dispatchOrderU: {
          include: {
            invcaruni: {
              include: {
                grupo: true,
                unidadDeMedida: true,
              },
            },
            tipoMovimiento: true,
          },
        },
      },
    });

    if (!dispatchOrder) {
      throw new EntityNotFoundError("Dispatch order not found");
    }

    // 2. Validar que esté en estado EMITTED o DISPATCHED
    if (
      dispatchOrder.DOGEstado !== EstadoDispatchOrder.EMITTED &&
      dispatchOrder.DOGEstado !== EstadoDispatchOrder.DISPATCHED &&
      dispatchOrder.DOGEstado !== EstadoDispatchOrder.ANULATED
    ) {
      throw new EntityValidationError(
        "Only EMITTED or DISPATCHED dispatch orders can be annulled",
      );
    }

    // EMITTED (non-legacy): nothing has left the warehouse, so voiding only releases
    // the reserved stock. No movements. Legacy emitted orders already discharged at
    // emit, so they take the DISPATCHED path below and get their stock back.
    const releaseOnly =
      dispatchOrder.DOGEstado === EstadoDispatchOrder.EMITTED &&
      !(await isLegacyEmittedOrder(tx, dispatchOrder));

    if (releaseOnly) {
      const itemIds = dispatchOrder.dispatchOrderU.map((item) => item.DOUId);
      await tx.inventoryReservation.updateMany({
        data: {
          IREstado: EstadoReserva.RELEASED,
          IRFechaLiberacion: diaAnulacion,
          IRMotivo: "Released: dispatch order voided",
        },
        where: {
          IRDispatchOrderUId: { in: itemIds },
          IREstado: EstadoReserva.ACTIVE,
        },
      });
      await tx.dispatchOrderU.updateMany({
        data: { DOUReservado: false },
        where: { DOUId: { in: itemIds } },
      });
    } else {
      // 4. Obtener tipos de movimiento
      const tipoMovimientoSalida = await obtenerTipoMovimientoFactura(
        organizationId,
        tx,
      );
      const tipoMovimientoEntrada = await obtenerTipoMovimientoAnulacion(
        organizationId,
        tx,
      );

      // 5. Obtener almacén
      const almacen = await obtenerAlmacenParaFactura(organizationId, tx);

      // 6. Obtener items originales (solo items de salida, no devoluciones)
      const itemsOriginales = dispatchOrder.dispatchOrderU.filter(
        (item) =>
          item.tipoMovimiento.TTipo === 2 && // Exit type
          item.tipoMovimiento.TProposito === TipoPropositoMovkar.DISPATCH_ORDER,
      );

      if (itemsOriginales.length === 0) {
        throw new EntityValidationError("No original items found to annul");
      }

      // 7. Obtener items de devolución existentes para calcular cantidad ya devuelta
      const itemsDevolucion = dispatchOrder.dispatchOrderU.filter(
        (item) =>
          item.tipoMovimiento.TProposito ===
          TipoPropositoMovkar.DISPATCH_ORDER_DEVOLUCION,
      );

      const devolucionesAsignadasPorDOUId = sumReturnsByOriginalItemId(
        itemsOriginales
          .filter((item) => item.DOULote && item.DOUNroDocumento)
          .map((item) => ({
            DOUId: item.DOUId,
            DOUInvcaruniId: item.DOUInvcaruniId,
            DOULote: item.DOULote,
            DOUNroDocumento: item.DOUNroDocumento,
            DOUCantidad: Number(item.DOUCantidad),
          })),
        itemsDevolucion
          .filter((item) => item.DOULote && item.DOUNroDocumento)
          .map((item) => ({
            DOUOriginalItemId:
              (item as { DOUOriginalItemId?: null | number })
                .DOUOriginalItemId ?? null,
            DOUInvcaruniId: item.DOUInvcaruniId,
            DOULote: item.DOULote,
            DOUNroDocumento: item.DOUNroDocumento,
            DOUCantidad: Number(item.DOUCantidad),
          })),
      );

      // 9. Calcular items para anular (solo los que tienen cantidad restante)
      const itemsParaAnular: {
        cantidadRestante: number;
        itemOriginal: (typeof itemsOriginales)[0];
        movimientoSalida?: { MVCostoSalida: null | number | Prisma.Decimal };
      }[] = [];

      for (const item of itemsOriginales) {
        if (!item.DOULote || !item.DOUNroDocumento) {
          // Items without lot/document can't be annulled (shouldn't happen for EMITTED/DISPATCHED)
          continue;
        }

        const cantidadYaDevuelta =
          devolucionesAsignadasPorDOUId.get(item.DOUId) ?? 0;
        const cantidadRestante = Number(item.DOUCantidad) - cantidadYaDevuelta;

        if (cantidadRestante > 0) {
          itemsParaAnular.push({
            itemOriginal: item,
            cantidadRestante,
          });
        }
      }

      if (itemsParaAnular.length === 0) {
        throw new EntityValidationError(
          "All items have already been returned. Nothing to annul.",
        );
      }

      // 10. Obtener movimientos de salida originales para obtener el costo
      const movimientosSalida = await tx.movkar.findMany({
        where: {
          MVOrganizationId: organizationId,
          MVNroDocumento: dispatchOrder.DOGNro.toString(),
          MVTipoMovimientoId: tipoMovimientoSalida.TId,
          MVClienteId: dispatchOrder.DOGClienteId,
        },
      });

      // Crear colas de movimientos por producto+lote+documento para asignacion 1:1 deterministica
      const movimientosPorItem = new Map<
        string,
        (typeof movimientosSalida)[0][]
      >();
      for (const movimiento of movimientosSalida) {
        const key = `${movimiento.MVInvcaruniId}-${movimiento.MVLote}-${movimiento.MVLoteNroDocumento || ""}`;
        const rows = movimientosPorItem.get(key) ?? [];
        rows.push(movimiento);
        movimientosPorItem.set(key, rows);
      }
      for (const rows of movimientosPorItem.values()) {
        rows.sort((a, b) => a.MVId - b.MVId);
      }

      const itemsParaAnularOrdenados = [...itemsParaAnular].sort(
        (a, b) => a.itemOriginal.DOUId - b.itemOriginal.DOUId,
      );
      for (const item of itemsParaAnularOrdenados) {
        const key = `${item.itemOriginal.DOUInvcaruniId}-${item.itemOriginal.DOULote}-${item.itemOriginal.DOUNroDocumento}`;
        const queue = movimientosPorItem.get(key) ?? [];
        const movimientoSalida = queue.shift();
        if (!movimientoSalida) {
          throw new EntityNotFoundError(
            `Original exit movement not found for item ${item.itemOriginal.invcaruni.CKDescripcion}, lot ${item.itemOriginal.DOULote}`,
          );
        }
        item.movimientoSalida = movimientoSalida;
        movimientosPorItem.set(key, queue);
      }

      // 11. Crear DispatchOrderU items de devolución (con valores negativos)
      const itemsACrear = [];

      for (const {
        itemOriginal,
        cantidadRestante,
      } of itemsParaAnularOrdenados) {
        // Calcular valores financieros (similar a crearDevoluciones)
        const precioUnitario = Number(itemOriginal.DOUVrUnitario);
        const descuento = Number(itemOriginal.DOUDescuento);
        const productoTieneIva = Number(itemOriginal.invcaruni.CKIva) > 0;

        const precioBruto = cantidadRestante * precioUnitario;
        let subtotalNeto = precioBruto;
        if (descuento > 0) {
          const valorDescuento = precioUnitario * (descuento / 100);
          const precioConDescuento = precioUnitario - valorDescuento;
          subtotalNeto = cantidadRestante * precioConDescuento;
        }

        let valorIva = 0;
        if (productoTieneIva && itemOriginal.DOUTieneImpuesto) {
          valorIva =
            subtotalNeto * (Number(itemOriginal.invcaruni.CKIva) / 100);
        }

        const precioNeto = subtotalNeto + valorIva;

        itemsACrear.push({
          DOUNro: dispatchOrder.DOGNro,
          DOUOrganizationId: organizationId,
          DOUInvcaruniId: itemOriginal.DOUInvcaruniId,
          DOUDispatchOrderGId: dispatchOrder.DOGId,
          DOUTipoMovimientoId: tipoMovimientoEntrada.TId, // Tipo de entrada
          DOUCantidad: cantidadRestante,
          DOUVrBruto: -precioBruto, // NEGATIVO para que reste del total
          DOUVrNeto: -precioNeto, // NEGATIVO para que reste del total
          DOUVrUnitario: precioUnitario,
          DOUDescuento: descuento,
          DOUTieneImpuesto: itemOriginal.DOUTieneImpuesto,
          DOUDetalle: razonAnulacion
            ? `Annulment of dispatch order ${dispatchOrder.DOGNro}. Reason: ${razonAnulacion}`
            : `Annulment of dispatch order ${dispatchOrder.DOGNro}`,
          DOUReservado: false,
          DOULote: itemOriginal.DOULote,
          DOUNroDocumento: itemOriginal.DOUNroDocumento,
          DOUModoSalida: "MANUAL" as const,
          DOUOriginalItemId: itemOriginal.DOUId,
          DOUCostoPromedio: Number(itemOriginal.DOUCostoPromedio),
          usuario,
        });
      }

      // 12. Crear items de devolución
      await tx.dispatchOrderU.createMany({
        data: itemsACrear,
      });

      // 13. Crear movimientos de entrada para cada item restante
      for (const {
        itemOriginal,
        cantidadRestante,
        movimientoSalida,
      } of itemsParaAnularOrdenados) {
        // Validar que el item tenga lote (ya validado arriba, pero por seguridad)
        if (!itemOriginal.DOULote || !itemOriginal.DOUNroDocumento) {
          throw new EntityValidationError(
            `Item ${itemOriginal.invcaruni.CKDescripcion} does not have a lot and document assigned`,
          );
        }

        if (!movimientoSalida) {
          throw new EntityNotFoundError(
            `Original exit movement not found for item ${itemOriginal.invcaruni.CKDescripcion}, lot ${itemOriginal.DOULote}`,
          );
        }

        // Lot row of this period, or the latest earlier one (sold-out lots are
        // not carried forward, but the voided goods return into them).
        const kardexLote = await obtenerLoteParaDevolucion(tx, {
          almacenId: almacen.ALId,
          invcaruniId: itemOriginal.DOUInvcaruniId,
          lote: itemOriginal.DOULote,
          nroDocumento: itemOriginal.DOUNroDocumento,
          organizationId,
          period: targetPeriod,
        });

        if (!kardexLote) {
          throw new EntityNotFoundError(
            `Lot ${itemOriginal.DOULote} (Doc: ${itemOriginal.DOUNroDocumento}) not found for product ${itemOriginal.invcaruni.CKDescripcion}`,
          );
        }

        // Calcular MVImpuesto
        const mvImpuesto = itemOriginal.DOUTieneImpuesto
          ? Number(itemOriginal.invcaruni.CKIva)
          : 0;

        // Usar el costo de salida original (MVCostoSalida) para la entrada
        // Esto evita recalcular el costo promedio
        const costoSalidaOriginal = Number(movimientoSalida.MVCostoSalida);

        // Crear movimiento de ENTRADA usando el mismo costo de salida
        await crearMovimientoConTx(
          tx,
          {
            MVTipoMovimientoId: tipoMovimientoEntrada.TId,
            MVCantidad: cantidadRestante, // Usar cantidad restante, no la original
            MVClienteId: null,
            MVProveedorId: null,
            MVNroDocumento: dispatchOrder.DOGNro.toString(),
            MVFecha: diaAnulacion,
            MVCostoPrecio: Number(itemOriginal.DOUVrUnitario),
            MVCostoSalida: costoSalidaOriginal, // Usar el costo original de salida
            MVDescuento: Number(itemOriginal.DOUDescuento),
            MVImpuesto: mvImpuesto,
            MVEsCostoTemporalCero: false,
            MVLote: itemOriginal.DOULote,
            MVLoteNroDocumento: itemOriginal.DOUNroDocumento,
            invcaruniId: itemOriginal.DOUInvcaruniId,
            almacenId: almacen.ALId,
            organizationId: organizationId,
            ciudadId: kardexLote.KLCiudadId,
          },
          usuario,
          true, // devolucionDeCliente = true para usar DISPATCH_ORDER_DEVOLUCION
          targetPeriod,
        );
      }
    } // end: DISPATCHED / legacy path

    // 15. Actualizar estado del dispatch order a ANULATED y recalcular totales
    await tx.dispatchOrderG.update({
      where: { DOGId: dispatchOrder.DOGId },
      data: {
        DOGEstado: EstadoDispatchOrder.ANULATED,
        DOGEmittedPdfNeedsWarehouseRefresh: false,
        DOGValorTotalBruto: 0,
        DOGTotalDescuento: 0,
        DOGTotalIVA: 0,
        DOGValorTotalNeto: 0,
        creadoOModificado: fechaAnulacion,
        usuario,
      },
    });

    // 16. Obtener el dispatch order actualizado para retornar
    const dispatchOrderAnulado = await tx.dispatchOrderG.findUnique({
      where: { DOGId: dispatchOrder.DOGId },
      include: {
        cltemae: true,
        vendedor: true,
        ciudad: {
          include: {
            estado: {
              include: {
                pais: true,
              },
            },
          },
        },
        dispatchOrderU: {
          include: {
            tipoMovimiento: true,
            invcaruni: {
              include: {
                grupo: true,
                unidadDeMedida: true,
              },
            },
          },
          orderBy: [
            { invcaruni: { CKDescripcion: "asc" } },
            { DOULote: "asc" },
            { DOUId: "asc" },
          ],
        },
      },
    });

    if (!dispatchOrderAnulado) {
      throw new EntityNotFoundError("Dispatch order not found after annulment");
    }

    return mapDispatchOrderGToApi(dispatchOrderAnulado);
  });
};
