import { MongoError } from "mongodb"
import { NextResponse } from "next/server"
import type { z } from "zod"

import { isCvApiAuthorized } from "@/lib/cv-api-auth"
import { CvApiError, cvErrorBody, invalidRequest, revisionConflict, zodDetails } from "@/lib/cv-api-error"
import { materializeCvPresets, type ContentHubDocument } from "@/lib/content-hub"
import { requireContentHub, updateContentHub } from "@/lib/content-hub-db"
import type { PageBudget } from "@/lib/cv-page-budget"
import { pdfContentDisposition } from "@/lib/cv-pdf-filename"
import type { CvPreset } from "@/lib/cv-presets"

const NO_STORE = { "Cache-Control": "no-store" }

export const cvJson = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

/** Name and message only: driver errors can carry whole documents. */
const logError = (scope: string, error: unknown) =>
  console.error(`[cv-api] ${scope}: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"}`)

export function cvErrorResponse(error: unknown): Response {
  if (!(error instanceof CvApiError)) logError("request failed", error)
  const { status, body } = cvErrorBody(error)
  return cvJson(body, status)
}

/** Authenticates, then turns every failure into the documented JSON error. */
export function cvRoute<Context>(handler: (request: Request, context: Context) => Promise<Response>) {
  return async (request: Request, context: Context): Promise<Response> => {
    try {
      if (!(await isCvApiAuthorized(request))) throw new CvApiError("UNAUTHORIZED", "Unauthorized")
      return await handler(request, context)
    } catch (error) { return cvErrorResponse(error) }
  }
}

export function pdfResponse({ name, bytes, revision, pages }: { name: string; bytes: Uint8Array; revision: number; pages: PageBudget }): Response {
  return new Response(new Uint8Array(bytes), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": pdfContentDisposition(name),
      "X-CV-Page-Count": String(pages.count),
      "X-CV-Revision": String(revision),
      "X-Robots-Tag": "noindex",
      ...(pages.withinRange === null ? {} : { "X-CV-Within-Range": String(pages.withinRange) }),
    },
  })
}

export async function readCvBody<Schema extends z.ZodTypeAny>(
  request: Request,
  schema: Schema,
  { message = "Invalid request body", allowEmpty = false } = {},
): Promise<z.output<Schema>> {
  const text = await request.text()
  let json: unknown = {}
  if (text.trim() || !allowEmpty) {
    try { json = JSON.parse(text) } catch { throw invalidRequest("The request body is not valid JSON") }
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw invalidRequest(message, zodDetails(parsed.error))
  return parsed.data
}

const unavailable = () => new CvApiError("CONTENT_HUB_UNAVAILABLE", "The CV store is unavailable")

export async function loadCvHub(): Promise<ContentHubDocument> {
  try {
    return await requireContentHub()
  } catch (error) {
    logError("cannot load the content hub", error)
    throw unavailable()
  }
}

export function requireCv(hub: ContentHubDocument, id: string): CvPreset {
  const cv = materializeCvPresets(hub).find((item) => item.id === id)
  if (!cv) throw new CvApiError("CV_NOT_FOUND", "CV not found")
  return cv
}

/** Before publication is initialized, /cv shows every draft, so every CV counts as published. */
export const isCvPublished = (hub: ContentHubDocument, id: string): boolean =>
  !hub.publicationInitialized || hub.publishedPresets.some((item) => item.id === id)

export function requireRevision(hub: ContentHubDocument, baseRevision: number): void {
  if (hub.revision !== baseRevision) throw revisionConflict(hub.revision)
}

/**
 * Stores the full list of drafts. `changedId` is the one CV being created, edited or
 * deleted: only its overrides are recomputed, so the others stay exactly as they were.
 * `hub` must be the snapshot the drafts were built from.
 */
export async function saveCvDrafts(hub: ContentHubDocument, presets: CvPreset[], changedId: string): Promise<ContentHubDocument> {
  let result: Awaited<ReturnType<typeof updateContentHub>>
  try {
    result = await updateContentHub(hub.revision, [{ type: "replace-presets", presets, activePresetId: changedId }])
  } catch (error) {
    if (!(error instanceof MongoError) && !(error instanceof Error && error.message === "CONTENT_HUB_MIGRATION_REQUIRED")) throw error
    logError("cannot save the content hub", error)
    throw unavailable()
  }
  if (!result.success) throw revisionConflict(result.latest.revision)
  return result.hub
}

export const saveCv = (hub: ContentHubDocument, cv: CvPreset) =>
  saveCvDrafts(hub, materializeCvPresets(hub).map((item) => item.id === cv.id ? cv : item), cv.id)

export const cvEditorUrl = (id: string) => `/cv/edit?cv=${encodeURIComponent(id)}`

export interface CvRouteContext { params: Promise<{ id: string }> }
