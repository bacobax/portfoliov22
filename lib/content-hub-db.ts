import type { Document } from "mongodb"

import {
  CONTENT_HUB_COLLECTION,
  CONTENT_HUB_ID,
  applyEditorOperations,
  canonicalCvSeedFromHub,
  contentHubDocumentSchema,
  materializeCvPresets,
  type ContentHubDocument,
  type EditorOperation,
} from "@/lib/content-hub"
import { getDb } from "@/lib/mongodb"
import {
  formatZodIssues,
  hydrateStoredContentHub,
  readPortfolioFromStoredHub,
} from "@/lib/content-hub-storage"
import type { PortfolioContent } from "@/lib/default-content"

async function findStoredHub() {
  const db = await getDb()
  return db
    .collection<{ _id: string } & Document>(CONTENT_HUB_COLLECTION)
    .findOne({ _id: CONTENT_HUB_ID })
}

/** Portfolio section only, for public pages. Unlike loadContentHub, invalid CV data
 * elsewhere in the hub is logged instead of failing the whole portfolio. */
export async function loadHubPortfolio(): Promise<PortfolioContent | null> {
  const document = await findStoredHub()
  if (!document) return null

  const result = readPortfolioFromStoredHub(document)
  if (result && result.otherIssues.length > 0) {
    console.error(
      "[content-hub] Hub has data this build cannot validate; serving the portfolio section only. " +
        "The editor will refuse to save until the data is fixed or a build that accepts it is deployed. Issues: " +
        formatZodIssues(result.otherIssues),
    )
  }
  return result?.portfolio ?? null
}

export async function loadContentHub(): Promise<ContentHubDocument | null> {
  const document = await findStoredHub()
  if (!document) return null

  if (document.schemaVersion !== 3) {
    return null
  }

  const hydrated = hydrateStoredContentHub(document)
  const parsed = contentHubDocumentSchema.safeParse(hydrated)
  if (!parsed.success) {
    console.error("Failed to parse canonical content hub", parsed.error)
    throw new Error("Canonical content hub is invalid")
  }
  return parsed.data as ContentHubDocument
}

export async function requireContentHub(): Promise<ContentHubDocument> {
  const hub = await loadContentHub()
  if (!hub) {
    throw new Error("CONTENT_HUB_MIGRATION_REQUIRED")
  }
  return hub
}

export type ContentHubUpdateResult =
  | { success: true; hub: ContentHubDocument }
  | { success: false; latest: ContentHubDocument }

export async function updateContentHub(
  baseRevision: number,
  operations: EditorOperation[],
): Promise<ContentHubUpdateResult> {
  const current = await requireContentHub()
  if (current.revision !== baseRevision) {
    return { success: false, latest: current }
  }

  const next = applyEditorOperations(current, operations)
  next.revision = current.revision + 1
  const db = await getDb()
  const result = await db
    .collection<{ _id: string } & Document>(CONTENT_HUB_COLLECTION)
    .replaceOne(
      { _id: CONTENT_HUB_ID, revision: baseRevision },
      next as ContentHubDocument & Document,
      { ignoreUndefined: true },
    )

  if (result.modifiedCount !== 1) {
    const latest = await requireContentHub()
    return { success: false, latest }
  }
  return { success: true, hub: next }
}

export const editorStateFromHub = (hub: ContentHubDocument) => ({
  revision: hub.revision,
  content: hub.portfolio,
  presets: materializeCvPresets(hub),
  publishedPresets: hub.publishedPresets,
  publishedPresetIds: hub.publishedPresets.map((preset) => preset.id),
  presetConfigs: hub.presets,
  sharedSections: hub.sharedSections,
  cvProfileExtras: hub.cvProfileExtras,
  canonicalCvSeed: canonicalCvSeedFromHub(hub),
  updatedAt: hub.updatedAt,
})
