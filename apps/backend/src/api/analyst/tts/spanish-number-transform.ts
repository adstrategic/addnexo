/**
 * Boundary-safe TTS text transform that converts numeric tokens to Spanish
 * words before Cartesia (es-MX) synthesizes speech.
 *
 * Pattern follows LiveKit docs custom callable transforms:
 * https://docs.livekit.io/agents/multimodality/text/#custom-callable-transforms
 *
 * Buffer until the last whitespace so a number split across streaming chunks
 * (e.g. "17" + ",200") is still rewritten as "diecisiete mil doscientos".
 */
// LiveKit types its transforms with the node:stream/web stream, not the global one.
import { ReadableStream } from "node:stream/web";

const UNITS = [
  "cero",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
  "veinte",
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
] as const;

const TENS = [
  "",
  "",
  "veinte",
  "treinta",
  "cuarenta",
  "cincuenta",
  "sesenta",
  "setenta",
  "ochenta",
  "noventa",
] as const;

const HUNDREDS = [
  "",
  "ciento",
  "doscientos",
  "trescientos",
  "cuatrocientos",
  "quinientos",
  "seiscientos",
  "setecientos",
  "ochocientos",
  "novecientos",
] as const;

function underHundred(n: number): string {
  if (n < 30) return UNITS[n] ?? String(n);
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  if (unit === 0) return TENS[ten] ?? String(n);
  return `${TENS[ten]} y ${UNITS[unit]}`;
}

function underThousand(n: number): string {
  if (n < 100) return underHundred(n);
  if (n === 100) return "cien";
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const head = HUNDREDS[hundred] ?? String(hundred);
  if (rest === 0) return head;
  return `${head} ${underHundred(rest)}`;
}

/**
 * Convert a finite number to Spanish cardinal words (Latin American style).
 * Supports integers up to ~999_999_999_999 and fractional parts as
 * "punto" + digit words. Negatives are prefixed with "menos".
 */
export function numberToSpanishWords(n: number): string {
  if (!Number.isFinite(n)) return String(n);

  if (n < 0) return `menos ${numberToSpanishWords(-n)}`;

  const intPart = Math.trunc(n);
  const fracStr = (() => {
    if (Number.isInteger(n)) return "";
    // Keep up to 2 fractional digits as written (avoid float noise).
    const raw = n.toFixed(6).replace(/\.?0+$/, "");
    const dot = raw.indexOf(".");
    return dot === -1 ? "" : raw.slice(dot + 1);
  })();

  let words = integerToSpanishWords(intPart);
  if (fracStr.length > 0) {
    const fracWords = [...fracStr]
      .map((d) => UNITS[Number(d)] ?? d)
      .join(" ");
    words = `${words} punto ${fracWords}`;
  }
  return words;
}

function integerToSpanishWords(n: number): string {
  if (n === 0) return "cero";
  if (n < 1000) return underThousand(n);

  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    const head =
      thousands === 1 ? "mil" : `${underThousand(thousands)} mil`;
    if (rest === 0) return head;
    return `${head} ${underThousand(rest)}`;
  }

  if (n < 1_000_000_000) {
    const millions = Math.floor(n / 1_000_000);
    const rest = n % 1_000_000;
    const head =
      millions === 1
        ? "un millón"
        : `${integerToSpanishWords(millions)} millones`;
    if (rest === 0) return head;
    return `${head} ${integerToSpanishWords(rest)}`;
  }

  const billions = Math.floor(n / 1_000_000_000);
  const rest = n % 1_000_000_000;
  const head =
    billions === 1
      ? "mil millones"
      : `${integerToSpanishWords(billions)} mil millones`;
  if (rest === 0) return head;
  return `${head} ${integerToSpanishWords(rest)}`;
}

/**
 * Rewrite a fully-buffered (whitespace-safe) string: convert numeric tokens
 * to Spanish words. Skips ISO-like dates (YYYY-MM-DD) and slash dates.
 */
/** Digit-free index encoding so masked placeholders survive number rewriting. */
function indexToLetters(i: number): string {
  let n = i;
  let out = "";
  do {
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

function lettersToIndex(s: string): number {
  let n = 0;
  for (const ch of s) {
    n = n * 26 + (ch.charCodeAt(0) - 96);
  }
  return n - 1;
}

export function rewriteNumbersInText(text: string): string {
  // Protect ISO dates and slash dates by temporarily masking them.
  // Placeholders must contain no digits (otherwise the number pass rewrites them).
  const masks: string[] = [];
  const masked = text.replace(
    /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
    (match) => {
      const i = masks.length;
      masks.push(match);
      return `\u0000DATE${indexToLetters(i)}\u0000`;
    },
  );

  // Percentages: 50% / 12,5% / 12.5%
  let out = masked.replace(
    /(\d{1,3}(?:[,.]\d{3})*|\d+)(?:[.,](\d+))?%/g,
    (_m, intRaw: string, frac?: string) => {
      const intPart = Number(intRaw.replace(/[,.]/g, ""));
      if (!Number.isFinite(intPart)) return _m;
      const value =
        frac !== undefined
          ? Number(`${String(intPart)}.${frac}`)
          : intPart;
      return `${numberToSpanishWords(value)} por ciento`;
    },
  );

  // Plain numbers with optional thousands separators and optional decimal.
  // Matches: 17200, 1,020, 1.020, 1020.5, 1,020.50
  out = out.replace(
    /(?<![\d/\-])(\d{1,3}(?:[,.]\d{3})+|\d+)(?:[.,](\d+))?(?![\d/\-])/g,
    (match, intRaw: string, frac?: string) => {
      // Ambiguous: "1.020" could be thousand (LA) or decimal (EU). Prefer
      // thousands-group pattern when groups of 3 after separators.
      const hasGroupedThousands = /^(?:\d{1,3})(?:[,.]\d{3})+$/.test(
        intRaw,
      );
      let intPart: number;
      if (hasGroupedThousands) {
        intPart = Number(intRaw.replace(/[,.]/g, ""));
      } else {
        intPart = Number(intRaw);
      }
      if (!Number.isFinite(intPart)) return match;

      if (frac !== undefined) {
        // Decimal: if intRaw had no grouping and used "," as decimal in the
        // original match like "1020,5", the regex already split it.
        const value = Number(`${String(intPart)}.${frac}`);
        return numberToSpanishWords(value);
      }
      return numberToSpanishWords(intPart);
    },
  );

  return out.replace(/\u0000DATE([a-z]+)\u0000/g, (_m, letters: string) => {
    return masks[lettersToIndex(letters)] ?? _m;
  });
}

/**
 * LiveKit ttsTextTransforms custom callable.
 * Buffers across token boundaries so numbers split by the LLM stream are
 * still converted as a whole.
 */
export function spanishNumbers(
  text: ReadableStream<string>,
): ReadableStream<string> {
  return new ReadableStream({
    async start(controller) {
      const reader = text.getReader();
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += value;
          const lastSpace = buffer.lastIndexOf(" ");
          if (lastSpace !== -1) {
            const safe = buffer.slice(0, lastSpace + 1);
            controller.enqueue(rewriteNumbersInText(safe));
            buffer = buffer.slice(lastSpace + 1);
          }
        }
        if (buffer) {
          controller.enqueue(rewriteNumbersInText(buffer));
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      } finally {
        reader.releaseLock();
      }
    },
  });
}
