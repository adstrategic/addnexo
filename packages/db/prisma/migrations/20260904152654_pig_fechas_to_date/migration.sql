-- AlterTable: treat PIGFechaCreado / PIGFechaVencimiento as calendar days
-- (match POGFechaCreado / FGFechaCreado). TIMESTAMP without time zone stores
-- UTC calendar components from Prisma; casting to DATE preserves that civil day.
ALTER TABLE "business"."payable_invoice_g" ALTER COLUMN "PIGFechaCreado" SET DATA TYPE DATE USING "PIGFechaCreado"::date;
ALTER TABLE "business"."payable_invoice_g" ALTER COLUMN "PIGFechaVencimiento" SET DATA TYPE DATE USING "PIGFechaVencimiento"::date;
