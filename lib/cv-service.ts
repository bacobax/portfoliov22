import type { z } from "zod"

import type { CvAgentDocument } from "@/lib/cv-agent-document"
import { cvEditorUrl, isCvPublished, loadCvHub, requireCv, requireRevision, saveCv, saveCvDrafts } from "@/lib/cv-api"
import { CvApiError, invalidRequest } from "@/lib/cv-api-error"
import { canonicalCvSeedFromHub, materializeCvPresets, type ContentHubDocument } from "@/lib/content-hub"
import { CV_DOCUMENT_SCHEMA_VERSION, FONT_MIN_PT } from "@/lib/cv-document"
import type { CvDownloadClaims } from "@/lib/cv-download-token"
import { fitTextSize, pageBudget, type cvCreateSchema, type FitResult, type fitRequestSchema, type PageBudget } from "@/lib/cv-page-budget"
import { applyCvPatch, checkSectionType, createdIds, type CvPatch } from "@/lib/cv-patch"
import { withRenderedCv } from "@/lib/cv-pdf"
import { copyPreset, createRegionalPreset, type CvPreset } from "@/lib/cv-presets"
import { cvQualityNotes } from "@/lib/cv-quality"
import { cvSnapshotId } from "@/lib/cv-render-token"
import { COUNTRY_LOCALES } from "@/lib/cv-templates"

/* Every CV operation, shared by the REST routes and the MCP tools. Inputs are already
   validated and callers already authorized; failures are thrown as CvApiError. */

export async function listCvs() {
  const hub = await loadCvHub()
  return {
    revision: hub.revision,
    documents: materializeCvPresets(hub).map((cv) => ({
      id: cv.id, name: cv.name, visible: cv.visible, published: isCvPublished(hub, cv.id),
      layout: cv.layout, country: cv.targetCountry, locale: cv.documentLanguage, targetPages: cv.design.targetPages ?? null,
    })),
  }
}

export async function getCv(id: string) {
  const hub = await loadCvHub()
  return { schemaVersion: CV_DOCUMENT_SCHEMA_VERSION, baseRevision: hub.revision, cv: requireCv(hub, id), published: isCvPublished(hub, id) }
}

export async function createCv({ baseRevision, name, country, locale, layout, targetPages, copyFrom }: z.output<typeof cvCreateSchema>) {
  if (!COUNTRY_LOCALES[country].includes(locale)) {
    throw invalidRequest(`${locale} is not offered for ${country}`, { offeredLocales: COUNTRY_LOCALES[country] })
  }
  const hub = await loadCvHub()
  requireRevision(hub, baseRevision)
  const cv = copyFrom
    ? copyPreset(requireCv(hub, copyFrom), { name, country, locale, layout })
    : { ...createRegionalPreset({ name, country, locale, layout, sourceContent: canonicalCvSeedFromHub(hub) }), visible: false }
  if (targetPages !== undefined) cv.design = { ...cv.design, targetPages }
  const saved = await saveCvDrafts(hub, [...materializeCvPresets(hub), cv], cv.id)
  return { revision: saved.revision, id: cv.id }
}

export async function replaceCv(id: string, document: CvAgentDocument) {
  if (document.cv.id !== id) throw invalidRequest("Invalid CV document: cv.id does not match the URL")
  document.cv.content.sections.forEach((section, index) => checkSectionType(section, `cv.content.sections.${index}`))
  const hub = await loadCvHub()
  requireCv(hub, id)
  requireRevision(hub, document.baseRevision)
  const saved = await saveCv(hub, document.cv)
  return { revision: saved.revision, editorUrl: cvEditorUrl(id) }
}

export async function patchCv(id: string, patch: CvPatch) {
  const hub = await loadCvHub()
  const current = requireCv(hub, id)
  // Before looking up section and entry IDs: with a stale base they may be missing for that reason alone.
  requireRevision(hub, patch.baseRevision)
  const saved = await saveCv(hub, applyCvPatch(current, patch))
  return { revision: saved.revision, id, created: createdIds(current, requireCv(saved, id)), editorUrl: cvEditorUrl(id) }
}

export async function deleteCv(id: string, { baseRevision, deletePublished }: { baseRevision: number; deletePublished: boolean }) {
  const hub = await loadCvHub()
  requireCv(hub, id)
  requireRevision(hub, baseRevision)
  if (isCvPublished(hub, id) && !deletePublished) {
    throw new CvApiError("CV_PUBLISHED", "This CV is published; deleting it also removes it from the public site. Pass deletePublished=true to confirm")
  }
  const saved = await saveCvDrafts(hub, materializeCvPresets(hub).filter((item) => item.id !== id), id)
  return { revision: saved.revision, id }
}

/* ── Pages and PDF ── */

