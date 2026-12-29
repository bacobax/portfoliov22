import type { ZodError } from "zod"

export const CV_API_STATUS = {
  INVALID_REQUEST: 400,
  UNAUTHORIZED: 401,
  CV_NOT_FOUND: 404,
  LINK_INVALID: 404,
  REVISION_CONFLICT: 409,
  CV_PUBLISHED: 409,
  LINK_OUTDATED: 409,
  PAGE_BUDGET_EXCEEDED: 422,
  INTERNAL_ERROR: 500,
  CONTENT_HUB_UNAVAILABLE: 503,
  PDF_RENDERER_UNAVAILABLE: 503,
} as const

export type CvApiErrorCode = keyof typeof CV_API_STATUS

/** A failure whose message is safe to show the caller. */
export class CvApiError extends Error {
  constructor(
    readonly code: CvApiErrorCode,
    message: string,
    readonly options: { details?: unknown; /** Extra top-level response fields. */ body?: Record<string, unknown> } = {},
  ) {
    super(message)
    this.name = "CvApiError"
  }

  get status(): number {
    return CV_API_STATUS[this.code]
  }
}

export const invalidRequest = (message: string, details?: unknown) => new CvApiError("INVALID_REQUEST", message, { details })

export const revisionConflict = (revision: number) =>
  new CvApiError("REVISION_CONFLICT", "Content changed; read it again and reconcile before retrying", { body: { revision } })

/** `flatten()` for existing clients, plus full paths: nested problems are unfindable without them. */
export const zodDetails = (error: ZodError) => ({
  ...error.flatten(),
  issues: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
})

export function cvErrorBody(error: unknown): { status: number; body: Record<string, unknown> } {
  const known = error instanceof CvApiError ? error : new CvApiError("INTERNAL_ERROR", "Unexpected server error")
  return {
    status: known.status,
    body: {
      success: false,
      code: known.code,
      error: known.message,
      ...known.options.body,
      ...(known.options.details === undefined ? {} : { details: known.options.details }),
    },
  }
}
