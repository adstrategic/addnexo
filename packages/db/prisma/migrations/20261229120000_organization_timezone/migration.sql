-- Timezone that decides what day it is for each organization.
-- Null = not confirmed yet: the application falls back to America/Bogota.
ALTER TABLE "business"."organization_settings" ADD COLUMN "OSTimezone" VARCHAR(64);
