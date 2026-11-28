import { EstadoFactura, prisma } from "@repo/db";

import { roundTo } from "../../dashboard/dio.js";
import { toIsoDateOnly } from "../../../lib/civil-date.js";

export async function lookupInvoice(
  organizationId: string,
  invoiceNumber: number,
) {
  const invoice = await prisma.facturag.findFirst({
    where: {
      FGOrganizationId: organizationId,
      FGNro: invoiceNumber,
      FGFacturaDeSaldo: false,
    },
    select: {
      FGNro: true,
      FGOrgSecuencia: true,
      FGEstado: true,
      FGPago: true,
      FGValorTotalNeto: true,
      FGTotalIVA: true,
      FGSaldo: true,
      FGFechaCreado: true,
      FGFechaVencimiento: true,
      FGFechaPago: true,
      FGPurchaseOrder: true,
      cltemae: {
        select: {
          CId: true,
          CRazonSocial: true,
          CNombreCliente: true,
          CNitCedula: true,
        },
      },
      vendedor: { select: { VNombre: true } },
      movCXC: {
        orderBy: { MCFecha: "desc" },
        take: 10,
        select: {
          MCMovementType: true,
          MCValor: true,
          MCFecha: true,
          MCTipoPago: true,
          MCNroDocumento: true,
        },
      },
    },
  });

  if (!invoice) return null;

  return {
    invoiceNumber: invoice.FGNro,
    secuencia: invoice.FGOrgSecuencia,
    status: invoice.FGEstado,
    paymentType: invoice.FGPago,
    totalNet: roundTo(Number(invoice.FGValorTotalNeto), 2),
    tax: roundTo(Number(invoice.FGTotalIVA), 2),
    balance: roundTo(Number(invoice.FGSaldo), 2),
    issueDate: toIsoDateOnly(invoice.FGFechaCreado),
    dueDate: toIsoDateOnly(invoice.FGFechaVencimiento),
    paidDate: invoice.FGFechaPago
      ? toIsoDateOnly(invoice.FGFechaPago)
      : null,
    purchaseOrderRef: invoice.FGPurchaseOrder,
    client: {
      id: invoice.cltemae.CId,
      name: invoice.cltemae.CRazonSocial || invoice.cltemae.CNombreCliente,
      taxId: invoice.cltemae.CNitCedula,
    },
    vendor: invoice.vendedor.VNombre,
    recentMovements: invoice.movCXC.map((m) => ({
      type: m.MCMovementType,
      amount: roundTo(Number(m.MCValor), 2),
      date: toIsoDateOnly(m.MCFecha),
      paymentMethod: m.MCTipoPago,
      document: m.MCNroDocumento,
    })),
  };
}

export async function lookupClient(
  organizationId: string,
  search: string,
) {
  const term = search.trim();
  if (!term) return null;

  const maybeNumber = Number.parseInt(term, 10);
  const clients = await prisma.cltemae.findMany({
    where: {
      COrganizationId: organizationId,
      OR: [
        { CRazonSocial: { contains: term, mode: "insensitive" } },
        { CNombreCliente: { contains: term, mode: "insensitive" } },
        { CNitCedula: { contains: term, mode: "insensitive" } },
        ...(!Number.isNaN(maybeNumber)
          ? [{ COrgSecuencia: maybeNumber }]
          : []),
      ],
    },
    take: 5,
    select: {
      CId: true,
      COrgSecuencia: true,
      CRazonSocial: true,
      CNombreCliente: true,
      CNitCedula: true,
      CCupoAutorizado: true,
      CAbonos: true,
      CDiasParaVencerFactura: true,
      vendedor: { select: { VNombre: true } },
      ciudad: { select: { nombre: true } },
    },
  });

  if (clients.length === 0) return null;

  const results = await Promise.all(
    clients.map(async (c) => {
      const open = await prisma.facturag.aggregate({
        where: {
          FGOrganizationId: organizationId,
          FGClienteId: c.CId,
          FGSaldo: { gt: 0 },
          FGEstado: { not: EstadoFactura.ANULATED },
        },
        _sum: { FGSaldo: true },
        _count: true,
      });
      const outstanding = Number(open._sum.FGSaldo ?? 0);
      return {
        id: c.CId,
        secuencia: c.COrgSecuencia,
        name: c.CRazonSocial || c.CNombreCliente,
        taxId: c.CNitCedula,
        city: c.ciudad.nombre,
        vendor: c.vendedor?.VNombre ?? null,
        creditLimit: c.CCupoAutorizado,
        daysToDue: c.CDiasParaVencerFactura,
        outstandingBalance: roundTo(outstanding, 2),
        openInvoiceCount: open._count,
        creditAvailable: roundTo(
          Math.max(c.CCupoAutorizado - outstanding, 0),
          2,
        ),
      };
    }),
  );

  return { matches: results };
}

