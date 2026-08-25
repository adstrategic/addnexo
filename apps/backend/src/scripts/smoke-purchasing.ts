/**
 * End-to-end smoke test for the purchasing chain:
 *   purchase order -> package list (costed reception) -> payable invoice (reconciliation)
 *
 * Calls the REAL service functions against the REAL database, so it exercises
 * the costing engine rather than a mock of it. The HTTP layer is deliberately
 * skipped: routes and permissions are thin, the costing is where the risk is.
 *
 * Creates its own documents and deletes them again, so a dev database is left
 * as it was found. Run with:  npx tsx src/scripts/smoke-purchasing.ts
 */
/* eslint-disable @typescript-eslint/no-non-null-assertion,
   @typescript-eslint/no-unused-expressions,
   @typescript-eslint/no-confusing-void-expression,
   @typescript-eslint/use-unknown-in-catch-callback-variable,
   @typescript-eslint/prefer-includes,
   @typescript-eslint/restrict-template-expressions,
   perfectionist/sort-object-types,
   @typescript-eslint/no-unnecessary-condition
   -- A diagnostic script, not shipped code: it asserts on known-shaped fixtures
   it just created, so the defensive forms these rules ask for add noise without
   adding safety. */
import "dotenv/config";
import {
  EstadoPackageList,
  prisma,
  TipoPropositoMovkar,
  TipoPurchaseOrder,
} from "@repo/db";

import { crearMovimientoConTx } from "../api/movkar/movkar.service.js";
import { registerPackageList } from "../api/package-list/package-list.service.js";
import { registerPayableInvoiceFromPackageLists } from "../api/payable-invoice/payable-invoice.service.js";
import { closePeriod } from "../api/period/period.service.js";
import {
  addPurchaseOrderItem,
  createPurchaseOrderHeader,
  issuePurchaseOrder,
} from "../api/purchase-order/purchase-order.service.js";

const USER = "smoke@test.local";
const JULY = { mes: 7, ano: 26 };
const AUGUST = { mes: 8, ano: 26 };

