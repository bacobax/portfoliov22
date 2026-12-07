import type { z } from "zod"

import { CONTENT_HUB_SCHEMA_VERSION, contentHubDocumentSchema } from "@/lib/content-hub"
import { defaultCvDesign } from "@/lib/cv-document"
import { CV_TEMPLATE_BY_ID, isCvLayoutId } from "@/lib/cv-templates"
import { portfolioContentSchema, type PortfolioContent } from "@/lib/default-content"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)

/** Repair only optional fields emitted as BSON null by the initial snapshot migration.
 * Required fields and unrelated null values remain subject to schema validation.
 */
function hydratePublishedPreset(value: unknown): unknown {
  if (!isRecord(value)) return value
  const preset = { ...value }
  for (const key of ["targetRoleOverride", "summaryOverride"]) {
    if (preset[key] === null) delete preset[key]
  }
  if (isRecord(preset.content) && Array.isArray(preset.content.sections)) {
    preset.content = {
      ...preset.content,
      sections: preset.content.sections.map((section: unknown) => {
        if (!isRecord(section) || !isRecord(section.data) || section.data.type !== "log" || !Array.isArray(section.data.entries)) return section
        return {
          ...section,
          data: {
            ...section.data,
            entries: section.data.entries.map((entry: unknown) => {
              if (!isRecord(entry) || entry.url !== null) return entry
              const clean = { ...entry }
              delete clean.url
              return clean
            }),
          },
        }
      }),
    }
  }
  return preset
}

export function hydrateStoredContentHub(document: Record<string, unknown>) {
  return {
    ...document,
    presets: Array.isArray(document.presets) ? document.presets.map((preset: unknown) => {
      if (!isRecord(preset)) return preset
      const layout = typeof preset.layout === "string" && isCvLayoutId(preset.layout) ? preset.layout : "southern_european"
      return { ...preset, design: preset.design ?? defaultCvDesign(CV_TEMPLATE_BY_ID[layout].accent), contentOverrides: preset.contentOverrides ?? {} }
    }) : document.presets,
    publishedPresets: Array.isArray(document.publishedPresets)
      ? document.publishedPresets.map(hydratePublishedPreset)
      : document.publishedPresets,
  }
}

export type StoredHubPortfolio = {
  portfolio: PortfolioContent
  /** Issues elsewhere in the hub (CV presets, shared sections…) that the portfolio does not depend on. */
  otherIssues: z.ZodIssue[]
}

/** Read only what the public portfolio needs from a stored hub document.
 *
 * The editor must keep validating the whole hub, but the public site should not
 * fall back to placeholder content because one CV preset holds a value this build
 * does not know yet (for example a template added by a newer, undeployed build).
 * Returns null when the document is not a v3 hub; throws when the portfolio itself is invalid.
 */
export function readPortfolioFromStoredHub(document: Record<string, unknown>): StoredHubPortfolio | null {
  if (document.schemaVersion !== CONTENT_HUB_SCHEMA_VERSION) return null

  const hydrated = hydrateStoredContentHub(document)
  const full = contentHubDocumentSchema.safeParse(hydrated)
  if (full.success) return { portfolio: full.data.portfolio as PortfolioContent, otherIssues: [] }

  const portfolio = portfolioContentSchema.safeParse(document.portfolio)
  if (!portfolio.success) {
    throw new Error(`Canonical content hub portfolio is invalid: ${formatZodIssues(portfolio.error.issues)}`)
  }
  return { portfolio: portfolio.data as PortfolioContent, otherIssues: full.error.issues }
}

export const formatZodIssues = (issues: z.ZodIssue[]) =>
  issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ")
