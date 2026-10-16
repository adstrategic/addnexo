# Purchase Orders → Package Lists → Payable Invoices — Backend Reference

Reference document for re-implementing this feature set on a newer version of this project.
**Backend only.** Frontend is deliberately out of scope and will be documented separately.

Everything described here lives in `apps/backend`. Paths are relative to the repo root.

---

## 1. What the three modules are

| Module | Physical meaning | Touches inventory? | Touches money? |
|---|---|---|---|
| **Purchase Order** (`purchase_order_g` / `_u`) | The document you send the supplier: "ship me these goods at these prices" | No | No (prices are *negotiated*, not booked) |
| **Package List** (`package_list_g` / `_u`) | The physical reception. What actually arrived in the warehouse | **Yes** — creates costed kardex entries | No |
| **Payable Invoice** (`payable_invoice_g` / `_u`) | The supplier's own invoice document | **Indirectly** — corrects the cost the goods entered at | **Yes** — creates the accounts-payable balance |

The chain is: **PO issued → goods arrive (package list, costed at the PO price) → supplier invoice arrives (confirms or corrects that price, and creates the payable).**

### 1.1 The core design decision

The single most important idea in the whole design:

> **Goods enter inventory at the purchase order's negotiated unit price, at the moment they physically arrive — not at zero cost, and not when the invoice shows up.**

Why this matters:

- Inventory is valued correctly from day one. You can sell received goods before the supplier invoice arrives and COGS is still right.
- The payable invoice is then a *reconciliation*, not the costing event. In the common case (supplier bills exactly what was negotiated) **the invoice does zero cost work** — no replays, no writes to the kardex.
- Only a price *difference* triggers cost machinery.

> ⚠️ **Stale comment warning when you port:** `apps/backend/src/scripts/seed-purchase-order-movement-type.ts` still has a docstring describing the *old* design ("ZERO-COST inventory entries… real cost is set later"). That is no longer true. The code is correct; the comment is not. Fix it when you copy the file.

### 1.2 MAIN vs SECONDARY purchase orders

`TipoPurchaseOrder` has two values, and they behave like two different documents:

| | `MAIN` | `SECONDARY` |
|---|---|---|
| What it buys | Physical goods (catalog products) | Services attached to a MAIN order — freight, customs, inspection |
| Items reference | `POUInvcaruniId` (product catalog) — **required** | `POUCatalogoGastosId` (expense catalog) — optional; product **forbidden** |
| Parent | none | `POGParentPurchaseOrderId` → a MAIN order — **required** |
| Package lists | Yes, 1..N | **Never** |
| Invoicing path | From the Payable Invoices module, by selecting package lists | Directly from the PO |
| Invoice touches inventory | Yes (reconciliation) | No |
| Invoices per PO | Many (one per group of package lists) | Exactly one |

### 1.3 Cardinalities

```
PurchaseOrderG (MAIN) 1 ──── N PackageListG      (a PO can be received in several shipments)
PackageListG          N ──── 1 PayableInvoiceG   (one invoice can cover several package lists)
PackageListG          1 ──── 1 PayableInvoiceG   (a package list is covered by AT MOST ONE invoice)
PayableInvoiceG       N ──── N PurchaseOrderG    (via PayableInvoicePurchaseOrder join)
PurchaseOrderG (SEC.) 1 ──── 1 PayableInvoiceG   (direct FK: PIGPurchaseOrderGId)
```

**A package list is the atomic invoicing unit.** You cannot invoice half a package list, and you cannot invoice one package list across two invoices. This constraint is what makes the reconciliation math tractable.

An invoice may span multiple purchase orders, but **only of the same supplier**.

---

## 2. Prisma schema

All models live in one file: **`apps/backend/prisma/schema/business.prisma`**, in the section starting at the `MÓDULO: ÓRDENES DE COMPRA` banner.

### 2.1 Enums

`business.prisma:1427-1454`

```prisma
enum EstadoPurchaseOrder  { DRAFT  ISSUED }
enum TipoPurchaseOrder    { MAIN   SECONDARY }
enum EstadoPayableInvoice { ACTIVE PAID   VOIDED }
enum EstadoPackageList    { PENDING_INVOICE  INVOICED }
```

Plus two enums that live elsewhere in the same file but are needed:

- `TipoPropositoMovkar` (`business.prisma:622`) — needs the `PURCHASE_ORDER` member.
- `MovCXPType` (`business.prisma:646`) — `PAYMENT | CREDIT_NOTE | DEBIT_NOTE`.

Note there is **no VOID state on a purchase order** even though `auth-config.ts` grants a `purchaseOrder: ["void"]` permission. The permission is declared but unused. Same for `payableInvoice: ["void"]` — `VOIDED` exists on the enum and is *checked* (movements are blocked on a voided invoice) but nothing in the codebase ever *sets* it. Decide when porting whether you want to implement voiding or drop the permission.

### 2.2 Models and the fields that carry the logic

