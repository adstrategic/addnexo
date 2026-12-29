/**
 * Fails when code asks the device's clock what day it is. "Today" belongs to the
 * organization: see "What day is today" in CIVIL_DATE_CONTRACT.md. It is a test and
 * not a lint rule so that it blocks: lint already reports older errors.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("..", import.meta.url));
const FOLDERS = ["app", "components", "features", "hooks", "lib"];

interface Rule {
  allowedIn?: string[];
  pattern: RegExp;
  use: string;
}

// Local getters are fine here: the date picker works with local dates. What must
// not appear is a date that starts from the device's "now".
const RULES: Rule[] = [
  {
    allowedIn: ["lib/date.ts"],
    pattern: /new Date\(\s*\)/,
    use: "todayIso() from usePeriod()",
  },
  {
    // Counts elapsed time between two reminders, not days.
    allowedIn: ["components/period/PeriodClosingGuard.tsx"],
    pattern: /\bDate\.now\(/,
    use: "todayIso() from usePeriod()",
  },
  {
    pattern: /\.toISOString\(\)\s*\.(slice|split|substring)/,
    use: "toDateParam()",
  },
];

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|integration|integration-harness)\.ts$/.test(entry.name))
      yield path;
  }
}

/** Blanks comments but keeps line numbers. */
const withoutComments = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

function violations(source: string, file: string): string[] {
  const code = withoutComments(source);
  return RULES.filter((rule) => !rule.allowedIn?.includes(file)).flatMap(
    (rule) =>
      [...code.matchAll(new RegExp(rule.pattern, "g"))].map((match) => {
        const line = code.slice(0, match.index).split("\n").length;
        return `${file}:${line} ${match[0]} -> ${rule.use}`;
      }),
  );
}

describe("clock guard", () => {
  it("no screen uses the device's day", () => {
    const found = FOLDERS.flatMap((folder) => [
      ...sourceFiles(join(APP, folder)),
    ]).flatMap((path) =>
      violations(
        readFileSync(path, "utf8"),
        relative(APP, path).split(sep).join("/"),
      ),
    );
    assert.deepEqual(found, []);
  });

  it("catches each kind of mistake", () => {
    for (const mistake of [
      "const hoy = toDateParam(new Date());",
      "const hoy = new Date(Date.now());",
      "const dia = fecha.toISOString().slice(0, 10);",
    ]) {
      assert.equal(violations(mistake, "x.tsx").length > 0, true, mistake);
    }
  });
});
