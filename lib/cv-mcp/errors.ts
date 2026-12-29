import { CvApiError, cvErrorBody } from "@/lib/cv-api-error"

const NEXT_STEP: Record<string, string> = {
  INVALID_REQUEST: "Fix the fields listed in details and call again. Nothing was saved.",
  CV_NOT_FOUND: "Call cv_list for the current IDs.",
  REVISION_CONFLICT: "Nothing was saved. Read the CV again with cv_get, check that your edit still makes sense, then retry with the revision it returns. Do not just resend with latestRevision.",
  CV_PUBLISHED: "Nothing was deleted. Set deletePublished only if the user agrees to remove this CV from the public site.",
  CONTENT_HUB_UNAVAILABLE: "The database is unavailable. Try again later.",
  PDF_RENDERER_UNAVAILABLE: "The server cannot make PDFs now. Nothing was changed. Tell the user if it persists.",
}

function budgetStep(pages: unknown): string {
  const { count, min } = (pages ?? {}) as { count?: number; min?: number }
  const remedy = count !== undefined && min !== undefined && count < min
    ? "It is too short: add relevant, true content with cv_update, or lower the target."
    : "It is too long: run cv_fit_pages, or shorten the text with cv_update and tell the user what changed."
  return `No link was made. ${remedy} Set allowOutOfRange only if the user accepts this page count.`
}

/** The same failure REST reports, plus what to do next. `write` marks calls that can change stored data. */
export function errorResult(error: unknown, { write = false } = {}): Record<string, unknown> {
  const { code, error: message, revision, pages, details } = cvErrorBody(error).body
  // A database error during a save does not prove that nothing was saved.
  const unknown = write && (code === "INTERNAL_ERROR" || code === "CONTENT_HUB_UNAVAILABLE")
  // `flatten()` output repeats what `issues` says with full paths.
  const useful = details && typeof details === "object"
    ? Object.fromEntries(Object.entries(details).filter(([key]) => key !== "formErrors" && key !== "fieldErrors"))
    : details
  const nextStep = unknown ? "The change may or may not have been saved. Check with cv_list or cv_get before retrying."
    : code === "PAGE_BUDGET_EXCEEDED" ? budgetStep(pages) : NEXT_STEP[String(code)]
  return {
    code, message,
    ...(unknown ? { outcome: "unknown" } : {}),
    ...(revision === undefined ? {} : { latestRevision: revision }),
    ...(pages === undefined ? {} : { pages }),
    ...(useful === undefined ? {} : { details: useful }),
    ...(nextStep ? { nextStep } : {}),
  }
}

export const isExpected = (error: unknown): boolean => error instanceof CvApiError