| Model | Line | Fields that matter most |
|---|---|---|
| `PurchaseOrderG` | `business.prisma:1457` | `POGTipo`, `POGParentPurchaseOrderId`, `POGEstado`, `POGNro` (used as the kardex **lot**), `POGCiudadId` (required to receive), `POGCorreo1/2` (per-PO editable supplier email), the four free-text negotiated-terms fields printed on the PDF |
| `PurchaseOrderU` | `business.prisma:1521` | `POUInvcaruniId` (MAIN), `POUCatalogoGastosId` (SECONDARY), `POUCantidad`, `POUValorUnitario` **— the negotiated price that becomes the inventory cost** |
| `PackageListG` | `business.prisma:1639` | `PLGNro` **String** (transcribed from the physical document, e.g. `"PL-2026-04A"`), `PLGEstado`, `PLGPayableInvoiceId`, `PLGFechaRecepcion` |
| `PackageListU` | `business.prisma:1676` | `PLUCantidad` (received qty), **`PLUMovkarId`** — plain `Int?` column, *not* a relation; the link to the kardex entry the reception created |
| `PayableInvoiceG` | `business.prisma:1554` | `PIGNroFactura` (supplier's own number), `PIGSaldo` (running balance), `PIGPurchaseOrderGId` **null for MAIN invoices** |
| `PayableInvoiceU` | `business.prisma:1597` | `PIUVrUnitario`, `PIUVrNeto`, `PIUMovkarId`, `PIUPackageListUId`, `catalogoGastosCGId` |
| `CostVariance` | `business.prisma:1723` | The whole late-invoice mechanism — see §4.4 |
| `PayableInvoicePurchaseOrder` | `business.prisma:1764` | M:N traceability join |
| `MovCXP` + 4 payment-detail models | `business.prisma:2097-2218` | Accounts-payable ledger, exact mirror of `MovCXC` |

### 2.3 Uniqueness constraints (all of them)

```prisma
PurchaseOrderG   @@unique([POGOrganizationId, POGOrgSecuencia])
                 @@unique([POGOrganizationId, POGNro])
PackageListG     @@unique([PLGOrganizationId, PLGOrgSecuencia])
                 @@unique([PLGOrganizationId, PLGNro])       // org-wide, NOT per-PO
PayableInvoiceG  @@unique([PIGOrganizationId, PIGOrgSecuencia])
                 @@unique([PIGOrganizationId, PIGNro])
CostVariance     @@unique([CVPayableInvoiceUId])             // idempotency guard
PayableInvoicePurchaseOrder @@unique([PPOPayableInvoiceId, PPOPurchaseOrderGId])
MovCXP           @@unique([MCPOrganizationId, MCPPayableInvoiceId, MCPSecuencia])
```

**`PIGNroFactura` uniqueness per supplier is enforced in application code only** (`assertSupplierInvoiceNumberIsUnique`, `payable-invoice.service.ts:314`) — there is no DB constraint. It's a case-insensitive check. Consider adding a DB-level unique index on the new project.

### 2.4 The two numbering fields on every header

Every header carries **two** numbers, and they are not the same thing:

- **`*OrgSecuencia`** — internal, org-wide autoincrement. This is what URLs use (`/purchase-orders/:secuencia`). Never shown as the document number.
- **`*Nro`** — the business document number. For PO and payable invoice it is also an org-wide autoincrement Int. For **package lists it is a user-supplied String**, because it's transcribed from the physical packing document.

Both are computed with `findFirst({ orderBy: { …: "desc" } }) + 1` inside the transaction. This is a **read-modify-write race** under concurrency; it is protected only by the unique constraint (the loser gets a P2002 and must retry). If you have real concurrency on the new project, replace this with a sequence table or a DB sequence.

---

## 3. Lifecycles

### 3.1 Purchase order

```
[create header] ──> DRAFT ──(issue)──> ISSUED ──(reissue)──> ISSUED
                      │                   │
                   editable            items editable ONLY until the
                   deletable           first package list is registered
```

- `DRAFT`: header editable, items editable, order deletable.
- `ISSUED`: header frozen. Items still editable **only while `packageLists.length === 0`** — because a reception references PO lines and was costed from `POUValorUnitario`. After the first reception, items are locked.
- Editing items on an ISSUED order should be followed by a **re-issue** (regenerates the PDF and re-emails the supplier). Nothing forces this; it's a workflow convention.
- There is no cancel/void.

### 3.2 Package list

```
[register] ──> PENDING_INVOICE ──(covered by an invoice)──> INVOICED
```

One-way. No un-invoicing, no deletion, no editing. A package list is immutable once created — it already wrote kardex movements.

### 3.3 Payable invoice

```
[register] ──> ACTIVE ──(balance reaches 0 via payments)──> PAID
                  │
                  └──> VOIDED   (enum exists; no code path sets it)
```

- `PAID` is set only by `registrarPagoPayable` when `nuevoSaldo <= 0`; it also stamps `PIGFechaPago`.
- Credit notes reduce the balance but **deliberately do not flip to PAID** (`payable-invoice.service.ts:1074`).
- `PAID` and `VOIDED` both block further movements.

---

## 4. The calculations

This is the part worth reading twice.

### 4.1 Purchase order — no calculation at all

The PO stores `POUCantidad` and `POUValorUnitario` and does nothing with them. The only arithmetic is in the PDF builder:

`apps/backend/src/api/purchase-order/pdf/purchase-order-pdf.service.ts:53-65`

```ts
const quantity  = Number(item.POUCantidad ?? 1);   // SECONDARY lines have no qty → 1
const unitPrice = Number(item.POUValorUnitario ?? 0);
amount = quantity * unitPrice;
total  = Σ amount;
```

No money is booked. Issuing a PO does not create a payable, does not reserve stock, does not touch the kardex.

### 4.2 Package list — the costed reception

`apps/backend/src/api/package-list/package-list.service.ts:128-298` (`registrarPackageList`).

For each reception line it calls `crearMovimientoConTx` (`movkar.service.ts:489`) with:

```ts
{
  MVTipoMovimientoId: <Tmovkar where TProposito = PURCHASE_ORDER>,   // an ENTRY (TTipo = 1)
  MVCantidad:         line.cantidad,                                  // what physically arrived
  MVCostoPrecio:      item.POUValorUnitario,   // ← the negotiated price IS the inventory cost
  MVLote:             String(purchaseOrder.POGNro),   // lot  = PO number
  MVNroDocumento:     packageList.PLGNro,             // doc  = package list number
  MVFecha:            data.PLGFechaRecepcion,
  MVProveedorId:      purchaseOrder.POGProveedorId,
  MVEsCostoTemporalCero: false,
  invcaruniId, almacenId, ciudadId: purchaseOrder.POGCiudadId,
  mes, ano,                                    // ← from the user's ACTIVE PERIOD, not from the date
}
```

`procesarEntrada` inside movkar then does the normal weighted-average work: it creates the `Movkar` row, a `KardexDet`, a `KardexLote` keyed by `(lote, nroDocumento)`, and recalculates `KCostoPromedio`. The resulting `MVId` is stored on `PackageListU.PLUMovkarId` — **that column is the anchor for everything the invoice later does.**

**The lot key `(PO number, package-list number)` is load-bearing.** It is how the invoice later asks "how many units of *this specific reception* are still on hand?" (`obtenerExistenciaLoteRecepcion`, `movkar.service.ts:2614`). Every reception gets its own `KardexLote` row.

`PLGNro` uniqueness matters for the same reason: two receptions sharing a document number would collide into one lot.

**Over-receiving is allowed by design.** The package list records what physically arrived even if it exceeds `POUCantidad`. There is no check.

### 4.3 Payable invoice — line and header math

**SECONDARY path** (`registrarPayableInvoice`, `payable-invoice.service.ts:341`) — service amounts, no quantities:

```
lineNet    = round2(vrUnitario)          // the amount IS the unit value; no qty multiplication
total      = round2(Σ lineNet)
PIGValorTotalNeto = PIGValorTotalBruto = PIGSaldo = total
PIGTotalIVA = 0                          // payable invoices carry no tax of their own
```

**MAIN path** (`registrarPayableInvoiceFromPackageLists`, `payable-invoice.service.ts:490`) — priced per package-list item:

```
lineNet = round2(PLUCantidad × invoicedUnitPrice)    // qty is the RECEIVED qty, never the ordered qty
total   = round2(Σ lineNet)
```

Note the quantity is **`PLUCantidad` (received)**, always. The ordered quantity is only snapshotted onto `PIUCantidadPedida` for display. The user prices the goods; they cannot change the quantity.

Rounding helper — `payable-invoice.utils.ts:5`:
```ts
const round2 = (n: number) => Math.round(n * 100) / 100;
```
Applied at every line and again at the header sum.

### 4.4 The reconciliation — the heart of the module

`payable-invoice.service.ts:679-815`. For every invoice line that prices a reception:

```
receptionPrice = round2(Movkar.MVCostoUltimo)        // what the goods actually entered at
invoicedPrice  = round2(line.vrUnitario)
```

Then a **three-way branch**:

#### Branch A — prices match → do nothing

```ts
if (round2(vrUnitario) === precioRecepcion) continue;
```

No kardex writes, no replay, no variance. This is the common case and it is free. The entries were already correct.

#### Branch B — prices differ, reception is in the **active period** → rewrite and replay

```ts
await actualizarCostoEntradaConTx(tx, orgId, PLUMovkarId, vrUnitario, mes, ano, { skipReplay: true });
```

`actualizarCostoEntradaConTx` (`movkar.service.ts:2475`) overwrites `Movkar.MVCostoUltimo` with the invoiced price and clears `MVEsCostoTemporalCero`. **It writes the source cost only** — every derived number comes from the replay.

`skipReplay: true` is passed because the invoice batches replays: each touched `(product, warehouse)` pair is collected into `replayKeys` and replayed **exactly once** at the end (`payable-invoice.service.ts:806-815`). Replaying per line would be O(lines) full-period walks.

The replay (`recomputarCostosPeriodo`, `movkar.service.ts:1953`) walks the whole period chronologically and recomputes averages **and the COGS of exits already made from that stock** — so a sale that happened before the invoice arrived gets its cost corrected.

#### Branch C — prices differ, reception is in an **earlier period** → `CostVariance`

The reception's period is already reported and must stay frozen. So the difference is recognised in the *active* period instead, split in two.

**The split math** (`payable-invoice.service.ts:745-790`):

```
deltaTotal        = round2(qtyReceived × (invoicedPrice − receptionPrice))

// 1. Seed the active period's kardex FIRST — a period that saw no movement for
//    this product has no lot rows, which would read as zero units on hand for
//    stock that is physically in the warehouse.
await asegurarKardexPeriodo(tx, orgId, invcaruniId, almacenId, mes, ano, usuario)

// 2. How many units OF THIS RECEPTION LOT are still on hand in the active period
onHand            = obtenerExistenciaLoteRecepcion(… KLLote = PO nro, KLNroDocumento = PL nro …)
onHandCosteable   = min(max(onHand, 0), qtyReceived)

// 3. Split
CVValorInventario = round2(deltaTotal × onHandCosteable / qtyReceived)   // units we still own
CVValorGasto      = round2(deltaTotal − CVValorInventario)               // units already sold
```

- **`CVValorInventario`** is the only value the replay consumes. It raises (or lowers) the active period's average cost.
- **`CVValorGasto`** is *recorded and never averaged*. Those units were sold in a period that can no longer be re-costed; folding the value back in would overstate remaining stock by exactly that amount. It is a pure P&L purchase-price-variance figure.

`CVFecha` is `clampToPeriod(PIGFechaCreado, mes, ano)` (`payable-invoice.service.ts:301`) so the variance always has a well-defined position in the period's chronological replay — never before the 1st, never after the last day.

`CVCantidadEnMano` / `CVCantidadRecibida` persist the quantities the split was derived from, purely for auditability.

**Why the split is computed once and stored** rather than recomputed on each replay: on-hand quantity changes over time. Recomputing would make the recognised value drift every time the period is replayed. The schema comment at `business.prisma:1708-1722` says this explicitly.

#### Branch D — reception is in a **future** period → hard error

```
"The reception for "X" (package list #N) belongs to <period>, which is after the
 active period. Switch to that period or a later one to register this invoice."
```

#### How the replay consumes a CostVariance

`recomputarCostosPeriodo` (`movkar.service.ts:1953-2190`) merges variances into its walk:

1. Loads all `Movkar` rows of the period **and** all `CostVariance` rows of the period.
2. Builds a single `timeline`, sorted by date; **on the same date, variances settle after movements** (they correct value already in the pool) — `movkar.service.ts:2060-2067`.
3. On a variance event (`movkar.service.ts:2168-2189`):
   ```
   valorCosteado      += CVValorInventario     // value moves
   periodoValorAjustes += CVValorInventario     // tracked apart from KValorEntradas —
                                                // no goods arrived, so reporting it as an
                                                // "input" would show value against 0 units
   existenciaCosteada  unchanged                // units NEVER move
   if (existenciaCosteada > 0)
       lastCostoPromedio = round2(valorCosteado / existenciaCosteada)
   ```

A `CostVariance` is deliberately **not** a `Movkar` row: it carries value but never units, so it must never appear in kardex movement listings.

**This is why both branches converge:** whichever path ran, the invoice ends by replaying each touched `(product, warehouse)` once, so `KCostoPromedio` is produced the same way in both cases.

### 4.5 Accounts-payable balance math

`payable-invoice.utils.ts:109-117`:

```ts
calcularNuevoSaldo(saldoActual, valor, direccion) =
    round2(direccion === "reduce" ? saldo − monto : saldo + monto)
```

| Movement | `MovCXPType` | Direction | Flips to PAID? |
|---|---|---|---|
| Payment | `PAYMENT` | reduce | **yes**, when `nuevoSaldo <= 0` (also stamps `PIGFechaPago`) |
| Credit note | `CREDIT_NOTE` | reduce | no |
| Debit note | `DEBIT_NOTE` | increase | no |

Payments carry a `TipoPago` and, depending on it, one of four detail rows (`WalletPaymentCXP`, `CreditCardPaymentCXP`, `TransferPaymentCXP`, `CheckPaymentCXP`). Notes are always written with `TipoPago.CREDITO`.

There is **no overpayment guard** — a payment larger than the balance is accepted and drives the balance negative before flipping to PAID. Mirror of the receivable side; decide whether to keep it.

### 4.6 Transaction boundaries

Everything in `registrarPayableInvoiceFromPackageLists` runs in **one interactive transaction with a 60 s timeout** (`payable-invoice.service.ts:835`) — invoice header, lines, traceability rows, cost rewrites, variances, period replays, and package-list status flips succeed or fail together. The extended timeout is because the replay loop touches every later exit of each product.

`registrarPackageList` is likewise a single transaction covering the header, all lines, and all kardex movements.

---

## 5. Validations — complete list

### 5.1 Zod schemas (request shape)

| Schema | File | Notable rules |
|---|---|---|
| `crearPurchaseOrderHeaderSchema` | `purchase-order.validator.ts:103` | `.refine` — SECONDARY requires `POGParentPurchaseOrderId`; `POGCorreo1` must be a valid email; phone regex `^\+?[1-9]\d{1,14}$`; varchar caps mirror the DB |
| `agregarPurchaseOrderItemSchema` | `purchase-order.validator.ts:115` | `.refine` — a product **or** a description is required; qty > 0 ≤ 999999; unit price ≥ 0 ≤ 9999999 |
| `registrarPackageListSchema` | `package-list.validator.ts:20` | `PLGNro` trimmed non-empty ≤ 50 chars; ≥ 1 line; `cantidad` > 0 |
| `registrarPayableInvoiceSchema` | `payable-invoice.validator.ts:62` | SECONDARY path; `PIGNroFactura` required; ≥ 1 line; `vrUnitario` > 0 |
| `registrarPayableInvoiceFromPackageListsSchema` | `payable-invoice.validator.ts:89` | MAIN path; ≥ 1 package list, each with ≥ 1 priced line |
| `registrarPagoPayableSchema` | `payable-invoice.validator.ts:133` | `.superRefine` — the detail object matching `MCPTipoPago` is mandatory (WALLET→wallet, CREDIT_CARD→card, TRANSFER→transfer, CHECK→check) |
| `listPayableInvoicesSchema` | `payable-invoice.validator.ts:5` | whitelisted `sortBy`, defaults `PIGFechaCreado desc` |

> ⚠️ **Precision mismatch to fix when porting.** `payableInvoiceLineSchema.vrUnitario` and `packageListPricingSchema.vrUnitario` allow up to `999999999.99`, but `PayableInvoiceU.PIUVrUnitario`, `PIUVrNeto`, `PIUVrBruto` and `PayableInvoiceG.PIGValorTotalNeto/Bruto/Saldo` are all `Decimal(9,2)` → max `9999999.99`. A large-but-valid input passes Zod and then explodes at the DB layer. Either raise the Decimal precision or lower the Zod max.

### 5.2 Business rules — purchase orders

`purchase-order.service.ts`

| Rule | Where |
|---|---|
| Supplier must exist and belong to the org | `:199-206` |
| SECONDARY requires a parent, and the parent must exist, be in the org, and be `MAIN` | `:209-227` |
| Update allowed only in `DRAFT` | `:293-297` |
| Delete allowed only in `DRAFT` | `:338-342` |
| Items editable only in `DRAFT` or `ISSUED` | `:371-378` (`loadEditablePurchaseOrder`) |
| Items **locked** once `packageLists.length > 0` | `:379-386` |
| `MAIN` item requires a catalog product, which must belong to the org | `:404-415` |
| `SECONDARY` item **must not** carry a product; its expense-catalog item must belong to the org | `:416-434` |
| Issue: must be `DRAFT`, must have ≥ 1 item, SECONDARY must have a parent | `:580-596` |
| Re-issue: must be `ISSUED` and have ≥ 1 item | `:669-679` |

### 5.3 Business rules — package lists

`package-list.service.ts`, all inside `registrarPackageList`

| Rule | Where |
|---|---|
| PO must exist | `:147-149` |
| PO must be `MAIN` | `:150-154` |
| PO must be `ISSUED` | `:155-159` |
| PO must have a `POGCiudadId` (needed for the inventory entry) | `:160-164` |
| Every line's `POUId` must belong to this PO | `:174-178` |
| That PO line must have a product (`POUInvcaruniId`) | `:179-183` |
| That PO line must have `POUValorUnitario > 0` — **the reception is costed at it, so it must exist** | `:187-192` |
| `PLGNro` must be unique per org, **case-insensitively** ("pl-01" and "PL-01" are the same physical document) | `:205-218` |
| A `Tmovkar` with `TProposito = PURCHASE_ORDER` must exist for the org | `obtenerTipoMovimientoCompra`, `:34-52` |
| At least one warehouse must exist | `obtenerAlmacen`, `:54-68` |
| Period must not be closed | indirect, via `crearMovimientoConTx` → `validarMesCerrado` |

Note what is **not** validated: over-receiving vs `POUCantidad` (intentional), and receiving the same PO line twice across package lists (intentional — partial shipments).

### 5.4 Business rules — payable invoices

**SECONDARY path** — `registrarPayableInvoice`, `payable-invoice.service.ts:341`

| Rule | Where |
|---|---|
| PO must exist | `:358-360` |
| PO must **not** be `MAIN` (with an explicit message pointing to the other path) | `:361-365` |
| PO must be `ISSUED` | `:366-370` |
| PO must not already have an invoice | `:371-375` |
| `PIGNroFactura` unique per supplier, case-insensitive | `:377-382` |

**MAIN path** — `registrarPayableInvoiceFromPackageLists`, `payable-invoice.service.ts:490`

| Rule | Where |
|---|---|
| Active period must not be closed — checked **first**, to fail early with a friendly message | `:500` |
| No duplicate `PLGId` in the request | `:504-508` |
| Every requested package list must exist in the org | `:520-522` |
| All package lists must belong to POs of **the same supplier** | `:525-532` |
| Each package list must be `PENDING_INVOICE` **and** have `PLGPayableInvoiceId == null` | `:547-555` |
| No duplicate `PLUId` within a package list's pricing | `:560-565` |
| **Every** item of every covered package list must be priced — partial pricing is not supported | `:569-576` |
| No prices for lines that don't belong to the package list | `:584-588` |
| `PIGNroFactura` unique per supplier | `:593-598` |
| Reception's period must not be **after** the active period | `:791-795` |

**CXP movements** — `payable-invoice.service.ts:851-1147`

| Rule | Where |
|---|---|
| Invoice must exist | `cargarPayableInvoiceParaMovimiento`, `:876` |
| Invoice must not be `VOIDED` | `assertPayableInvoiceAllowsMovements`, `:851` |
| Invoice must not be `PAID` (all three movement types) | `:913`, `:1032`, `:1099` |
| Movement date must not be before `PIGFechaCreado`, compared as **timezone-normalized date strings** (`toDateStringInTimezone`) — not raw `Date` comparison | `:918-925`, `:1037-1044`, `:1104-1111` |

### 5.5 Authorization

All routes go through `requirePermission` (`apps/backend/src/middleware/authMiddleware.ts`). Permissions are declared in `apps/backend/src/core/auth-config.ts:29-30, 61-62, 71-72`:

```ts
purchaseOrder:  ["create", "read", "update", "delete", "issue", "void"],
payableInvoice: ["create", "read", "update", "delete", "void"],
```

Package-list routes reuse `purchaseOrder` permissions (`read` for GETs, `update` for the reception POST) — there is no separate `packageList` resource.

### 5.6 Multi-tenancy

**Every** query filters on `organizationId`, and every lookup by sequence uses the compound unique `(OrganizationId, OrgSecuencia)`. There is no row-level security fallback — if you forget the org filter on the new project, it leaks. `organizationId`, `usuario`, `mes` and `ano` all come from `getContext(req)` (`apps/backend/src/middleware/context.middleware.ts`), never from the request body.

### 5.7 Known validation gaps (decide deliberately when porting)

1. **`PLGFechaRecepcion` is not validated against the active period.** The kardex entry lands in the context's `mes/ano`, but `MVFecha` is the user-supplied reception date. A reception dated in June, registered while July is active, produces a July kardex row with a June date — and the replay sorts by `MVFecha`, so it sorts at an extreme of the period. The `clampToPeriod` helper (used for `CostVariance`) is exactly the fix for this shape of problem, but it is not applied to receptions. Same gap for `PIGFechaCreado`.
2. **`obtenerAlmacen` picks the *first* warehouse** by `ALOrgSecuencia` (`package-list.service.ts:54-68`). Receptions are single-warehouse by assumption. If the new project is multi-warehouse, this needs to become an explicit input.
3. **Number generation is a read-modify-write race** (see §2.4).
4. **No overpayment guard** on payments (see §4.5).
5. **`VOIDED` is unreachable** — no endpoint sets it.

---

## 6. API surface

Mounted in `apps/backend/src/routes/inventario.routes.ts` under `/api/inventario`.

### Purchase orders — `/api/inventario/purchase-orders`

| Method | Path | Permission | Handler |
|---|---|---|---|
| GET | `/` | `purchaseOrder:read` | list, paginated (10/page), filters: search / estado / estadoExcluido / tipo / proveedorId / date range |
| GET | `/siguiente-numero` | read | next `POGNro` |
| GET | `/main-orders` | read | MAIN orders for the parent selector (top 20) |
| GET | `/:secuencia` | read | full detail |
| GET | `/:secuencia/pdf` | read | generate PDF |
| POST | `/headers` | create | create DRAFT header |
| PUT | `/:secuencia` | update | update header (DRAFT only) |
| DELETE | `/:secuencia` | delete | delete (DRAFT only) |
| PATCH | `/:secuencia/issue` | **issue** | DRAFT → ISSUED + outbox event |
| PATCH | `/:secuencia/reissue` | **issue** | re-emit PDF + email |
| POST | `/:secuencia/items` | create | add item |
| PUT | `/:secuencia/items/:itemId` | update | update item |
| DELETE | `/:secuencia/items/:itemId` | delete | delete item |

### Package lists — `/api/inventario/package-lists`

| Method | Path | Permission | Handler |
|---|---|---|---|
| GET | `/by-purchase-order/:secuencia` | `purchaseOrder:read` | list receptions of a PO |
| GET | `/:secuencia` | `purchaseOrder:read` | detail |
| POST | `/purchase-order/:secuencia` | `purchaseOrder:update` | **register reception (creates kardex entries)** |

### Payable invoices — `/api/inventario/payable-invoices`

| Method | Path | Permission | Handler |
|---|---|---|---|
| GET | `/` | `payableInvoice:read` | list, paginated, sortable |
| GET | `/eligible-purchase-orders` | read | MAIN POs with ≥1 `PENDING_INVOICE` package list, **with `entryPeriod` and `receptionPrice` per line** — feeds the invoice form |
| GET | `/by-purchase-order/:secuencia` | read | invoices linked to a PO (via the join) |
| GET | `/:secuencia` | read | detail |
| GET | `/:secuencia/movimientos` | read | CXP ledger |
| POST | `/` | create | **register from package lists (MAIN)** |
| POST | `/purchase-order/:secuencia` | create | register from a SECONDARY PO |
| POST | `/:secuencia/pagos` | create | payment |
| POST | `/:secuencia/notas-credito` | create | credit note |
| POST | `/:secuencia/notas-debito` | create | debit note |

**Route-order gotcha:** `/eligible-purchase-orders` and `/by-purchase-order/:secuencia` must be registered **before** `/:secuencia`, or the param route swallows them (`payable-invoice.routes.ts:28-30` has the comment).

### The `eligible-purchase-orders` endpoint deserves a note

`listEligiblePurchaseOrders` (`payable-invoice.service.ts:179-291`) does more than list. For each package-list line it resolves, **in one batched query**, the movement that reception created and returns:

- `entryPeriod: { mes, ano }` — the accounting period the goods entered in. The form uses this to warn "this reception is in an earlier period; a price difference will be recognised in the *active* period instead of retroactively."
- `receptionPrice` — the price the goods entered at, offered as the form default **so that an unchanged invoice needs no cost work at all** (Branch A).

The batching exists because `PackageListU.PLUMovkarId` is a plain column, not a Prisma relation, so the movements cannot be `include`d and must be fetched separately.

---

## 7. Side effects: the transactional outbox

Issuing a PO must generate a PDF, upload it to S3, and email the supplier — none of which can happen inside the DB transaction. The pattern used:

1. Inside the transaction, write an `OutboxEvent` row (`eventType: "PURCHASE_ORDER_ISSUED"`, `status: PENDING`, `maxAttempts: 3`) — `purchase-order.service.ts:610-625`.
2. **After** the transaction commits, best-effort enqueue a BullMQ job. If the enqueue fails, it is logged and swallowed — a cron sweep will pick the row up (`:631-638`).
3. The worker (`processPurchaseOrderIssued`, `outbox-worker.ts:428-540`) generates the PDF, uploads it to S3 once (guarded by `event.s3Uploaded`), then emails `POGCorreo1`/`POGCorreo2` (guarded by `event.emailSent` / `event.emailSkipped`). Transient email failures throw to trigger retry with exponential backoff (1 / 5 / 15 min); permanent failures are recorded and not retried.

**Re-issue creates a fresh outbox event** rather than replaying the old one. That's deliberate: the guards are per-event, so a new event always re-sends and always archives a new document version.

Package lists and payable invoices produce **no** side effects — no PDFs, no emails, no outbox events.

---

## 8. File-by-file reference index

### The three modules themselves

```
apps/backend/src/api/purchase-order/
├── purchase-order.routes.ts          142 lines   route table + permissions
├── purchase-order.controller.ts      243 lines   13 handlers; pulls org/usuario from getContext
├── purchase-order.service.ts         716 lines   ★ all business logic
├── purchase-order.validator.ts       179 lines   Zod schemas + inferred DTO types
└── pdf/purchase-order-pdf.service.ts  98 lines   PDF payload builder (hardcoded letterhead!)

apps/backend/src/api/package-list/
├── package-list.routes.ts             41 lines
├── package-list.controller.ts         59 lines   passes mes/ano from context into the service
├── package-list.service.ts           298 lines   ★ the costed reception
└── package-list.validator.ts          41 lines

apps/backend/src/api/payable-invoice/
├── payable-invoice.routes.ts         114 lines   NOTE the route ordering
├── payable-invoice.controller.ts     216 lines
├── payable-invoice.service.ts       1175 lines   ★★ registration + reconciliation + CXP ledger
├── payable-invoice.validator.ts      228 lines
└── payable-invoice.utils.ts          117 lines   round2, where/orderBy builders, total & balance math
```

### Key line anchors

| What | Where |
|---|---|
| `loadEditablePurchaseOrder` (the items-lock rule) | `purchase-order.service.ts:354` |
| `issuePurchaseOrder` (outbox pattern) | `purchase-order.service.ts:560` |
| `reissuePurchaseOrder` | `purchase-order.service.ts:650` |
| `obtenerTipoMovimientoCompra` / `obtenerAlmacen` | `package-list.service.ts:34` / `:54` |
| `registrarPackageList` (the costed reception) | `package-list.service.ts:128` |
| `listEligiblePurchaseOrders` (entryPeriod + receptionPrice) | `payable-invoice.service.ts:179` |
| `clampToPeriod` | `payable-invoice.service.ts:301` |
| `assertSupplierInvoiceNumberIsUnique` | `payable-invoice.service.ts:314` |
| `registrarPayableInvoice` (SECONDARY) | `payable-invoice.service.ts:341` |
| `registrarPayableInvoiceFromPackageLists` (MAIN) | `payable-invoice.service.ts:490` |
| **The three-way reconciliation branch** | `payable-invoice.service.ts:679-815` |
| CXP ledger (payments / notes) | `payable-invoice.service.ts:839-1175` |

### External dependencies these modules call into

These are **not** part of the feature but the feature cannot compile or run without them:

| Symbol | File | Why it's needed |
|---|---|---|
| `crearMovimientoConTx` | `api/movkar/movkar.service.ts:489` | creates the reception's kardex entry |
| `leerEntradasParaCosteo` | `api/movkar/movkar.service.ts:2571` | batched read of the entries an invoice prices (period, lot, cost) |
| `actualizarCostoEntradaConTx` | `api/movkar/movkar.service.ts:2475` | Branch B — rewrite the entry cost |
| `obtenerExistenciaLoteRecepcion` | `api/movkar/movkar.service.ts:2614` | Branch C — units of *this lot* still on hand |
| `recomputarCostosPeriodo` | `api/movkar/movkar.service.ts:1953` | the chronological replay; **merges `CostVariance` rows at `:2016-2067` and `:2168-2189`** |
| `validarMesCerrado` | `api/movkar/movkar.service.ts:418` | closed-period guard |
| `asegurarKardexPeriodo` | `api/periodo/periodo.service.ts:246` | seeds the active period's kardex before measuring on-hand |
| `isPeriodBefore` / `buildPeriodLabel` | `api/periodo/periodo.service.ts:59` / `:32` | period comparison + human-readable labels in errors |
| `getContext` | `middleware/context.middleware.ts` | `organizationId`, `usuario`, `mes`, `ano` |
| `requirePermission` | `middleware/authMiddleware.ts` | authorization |
| `asyncHandler` | `middleware/async-handler.ts` | error propagation |
| `EntityNotFoundError` / `EntityValidationError` | `errors/EntityErrors.ts` | map to 404 / 400 |
| `nullableOptional` | `utils/fns.ts` | Zod helper used across all validators |
| `toDateStringInTimezone` | `utils/business-dates.ts` | timezone-safe date comparison in CXP guards |
| `outboxProcessQueue` | `queue/queues.ts` | BullMQ enqueue |
| `processPurchaseOrderIssued` | `workers/outbox-worker.ts:428` | PDF + S3 + email |
| `sendPurchaseOrderEmailBatch` | `utils/email.service.ts:1163` | Resend integration |
| `requestPurchaseOrderPdf` / `PurchaseOrderPdfPayload` | `pdf/pdf-service.client.ts`, `pdf/pdf-contracts.ts` | PDF microservice contract |
| `uploadDocumentBuffer` | `api/documents/documents.service.ts` | S3 archive |

### Modules that *read* these tables (adjacent, not required)

- `api/periodo/periodo.service.ts:487-621` — pre-close validation lists `PENDING_INVOICE` package lists as an **advisory** warning ("any price difference will be applied to a later period"). It does **not** block closing.
- `api/dashboard/quick-info/payables.service.ts`, `inventory.service.ts`, `overview.service.ts` — dashboard counters.
- `api/liquidation/liquidation.service.ts` — a separate feature built on top of MAIN purchase orders (`POGLiquidationNotes`). Out of scope here.

### Migrations

```
apps/backend/prisma/migrations/20260708*_*/migration.sql          (~281 lines) PO/PL/PI tables + enums
apps/backend/prisma/migrations/20260708190309_po_payments/migration.sql  (152 lines) MovCXP + detail tables
```

Do **not** copy these into the new project — the schema there will differ. Copy the **Prisma models** and let the new project generate its own migration.

### Seed / setup script

`apps/backend/src/scripts/seed-purchase-order-movement-type.ts` — creates the `Tmovkar` row with `TProposito = PURCHASE_ORDER`, `TTipo = 1` (entry), `TRecalcular = true`, `TProv = true`. **Without this row, package-list registration throws.** Remember to fix its stale docstring.

### Tests

`apps/backend/src/api/movkar/movkar-costed-average.test.ts` (542 lines) — the closest thing to a test suite for this feature. It covers the costed-average behaviour that the reconciliation depends on. There are **no unit tests for the three modules themselves.** Worth writing on the new project, starting with the three reconciliation branches.

---

## 9. What to hand the agent on the new project

### Tier 1 — must be in context (the feature itself)

```
apps/backend/src/api/purchase-order/          # whole folder, including pdf/
apps/backend/src/api/package-list/            # whole folder
apps/backend/src/api/payable-invoice/         # whole folder
apps/backend/prisma/schema/business.prisma    # or at minimum lines 1423-1784 and 2090-2218
docs/PURCHASE_ORDER_PACKAGE_LIST_PAYABLE_INVOICE_BACKEND.md   # this file
```

### Tier 2 — must be in context (the costing engine it plugs into)

```
apps/backend/src/api/movkar/movkar.service.ts       # large; the 6 functions listed in §8 are the ones that matter
apps/backend/src/api/periodo/periodo.service.ts
apps/backend/src/api/movkar/movkar-costed-average.test.ts
```

If `movkar.service.ts` is too large to pass whole, extract these ranges:
`418-432` (validarMesCerrado), `489-628` (crearMovimientoConTx), `1953-2200` (recomputarCostosPeriodo — **especially the variance branch**), `2442-2638` (the four costing helpers).

### Tier 3 — shape/convention reference (pass if the new project's equivalents differ)

```
apps/backend/src/routes/inventario.routes.ts
apps/backend/src/core/auth-config.ts
apps/backend/src/middleware/context.middleware.ts
apps/backend/src/middleware/authMiddleware.ts
apps/backend/src/middleware/async-handler.ts
apps/backend/src/errors/EntityErrors.ts
apps/backend/src/utils/fns.ts
apps/backend/src/utils/business-dates.ts
```

### Tier 4 — only if you are porting the outbox/PDF/email side effects too

```
apps/backend/src/workers/outbox-worker.ts
apps/backend/src/queue/queues.ts
apps/backend/src/utils/email.service.ts        # just sendPurchaseOrderEmailBatch
apps/backend/src/pdf/pdf-contracts.ts
apps/backend/src/pdf/pdf-service.client.ts
apps/backend/src/api/documents/documents.service.ts
apps/backend/src/scripts/seed-purchase-order-movement-type.ts
```

### A good sibling reference to point the agent at

`apps/backend/src/api/dispatch-order/` and `apps/backend/src/api/mov-cxc/` are the **mirror images** of these modules on the sales side. The purchase order is deliberately modelled as the opposite of the dispatch order, and `MovCXP` is a line-for-line mirror of `MovCXC`. If the new project already has those, the agent should follow their conventions rather than this project's.

---

## 10. Porting checklist

Prerequisites that must exist in the new project before any of this works:

- [ ] `Mproved` (suppliers) with `MPCiudadId`, `MPCorreo1/2`, `MPTelefono1`
- [ ] `Invcaruni` (product catalog) + `UnidadDeMedida`
- [ ] `CatalogoGastos` (expense catalog) — for SECONDARY lines
- [ ] `Almacen` (warehouses)
- [ ] `Ciudad` / `Estado` / `Pais`
- [ ] The full **kardex/movkar costing engine**: `Movkar`, `Kardex`, `KardexDet`, `KardexLote`, `Tmovkar`, weighted-average costing, `recomputarCostosPeriodo`
- [ ] The **period system**: active period per user, `validarMesCerrado`, `asegurarKardexPeriodo`, `cerrarMes`
- [ ] `Organization` + `Member` multi-tenancy and the permission middleware
- [ ] `OutboxEvent` + a BullMQ queue — *only* if you want the PO email flow
- [ ] A PDF service — *only* if you want the PO PDF

Then, in order:

1. Add the four enums and the eight models to the schema; generate the migration.
2. Add `PURCHASE_ORDER` to `TipoPropositoMovkar`; run the seed script per organization.
3. Add `purchaseOrder` / `payableInvoice` resources to the permission config.
4. Port `purchase-order/` (no costing dependencies — easiest first).
5. Port `package-list/` — this is where the costing engine gets wired in.
6. Add `CostVariance` handling to `recomputarCostosPeriodo` **before** porting the payable invoice, or Branch C will silently do nothing.
7. Port `payable-invoice/` — registration first, then the reconciliation branch, then the CXP ledger.
8. Fix the five known gaps in §5.7 as you go, rather than porting them forward.