export async function lookupProduct(
  organizationId: string,
  search: string,
  mes: number,
  ano: number,
) {
  const term = search.trim();
  if (!term) return null;

  const maybeCode = Number.parseInt(term, 10);
  const products = await prisma.invcaruni.findMany({
    where: {
      CKOrganizationId: organizationId,
      OR: [
        { CKDescripcion: { contains: term, mode: "insensitive" } },
        ...(!Number.isNaN(maybeCode) ? [{ CKCodigo: maybeCode }] : []),
        ...(!Number.isNaN(maybeCode)
          ? [{ CKOrgSecuencia: maybeCode }]
          : []),
      ],
    },
    take: 5,
    select: {
      CKId: true,
      CKCodigo: true,
      CKDescripcion: true,
      CKOrgSecuencia: true,
      CKPrecioPublico: true,
      CKPrecioVenta1: true,
      CKPorcenMargen: true,
      CKIva: true,
      grupo: { select: { GDescripcion: true } },
      origenPais: { select: { nombre: true } },
      unidadDeMedida: { select: { UMNombre: true } },
    },
  });

  if (products.length === 0) return null;

  const results = await Promise.all(
    products.map(async (p) => {
      const kardex = await prisma.kardex.findMany({
        where: {
          KOrganizationId: organizationId,
          KInvcaruniId: p.CKId,
          KMes: mes,
          KAno: ano,
        },
        select: {
          KExistenciaFin: true,
          KCostoPromedio: true,
          KCostoUltimo: true,
          KExistenciaMin: true,
          almacen: { select: { ALNombre: true } },
        },
      });
      const stock = kardex.reduce(
        (sum, k) => sum + Number(k.KExistenciaFin),
        0,
      );
      const avgCost =
        kardex.length > 0 ? Number(kardex[0]!.KCostoPromedio) : 0;
      return {
        id: p.CKId,
        code: p.CKCodigo,
        secuencia: p.CKOrgSecuencia,
        name: p.CKDescripcion,
        group: p.grupo.GDescripcion,
        origin: p.origenPais.nombre,
        unit: p.unidadDeMedida.UMNombre,
        publicPrice: roundTo(Number(p.CKPrecioPublico), 2),
        salePrice1: roundTo(Number(p.CKPrecioVenta1), 2),
        marginPercent: roundTo(Number(p.CKPorcenMargen), 2),
        ivaPercent: roundTo(Number(p.CKIva), 2),
        period: { mes, ano },
        stockEnding: roundTo(stock, 2),
        avgCost: roundTo(avgCost, 2),
        stockValue: roundTo(stock * avgCost, 2),
        byWarehouse: kardex.map((k) => ({
          warehouse: k.almacen.ALNombre,
          stock: roundTo(Number(k.KExistenciaFin), 2),
          avgCost: roundTo(Number(k.KCostoPromedio), 2),
          lastCost: roundTo(Number(k.KCostoUltimo), 2),
          minStock: k.KExistenciaMin,
        })),
      };
    }),
  );

  return { matches: results };
}
