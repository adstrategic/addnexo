import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SUBMIT_DISPATCH_ORDER_TOOL } from "../dispatch-order/dispatch-order.voice.prompt.js";
import { SUBMIT_PURCHASE_ORDER_TOOL } from "../purchase-order/purchase-order.voice.prompt.js";
import {
  countUnionParams,
  MAX_STRICT_UNION_PARAMS,
} from "./voice-tool-schema.js";

void describe("countUnionParams", () => {
  void it("counts type arrays and anyOf, including nested item fields", () => {
    assert.equal(
      countUnionParams({
        properties: {
          a: { type: ["string", "null"] },
          b: { type: "string" },
          items: {
            items: {
              properties: {
                c: { anyOf: [{ type: "number" }, { type: "null" }] },
                d: { type: ["integer", "null"] },
              },
            },
          },
        },
      }),
      3,
    );
  });
});

// The API rejects strict tool schemas above this limit at request time, which
// mocked tests never hit — so check every voice tool here.
void describe("voice tool schemas stay within the strict union limit", () => {
  for (const tool of [SUBMIT_PURCHASE_ORDER_TOOL, SUBMIT_DISPATCH_ORDER_TOOL]) {
    void it(tool.name, () => {
      const unions = countUnionParams(tool.input_schema);
      assert.ok(
        unions <= MAX_STRICT_UNION_PARAMS,
        `${tool.name} has ${String(unions)} union-typed parameters (limit ${String(MAX_STRICT_UNION_PARAMS)})`,
      );
    });
  }
});
