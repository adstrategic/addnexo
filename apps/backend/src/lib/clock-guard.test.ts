/**
 * Fails when code asks the server's clock what day it is. "Today" belongs to the
 * organization: see "What day is today" in CIVIL_DATE_CONTRACT.md. It is a test and
 * not a lint rule so that it blocks: lint already reports older errors.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const SCHEMA = fileURLToPath(
  new URL(
    "../../../../packages/db/prisma/schema/business.prisma",
    import.meta.url,
  ),
);

/** Every calendar-day column: writing an instant there stores the UTC day. */
const dateOnlyColumns = [
  ...readFileSync(SCHEMA, "utf8").matchAll(/^\s*(\w+)\s+DateTime\??.*@db\.Date\b/gm),
].map((match) => match[1]);

interface Rule {
  allowedIn?: string[];
  pattern: RegExp;
  use: string;
}

const RULES: Rule[] = [
  {
    pattern: /\.(get|set)(Date|Day|FullYear|Hours|Month)\(/,
    use: "UTC getters on calendar days, or organization-clock.ts for today",
  },
  {
    pattern: /new Date\(\s*[\w.]+\s*([+-]\s*\w+\s*)?,/,
    use: "toPrismaDateOnly() or Date.UTC()",
  },
  {
    pattern:
      /toIsoDateOnly\(\s*new Date\(\)|new Date\(\)\s*\.toISOString\(\)\s*\.(slice|split|substring)/,
    use: "getOrganizationToday()",
  },
  {
    pattern: /\.toLocale(Date|Time)String\((?![^)]*timeZone)/,
    use: "the organization's timeZone option",
  },
  {
    allowedIn: ["lib/business-dates.ts"],
    pattern: /["'`]America\/\w+/,
    use: "getOrganizationTimezone()",
  },
  {
    pattern: new RegExp(`\\b(${dateOnlyColumns.join("|")}):\\s*new Date\\(\\)`),
    use: "getOrganizationTodayDateOnly()",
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

void describe("clock guard", () => {
  void it("nothing in the backend uses the server's day", () => {
    // src/scripts holds manual development checks, not product code.
    const files = [...sourceFiles(SRC)].filter(
      (path) => !path.startsWith(join(SRC, "scripts")),
    );
    const found = files.flatMap((path) =>
      violations(
        readFileSync(path, "utf8"),
        relative(SRC, path).split(sep).join("/"),
      ),
    );
    assert.deepEqual(found, []);
  });

  void it("catches each kind of mistake", () => {
    assert.ok(dateOnlyColumns.includes("FGFechaCreado"));
    for (const mistake of [
      "const mes = new Date().getMonth() + 1;",
      "const inicio = new Date(ano, mes - 1, 1);",
      "const hoy = toIsoDateOnly(new Date());",
      "const hoy = new Date().toISOString().slice(0, 10);",
      'fecha.toLocaleDateString("en-US", { day: "2-digit" })',
      'const zona = "America/Bogota";',
      "data: { FGFechaCreado: new Date() }",
    ]) {
      assert.equal(violations(mistake, "x.ts").length > 0, true, mistake);
    }
  });
});
