import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { updateOrganizationSettingsSchema } from "./organization-settings.validator.js";

void describe("updateOrganizationSettingsSchema", () => {
  void it("leaves out the fields that were not sent, so they are not erased", () => {
    assert.deepEqual(
      updateOrganizationSettingsSchema.parse({ timezone: "America/New_York" }),
      { timezone: "America/New_York" },
    );
    assert.deepEqual(
      updateOrganizationSettingsSchema.parse({ internalCopyEmails: [] }),
      { internalCopyEmails: [] },
    );
  });

  void it("rejects a timezone the server can't compute", () => {
    for (const timezone of ["", "America/Springfield", "-05:00"]) {
      assert.equal(
        updateOrganizationSettingsSchema.safeParse({ timezone }).success,
        false,
        timezone,
      );
    }
  });
});
