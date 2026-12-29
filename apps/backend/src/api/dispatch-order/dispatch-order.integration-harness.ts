/**
 * Shared harness for the dispatch-order integration suites. Runs ONLY against the
 * disposable Postgres started by `pnpm test:dispatch-integration` (localhost:55432).
 *
 * PDF generation, S3, every email sender and the BullMQ queues are replaced with
 * in-memory fakes BEFORE the service is imported: nothing leaves this machine.
 * Requires `node --experimental-test-module-mocks`.
 */
import type { Prisma } from "@repo/db";

import { randomUUID } from "node:crypto";
import { mock } from "node:test";

import {
  DEFAULT_TIMEZONE,
  toDateStringInTimezone,
} from "../../lib/business-dates.js";
import { periodOfIsoDate } from "../period/period-dates.js";

const dbUrl = process.env.DATABASE_URL ?? "";
if (!dbUrl.includes("localhost:55432")) {
  throw new Error(
    "Refusing to run: DATABASE_URL must point to the disposable test DB (localhost:55432).",
  );
}
// Belt and braces: no real email provider or bucket even if a fake is missed.
process.env.RESEND_API_KEY = "";
process.env.RESEND_FROM_EMAIL = "";
process.env.AWS_S3_BUCKET_NAME = "test-bucket-must-not-be-used";
process.env.AWS_ACCESS_KEY_ID = "test";
process.env.AWS_SECRET_ACCESS_KEY = "test";

export const CLIENT_EMAIL = "client@example.test";

// ---------- fakes ----------
export const sentEmails: { fn: string; to: string[] }[] = [];
export const queued: unknown[] = [];

const realEmail = await import("../../lib/email.service.js");
const emailFakes: Record<string, unknown> = {};
for (const [name, value] of Object.entries(realEmail)) {
  emailFakes[name] =
    typeof value === "function" && name.startsWith("send")
      ? (emails: unknown) => {
          const to = Array.isArray(emails)
            ? (emails as string[])
            : [String(emails)];
          sentEmails.push({ fn: name, to });
          return Promise.resolve({
            permanentFailures: [],
            success: to,
            transientFailures: [],
          });
        }
      : value;
}
mock.module("../../lib/email.service.js", { namedExports: emailFakes });

const realDocs = await import("../documents/documents.service.js");
mock.module("../documents/documents.service.js", {
  namedExports: {
    ...realDocs,
    deleteS3ObjectsBestEffort: () => Promise.resolve(),
    putDispatchOrderEmittedAutoPdfBufferToS3: () =>
      Promise.resolve({
        DOCFileSize: 8,
        DOCMimeType: "application/pdf",
        DOCOriginalFileName: "fake.pdf",
        s3Key: `fake/${randomUUID()}.pdf`,
        systemFileName: "fake.pdf",
      }),
    uploadDocument: () => Promise.resolve([]),
  },
});

mock.module("./pdf/dispatch-order-pdf.service.js", {
  namedExports: {
    buildDispatchOrderPdfPayload: () => Promise.resolve({}),
    generateDispatchOrderDocument: () =>
      Promise.resolve({ pdfBuffer: Buffer.from("%PDF-fake"), pickList: {} }),
    generateDispatchOrderPDF: () => Promise.resolve(Buffer.from("%PDF-fake")),
  },
});

mock.module("../invoices/pdf/invoice-pdf.service.js", {
  namedExports: {
    buildInvoicePdfPayload: () => Promise.resolve({}),
    generateInvoicePDF: () => Promise.resolve(Buffer.from("%PDF-fake")),
  },
});

const fakeQueue = {
  add: (...args: unknown[]) => {
    queued.push(args);
    return Promise.resolve();
  },
};
mock.module("../../queue/queues.js", {
  namedExports: {
    authEmailQueue: fakeQueue,
    emailStatementQueue: fakeQueue,
    outboxProcessQueue: fakeQueue,
  },
});

export const service = await import("./dispatch-order.service.js");
export const { prisma } = await import("@repo/db");
const movkar = await import("../movkar/movkar.service.js");
export const reservationsService =
  await import("../reservations/reservations.service.js");
export const periodService = await import("../period/period.service.js");

interface Period {
  ano: number;
  mes: number;
}

// ---------- fixtures ----------
/** The seeded organization has no timezone, so it runs on the default one. */
export const PERIOD: Period = periodOfIsoDate(
  toDateStringInTimezone(new Date(), DEFAULT_TIMEZONE),
);
export const PREV_PERIOD: Period =
  PERIOD.mes === 1
    ? { ano: PERIOD.ano - 1, mes: 12 }
    : { ano: PERIOD.ano, mes: PERIOD.mes - 1 };
