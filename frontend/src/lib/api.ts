/** Thin client for the NAVWatch FastAPI backend (frontend spec section 12). */
import type { ErrorResponse } from "./api-types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

/** The fixed fund order (main spec). Used only for routing checks; all fund data comes from the API. */
export const SCHEME_CODES = [151750, 118955, 118989, 119016, 130503] as const;
export const DEFAULT_FUND = 118989;

/** Give up on one request after this long; the app then shows the snapshot (spec 7.7). */
const REQUEST_TIMEOUT_MS = 75_000;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, signal: combined });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(0, "unreachable", "Couldn't reach the data server.");
  }
  if (!res.ok) {
    let body: ErrorResponse | null = null;
    try {
      body = (await res.json()) as ErrorResponse;
    } catch {}
    throw new ApiError(res.status, body?.error.code ?? "error", body?.error.message ?? `Request failed (${res.status}).`);
  }
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string, signal?: AbortSignal) => request<T>(path, undefined, signal);

export const apiPost = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  request<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, signal);

/** Threshold as the API expects it, e.g. 1 → "1.0". */
export const thresholdParam = (t: number) => t.toFixed(1);
