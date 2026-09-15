// Regenerates src/assets/addnexo-logo.generated.ts from src/assets/addnexo.png.
//
// The PDF services need the logo at runtime, but `tsc` only emits .js from .ts —
// it never copies binary assets into dist/, so reading the .png at runtime works
// in dev (tsx runs from src/) and throws ENOENT in the built container. Baking
// the bytes into a .ts module means the logo is compiled like any other source.
//
// Run with: pnpm assets:logo
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.join(here, "../src/assets/addnexo.png");
const outputPath = path.join(here, "../src/assets/addnexo-logo.generated.ts");

const dataUrl = `data:image/png;base64,${readFileSync(sourcePath).toString("base64")}`;

writeFileSync(
  outputPath,
  `// GENERATED FILE — do not edit by hand.
// Source: src/assets/addnexo.png
// Regenerate: pnpm assets:logo
//
// The logo is inlined as a data URL so it survives \`tsc\`, which does not copy
// binary assets into dist/. See scripts/generate-logo-module.mjs.

// Annotated \`string\` rather than left to inference: the inferred literal type
// would make the emitted .d.ts a ~100 KB string literal, slowing every consumer.
export const ADDNEXO_LOGO_DATA_URL: string =
  "${dataUrl}";
`,
  "utf8",
);

const kb = (dataUrl.length / 1024).toFixed(1);
console.log(`Wrote ${path.relative(process.cwd(), outputPath)} (${kb} KB data URL)`);