/** A date inside the previous month (for stock seeded there). */
export const PREV_DATE = new Date(
  Date.UTC(2000 + PREV_PERIOD.ano, PREV_PERIOD.mes - 1, 10),
);
export const USER = "tester";

export const ctx = {
  adjInTypeId: 0,
  adjOutTypeId: 0,
  almacenId: 0,
  ciudadId: 0,
  clienteId: 0,
  dispatchTypeId: 0,
  grupoId: 0,
  org: "",
  paisId: 0,
  umId: 0,
  vendedorId: 0,
};

export async function seed(): Promise<void> {
  const org = await prisma.organization.create({
    data: {
      createdAt: new Date(),
      id: randomUUID(),
      name: "Test Org",
      slug: `test-${randomUUID().slice(0, 8)}`,
    },
  });
  ctx.org = org.id;
  const pais = await prisma.pais.create({
    data: { codigo: `U${randomUUID().slice(0, 3)}`, nombre: "USA" },
  });
  const estado = await prisma.estado.create({
    data: { nombre: "FL", paisId: pais.id },
  });
  const ciudad = await prisma.ciudad.create({
    data: { estadoId: estado.id, nombre: "Miami" },
  });
  ctx.paisId = pais.id;
  ctx.ciudadId = ciudad.id;
  const almacen = await prisma.almacen.create({
    data: {
      ALCiudadId: ciudad.id,
      ALDireccion: "1 Warehouse Way",
      ALNombre: "Main",
      ALOrganizationId: org.id,
      ALOrgSecuencia: 1,
      ALResponsable: "Boss",
      ALTelefono: "1",
      usuario: USER,
    },
  });
  ctx.almacenId = almacen.ALId;
  const grupo = await prisma.invgrupos.create({
    data: {
      GDescripcion: "G",
      GNro: 1,
      GOrganizationId: org.id,
      GOrgSecuencia: 1,
      usuario: USER,
    },
  });
  ctx.grupoId = grupo.GId;
  const um = await prisma.unidadMedida.create({
    data: {
      UMDescripcion: "Box",
      UMNombre: "BOX",
      UMOrganizationId: org.id,
      UMOrgSecuencia: 1,
      usuario: USER,
    },
  });
  ctx.umId = um.UMId;
  const cliente = await prisma.cltemae.create({
    data: {
      CCiudadId: ciudad.id,
      CCorreo1: CLIENT_EMAIL,
      CDiasParaVencerFactura: 30,
      CDireccion: "2 Client St",
      CFechaIngreso: new Date(),
      CNitCedula: "1",
      CNombreCliente: "Test Client",
      COrganizationId: org.id,
      COrgSecuencia: 1,
      CRazonSocial: "Test Client",
      CRecordatorioPostVencido: 0,
      CTelefono1: "1",
      usuario: USER,
    },
  });
  ctx.clienteId = cliente.CId;
  const vendedor = await prisma.vendedor.create({
    data: {
      usuario: USER,
      VCorreo: "seller@example.test",
      VNitCedula: "1",
      VNombre: "Seller",
      VOrganizationId: org.id,
      VOrgSecuencia: 1,
      VTelefono: "1",
    },
  });
  ctx.vendedorId = vendedor.VId;

  const types = [
    {
      TCliente: true,
      TDescripcion: "Dispatch",
      TProposito: "DISPATCH_ORDER" as const,
      TTipo: 2,
    },
    {
      TDescripcion: "Dispatch return",
      TProposito: "DISPATCH_ORDER_DEVOLUCION" as const,
      TTipo: 1,
    },
    {
      TDescripcion: "Dispatch void",
      TProposito: "DISPATCH_ORDER_ANULACION" as const,
      TTipo: 1,
    },
    {
      TAjusteInventario: true,
      TDescripcion: "Adjustment in",
      TRecalcular: true,
      TTipo: 1,
    },
    { TAjusteInventario: true, TDescripcion: "Adjustment out", TTipo: 2 },
  ];
  let i = 0;
  for (const t of types) {
    i++;
    const row = await prisma.tmovkar.create({
      data: {
        TAbreviatura: `T${String(i)}`,
        TAjusteInventario: t.TAjusteInventario ?? false,
        TClase: i,
        TCliente: t.TCliente ?? false,
        TDescripcion: t.TDescripcion,
        TOrganizationId: org.id,
        TOrgSecuencia: i,
        TProposito: "TProposito" in t ? t.TProposito : null,
        TRecalcular: t.TRecalcular ?? false,
        TTipo: t.TTipo,
        usuario: USER,
      },
    });
    if (t.TDescripcion === "Dispatch") ctx.dispatchTypeId = row.TId;
    if (t.TDescripcion === "Adjustment in") ctx.adjInTypeId = row.TId;
    if (t.TDescripcion === "Adjustment out") ctx.adjOutTypeId = row.TId;
  }
}

