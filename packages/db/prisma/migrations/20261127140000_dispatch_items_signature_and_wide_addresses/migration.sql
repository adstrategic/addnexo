-- Hash of a dispatch order's items as of its last (re-)emission. NULL on orders emitted
-- before inventory moved to dispatch time (their stock already left at emit).
ALTER TABLE "business"."dispatch_order_g" ADD COLUMN "DOGEmittedItemsSignature" VARCHAR(64);

-- Widen address fields so full street addresses fit (widening only: no data loss).
ALTER TABLE "business"."mproved"          ALTER COLUMN "MPDireccion"         TYPE VARCHAR(200);
ALTER TABLE "business"."pclteg"           ALTER COLUMN "PGDireccion"         TYPE VARCHAR(200);
ALTER TABLE "business"."cltemae"          ALTER COLUMN "CDireccion"          TYPE VARCHAR(200);
ALTER TABLE "business"."dispatch_order_g" ALTER COLUMN "DOGDireccionEntrega" TYPE VARCHAR(200);
ALTER TABLE "business"."facturag"         ALTER COLUMN "FGDireccionEntrega"  TYPE VARCHAR(200);
ALTER TABLE "business"."rclteg"           ALTER COLUMN "RGDireccion"         TYPE VARCHAR(200);
