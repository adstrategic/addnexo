import { toast } from "sonner";
import { ApiError } from "@/lib/errors/handler";
import { describeVoiceError, joinLines } from "./voice-errors";

const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Success toast for a voice-created document, plus a long-lived warning that
 * lists every spoken item that could not be added and why.
 */
export function showVoiceCreatedToasts(params: {
  documentLabel: string;
  documentNumber: number;
  addedCount: number;
  failedReasons: string[];
}) {
  toast.success(
    `${params.documentLabel} #${params.documentNumber} created with ${plural(params.addedCount, "item")}`,
  );
  if (params.failedReasons.length > 0) {
    toast.warning(
      `${plural(params.failedReasons.length, "item")} could not be added`,
      { description: joinLines(params.failedReasons), duration: 15000 },
    );
  }
}

/** Error toast that keeps every reason the server sent (per item / field). */
export function showVoiceErrorToast(error: unknown) {
  const { title, description } = describeVoiceError(error);
  toast.error(title, {
    description,
    duration: error instanceof ApiError && error.fields ? 15000 : 6000,
  });
}
