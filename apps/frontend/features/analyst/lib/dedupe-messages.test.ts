import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ReceivedMessage } from "@livekit/components-react";

import { dedupeSessionMessages } from "./dedupe-messages.js";

function msg(
  partial: Partial<ReceivedMessage> &
    Pick<ReceivedMessage, "id" | "timestamp" | "type"> & {
      message?: string;
    },
): ReceivedMessage {
  return {
    message: partial.message ?? "",
    attributes: partial.attributes,
    from: partial.from,
    ...partial,
  } as ReceivedMessage;
}

describe("dedupeSessionMessages", () => {
  it("collapses interim+final with the same lk.segment_id into one (keeps final text)", () => {
    const interim = msg({
      id: "stream-interim",
      type: "userTranscript",
      message: "hola mun",
      timestamp: 1000,
      attributes: {
        "lk.segment_id": "seg-1",
        "lk.transcription_final": "false",
      },
    });
    const final = msg({
      id: "stream-final",
      type: "userTranscript",
      message: "hola mundo",
      timestamp: 1100,
      attributes: {
        "lk.segment_id": "seg-1",
        "lk.transcription_final": "true",
      },
    });

    const result = dedupeSessionMessages([interim, final]);
    assert.equal(result.length, 1);
    assert.equal(result[0]?.id, "stream-final");
    assert.equal(
      "message" in result[0]! ? result[0].message : "",
      "hola mundo",
    );
  });

  it("preserves distinct messages that have no shared segment_id", () => {
    const a = msg({
      id: "a",
      type: "userTranscript",
      message: "one",
      timestamp: 100,
    });
    const b = msg({
      id: "b",
      type: "agentTranscript",
      message: "two",
      timestamp: 200,
    });

    const result = dedupeSessionMessages([a, b]);
    assert.equal(result.length, 2);
    assert.equal(result[0]?.id, "a");
    assert.equal(result[1]?.id, "b");
  });

  it("sorts by timestamp after collapsing", () => {
    const later = msg({
      id: "later",
      type: "agentTranscript",
      message: "agent",
      timestamp: 300,
      attributes: { "lk.segment_id": "seg-agent" },
    });
    const earlierInterim = msg({
      id: "early-i",
      type: "userTranscript",
      message: "u",
      timestamp: 100,
      attributes: { "lk.segment_id": "seg-user" },
    });
    const earlierFinal = msg({
      id: "early-f",
      type: "userTranscript",
      message: "user",
      timestamp: 150,
      attributes: { "lk.segment_id": "seg-user" },
    });

    const result = dedupeSessionMessages([later, earlierInterim, earlierFinal]);
    assert.equal(result.length, 2);
    assert.equal(result[0]?.id, "early-f");
    assert.equal(result[1]?.id, "later");
  });
});
