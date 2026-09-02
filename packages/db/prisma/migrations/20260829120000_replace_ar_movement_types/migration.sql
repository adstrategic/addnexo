-- Replace the accounts-receivable movement types with a plain enum.
--
-- mov_cxc rows (payments, credit notes, debit notes) never touch inventory, so
-- pointing them at the Tmovkar inventory catalog was semantically wrong. They
-- now carry a MovCXCType enum column, mirroring what mov_cxp already does.
--
-- Shape: expand -> backfill -> verify -> contract. The two guards abort the
-- transaction rather than silently losing ledger data.

-- ---------------------------------------------------------------------------
-- 1. Expand
-- ---------------------------------------------------------------------------
CREATE TYPE "business"."MovCXCType" AS ENUM ('PAYMENT', 'DEBIT_NOTE', 'CREDIT_NOTE', 'CREDIT_NOTE_WITH_RETURN');

ALTER TABLE "business"."mov_cxc" ADD COLUMN "MCMovementType" "business"."MovCXCType";

-- ---------------------------------------------------------------------------
-- 2. Backfill from the catalog purpose each ledger row points at
-- ---------------------------------------------------------------------------
UPDATE "business"."mov_cxc" m
SET "MCMovementType" = (CASE t."TProposito"::text
    WHEN 'ABONO'                       THEN 'PAYMENT'
    WHEN 'NOTA_DEBITO'                 THEN 'DEBIT_NOTE'
    WHEN 'NOTA_CREDITO'                THEN 'CREDIT_NOTE'
    WHEN 'NOTA_CREDITO_CON_DEVOLUCION' THEN 'CREDIT_NOTE_WITH_RETURN'
  END)::"business"."MovCXCType"
FROM "business"."tmovkar" t
WHERE t."TId" = m."MCTipoMovimientoId";

-- ---------------------------------------------------------------------------
-- 3. Guard: every ledger row mapped to a MovCXCType
-- ---------------------------------------------------------------------------
DO $$
DECLARE unmapped int;
BEGIN
  SELECT count(*) INTO unmapped FROM "business"."mov_cxc" WHERE "MCMovementType" IS NULL;
  IF unmapped > 0 THEN
    RAISE EXCEPTION 'Aborting: % mov_cxc row(s) have no MovCXCType mapping', unmapped;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Guard: no AR-purposed catalog row is still used by inventory
-- ---------------------------------------------------------------------------
DO $$
DECLARE stuck int;
BEGIN
  SELECT count(*) INTO stuck FROM "business"."tmovkar" t
  WHERE t."TProposito"::text IN ('ABONO','NOTA_DEBITO','NOTA_CREDITO','NOTA_CREDITO_CON_DEVOLUCION')
    AND (EXISTS (SELECT 1 FROM "business"."movkar" k WHERE k."MVTipoMovimientoId" = t."TId")
      OR EXISTS (SELECT 1 FROM "business"."dispatch_order_u" d WHERE d."DOUTipoMovimientoId" = t."TId"));
  IF stuck > 0 THEN
    RAISE EXCEPTION 'Aborting: % AR-purposed movement type(s) still referenced by inventory', stuck;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Contract
-- ---------------------------------------------------------------------------
ALTER TABLE "business"."mov_cxc" ALTER COLUMN "MCMovementType" SET NOT NULL;
ALTER TABLE "business"."mov_cxc" DROP CONSTRAINT "mov_cxc_MCTipoMovimientoId_fkey";
ALTER TABLE "business"."mov_cxc" DROP COLUMN "MCTipoMovimientoId";

CREATE INDEX "mov_cxc_MCOrganizationId_MCMovementType_idx"
  ON "business"."mov_cxc"("MCOrganizationId", "MCMovementType");

-- ---------------------------------------------------------------------------
-- 6. Delete the now-orphaned AR catalog rows
-- ---------------------------------------------------------------------------
DELETE FROM "business"."tmovkar"
WHERE "TProposito"::text IN ('ABONO','NOTA_DEBITO','NOTA_CREDITO','NOTA_CREDITO_CON_DEVOLUCION');

-- ---------------------------------------------------------------------------
-- 7. Rebuild the purpose enum without the AR values, with PERDIDA_CALIDAD
--    (Postgres cannot drop enum values in place, so the type is recreated.)
-- ---------------------------------------------------------------------------
ALTER TYPE "business"."TipoPropositoMovkar" RENAME TO "TipoPropositoMovkar_old";

CREATE TYPE "business"."TipoPropositoMovkar" AS ENUM (
  'DISPATCH_ORDER',
  'DISPATCH_ORDER_DEVOLUCION',
  'DISPATCH_ORDER_ANULACION',
  'FACTURA_DEVOLUCION',
  'PURCHASE_ORDER',
  'PERDIDA_CALIDAD'
);

ALTER TABLE "business"."tmovkar" ALTER COLUMN "TProposito"
  TYPE "business"."TipoPropositoMovkar"
  USING "TProposito"::text::"business"."TipoPropositoMovkar";

DROP TYPE "business"."TipoPropositoMovkar_old";

-- ---------------------------------------------------------------------------
-- 8. Drop the dead catalog columns (no business logic reads any of them)
-- ---------------------------------------------------------------------------
ALTER TABLE "business"."tmovkar"
  DROP COLUMN "TValor",
  DROP COLUMN "TRequiere",
  DROP COLUMN "TPedido",
  DROP COLUMN "TFactura";
