export interface MinanoCmsApiErrorParams {
  status: number;
  code: string;
  message: string;
  details?: unknown;
  retryAfter?: number;
}

/**
 * Thrown for any non-2xx response from the public API or the admin API.
 * `code` mirrors the API's error code (`NOT_FOUND`, `VALIDATION_ERROR`, `QUOTA_EXCEEDED`, ...); falls back to
 * "UNKNOWN" if the response body isn't the documented { error: { code, message } } shape.
 * `details` carries per-field problems for `VALIDATION_ERROR` (e.g. a form submission).
 * `retryAfter` is the `Retry-After` header in seconds, when the server sent one (429).
 */
export class MinanoCmsApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly retryAfter: number | undefined;

  constructor({ status, code, message, details, retryAfter }: MinanoCmsApiErrorParams) {
    super(message);
    this.name = 'MinanoCmsApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const error = (body as { error: unknown }).error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code: unknown }).code === 'string' &&
    typeof (error as { message: unknown }).message === 'string'
  );
}

/** Builds a MinanoCmsApiError from a non-2xx response. */
export async function toApiError(res: Response): Promise<MinanoCmsApiError> {
  const body: unknown = await res.json().catch(() => undefined);
  const errorBody = isErrorBody(body) ? body.error : undefined;
  const retryAfterHeader = Number(res.headers.get('retry-after'));
  return new MinanoCmsApiError({
    status: res.status,
    code: errorBody?.code ?? 'UNKNOWN',
    message: errorBody?.message ?? res.statusText,
    details: errorBody?.details,
    ...(res.headers.has('retry-after') && Number.isFinite(retryAfterHeader) ? { retryAfter: retryAfterHeader } : {}),
  });
}
