-- CreateEnum
CREATE TYPE "business"."EstadoPurchaseOrder" AS ENUM ('DRAFT', 'ISSUED');

-- CreateEnum
CREATE TYPE "business"."TipoPurchaseOrder" AS ENUM ('MAIN', 'SECONDARY');

-- CreateEnum
CREATE TYPE "business"."EstadoPayableInvoice" AS ENUM ('ACTIVE', 'PAID', 'VOIDED');

-- CreateEnum
CREATE TYPE "business"."EstadoPackageList" AS ENUM ('PENDING_INVOICE', 'INVOICED');

-- CreateEnum
CREATE TYPE "business"."MovCXPType" AS ENUM ('PAYMENT', 'CREDIT_NOTE', 'DEBIT_NOTE');

-- AlterEnum
ALTER TYPE "business"."AggregateType" ADD VALUE 'PURCHASE_ORDER';

-- AlterEnum
ALTER TYPE "business"."OutboxEventType" ADD VALUE 'PURCHASE_ORDER_ISSUED';

-- AlterEnum
ALTER TYPE "business"."TipoPropositoMovkar" ADD VALUE 'PURCHASE_ORDER';

-- AlterTable
ALTER TABLE "business"."kardex" ADD COLUMN     "KValorAjustes" DECIMAL(13,2) NOT NULL DEFAULT 0,
ADD COLUMN     "KValorInicial" DECIMAL(13,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "business"."movkar" ALTER COLUMN "MVCantidad" SET DATA TYPE DECIMAL(9,2);

-- CreateTable
CREATE TABLE "business"."catalogo_gastos" (
    "CGId" SERIAL NOT NULL,
    "CGOrganizationId" TEXT NOT NULL,
    "CGOrgSecuencia" INTEGER NOT NULL,
    "CGDescripcion" VARCHAR(40) NOT NULL,
    "CGPrecioPublico" DECIMAL(9,2) NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "catalogo_gastos_pkey" PRIMARY KEY ("CGId")
);

-- CreateTable
CREATE TABLE "business"."purchase_order_g" (
    "POGId" SERIAL NOT NULL,
    "POGOrganizationId" TEXT NOT NULL,
    "POGProveedorId" INTEGER NOT NULL,
    "POGCiudadId" INTEGER,
    "POGNro" INTEGER NOT NULL,
    "POGOrgSecuencia" INTEGER NOT NULL,
    "POGTipo" "business"."TipoPurchaseOrder" NOT NULL,
    "POGParentPurchaseOrderId" INTEGER,
    "POGEstado" "business"."EstadoPurchaseOrder" NOT NULL DEFAULT 'DRAFT',
    "POGFechaCreado" TIMESTAMP(3) NOT NULL,
    "POGFechaEmision" TIMESTAMP(3),
    "POGTelefono1" TEXT,
    "POGCorreo1" TEXT NOT NULL,
    "POGCorreo2" TEXT,
    "POGContacto" VARCHAR(100),
    "POGObservaciones" VARCHAR(255),
    "POGFechaEnvio" VARCHAR(150),
    "POGTerminosPago" VARCHAR(50),
    "POGTerminoVenta" VARCHAR(50),
    "POGTerminosNegociacion" VARCHAR(50),
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "purchase_order_g_pkey" PRIMARY KEY ("POGId")
);

-- CreateTable
CREATE TABLE "business"."purchase_order_u" (
    "POUId" SERIAL NOT NULL,
    "POUOrganizationId" TEXT NOT NULL,
    "POUPurchaseOrderGId" INTEGER NOT NULL,
    "POUInvcaruniId" INTEGER,
    "POUCatalogoGastosId" INTEGER,
    "POUNro" INTEGER NOT NULL,
    "POUDescripcion" VARCHAR(100) NOT NULL,
    "POUCantidad" DECIMAL(9,2),
    "POUValorUnitario" DECIMAL(11,2),
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "purchase_order_u_pkey" PRIMARY KEY ("POUId")
);

-- CreateTable
CREATE TABLE "business"."package_list_g" (
    "PLGId" SERIAL NOT NULL,
    "PLGOrganizationId" TEXT NOT NULL,
    "PLGPurchaseOrderGId" INTEGER NOT NULL,
    "PLGPayableInvoiceId" INTEGER,
    "PLGNro" VARCHAR(50) NOT NULL,
    "PLGOrgSecuencia" INTEGER NOT NULL,
    "PLGEstado" "business"."EstadoPackageList" NOT NULL DEFAULT 'PENDING_INVOICE',
    "PLGFechaRecepcion" TIMESTAMP(3) NOT NULL,
    "PLGObservaciones" VARCHAR(255),
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "package_list_g_pkey" PRIMARY KEY ("PLGId")
);

-- CreateTable
CREATE TABLE "business"."package_list_u" (
    "PLUId" SERIAL NOT NULL,
    "PLUOrganizationId" TEXT NOT NULL,
    "PLUPackageListGId" INTEGER NOT NULL,
    "PLUPurchaseOrderUId" INTEGER,
    "PLUInvcaruniId" INTEGER NOT NULL,
    "PLUNro" INTEGER NOT NULL,
    "PLUDescripcion" VARCHAR(100) NOT NULL,
    "PLUCantidad" DECIMAL(9,2) NOT NULL,
    "PLUMovkarId" INTEGER,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "package_list_u_pkey" PRIMARY KEY ("PLUId")
);

-- CreateTable
CREATE TABLE "business"."payable_invoice_g" (
    "PIGId" SERIAL NOT NULL,
    "PIGOrganizationId" TEXT NOT NULL,
    "PIGPurchaseOrderGId" INTEGER,
    "PIGProveedorId" INTEGER NOT NULL,
    "PIGNro" INTEGER NOT NULL,
    "PIGOrgSecuencia" INTEGER NOT NULL,
    "PIGNroFactura" VARCHAR(50),
    "PIGValorTotalNeto" DECIMAL(13,2) NOT NULL,
    "PIGValorTotalBruto" DECIMAL(13,2) NOT NULL,
    "PIGTotalIVA" DECIMAL(13,2) NOT NULL DEFAULT 0,
    "PIGSaldo" DECIMAL(13,2) NOT NULL,
    "PIGEstado" "business"."EstadoPayableInvoice" NOT NULL DEFAULT 'ACTIVE',
    "PIGFechaCreado" TIMESTAMP(3) NOT NULL,
    "PIGFechaVencimiento" TIMESTAMP(3),
    "PIGFechaPago" TIMESTAMP(3),
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "payable_invoice_g_pkey" PRIMARY KEY ("PIGId")
);

-- CreateTable
CREATE TABLE "business"."payable_invoice_u" (
    "PIUId" SERIAL NOT NULL,
    "PIUOrganizationId" TEXT NOT NULL,
    "PIUPayableInvoiceId" INTEGER NOT NULL,
    "PIUPurchaseOrderUId" INTEGER,
    "PIUInvcaruniId" INTEGER,
    "catalogoGastosCGId" INTEGER,
    "PIUNro" INTEGER NOT NULL,
    "PIUDescripcion" VARCHAR(100) NOT NULL,
    "PIUCantidadPedida" DECIMAL(9,2),
    "PIUCantidadRecibida" DECIMAL(9,2),
    "PIUVrUnitario" DECIMAL(13,2) NOT NULL,
    "PIUVrNeto" DECIMAL(13,2) NOT NULL,
    "PIUVrBruto" DECIMAL(13,2) NOT NULL,
    "PIUMovkarId" INTEGER,
    "PIUPackageListUId" INTEGER,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "payable_invoice_u_pkey" PRIMARY KEY ("PIUId")
);

-- CreateTable
CREATE TABLE "business"."cost_variance" (
    "CVId" SERIAL NOT NULL,
    "CVOrganizationId" TEXT NOT NULL,
    "CVInvcaruniId" INTEGER NOT NULL,
    "CVAlmacenId" INTEGER NOT NULL,
    "CVMes" SMALLINT NOT NULL,
    "CVAno" SMALLINT NOT NULL,
    "CVFecha" TIMESTAMP(3) NOT NULL,
    "CVValorInventario" DECIMAL(13,2) NOT NULL,
    "CVValorGasto" DECIMAL(13,2) NOT NULL,
    "CVCantidadEnMano" DECIMAL(9,2) NOT NULL,
    "CVCantidadRecibida" DECIMAL(9,2) NOT NULL,
    "CVPayableInvoiceUId" INTEGER NOT NULL,
    "CVMovkarId" INTEGER NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "cost_variance_pkey" PRIMARY KEY ("CVId")
);

-- CreateTable
CREATE TABLE "business"."payable_invoice_purchase_order" (
    "PPOId" SERIAL NOT NULL,
    "PPOOrganizationId" TEXT NOT NULL,
    "PPOPayableInvoiceId" INTEGER NOT NULL,
    "PPOPurchaseOrderGId" INTEGER NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "payable_invoice_purchase_order_pkey" PRIMARY KEY ("PPOId")
);

-- CreateTable
CREATE TABLE "business"."mov_cxp" (
    "MCPId" SERIAL NOT NULL,
    "MCPOrganizationId" TEXT NOT NULL,
    "MCPPayableInvoiceId" INTEGER NOT NULL,
    "MCPMovementType" "business"."MovCXPType" NOT NULL,
    "MCPNro" INTEGER NOT NULL,
    "MCPNroDocumento" TEXT NOT NULL,
    "MCPDescripcion" TEXT NOT NULL,
    "MCPValor" DECIMAL(13,2) NOT NULL,
    "MCPTipoPago" "business"."TipoPago" NOT NULL,
    "MCPFecha" TIMESTAMP(3) NOT NULL,
    "MCPSecuencia" INTEGER NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "mov_cxp_pkey" PRIMARY KEY ("MCPId")
);

-- CreateTable
CREATE TABLE "business"."wallet_payments_cxp" (
    "WPId" SERIAL NOT NULL,
    "WPMovCXPId" INTEGER NOT NULL,
    "WPOrganizationId" TEXT NOT NULL,
    "WPBancoId" INTEGER NOT NULL,
    "WPNombreWallet" VARCHAR(100) NOT NULL,
    "WPTelefonoOClave" VARCHAR(50) NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "wallet_payments_cxp_pkey" PRIMARY KEY ("WPId")
);

-- CreateTable
CREATE TABLE "business"."credit_card_payments_cxp" (
    "CCPId" SERIAL NOT NULL,
    "CCPMovCXPId" INTEGER NOT NULL,
    "CCPOrganizationId" TEXT NOT NULL,
    "CCPBancoId" INTEGER NOT NULL,
    "CCPMarca" VARCHAR(50) NOT NULL,
    "CCPUltimos4Digitos" VARCHAR(4) NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "credit_card_payments_cxp_pkey" PRIMARY KEY ("CCPId")
);

-- CreateTable
CREATE TABLE "business"."transfer_payments_cxp" (
    "TPId" SERIAL NOT NULL,
    "TPMovCXPId" INTEGER NOT NULL,
    "TPOrganizationId" TEXT NOT NULL,
    "TPBancoId" INTEGER NOT NULL,
    "TPTipoCuenta" VARCHAR(50) NOT NULL,
    "TPNumeroCuenta" VARCHAR(50) NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "transfer_payments_cxp_pkey" PRIMARY KEY ("TPId")
);

-- CreateTable
CREATE TABLE "business"."check_payments_cxp" (
    "CHPId" SERIAL NOT NULL,
    "CHPMovCXPId" INTEGER NOT NULL,
    "CHPOrganizationId" TEXT NOT NULL,
    "CHPBancoId" INTEGER NOT NULL,
    "CHPNumeroCheque" VARCHAR(50) NOT NULL,
    "CHPFechaCheque" TIMESTAMP(3) NOT NULL,
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "check_payments_cxp_pkey" PRIMARY KEY ("CHPId")
);

-- CreateIndex
CREATE INDEX "catalogo_gastos_CGOrganizationId_CGDescripcion_idx" ON "business"."catalogo_gastos"("CGOrganizationId", "CGDescripcion");

-- CreateIndex
CREATE UNIQUE INDEX "catalogo_gastos_CGOrganizationId_CGOrgSecuencia_key" ON "business"."catalogo_gastos"("CGOrganizationId", "CGOrgSecuencia");

-- CreateIndex
CREATE INDEX "purchase_order_g_POGEstado_idx" ON "business"."purchase_order_g"("POGEstado");

-- CreateIndex
CREATE INDEX "purchase_order_g_POGOrganizationId_POGEstado_idx" ON "business"."purchase_order_g"("POGOrganizationId", "POGEstado");

-- CreateIndex
CREATE INDEX "purchase_order_g_POGOrganizationId_POGTipo_idx" ON "business"."purchase_order_g"("POGOrganizationId", "POGTipo");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_g_POGOrganizationId_POGOrgSecuencia_key" ON "business"."purchase_order_g"("POGOrganizationId", "POGOrgSecuencia");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_g_POGOrganizationId_POGNro_key" ON "business"."purchase_order_g"("POGOrganizationId", "POGNro");

-- CreateIndex
CREATE INDEX "purchase_order_u_POUOrganizationId_POUPurchaseOrderGId_idx" ON "business"."purchase_order_u"("POUOrganizationId", "POUPurchaseOrderGId");

-- CreateIndex
CREATE INDEX "package_list_g_PLGOrganizationId_PLGEstado_idx" ON "business"."package_list_g"("PLGOrganizationId", "PLGEstado");

-- CreateIndex
CREATE INDEX "package_list_g_PLGPurchaseOrderGId_PLGEstado_idx" ON "business"."package_list_g"("PLGPurchaseOrderGId", "PLGEstado");

-- CreateIndex
CREATE UNIQUE INDEX "package_list_g_PLGOrganizationId_PLGOrgSecuencia_key" ON "business"."package_list_g"("PLGOrganizationId", "PLGOrgSecuencia");

-- CreateIndex
CREATE UNIQUE INDEX "package_list_g_PLGOrganizationId_PLGNro_key" ON "business"."package_list_g"("PLGOrganizationId", "PLGNro");

-- CreateIndex
CREATE INDEX "package_list_u_PLUOrganizationId_PLUPackageListGId_idx" ON "business"."package_list_u"("PLUOrganizationId", "PLUPackageListGId");

-- CreateIndex
CREATE INDEX "payable_invoice_g_PIGEstado_idx" ON "business"."payable_invoice_g"("PIGEstado");

-- CreateIndex
CREATE INDEX "payable_invoice_g_PIGPurchaseOrderGId_idx" ON "business"."payable_invoice_g"("PIGPurchaseOrderGId");

-- CreateIndex
CREATE UNIQUE INDEX "payable_invoice_g_PIGOrganizationId_PIGOrgSecuencia_key" ON "business"."payable_invoice_g"("PIGOrganizationId", "PIGOrgSecuencia");

-- CreateIndex
CREATE UNIQUE INDEX "payable_invoice_g_PIGOrganizationId_PIGNro_key" ON "business"."payable_invoice_g"("PIGOrganizationId", "PIGNro");

-- CreateIndex
CREATE INDEX "payable_invoice_u_PIUOrganizationId_PIUPayableInvoiceId_idx" ON "business"."payable_invoice_u"("PIUOrganizationId", "PIUPayableInvoiceId");

-- CreateIndex
CREATE INDEX "cost_variance_CVOrganizationId_CVInvcaruniId_CVAlmacenId_CV_idx" ON "business"."cost_variance"("CVOrganizationId", "CVInvcaruniId", "CVAlmacenId", "CVMes", "CVAno");

-- CreateIndex
CREATE INDEX "cost_variance_CVOrganizationId_CVMes_CVAno_idx" ON "business"."cost_variance"("CVOrganizationId", "CVMes", "CVAno");

-- CreateIndex
CREATE UNIQUE INDEX "cost_variance_CVPayableInvoiceUId_key" ON "business"."cost_variance"("CVPayableInvoiceUId");

-- CreateIndex
CREATE INDEX "payable_invoice_purchase_order_PPOPurchaseOrderGId_idx" ON "business"."payable_invoice_purchase_order"("PPOPurchaseOrderGId");

-- CreateIndex
CREATE UNIQUE INDEX "payable_invoice_purchase_order_PPOPayableInvoiceId_PPOPurch_key" ON "business"."payable_invoice_purchase_order"("PPOPayableInvoiceId", "PPOPurchaseOrderGId");

-- CreateIndex
CREATE INDEX "mov_cxp_MCPPayableInvoiceId_idx" ON "business"."mov_cxp"("MCPPayableInvoiceId");

-- CreateIndex
CREATE INDEX "mov_cxp_MCPOrganizationId_MCPMovementType_idx" ON "business"."mov_cxp"("MCPOrganizationId", "MCPMovementType");

-- CreateIndex
CREATE UNIQUE INDEX "mov_cxp_MCPOrganizationId_MCPPayableInvoiceId_MCPSecuencia_key" ON "business"."mov_cxp"("MCPOrganizationId", "MCPPayableInvoiceId", "MCPSecuencia");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_payments_cxp_WPMovCXPId_key" ON "business"."wallet_payments_cxp"("WPMovCXPId");

-- CreateIndex
CREATE UNIQUE INDEX "credit_card_payments_cxp_CCPMovCXPId_key" ON "business"."credit_card_payments_cxp"("CCPMovCXPId");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_payments_cxp_TPMovCXPId_key" ON "business"."transfer_payments_cxp"("TPMovCXPId");

-- CreateIndex
CREATE UNIQUE INDEX "check_payments_cxp_CHPMovCXPId_key" ON "business"."check_payments_cxp"("CHPMovCXPId");

-- AddForeignKey
ALTER TABLE "business"."catalogo_gastos" ADD CONSTRAINT "catalogo_gastos_CGOrganizationId_fkey" FOREIGN KEY ("CGOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_g" ADD CONSTRAINT "purchase_order_g_POGOrganizationId_fkey" FOREIGN KEY ("POGOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_g" ADD CONSTRAINT "purchase_order_g_POGProveedorId_fkey" FOREIGN KEY ("POGProveedorId") REFERENCES "business"."mproved"("MPId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_g" ADD CONSTRAINT "purchase_order_g_POGCiudadId_fkey" FOREIGN KEY ("POGCiudadId") REFERENCES "business"."ciudades"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_g" ADD CONSTRAINT "purchase_order_g_POGParentPurchaseOrderId_fkey" FOREIGN KEY ("POGParentPurchaseOrderId") REFERENCES "business"."purchase_order_g"("POGId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_u" ADD CONSTRAINT "purchase_order_u_POUOrganizationId_fkey" FOREIGN KEY ("POUOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_u" ADD CONSTRAINT "purchase_order_u_POUPurchaseOrderGId_fkey" FOREIGN KEY ("POUPurchaseOrderGId") REFERENCES "business"."purchase_order_g"("POGId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_u" ADD CONSTRAINT "purchase_order_u_POUInvcaruniId_fkey" FOREIGN KEY ("POUInvcaruniId") REFERENCES "business"."invcaruni"("CKId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_order_u" ADD CONSTRAINT "purchase_order_u_POUCatalogoGastosId_fkey" FOREIGN KEY ("POUCatalogoGastosId") REFERENCES "business"."catalogo_gastos"("CGId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_g" ADD CONSTRAINT "package_list_g_PLGOrganizationId_fkey" FOREIGN KEY ("PLGOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_g" ADD CONSTRAINT "package_list_g_PLGPurchaseOrderGId_fkey" FOREIGN KEY ("PLGPurchaseOrderGId") REFERENCES "business"."purchase_order_g"("POGId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_g" ADD CONSTRAINT "package_list_g_PLGPayableInvoiceId_fkey" FOREIGN KEY ("PLGPayableInvoiceId") REFERENCES "business"."payable_invoice_g"("PIGId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_u" ADD CONSTRAINT "package_list_u_PLUOrganizationId_fkey" FOREIGN KEY ("PLUOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_u" ADD CONSTRAINT "package_list_u_PLUPackageListGId_fkey" FOREIGN KEY ("PLUPackageListGId") REFERENCES "business"."package_list_g"("PLGId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_u" ADD CONSTRAINT "package_list_u_PLUPurchaseOrderUId_fkey" FOREIGN KEY ("PLUPurchaseOrderUId") REFERENCES "business"."purchase_order_u"("POUId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."package_list_u" ADD CONSTRAINT "package_list_u_PLUInvcaruniId_fkey" FOREIGN KEY ("PLUInvcaruniId") REFERENCES "business"."invcaruni"("CKId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_g" ADD CONSTRAINT "payable_invoice_g_PIGOrganizationId_fkey" FOREIGN KEY ("PIGOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_g" ADD CONSTRAINT "payable_invoice_g_PIGPurchaseOrderGId_fkey" FOREIGN KEY ("PIGPurchaseOrderGId") REFERENCES "business"."purchase_order_g"("POGId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_g" ADD CONSTRAINT "payable_invoice_g_PIGProveedorId_fkey" FOREIGN KEY ("PIGProveedorId") REFERENCES "business"."mproved"("MPId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_u" ADD CONSTRAINT "payable_invoice_u_PIUOrganizationId_fkey" FOREIGN KEY ("PIUOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_u" ADD CONSTRAINT "payable_invoice_u_PIUPayableInvoiceId_fkey" FOREIGN KEY ("PIUPayableInvoiceId") REFERENCES "business"."payable_invoice_g"("PIGId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_u" ADD CONSTRAINT "payable_invoice_u_PIUPurchaseOrderUId_fkey" FOREIGN KEY ("PIUPurchaseOrderUId") REFERENCES "business"."purchase_order_u"("POUId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_u" ADD CONSTRAINT "payable_invoice_u_PIUInvcaruniId_fkey" FOREIGN KEY ("PIUInvcaruniId") REFERENCES "business"."invcaruni"("CKId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_u" ADD CONSTRAINT "payable_invoice_u_PIUPackageListUId_fkey" FOREIGN KEY ("PIUPackageListUId") REFERENCES "business"."package_list_u"("PLUId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_u" ADD CONSTRAINT "payable_invoice_u_catalogoGastosCGId_fkey" FOREIGN KEY ("catalogoGastosCGId") REFERENCES "business"."catalogo_gastos"("CGId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."cost_variance" ADD CONSTRAINT "cost_variance_CVOrganizationId_fkey" FOREIGN KEY ("CVOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."cost_variance" ADD CONSTRAINT "cost_variance_CVInvcaruniId_fkey" FOREIGN KEY ("CVInvcaruniId") REFERENCES "business"."invcaruni"("CKId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."cost_variance" ADD CONSTRAINT "cost_variance_CVAlmacenId_fkey" FOREIGN KEY ("CVAlmacenId") REFERENCES "business"."almacenes"("ALId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."cost_variance" ADD CONSTRAINT "cost_variance_CVPayableInvoiceUId_fkey" FOREIGN KEY ("CVPayableInvoiceUId") REFERENCES "business"."payable_invoice_u"("PIUId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."cost_variance" ADD CONSTRAINT "cost_variance_CVMovkarId_fkey" FOREIGN KEY ("CVMovkarId") REFERENCES "business"."movkar"("MVId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_purchase_order" ADD CONSTRAINT "payable_invoice_purchase_order_PPOOrganizationId_fkey" FOREIGN KEY ("PPOOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_purchase_order" ADD CONSTRAINT "payable_invoice_purchase_order_PPOPayableInvoiceId_fkey" FOREIGN KEY ("PPOPayableInvoiceId") REFERENCES "business"."payable_invoice_g"("PIGId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payable_invoice_purchase_order" ADD CONSTRAINT "payable_invoice_purchase_order_PPOPurchaseOrderGId_fkey" FOREIGN KEY ("PPOPurchaseOrderGId") REFERENCES "business"."purchase_order_g"("POGId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."mov_cxp" ADD CONSTRAINT "mov_cxp_MCPOrganizationId_fkey" FOREIGN KEY ("MCPOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."mov_cxp" ADD CONSTRAINT "mov_cxp_MCPPayableInvoiceId_fkey" FOREIGN KEY ("MCPPayableInvoiceId") REFERENCES "business"."payable_invoice_g"("PIGId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."wallet_payments_cxp" ADD CONSTRAINT "wallet_payments_cxp_WPMovCXPId_fkey" FOREIGN KEY ("WPMovCXPId") REFERENCES "business"."mov_cxp"("MCPId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."wallet_payments_cxp" ADD CONSTRAINT "wallet_payments_cxp_WPOrganizationId_fkey" FOREIGN KEY ("WPOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."wallet_payments_cxp" ADD CONSTRAINT "wallet_payments_cxp_WPBancoId_fkey" FOREIGN KEY ("WPBancoId") REFERENCES "business"."banks"("BId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."credit_card_payments_cxp" ADD CONSTRAINT "credit_card_payments_cxp_CCPMovCXPId_fkey" FOREIGN KEY ("CCPMovCXPId") REFERENCES "business"."mov_cxp"("MCPId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."credit_card_payments_cxp" ADD CONSTRAINT "credit_card_payments_cxp_CCPOrganizationId_fkey" FOREIGN KEY ("CCPOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."credit_card_payments_cxp" ADD CONSTRAINT "credit_card_payments_cxp_CCPBancoId_fkey" FOREIGN KEY ("CCPBancoId") REFERENCES "business"."banks"("BId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."transfer_payments_cxp" ADD CONSTRAINT "transfer_payments_cxp_TPMovCXPId_fkey" FOREIGN KEY ("TPMovCXPId") REFERENCES "business"."mov_cxp"("MCPId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."transfer_payments_cxp" ADD CONSTRAINT "transfer_payments_cxp_TPOrganizationId_fkey" FOREIGN KEY ("TPOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."transfer_payments_cxp" ADD CONSTRAINT "transfer_payments_cxp_TPBancoId_fkey" FOREIGN KEY ("TPBancoId") REFERENCES "business"."banks"("BId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."check_payments_cxp" ADD CONSTRAINT "check_payments_cxp_CHPMovCXPId_fkey" FOREIGN KEY ("CHPMovCXPId") REFERENCES "business"."mov_cxp"("MCPId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."check_payments_cxp" ADD CONSTRAINT "check_payments_cxp_CHPOrganizationId_fkey" FOREIGN KEY ("CHPOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."check_payments_cxp" ADD CONSTRAINT "check_payments_cxp_CHPBancoId_fkey" FOREIGN KEY ("CHPBancoId") REFERENCES "business"."banks"("BId") ON DELETE RESTRICT ON UPDATE CASCADE;
