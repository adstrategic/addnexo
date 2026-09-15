import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { getLogoDataUrl } from "./logo.js";

const sourcePngPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../assets/addnexo.png",
);

describe("getLogoDataUrl", () => {
  it("returns a PNG data URL", () => {
    assert.match(getLogoDataUrl(), /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
  });

  // The generated module is committed, so it can drift from the PNG it was
  // built from. Regenerate with `pnpm assets:logo` when this fails.
  it("stays in sync with src/assets/addnexo.png", () => {
    const expected = `data:image/png;base64,${readFileSync(sourcePngPath).toString("base64")}`;
    assert.equal(getLogoDataUrl(), expected);
  });

  it("returns the same string on repeat calls", () => {
    assert.equal(getLogoDataUrl(), getLogoDataUrl());
  });
});
