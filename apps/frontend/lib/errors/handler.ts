import { AxiosError } from "axios";
import type { ApiErrorCode, UnifiedErrorResponse } from "@/lib/api/types";
import { ZodError } from "zod";

/**
 * Normalised error class used across the frontend.
 * `code` matches the backend error codes (use ApiErrorCode for known codes).
 * `fields` carries per-field messages so the dispatcher can call setError.
 */
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: ApiErrorCode | string,
    message: string,
    public details?: unknown,
    public fields?: Record<string, string[]>,
    public redirectTo?: string,
    /** Reserved; not used in UI for now */
    public readOnly?: boolean,
  ) {
    super(message);
    this.name = "ApiError";
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, ApiError);
    }
  }
}

/**
 * Transform any error into a typed ApiError.
 * Handles: frontend ZodError, network errors, the unified backend contract,
 * and generic HTTP errors.
 */
export function handleApiError(error: unknown): never {
  // Frontend Zod parse failure (response didn't match expected schema)
  if (error instanceof ZodError) {
    // The user-facing message is generic; in development, show which fields
    // of the response did not match so the cause is visible immediately.
    if (process.env.NODE_ENV !== "production") {
      console.error(
        "[api] Response did not match the expected schema:",
        error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        ),
      );
    }
    throw new ApiError(
      500,
      "INTERNAL_ERROR",
      "Received invalid data from server",
      error.issues,
    );
  }

  // Network error or request timeout (no response at all)
  if (error instanceof AxiosError && !error.response) {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Network error. Please check your connection and try again.",
      error.message,
    );
  }

  // HTTP error response
  if (error instanceof AxiosError && error.response) {
    const { status, data } = error.response;

    // Unified contract: { code, message, statusCode, fields?, redirectTo?, readOnly? }
    if (
      data &&
      typeof data === "object" &&
      "code" in data &&
      "message" in data &&
      "statusCode" in data
    ) {
      const unified = data as UnifiedErrorResponse;
      throw new ApiError(
        unified.statusCode,
        unified.code,
        unified.message,
        data,
        unified.fields,
        unified.redirectTo,
        unified.readOnly, // kept for parity with backend; not used in UI yet
      );
    }

    // Generic HTTP error (unrecognised response shape)
    throw new ApiError(
      status,
      `HTTP_${status}`,
      `Request failed with status ${status}`,
      data,
    );
  }

  // Non-Axios error
  if (error instanceof Error) {
    throw new ApiError(500, "INTERNAL_ERROR", error.message, error);
  }

  throw new ApiError(
    500,
    "INTERNAL_ERROR",
    "An unexpected error occurred",
    error,
  );
}

/**
 * `handleApiError` for requests made with `responseType: "blob"`.
 *
 * Axios hands back the error body as a Blob on those requests, so the unified
 * `{ code, message, statusCode }` envelope is unreadable and a 400 surfaces as
 * "Request failed with status 400" instead of the backend's message. Decoding
 * a Blob needs `await`, which is why this is a separate async function rather
 * than a branch inside the synchronous `handleApiError`.
 */
export async function handleApiBlobError(error: unknown): Promise<never> {
  if (error instanceof AxiosError && error.response?.data instanceof Blob) {
    const text = await error.response.data.text().catch(() => "");
    try {
      error.response.data = JSON.parse(text);
    } catch {
      // Not JSON (a truncated PDF, a proxy's HTML error page): leave the body
      // alone and let the generic HTTP branch report the status.
    }
  }
  return handleApiError(error);
}
