import { BSON } from "mongodb"
import { describe, expect, it } from "vitest"
import { contentHubDocumentSchema, createInitialHub, publicCvPresets, type ContentHubDocument } from "@/lib/content-hub"
import { hydrateStoredContentHub, readPortfolioFromStoredHub } from "@/lib/content-hub-storage"
import { cloneDefaultContent } from "@/lib/default-content"

describe("CV snapshot persistence", () => {
  it("loads snapshots written with undefined optional fields serialized as BSON null", () => {
    const hub = createInitialHub(cloneDefaultContent())
    const stored = BSON.deserialize(BSON.serialize(hub, { ignoreUndefined: false }))
    expect(stored.publishedPresets[0].targetRoleOverride).toBeNull()
    expect(contentHubDocumentSchema.safeParse(stored).success).toBe(false)

    const restored = contentHubDocumentSchema.parse(hydrateStoredContentHub(stored)) as ContentHubDocument
    expect(publicCvPresets(restored)).toEqual(publicCvPresets(hub))
    expect(restored.revision).toBe(hub.revision)
    expect(stored.publishedPresets[0].targetRoleOverride).toBeNull()
  })

  it("omits undefined fields on new BSON writes and preserves authored values", () => {
    const hub = createInitialHub(cloneDefaultContent())
    hub.publishedPresets[0].summaryOverride = "Authored summary"
    const stored = BSON.deserialize(BSON.serialize(hub, { ignoreUndefined: true }))
    expect(stored.publishedPresets[0]).not.toHaveProperty("targetRoleOverride")
    expect(contentHubDocumentSchema.safeParse(stored).success).toBe(true)
    expect(stored.publishedPresets[0].summaryOverride).toBe("Authored summary")
  })

  it("does not hide invalid required fields", () => {
    const hub = createInitialHub(cloneDefaultContent())
    const stored = BSON.deserialize(BSON.serialize(hub, { ignoreUndefined: false }))
    stored.publishedPresets[0].name = null
    expect(contentHubDocumentSchema.safeParse(hydrateStoredContentHub(stored)).success).toBe(false)
  })
})

describe("public portfolio read", () => {
  const storedHub = () => {
    const hub = createInitialHub(cloneDefaultContent())
    hub.portfolio.profileData.name = "REAL_NAME"
    return BSON.deserialize(BSON.serialize(hub, { ignoreUndefined: true }))
  }

  it("returns the portfolio with no issues for a valid hub", () => {
    const result = readPortfolioFromStoredHub(storedHub())
    expect(result?.portfolio.profileData.name).toBe("REAL_NAME")
    expect(result?.otherIssues).toEqual([])
  })

  it("keeps the portfolio when a CV preset uses a layout this build does not know", () => {
    const stored = storedHub()
    stored.presets[0].layout = "layout_from_a_newer_build"
    stored.presets[0].targetCountry = "Atlantis"
    expect(contentHubDocumentSchema.safeParse(hydrateStoredContentHub(stored)).success).toBe(false)

    const result = readPortfolioFromStoredHub(stored)
    expect(result?.portfolio.profileData.name).toBe("REAL_NAME")
    expect(result?.otherIssues.map((issue) => issue.path.slice(0, 3).join("."))).toContain("presets.0.layout")
  })

  it("still fails when the portfolio itself is invalid", () => {
    const stored = storedHub()
    stored.portfolio.profileData = null
    expect(() => readPortfolioFromStoredHub(stored)).toThrow(/portfolio is invalid/)
  })

  it("ignores documents that are not a v3 hub", () => {
    const stored = storedHub()
    stored.schemaVersion = 2
    expect(readPortfolioFromStoredHub(stored)).toBeNull()
  })
})