export interface Product {
  id: number;
  lots: { doc: string; lote: string }[];
}

let productSeq = 0;
/** A product with the given lots of stock, each lot with its own package list. */
export async function makeProduct(
  lots: { cost?: number; qty: number }[],
  period: Period = PERIOD,
  date: Date = new Date(),
): Promise<Product> {
  productSeq++;
  const product = await prisma.invcaruni.create({
    data: {
      CKCodigo: productSeq,
      CKDescripcion: `Product ${String(productSeq)}`,
      CKGrupoId: ctx.grupoId,
      CKOrganizationId: ctx.org,
      CKOrgSecuencia: productSeq,
      CKOrigenId: ctx.paisId,
      CKPorcenMargen: 0,
      CKPrecioPublico: 10,
      CKPrecioVenta1: 10,
      CKPrecioVenta2: 10,
      CKUnidadMedidaId: ctx.umId,
      usuario: USER,
    },
  });
  const created: { doc: string; lote: string }[] = [];
  let n = 0;
  for (const lot of lots) {
    n++;
    const lote = `L${String(productSeq)}-${String(n)}`;
    const doc = `PL${String(productSeq)}-${String(n)}`;
    await prisma.$transaction((tx) =>
      movkar.crearMovimientoConTx(
        tx,
        {
          almacenId: ctx.almacenId,
          ciudadId: ctx.ciudadId,
          invcaruniId: product.CKId,
          MVCantidad: lot.qty,
          MVClienteId: null,
          MVCostoPrecio: lot.cost ?? 4,
          MVCostoSalida: 0,
          MVDescuento: 0,
          MVEsCostoTemporalCero: false,
          MVFecha: date,
          MVImpuesto: 0,
          MVLote: lote,
          MVNroDocumento: doc,
          MVProveedorId: null,
          MVTipoMovimientoId: ctx.adjInTypeId,
          organizationId: ctx.org,
        } as never,
        USER,
        false,
        period,
      ),
    );
    created.push({ doc, lote });
  }
  return { id: product.CKId, lots: created };
}

export async function newOrder(): Promise<number> {
  const order = await service.createDispatchOrderHeader(
    {
      DOGCiudadId: ctx.ciudadId,
      DOGClienteId: ctx.clienteId,
      DOGCorreo1: CLIENT_EMAIL,
      DOGDireccionEntrega: "2 Client St",
      DOGFechaCreado: new Date(),
      DOGTelefono1: "1",
      DOGTipo: 1,
      DOGVendedorId: ctx.vendedorId,
      DOGZona: 0,
    } as never,
    ctx.org,
    USER,
  );
  return order.DOGOrgSecuencia;
}

export const addItem = (
  seq: number,
  productId: number,
  lot: { doc: string; lote: string },
  qty: number,
  price = 10,
  period: Period = PERIOD,
) =>
  service.addDispatchOrderItem(
    seq,
    {
      DOUCantidad: qty,
      DOUDescuento: 0,
      DOUInvcaruniId: productId,
      DOULote: lot.lote,
      DOUNroDocumento: lot.doc,
      DOUTieneImpuesto: false,
      DOUVrUnitario: price,
    } as never,
    "MANUAL",
    ctx.org,
    USER,
    period,
  );

export const addFifoItem = (
  seq: number,
  productId: number,
  qty: number,
  price = 10,
) =>
  service.addDispatchOrderItem(
    seq,
    {
      DOUCantidad: qty,
      DOUDescuento: 0,
      DOUInvcaruniId: productId,
      DOUTieneImpuesto: false,
      DOUVrUnitario: price,
    } as never,
    "AUTOMATICO",
    ctx.org,
    USER,
    PERIOD,
  );

export const emit = (seq: number, period: Period = PERIOD) =>
  service.emitInvoice(seq, ctx.org, {} as never, period, [CLIENT_EMAIL]);
export const dispatch = (seq: number, period: Period = PERIOD) =>
  service.dispatchOrder(seq, [], ctx.org, USER, period);
