export const observePath = "/v1/observe";
export const readyPath = "/v1/ready";
export const observeSocket = "/run/netlore-fetch/observe.sock";
export const maxUrlBytes = 4 * 1024;
export const maxRequestBytes = 8 * 1024;
export const maxResponseBytes = 2 * 1024 * 1024;
export const maxRedirects = 5;
export const connectTimeoutMs = 5_000;
export const totalTimeoutMs = 10_000;

export type ObservationRequest = { url: string; redirectMode?: "report"; inspect?: true };
export type Inspection = {
  redirectKey?: string | null;
  contentType?: string | null;
  title?: string | null;
  description?: string | null;
};
export type FetchErrorCode =
  | "invalid_request" | "unauthorized" | "invalid_url" | "forbidden_destination"
  | "dns_failed" | "timeout" | "unreachable" | "invalid_response"
  | "too_many_redirects" | "response_too_large" | "unsupported_encoding"
  | "busy" | "rate_limited";

export type FetchObservation =
  | { ok: true; status: number; redirects: number; elapsedMs: number; inspection?: Inspection }
  | { ok: false; code: FetchErrorCode };

export class FetchFailure extends Error {
  constructor(readonly code: FetchErrorCode) {
    super(code);
  }
}
