import type { useRole } from "@/hooks/useRole";

/** Permission map accepted by useRole().can. */
export type VoicePermission = Parameters<ReturnType<typeof useRole>["can"]>[0];

/**
 * Features that can be created by voice from the global mic button.
 * Adding one later = a registry entry here + a mutation wired in
 * VoiceCreateDialog. `party` decides which selector the modal shows.
 */
export type VoiceFeatureKey =
  | "purchase-order"
  | "dispatch-order"
  | "payable-invoice";

export type VoiceParty = "supplier" | "client";

export interface VoiceFeature {
  key: VoiceFeatureKey;
  label: string;
  party: VoiceParty;
  enabled: boolean;
  /** Shown under the recorder to tell the user what to say. */
  hint: string;
  /** Create permission the user needs; mirrors the backend route check. */
  permission: VoicePermission;
  /**
   * True when creating this record moves inventory. Such features are only
   * available in the current, open period (the server enforces it too).
   */
  movesInventory?: boolean;
  creatingLabel: string;
}

export const VOICE_FEATURES: VoiceFeature[] = [
  {
    key: "purchase-order",
    label: "Purchase order",
    party: "supplier",
    enabled: true,
    hint: "Say each product with its quantity and unit price, e.g. “10 boxes of Tahiti lime 175 g at 12.50”. You can also mention notes, payment terms or a ship date.",
    permission: { purchaseOrder: ["create"] },
    creatingLabel: "Creating purchase order...",
  },
  {
    key: "dispatch-order",
    label: "Dispatch order",
    party: "client",
    enabled: true,
    hint: "Say each product with its quantity and unit price, e.g. “10 boxes of Tahiti lime at 30”. Add “lot 118” to take a specific lot; otherwise the oldest stock is used. Name the vendor if the client has none.",
    permission: { dispatchOrder: ["create"] },
    movesInventory: true,
    creatingLabel: "Creating dispatch order...",
  },
  {
    key: "payable-invoice",
    label: "Payable invoice",
    party: "supplier",
    enabled: false,
    hint: "",
    permission: { payableInvoice: ["create"] },
    creatingLabel: "Creating payable invoice...",
  },
];