export const reemit = (seq: number, emails?: string[]) =>
  service.regenerateEmittedDispatchOrderPdf(seq, ctx.org, USER, PERIOD, emails);
export const updateItem = (
  seq: number,
  itemId: number,
  data: Record<string, unknown>,
) =>
  service.updateDispatchOrderItem(
    seq,
    itemId,
    data as never,
    ctx.org,
    USER,
    PERIOD,
  );
export const deleteItem = (seq: number, itemId: number) =>
  service.deleteDispatchOrderItem(seq, itemId, ctx.org, USER, PERIOD);
export const voidOrder = (seq: number) =>
  service.anularDispatchOrder(seq, ctx.org, USER, PERIOD, "test");

/** Manual exit (inventory adjustment) from one or more lot lines. */
export const manualExit = (
  productId: number,
  lines: { cantidad: number; lot: { doc: string; lote: string } }[],
) =>
  prisma.$transaction((tx) =>
    movkar.crearMovimientoConTx(
      tx,
      {
        almacenId: ctx.almacenId,
        ciudadId: ctx.ciudadId,
        invcaruniId: productId,
        lotesManual: lines.map((l) => ({
          cantidad: l.cantidad,
          lote: l.lot.lote,
          nroDocumento: l.lot.doc,
        })),
        modoSalida: "manual",
        MVCantidad: lines.reduce((sum, l) => sum + l.cantidad, 0),
        MVClienteId: null,
        MVCostoPrecio: 0,
        MVCostoSalida: 0,
        MVDescuento: 0,
        MVEsCostoTemporalCero: false,
        MVFecha: new Date(),
        MVImpuesto: 0,
        MVNroDocumento: `ADJ-${randomUUID().slice(0, 6)}`,
        MVProveedorId: null,
        MVTipoMovimientoId: ctx.adjOutTypeId,
        organizationId: ctx.org,
      } as never,
      USER,
      false,
      PERIOD,
    ),
  );

/** Automatic (FIFO) exit, no lot chosen. */
export const fifoExit = (productId: number, qty: number) =>
  prisma.$transaction((tx) =>
    movkar.crearMovimientoConTx(
      tx,
      {
        almacenId: ctx.almacenId,
        ciudadId: ctx.ciudadId,
        invcaruniId: productId,
        MVCantidad: qty,
        MVClienteId: null,
        MVCostoPrecio: 0,
        MVCostoSalida: 0,
        MVDescuento: 0,
        MVEsCostoTemporalCero: false,
        MVFecha: new Date(),
        MVImpuesto: 0,
        MVNroDocumento: `FIFO-${randomUUID().slice(0, 6)}`,
        MVProveedorId: null,
        MVTipoMovimientoId: ctx.adjOutTypeId,
        organizationId: ctx.org,
      } as never,
      USER,
      false,
      PERIOD,
    ),
  );

export const getOrder = (
  seq: number,
): Promise<
  Prisma.DispatchOrderGGetPayload<{ include: { dispatchOrderU: true } }>
> =>
  prisma.dispatchOrderG.findUniqueOrThrow({
    include: { dispatchOrderU: { orderBy: { DOUId: "asc" } } },
    where: {
      DOGOrganizationId_DOGOrgSecuencia: {
        DOGOrganizationId: ctx.org,
        DOGOrgSecuencia: seq,
      },
    },
  });

/** On-hand units of a lot in a period (default: current). */
export async function stock(
  productId: number,
  lote: string,
  period: Period = PERIOD,
): Promise<number> {
  const kl = await prisma.kardexLote.findFirstOrThrow({
    where: {
      KLAno: period.ano,
      KLInvcaruniId: productId,
      KLLote: lote,
      KLMes: period.mes,
      KLOrganizationId: ctx.org,
    },
  });
  return Number(kl.KLExistenciaFin);
}

export async function reservations(seq: number) {
  const o = await getOrder(seq);
  return prisma.inventoryReservation.findMany({
    orderBy: { IRId: "asc" },
    where: { dispatchOrderU: { DOUDispatchOrderGId: o.DOGId } },
  });
}
export const activeReservations = async (seq: number) =>
  (await reservations(seq)).filter((r) => r.IREstado === "ACTIVE");

export async function orderMovements(seq: number, typeId?: number) {
  const o = await getOrder(seq);
  return prisma.movkar.findMany({
    where: {
      MVNroDocumento: String(o.DOGNro),
      MVOrganizationId: ctx.org,
      ...(typeId ? { MVTipoMovimientoId: typeId } : {}),
    },
  });
}
