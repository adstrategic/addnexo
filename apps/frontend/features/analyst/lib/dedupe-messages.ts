import type { ReceivedMessage } from "@livekit/components-react";

const SEGMENT_ID_ATTR = "lk.segment_id";

/**
 * Collapses interim + final user transcription streams that share the same
 * `lk.segment_id` into a single bubble. LiveKit publishes interim and final
 * STT results as separate text streams with different `streamInfo.id` values
 * but the same segment id; `useSessionMessages` keys by stream id, so without
 * this step the UI shows duplicate user bubbles.
 *
 * See https://docs.livekit.io/agents/multimodality/text/ and livekit/agents#3138.
 */
export function dedupeSessionMessages(
  messages: ReceivedMessage[],
): ReceivedMessage[] {
  const byKey = new Map<string, ReceivedMessage>();
  for (const m of messages) {
    const segmentId = m.attributes?.[SEGMENT_ID_ATTR];
    const key = segmentId ? `seg:${segmentId}` : `id:${m.id}`;
    // Later streams (final) overwrite earlier ones (interim).
    byKey.set(key, m);
  }
  return Array.from(byKey.values()).sort((a, b) => a.timestamp - b.timestamp);
}
