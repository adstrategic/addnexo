import { ADDNEXO_LOGO_DATA_URL } from "../assets/addnexo-logo.generated.js";

/**
 * Company logo as a PNG data URL, for embedding in PDF payload HTML.
 *
 * Inlined at build time rather than read from disk: `tsc` does not copy
 * src/assets/*.png into dist/, so a runtime readFileSync succeeded under tsx in
 * dev and threw ENOENT in the built container.
 */
export function getLogoDataUrl(): string {
  return ADDNEXO_LOGO_DATA_URL;
}
