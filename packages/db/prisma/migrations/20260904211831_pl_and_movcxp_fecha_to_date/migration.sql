-- AlterTable
ALTER TABLE "business"."check_payments_cxp" ALTER COLUMN "CHPFechaCheque" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "business"."mov_cxp" ALTER COLUMN "MCPFecha" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "business"."package_list_g" ALTER COLUMN "PLGFechaRecepcion" SET DATA TYPE DATE;
