-- AlterTable: treat POGFechaCreado as a calendar day (match DOGFechaCreado).
-- TIMESTAMP without time zone stores UTC calendar components from Prisma;
-- casting to DATE preserves that civil day.
ALTER TABLE "business"."purchase_order_g" ALTER COLUMN "POGFechaCreado" SET DATA TYPE DATE USING "POGFechaCreado"::date;
