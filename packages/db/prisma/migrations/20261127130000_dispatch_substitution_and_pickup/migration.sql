-- "Dispatch as" product substitution on dispatch order and invoice lines.
ALTER TABLE "business"."dispatch_order_u" ADD COLUMN "DOUDispatchAsInvcaruniId" INTEGER;
ALTER TABLE "business"."facturau" ADD COLUMN "FUDispatchAsInvcaruniId" INTEGER;

ALTER TABLE "business"."dispatch_order_u" ADD CONSTRAINT "dispatch_order_u_DOUDispatchAsInvcaruniId_fkey" FOREIGN KEY ("DOUDispatchAsInvcaruniId") REFERENCES "business"."invcaruni"("CKId") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "business"."facturau" ADD CONSTRAINT "facturau_FUDispatchAsInvcaruniId_fkey" FOREIGN KEY ("FUDispatchAsInvcaruniId") REFERENCES "business"."invcaruni"("CKId") ON DELETE SET NULL ON UPDATE CASCADE;

-- Pick-up (warehouse) address printed on the dispatch order.
ALTER TABLE "business"."dispatch_order_g" ADD COLUMN "DOGPickup" VARCHAR(200);
