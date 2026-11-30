import { prisma, type Prisma } from "@repo/db";

import type {
  CreateCatalogoGastoDto,
  UpdateCatalogoGastoDto,
} from "./catalogo-gastos.validator.js";
import type { ExpenseSortKey } from "./catalogo-gastos.validator.js";

import { EntityNotFoundError } from "../../errors/EntityErrors.js";
import {
  buildOrderBy,
  type SortMap,
  type SortOrder,
} from "../../lib/list-sort.js";
import {
  mapCatalogoGastoListToApi,
  mapCatalogoGastoToApi,
} from "./catalogo-gastos.mapper.js";

interface ListCatalogoGastosOptions {
  limit: number;
  organizationId: string;
  page: number;
  search?: string;
  sortBy?: ExpenseSortKey;
  sortOrder?: SortOrder;
}

const EXPENSE_SORT_MAP: SortMap<
  ExpenseSortKey,
  Prisma.CatalogoGastosOrderByWithRelationInput
> = {
  description: (o) => ({ CGDescripcion: o }),
  price: (o) => ({ CGPrecioPublico: o }),
};

export const listCatalogoGastos = async (
  options: ListCatalogoGastosOptions,
) => {
  const {
    limit,
    organizationId,
    page,
    search,
    sortBy = "description",
    sortOrder = "asc",
  } = options;

  const skip = (page - 1) * limit;

  const where: Prisma.CatalogoGastosWhereInput = {
    CGOrganizationId: organizationId,
    ...(search?.trim()
      ? { CGDescripcion: { contains: search, mode: "insensitive" } }
      : {}),
  };

  const [gastos, total] = await prisma.$transaction([
    prisma.catalogoGastos.findMany({
      where,
      orderBy: buildOrderBy(EXPENSE_SORT_MAP, sortBy, sortOrder, {
        CGId: "asc",
      }),
      skip,
      take: limit,
    }),
    prisma.catalogoGastos.count({ where }),
  ]);

  return { gastos: mapCatalogoGastoListToApi(gastos), total };
};

export const getCatalogoGastoBySecuencia = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  const gasto = await prisma.catalogoGastos.findUnique({
    where: {
      CGOrganizationId_CGOrgSecuencia: {
        CGOrganizationId: organizationId,
        CGOrgSecuencia: orgSecuencia,
      },
    },
  });

  if (!gasto) {
    throw new EntityNotFoundError("Expense catalog item not found");
  }

  return mapCatalogoGastoToApi(gasto);
};

export const createCatalogoGasto = async (
  data: CreateCatalogoGastoDto,
  organizationId: string,
  usuario: string,
) => {
  const gasto = await prisma.$transaction(async (tx) => {
    const ultimo = await tx.catalogoGastos.findFirst({
      where: { CGOrganizationId: organizationId },
      orderBy: { CGOrgSecuencia: "desc" },
    });

    return tx.catalogoGastos.create({
      data: {
        ...data,
        CGOrganizationId: organizationId,
        CGOrgSecuencia: (ultimo?.CGOrgSecuencia ?? 0) + 1,
        usuario,
      },
    });
  });

  return mapCatalogoGastoToApi(gasto);
};

export const updateCatalogoGasto = async (
  id: number,
  data: UpdateCatalogoGastoDto,
  organizationId: string,
) => {
  const existing = await prisma.catalogoGastos.findFirst({
    where: { CGId: id, CGOrganizationId: organizationId },
    select: { CGId: true },
  });

  if (!existing) {
    throw new EntityNotFoundError("Expense catalog item not found");
  }

  const gasto = await prisma.catalogoGastos.update({
    where: { CGId: id },
    data,
  });

  return mapCatalogoGastoToApi(gasto);
};

/**
 * Deleting an item that a purchase order or payable invoice still references
 * violates the FK; the central error handler maps that Prisma error to a 409.
 */
export const deleteCatalogoGasto = async (
  id: number,
  organizationId: string,
) => {
  const existing = await prisma.catalogoGastos.findFirst({
    where: { CGId: id, CGOrganizationId: organizationId },
    select: { CGId: true },
  });

  if (!existing) {
    throw new EntityNotFoundError("Expense catalog item not found");
  }

  await prisma.catalogoGastos.delete({ where: { CGId: id } });
};