export interface BudgetOptions { targetPages?: number; tolerance: number }

export const measureCvPages = (id: string, { targetPages, tolerance }: BudgetOptions) =>
  withRenderedCv(id, async ({ hub, cv, render }) => {
    const { pageCount } = await render()
    return { id, revision: hub.revision, baseFontPt: cv.design.baseFontPt, pages: pageBudget(pageCount, targetPages ?? cv.design.targetPages, tolerance) }
  })

function fitAdvice(cv: CvPreset, { reason, pages, baseFontPt }: FitResult, overflowLines: number): string[] {
  if (reason === "TOO_SHORT") return [`The CV has ${pages.count} pages, fewer than the minimum of ${pages.min}. Add relevant content or lower the target; text is never enlarged to fill pages.`]
  if (reason === "NO_SIZE_IN_RANGE") return ["No text size gives a page count in range: one step skips over it. Trim or add a little content, or allow a tolerance of 1."]
  if (reason !== "TOO_LONG") return []
  return [
    `Still ${pages.count} pages at ${baseFontPt} pt; the maximum is ${pages.max}.${baseFontPt <= FONT_MIN_PT ? ` ${FONT_MIN_PT} pt is the smallest size tried.` : ""}`,
    ...(overflowLines > 0 ? [`Remove roughly ${overflowLines} lines of text (measured at ${baseFontPt} pt).`] : []),
    "Shorten or remove the least relevant entries first, or hide a section.",
    ...cvQualityNotes(cv),
  ]
}

export function fitCv(id: string, body: z.output<typeof fitRequestSchema>) {
  const targetOf = (cv: CvPreset) => body.targetPages ?? cv.design.targetPages
  return withRenderedCv(id, async ({ hub, cv, render }) => {
    const target = targetOf(cv)!
    let overflowLines = 0
    const result = await fitTextSize({
      currentPt: cv.design.baseFontPt, target, tolerance: body.tolerance,
      measure: async (baseFontPt) => {
        const rendered = await render({ baseFontPt, overflowAfter: target + body.tolerance })
        overflowLines = rendered.overflowLines
        return rendered.pageCount
      },
    })
    const changed = result.fits && result.baseFontPt !== cv.design.baseFontPt
    // Only the size is saved: `targetPages` in the body is for this request alone.
    const saved = body.apply && changed ? await saveCv(hub, { ...cv, design: { ...cv.design, baseFontPt: result.baseFontPt } }) : null
    return {
      id, revision: (saved ?? hub).revision,
      ...result, currentFontPt: cv.design.baseFontPt, applied: saved !== null,
      advice: fitAdvice(cv, result, overflowLines),
    }
  }, {
    baseRevision: body.baseRevision,
    check: (cv) => { if (targetOf(cv) === undefined) throw invalidRequest("Pass targetPages, or save design.targetPages on the CV first") },
  })
}

export interface CvPdf { name: string; bytes: Uint8Array; revision: number; pages: PageBudget; /** Identifies the exact content in the PDF. */ snapshot: string }

const snapshotOf = (hub: ContentHubDocument, cv: CvPreset) => cvSnapshotId(cv, hub.portfolio.contactData.links)

/** Refuses a PDF whose page count is out of range, unless told otherwise. */
export const renderCvPdf = (id: string, { targetPages, tolerance, allowOutOfRange }: BudgetOptions & { allowOutOfRange: boolean }): Promise<CvPdf> =>
  withRenderedCv(id, async ({ hub, cv, render }) => {
    const { bytes, pageCount } = await render()
    const pages = pageBudget(pageCount, targetPages ?? cv.design.targetPages, tolerance)
    if (pages.withinRange === false && !allowOutOfRange) {
      throw new CvApiError("PAGE_BUDGET_EXCEEDED", `The PDF has ${pages.count} pages; allowed: ${pages.min === pages.max ? pages.min : `${pages.min} to ${pages.max}`}`, { body: { revision: hub.revision, pages } })
    }
    return { name: cv.name, bytes, revision: hub.revision, pages, snapshot: snapshotOf(hub, cv) }
  })

/** The PDF a download link was made for. Its page count was accepted then, so an edited CV needs a new link. */
export const renderLinkedCvPdf = ({ id, snapshot }: CvDownloadClaims): Promise<CvPdf> =>
  withRenderedCv(id, async ({ hub, cv, render }) => {
    const { bytes, pageCount } = await render()
    return { name: cv.name, bytes, revision: hub.revision, pages: pageBudget(pageCount, undefined), snapshot }
  }, {
    check: (cv, hub) => { if (snapshotOf(hub, cv) !== snapshot) throw new CvApiError("LINK_OUTDATED", "This CV changed after the link was made. Ask for a new link") },
  })
