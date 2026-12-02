import { HttpErrorResponse } from '@angular/common/http';

/** RFC 7807 problem details, the error body both the .NET and the Rust services return. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  /** Validation errors per field (ASP.NET Core's ValidationProblemDetails). */
  errors?: Record<string, string[]>;
  /** Machine-readable reason, e.g. "email-taken", for the UI to pick its own message. */
  code?: string;
}

export type ApiErrorKind =
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'validation'
  | 'rate-limited'
  | 'server'
  | 'unknown';

/**
 * Every failed API call surfaces as one of these, so features check `kind` and `code`
 * instead of status numbers and response shapes.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly kind: ApiErrorKind,
    /** HTTP status, 0 when the request never got a response. */
    readonly status: number,
    message: string,
    readonly code: string | null = null,
    readonly fieldErrors: Readonly<Record<string, string[]>> = {},
    /** From the Retry-After header on 429, in seconds. */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

export function toApiError(response: HttpErrorResponse): ApiError {
  const kind = kindOf(response.status);
  const problem = asProblem(response.error);
  return new ApiError(
    kind,
    response.status,
    problem?.detail || problem?.title || fallbackMessage(kind),
    problem?.code ?? null,
    problem?.errors ?? {},
    kind === 'rate-limited' ? retryAfter(response.headers.get('Retry-After')) : null,
  );
}

function kindOf(status: number): ApiErrorKind {
  if (status === 0) return 'network';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  if (status === 400 || status === 422) return 'validation';
  if (status === 429) return 'rate-limited';
  if (status >= 500) return 'server';
  return 'unknown';
}

function asProblem(body: unknown): ProblemDetails | null {
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body !== null && typeof body === 'object' ? (body as ProblemDetails) : null;
}

/** Retry-After is either seconds or an HTTP date. */
function retryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, Math.round((date - Date.now()) / 1000));
}

function fallbackMessage(kind: ApiErrorKind): string {
  switch (kind) {
    case 'network':
      return $localize`:@@api.error.network:Can’t reach Glossodos. Check your connection and try again.`;
    case 'server':
      return $localize`:@@api.error.server:Something went wrong on our side. Try again in a moment.`;
    default:
      return $localize`:@@api.error.unknown:That didn’t work. Try again.`;
  }
}
