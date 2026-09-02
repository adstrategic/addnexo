-- Free-text note printed on the liquidation document of a MAIN purchase order.
--
-- A liquidation is a derived view (kardex + payable invoices + sales invoices);
-- this column is the only piece of it that is actually stored, so it lives on
-- the purchase order the liquidation is built from rather than in a table of
-- its own. Nullable: an order without a note has no row to write.

-- AlterTable
ALTER TABLE "business"."purchase_order_g" ADD COLUMN     "POGLiquidationNotes" VARCHAR(1000);