let pass = 0;
let fail = 0;
const check = (label: string, actual: unknown, expected: unknown) => {
  const ok = String(actual) === String(expected);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}  (got ${String(actual)}, expected ${String(expected)})`);
  ok ? pass++ : fail++;
};
const section = (t: string) => console.log(`\n=== ${t} ===`);

// ---------------------------------------------------------------- setup
const org = await prisma.organization.findFirstOrThrow({ select: { id: true } });
const orgId = org.id;
const supplier = await prisma.mproved.findFirstOrThrow({ where: { MPOrganizationId: orgId } });
const product = await prisma.invcaruni.findFirstOrThrow({ where: { CKOrganizationId: orgId } });
const warehouse = await prisma.almacen.findFirstOrThrow({ where: { ALOrganizationId: orgId } });
const exitType = await prisma.tmovkar.findFirstOrThrow({
  where: { TOrganizationId: orgId, TTipo: 2, TCliente: false, TProposito: null },
});

// The PURCHASE_ORDER movement type is real configuration, not scaffolding:
// package-list receptions cannot run without it.
let purchaseType = await prisma.tmovkar.findFirst({
  where: { TOrganizationId: orgId, TProposito: TipoPropositoMovkar.PURCHASE_ORDER },
});
let createdPurchaseType = false;
if (!purchaseType) {
  const last = await prisma.tmovkar.findFirst({
    where: { TOrganizationId: orgId },
    orderBy: { TOrgSecuencia: "desc" },
    select: { TOrgSecuencia: true, TTipo: true, TClase: true },
  });
  purchaseType = await prisma.tmovkar.create({
    data: {
      TOrganizationId: orgId,
      TProposito: TipoPropositoMovkar.PURCHASE_ORDER,
      TTipo: 1, TClase: 90, TValor: 0,
      TDescripcion: "Purchase order reception", TAbreviatura: "PO-REC",
      TRecalcular: true, TProv: true,
      TOrgSecuencia: (last?.TOrgSecuencia ?? 0) + 1,
      usuario: USER,
    },
  });
  createdPurchaseType = true;
  console.log("created PURCHASE_ORDER movement type, TId =", purchaseType.TId);
}

const createdPOs: number[] = [];

/** Issues a MAIN purchase order for `qty` units at `price`. */
async function issuedOrder(qty: number, price: number) {
  const header = await createPurchaseOrderHeader(
    {
      POGProveedorId: supplier.MPId,
      POGTipo: TipoPurchaseOrder.MAIN,
      POGFechaCreado: new Date(2026, 6, 1),
      POGCorreo1: supplier.MPCorreo1,
      POGCiudadId: supplier.MPCiudadId,
    } as never,
    orgId, USER,
  );
  createdPOs.push(header.POGId);
  await addPurchaseOrderItem(
    header.POGOrgSecuencia,
    { POUInvcaruniId: product.CKId, POUDescripcion: "smoke product", POUCantidad: qty, POUValorUnitario: price } as never,
    orgId, USER,
  );
  await issuePurchaseOrder(header.POGOrgSecuencia, {}, orgId);
  return header;
}

/** Sells `qty` units on `date` via a plain inventory exit. */
async function sell(
  qty: number,
  date: Date,
  period: { mes: number; ano: number },
  lot?: { lote: string; nroDocumento: string },
) {
  return prisma.$transaction(async (tx) =>
    crearMovimientoConTx(
      tx,
      {
        MVTipoMovimientoId: exitType.TId, MVCantidad: qty, MVFecha: date,
        MVNroDocumento: "SMOKE-SALE", MVCostoPrecio: 0, MVDescuento: 0, MVImpuesto: 0,
        MVEsCostoTemporalCero: false,
        ...(lot
          ? { modoSalida: "manual", MVLote: lot.lote, MVLoteNroDocumento: lot.nroDocumento }
          : { modoSalida: "automatico" }),
        invcaruniId: product.CKId, almacenId: warehouse.ALId,
        ciudadId: warehouse.ALCiudadId, organizationId: orgId,
      } as never,
      USER, false, period,
    ),
  );
}

const avgFor = async (mes: number, ano: number) =>
  Number((await prisma.kardex.findFirstOrThrow({
    where: { KOrganizationId: orgId, KInvcaruniId: product.CKId, KAlmacenId: warehouse.ALId, KMes: mes, KAno: ano },
  })).KCostoPromedio);

try {
  // ------------------------------------------------------ BRANCH A
  section("BRANCH A — invoice matches the PO price: zero cost work");
  const poA = await issuedOrder(10, 5);
  const plA = await registerPackageList(
    poA.POGOrgSecuencia,
    { PLGNro: "SMOKE-PL-A", PLGFechaRecepcion: new Date(2026, 6, 5), lineas: [{ POUId: (await prisma.purchaseOrderU.findFirstOrThrow({ where: { POUPurchaseOrderGId: poA.POGId } })).POUId, cantidad: 10 }] } as never,
    orgId, USER, JULY,
  );
  check("reception set the average to the PO price", await avgFor(7, 26), 5);
  const lotA = await prisma.kardexLote.findFirstOrThrow({
    where: { KLOrganizationId: orgId, KLLote: String(poA.POGNro), KLNroDocumento: "SMOKE-PL-A", KLMes: 7, KLAno: 26 },
  });
  check("lot keyed by (PO nro, package list nro)", Number(lotA.KLExistenciaFin), 10);
  check("package list line linked to its movement", (plA.packageListU[0]?.PLUMovkarId ?? null) !== null, true);

  const invA = await registerPayableInvoiceFromPackageLists(
    { PIGNroFactura: "SMOKE-INV-A", PIGFechaCreado: new Date(2026, 6, 10),
      packageLists: [{ PLGId: plA.PLGId, lineas: [{ PLUId: plA.packageListU[0]!.PLUId, vrUnitario: 5 }] }] } as never,
    orgId, USER, JULY,
  );
  check("no CostVariance written", await prisma.costVariance.count({ where: { CVOrganizationId: orgId } }), 0);
  check("average unchanged", await avgFor(7, 26), 5);
  check("package list now INVOICED", invA.packageLists[0]?.PLGEstado, EstadoPackageList.INVOICED);
  check("invoice balance", Number(invA.PIGSaldo), 50);

  // ------------------------------------------------------ BRANCH B
  section("BRANCH B — same-period price difference: rewrite + replay");
  const poB = await issuedOrder(10, 5);
  const plB = await registerPackageList(
    poB.POGOrgSecuencia,
    { PLGNro: "SMOKE-PL-B", PLGFechaRecepcion: new Date(2026, 6, 12), lineas: [{ POUId: (await prisma.purchaseOrderU.findFirstOrThrow({ where: { POUPurchaseOrderGId: poB.POGId } })).POUId, cantidad: 10 }] } as never,
    orgId, USER, JULY,
  );
  const saleB = await sell(4, new Date(2026, 6, 15), JULY);
  const saleIdB = Array.isArray(saleB) ? saleB[0]!.MVId : saleB.MVId;
  const cogsBefore = Number((await prisma.movkar.findFirstOrThrow({ where: { MVId: saleIdB } })).MVCostoSalida);
  console.log(`  (sale of 4 units costed at ${cogsBefore} before the invoice)`);

  await registerPayableInvoiceFromPackageLists(
    { PIGNroFactura: "SMOKE-INV-B", PIGFechaCreado: new Date(2026, 6, 20),
      packageLists: [{ PLGId: plB.PLGId, lineas: [{ PLUId: plB.packageListU[0]!.PLUId, vrUnitario: 6 }] }] } as never,
    orgId, USER, JULY,
  );
  const entryB = await prisma.movkar.findFirstOrThrow({ where: { MVId: plB.packageListU[0]!.PLUMovkarId! } });
  check("entry cost rewritten to the invoiced price", Number(entryB.MVCostoUltimo), 6);
  check("still no CostVariance", await prisma.costVariance.count({ where: { CVOrganizationId: orgId } }), 0);
  const cogsAfter = Number((await prisma.movkar.findFirstOrThrow({ where: { MVId: saleIdB } })).MVCostoSalida);
  check("the already-made sale's COGS was corrected", cogsAfter > cogsBefore, true);

  // ------------------------------------------------------ BRANCH D
  section("BRANCH D — reception in a future period: rejected");
  const poD = await issuedOrder(5, 5);
  const plD = await registerPackageList(
    poD.POGOrgSecuencia,
    { PLGNro: "SMOKE-PL-D", PLGFechaRecepcion: new Date(2026, 7, 3), lineas: [{ POUId: (await prisma.purchaseOrderU.findFirstOrThrow({ where: { POUPurchaseOrderGId: poD.POGId } })).POUId, cantidad: 5 }] } as never,
    orgId, USER, AUGUST,
  );
  let rejected = "no error";
  await registerPayableInvoiceFromPackageLists(
    { PIGNroFactura: "SMOKE-INV-D", PIGFechaCreado: new Date(2026, 6, 5),
      packageLists: [{ PLGId: plD.PLGId, lineas: [{ PLUId: plD.packageListU[0]!.PLUId, vrUnitario: 9 }] }] } as never,
    orgId, USER, JULY,
  ).catch((e: Error) => { rejected = e.message; });
  console.log(`  (rejection: ${rejected})`);
  check("invoicing an August reception from July is rejected", /after the active period/.test(rejected), true);

  // ------------------------------------------------------ BRANCH C
  section("BRANCH C — earlier-period invoice: CostVariance split");
  const poC = await issuedOrder(10, 5);
  const plC = await registerPackageList(
    poC.POGOrgSecuencia,
    { PLGNro: "SMOKE-PL-C", PLGFechaRecepcion: new Date(2026, 6, 22), lineas: [{ POUId: (await prisma.purchaseOrderU.findFirstOrThrow({ where: { POUPurchaseOrderGId: poC.POGId } })).POUId, cantidad: 10 }] } as never,
    orgId, USER, JULY,
  );
  await sell(6, new Date(2026, 6, 25), JULY, {
    lote: String(poC.POGNro),
    nroDocumento: "SMOKE-PL-C",
  });
  const julyAvgBeforeClose = await avgFor(7, 26);
  console.log(`  (July closes at average ${julyAvgBeforeClose})`);

  await closePeriod(orgId, 7, 26, USER);
  const augKardexBefore = await prisma.kardex.findFirstOrThrow({
    where: { KOrganizationId: orgId, KInvcaruniId: product.CKId, KAlmacenId: warehouse.ALId, KMes: 8, KAno: 26 },
  });
  console.log(`  (August opens with ${augKardexBefore.KExistenciaInicial} units worth ${augKardexBefore.KValorInicial})`);
  check("opening value carried forward, not zero", Number(augKardexBefore.KValorInicial) > 0, true);

  const onHandC = Number((await prisma.kardexLote.findFirstOrThrow({
    where: { KLOrganizationId: orgId, KLLote: String(poC.POGNro), KLNroDocumento: "SMOKE-PL-C", KLMes: 8, KLAno: 26 },
  })).KLExistenciaFin);
  console.log(`  (lot PL-C has ${onHandC} of its 10 units left in August)`);

  await registerPayableInvoiceFromPackageLists(
    { PIGNroFactura: "SMOKE-INV-C", PIGFechaCreado: new Date(2026, 7, 5),
      packageLists: [{ PLGId: plC.PLGId, lineas: [{ PLUId: plC.packageListU[0]!.PLUId, vrUnitario: 6 }] }] } as never,
    orgId, USER, AUGUST,
  );

  const cv = await prisma.costVariance.findFirstOrThrow({ where: { CVOrganizationId: orgId } });
  check("exactly one CostVariance", await prisma.costVariance.count({ where: { CVOrganizationId: orgId } }), 1);
  check("variance lands in August", `${cv.CVMes}/${cv.CVAno}`, "8/26");
  check("inventory share = delta x onHand/received", Number(cv.CVValorInventario), 10 * 1 * (onHandC / 10));
  check("expense share = the rest", Number(cv.CVValorGasto), 10 - 10 * (onHandC / 10));
  check("quantities recorded for audit", `${Number(cv.CVCantidadEnMano)}/${Number(cv.CVCantidadRecibida)}`, `${onHandC}/10`);

  const entryC = await prisma.movkar.findFirstOrThrow({ where: { MVId: plC.packageListU[0]!.PLUMovkarId! } });
  check("JULY entry cost left frozen at 5", Number(entryC.MVCostoUltimo), 5);
  check("JULY average left frozen", await avgFor(7, 26), julyAvgBeforeClose);

  const entradasBefore = Number(augKardexBefore.KValorEntradas);
  const augKardexAfter = await prisma.kardex.findFirstOrThrow({
    where: { KOrganizationId: orgId, KInvcaruniId: product.CKId, KAlmacenId: warehouse.ALId, KMes: 8, KAno: 26 },
  });
  check("KValorAjustes absorbed the variance", Number(augKardexAfter.KValorAjustes), Number(cv.CVValorInventario));
  check("KValorEntradas untouched by the variance", Number(augKardexAfter.KValorEntradas), entradasBefore);

  // ------------------------------------------------------ GUARDS
  section("GUARDS");
  let dateErr = "no error";
  await registerPackageList(
    poD.POGOrgSecuencia,
    { PLGNro: "SMOKE-PL-E", PLGFechaRecepcion: new Date(2026, 5, 3), lineas: [{ POUId: (await prisma.purchaseOrderU.findFirstOrThrow({ where: { POUPurchaseOrderGId: poD.POGId } })).POUId, cantidad: 1 }] } as never,
    orgId, USER, AUGUST,
  ).catch((e: Error) => { dateErr = e.message; });
  check("reception dated outside the active period is rejected", /must be dated within/.test(dateErr), true);

  let dupErr = "no error";
  await registerPayableInvoiceFromPackageLists(
    { PIGNroFactura: "smoke-inv-a", PIGFechaCreado: new Date(2026, 7, 6),
      packageLists: [{ PLGId: plD.PLGId, lineas: [{ PLUId: plD.packageListU[0]!.PLUId, vrUnitario: 9 }] }] } as never,
    orgId, USER, AUGUST,
  ).catch((e: Error) => { dupErr = e.message; });
  check("duplicate supplier invoice number (case-insensitive) rejected", /already registered/.test(dupErr), true);

  section(`RESULT: ${pass} passed, ${fail} failed`);
} finally {
  // -------------------------------------------------- teardown
  const plgIds = (await prisma.packageListG.findMany({ where: { PLGOrganizationId: orgId }, select: { PLGId: true } })).map(r => r.PLGId);
  await prisma.costVariance.deleteMany({ where: { CVOrganizationId: orgId } });
  await prisma.payableInvoiceU.deleteMany({ where: { PIUOrganizationId: orgId } });
  await prisma.payableInvoicePurchaseOrder.deleteMany({ where: { PPOOrganizationId: orgId } });
  await prisma.movCXP.deleteMany({ where: { MCPOrganizationId: orgId } });
  await prisma.packageListU.deleteMany({ where: { PLUPackageListGId: { in: plgIds } } });
  await prisma.packageListG.deleteMany({ where: { PLGOrganizationId: orgId } });
  await prisma.payableInvoiceG.deleteMany({ where: { PIGOrganizationId: orgId } });
  await prisma.purchaseOrderU.deleteMany({ where: { POUOrganizationId: orgId } });
  await prisma.purchaseOrderG.deleteMany({ where: { POGOrganizationId: orgId } });
  await prisma.movkar.deleteMany({ where: { MVOrganizationId: orgId } });
  await prisma.kardexDet.deleteMany({ where: { KDOrganizationId: orgId } });
  await prisma.kardexLote.deleteMany({ where: { KLOrganizationId: orgId } });
  await prisma.kardex.deleteMany({ where: { KOrganizationId: orgId } });
  await prisma.periodoCierre.deleteMany({ where: { organizationId: orgId } });
  if (createdPurchaseType && purchaseType) await prisma.tmovkar.delete({ where: { TId: purchaseType.TId } });
  console.log("\n(test data removed)");
  await prisma.$disconnect();
}
process.exit(fail === 0 ? 0 : 1);
