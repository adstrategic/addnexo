import type { ReactNode } from "react";
import { ApiError } from "@/lib/errors/handler";

/** Renders one reason per line inside a toast description. */
export function joinLines(lines: string[]): ReactNode {
  if (lines.length === 0) return undefined;
  return (
    <ul className="mt-1 list-disc space-y-1 pl-4">
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
}

/**
 * Voice failures carry the reason the user must act on (missing price,
 * unknown product...) in `message` and per-item `fields`. Show all of it —
 * the generic mutation handler would collapse it to "Something went wrong".
 */
export function describeVoiceError(error: unknown): {
  title: string;
  description?: ReactNode;
} {
  if (!(error instanceof ApiError)) {
    return { title: "Could not create by voice. Please try again." };
  }
  if (error.statusCode === 503 || error.code === "SERVICE_UNAVAILABLE") {
    return {
      title: "Voice is not configured on the server.",
      description: error.message,
    };
  }
  if (error.statusCode === 403) {
    return { title: "You don't have permission to create this record." };
  }
  const reasons = error.fields
    ? Object.entries(error.fields)
        .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
        .flatMap(([, messages]) => messages)
    : [];
  return { title: error.message, description: joinLines(reasons) };
}
