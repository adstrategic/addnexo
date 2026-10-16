import OpenAI, { toFile } from "openai";

// Lazy singleton — OPENAI_API_KEY is optional, so a missing key must not crash
// server startup. Controllers check isTranscriptionConfigured() first.
let client: null | OpenAI = null;

function getClient(): OpenAI {
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

export function isTranscriptionConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

// Whisper accepts a short "prompt" (~224 tokens) that biases spelling toward
// the words it contains. Roughly 4 characters per token keeps us under it.
const MAX_HINT_CHARS = 800;

/**
 * Builds a Whisper spelling hint from vocabulary the speaker is likely to use
 * (supplier and product names), truncated at a word boundary.
 */
export function buildTranscriptionHint(words: string[]): string {
  let hint = "";
  for (const word of words) {
    const next = hint ? `${hint}, ${word}` : word;
    if (next.length > MAX_HINT_CHARS) break;
    hint = next;
  }
  return hint;
}

/**
 * Transcribe an audio buffer with OpenAI Whisper (whisper-1). The language is
 * auto-detected. Whisper picks the decoder from the FILENAME extension, so the
 * name is `recording.mp4` only when the mime says mp4; everything else is the
 * webm/opus the browser MediaRecorder produces.
 */
export async function transcribeAudio(
  buffer: Buffer,
  mimeType: string,
  hint?: string,
): Promise<string> {
  const ext = mimeType.includes("mp4") ? "mp4" : "webm";
  const file = await toFile(buffer, `recording.${ext}`, { type: mimeType });
  const response = await getClient().audio.transcriptions.create({
    file,
    model: "whisper-1",
    ...(hint ? { prompt: hint } : {}),
  });
  return response.text;
}
