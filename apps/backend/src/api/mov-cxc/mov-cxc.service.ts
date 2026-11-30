import { EstadoFactura, type MovCXCType, prisma, type Prisma } from "@repo/db";

import type { MovCxcSortKey } from "./mov-cxc.validator.js";

import { EntityNotFoundError } from "../../errors/EntityErrors.js";
import {
  buildOrderBy,
  type SortMap,
  type SortOrder,
} from "../../lib/list-sort.js";

interface ListMovCXCOptions {
  dateFrom?: Date;
  dateTo?: Date;
  estado?: EstadoFactura;
  limit: number;
  movementTypes: MovCXCType[];
  organizationId: string;
  page: number;
  search?: string;
  sortBy?: MovCxcSortKey;
  sortOrder?: SortOrder;
}

const MOV_CXC_SORT_MAP: SortMap<
  MovCxcSortKey,
  Prisma.MovCXCOrderByWithRelationInput
> = {
  amount: (o) => ({ MCValor: o }),
  client: (o) => ({ facturag: { cltemae: { CRazonSocial: o } } }),
  created: (o) => ({ creadoOModificado: o }),
  date: (o) => ({ MCFecha: o }),
  invoice: (o) => ({ facturag: { FGNro: o } }),
  invoiceStatus: (o) => ({ facturag: { FGEstado: o } }),
  number: (o) => ({ MCNro: o }),
};

/**
 * Lista movimientos CXC (credit notes o debit notes) con paginación y filtros
 */
export const listMovCXC = async (options: ListMovCXCOptions) => {
  const {
    page,
    limit,
    search,
    dateFrom,
    dateTo,
    estado,
    organizationId,
    movementTypes,
    sortBy = "created",
    sortOrder = "desc",
  } = options;

  const skip = (page - 1) * limit;

  const where: Prisma.MovCXCWhereInput = {
    MCOrganizationId: organizationId,
    MCMovementType: { in: movementTypes },
  };

  if (estado) {
    where.facturag = { FGEstado: estado };
  }

  // Filtro de búsqueda
  if (search) {
    const searchNumber = parseInt(search);
    const isNumber = !isNaN(searchNumber);
    where.OR = [
      { MCNroDocumento: { contains: search, mode: "insensitive" } },
      { MCDescripcion: { contains: search, mode: "insensitive" } },
      ...(isNumber ? [{ MCNro: searchNumber }] : []),
      {
        facturag: {
          OR: [
            { FGNro: searchNumber },
            {
              cltemae: {
                OR: [
                  { CRazonSocial: { contains: search, mode: "insensitive" } },
                  { CNitCedula: { contains: search, mode: "insensitive" } },
                ],
              },
            },
          ],
        },
      },
    ];
  }

  // Filtro de fechas
  if (dateFrom || dateTo) {
    where.MCFecha = {};
    if (dateFrom) {
      where.MCFecha.gte = dateFrom;
    }
    if (dateTo) {
      where.MCFecha.lte = dateTo;
    }
  }

  const [movimientos, total] = await prisma.$transaction([
    prisma.movCXC.findMany({
      where,
      skip,
      take: limit,
      orderBy: buildOrderBy(MOV_CXC_SORT_MAP, sortBy, sortOrder, {
        MCId: "desc",
      }),
      include: {
        facturag: {
          include: {
            cltemae: true,
            vendedor: true,
          },
        },
        walletPayment: { include: { bank: true } },
        creditCardPayment: { include: { bank: true } },
        transferPayment: { include: { bank: true } },
        checkPayment: { include: { bank: true } },
      },
    }),
    prisma.movCXC.count({ where }),
  ]);

  return { movimientos, total };
};

/**
 * Obtiene un movimiento CXC por su secuencia en la factura
 */
export const getMovCXCBySecuencia = async (
  secuencia: number,
  organizationId: string,
  movementTypes: MovCXCType[],
) => {
  // Buscar el movimiento por secuencia
  // La secuencia es única por factura, así que necesitamos buscar en todas las facturas
  // y luego filtrar por secuencia
  const movimientos = await prisma.movCXC.findMany({
    where: {
      MCOrganizationId: organizationId,
      MCMovementType: { in: movementTypes },
      MCSecuencia: secuencia,
    },
    include: {
      facturag: {
        include: {
          cltemae: {
            include: {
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
          },
          vendedor: true,
        },
      },
      walletPayment: { include: { bank: true } },
      creditCardPayment: { include: { bank: true } },
      transferPayment: { include: { bank: true } },
      checkPayment: { include: { bank: true } },
      facturaReturnItems: {
        include: {
          invcaruni: {
            include: {
              grupo: true,
              unidadDeMedida: true,
            },
          },
        },
      },
    },
    orderBy: {
      creadoOModificado: "desc",
    },
  });

  if (movimientos.length === 0) {
    throw new EntityNotFoundError("Credit/Debit note not found");
  }

  // Si hay múltiples, devolver el más reciente
  return movimientos[0];
};
