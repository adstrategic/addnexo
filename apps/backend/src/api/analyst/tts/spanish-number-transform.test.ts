import assert from "node:assert/strict";
import { ReadableStream } from "node:stream/web";
import test from "node:test";

import {
  numberToSpanishWords,
  rewriteNumbersInText,
  spanishNumbers,
} from "./spanish-number-transform.js";

void test("numberToSpanishWords covers common money amounts", () => {
  assert.equal(numberToSpanishWords(0), "cero");
  assert.equal(numberToSpanishWords(100), "cien");
  assert.equal(numberToSpanishWords(1020), "mil veinte");
  assert.equal(numberToSpanishWords(17200), "diecisiete mil doscientos");
  assert.equal(numberToSpanishWords(1_000_000), "un millón");
  assert.equal(numberToSpanishWords(-50), "menos cincuenta");
});

void test("numberToSpanishWords speaks fractional digits after punto", () => {
  assert.equal(numberToSpanishWords(1020.5), "mil veinte punto cinco");
  assert.equal(
    numberToSpanishWords(12.05),
    "doce punto cero cinco",
  );
});

void test("rewriteNumbersInText converts grouped thousands and percents", () => {
  assert.match(
    rewriteNumbersInText("Facturaste 17,200 dólares"),
    /diecisiete mil doscientos/,
  );
  assert.match(
    rewriteNumbersInText("El margen es 50%"),
    /cincuenta por ciento/,
  );
});

void test("rewriteNumbersInText leaves ISO dates intact", () => {
  const out = rewriteNumbersInText("Periodo desde 2026-07-15 hasta hoy");
  assert.match(out, /2026-07-15/);
  assert.doesNotMatch(out, /dos mil veintiséis/);
});

void test("spanishNumbers buffers across chunk boundaries", async () => {
  const input = new ReadableStream<string>({
    start(controller) {
      controller.enqueue("Facturaste 17");
      controller.enqueue(",200 dólares este mes.");
      controller.close();
    },
  });

  const chunks: string[] = [];
  const reader = spanishNumbers(input).getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const joined = chunks.join("");
  assert.match(joined, /diecisiete mil doscientos/);
  assert.doesNotMatch(joined, /17,?200/);
});
