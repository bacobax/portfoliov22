import { describe, expect, it } from "vitest"

import { applyEditorOperations, createInitialHub, materializeCvPresets, type ContentHubDocument } from "@/lib/content-hub"
import { isValidCvApiToken } from "@/lib/cv-api-auth"
import { CvApiError, cvErrorBody, revisionConflict } from "@/lib/cv-api-error"
import { budgetQuerySchema, deleteQuerySchema, fitRequestSchema, fitTextSize, pageBudget, parseCvQuery, pdfQuerySchema, smallerTextSizes } from "@/lib/cv-page-budget"
import { applyCvPatch, createdIds, cvPatchSchema } from "@/lib/cv-patch"
import { createCvDownloadToken, DOWNLOAD_LIFETIME_MS, verifyCvDownloadToken } from "@/lib/cv-download-token"
import { pdfContentDisposition } from "@/lib/cv-pdf-filename"
import { copyPreset, type CvPreset } from "@/lib/cv-presets"
import { cvRenderOrigin, mayFetchWhileRendering } from "@/lib/cv-render-origin"
import { createCvRenderToken, cvSnapshotId, verifyCvRenderToken } from "@/lib/cv-render-token"
import { cloneDefaultContent } from "@/lib/default-content"
import { professionalCvFixture } from "./fixtures/professional-cv"

const fixtureHub = () => createInitialHub(cloneDefaultContent(), ["one", "two", "three"].map((id) => ({ ...professionalCvFixture(), id, name: id })))
const drafts = (hub: ContentHubDocument) => materializeCvPresets(hub)
const save = (hub: ContentHubDocument, presets: CvPreset[], id: string) => applyEditorOperations(hub, [{ type: "replace-presets", presets, activePresetId: id }])
const plain = (value: unknown) => JSON.parse(JSON.stringify(value))
const entriesOf = (cv: CvPreset, id: string) => {
  const data = cv.content.sections.find((section) => section.id === id)!.data
  if (data.type !== "log") throw new Error("not a log")
  return data.entries
}

/** Patch, store, read back: the stored CV must be exactly the merged one. */
function patched(edit: object, hub = fixtureHub(), id = hub.presets[0].id) {
  const before = drafts(hub).find((cv) => cv.id === id)!
  const merged = applyCvPatch(before, cvPatchSchema.parse({ baseRevision: 0, ...edit }))
  const next = save(hub, drafts(hub).map((cv) => cv.id === id ? merged : cv), id)
  const stored = drafts(next).find((cv) => cv.id === id)!
  return { before, merged, stored, next, hub }
}
const rejects = (edit: object, hub?: ContentHubDocument) => expect(() => patched(edit, hub))

describe("API token", () => {
  it("fails closed and matches exactly", () => {
    for (const configured of [undefined, "", "  "]) expect(isValidCvApiToken("Bearer x", configured ?? "")).toBe(false)
    expect(isValidCvApiToken("Bearer secret", "secret")).toBe(true)
    expect(isValidCvApiToken("bearer secret", "secret")).toBe(true)
    for (const header of [null, "", "Bearer", "Bearer ", "secret", "Basic secret", "Bearer secret2", "Bearer secre"]) expect(isValidCvApiToken(header, "secret")).toBe(false)
  })
})

describe("PATCH merging", () => {
  it("leaves untouched design fields alone", () => {
    const hub = fixtureHub()
    const custom = drafts(hub)
    custom[0].design = { ...custom[0].design, marginMm: 11, baseFontPt: 9.5, fontFamily: "serif", targetPages: 3 }
    const { stored } = patched({ design: { lineHeight: 1.2 } }, save(hub, custom, "one"))
    expect(stored.design).toEqual({ ...custom[0].design, lineHeight: 1.2 })
    expect(patched({ design: { targetPages: null } }, save(hub, custom, "one")).stored.design).not.toHaveProperty("targetPages")
  })

  it("stores what it merged for every kind of edit", () => {
    for (const edit of [
      { metadata: { name: "New", targetRoleOverride: "Lead", regionalOptions: { showPhoto: true } } },
      { metadata: { layout: "southern_european", documentLanguage: "de" } },
      { content: { title: "Backend Engineer", phone: null, profileExtras: { nationality: "Italian" } } },
      { sections: [{ op: "add", section: { title: "Volunteering", placement: "main", data: { type: "simple-list", items: ["Mentor"] } }, index: 1 }, { op: "move", id: "skills", index: 0 }, { op: "update", id: "profile", set: { data: { type: "text", content: "Short" } } }] },
      { entries: [{ op: "add", sectionId: "experience", entry: { title: "Engineer" }, index: 0 }, { op: "update", sectionId: "experience", id: "role-1", set: { description: "Short" } }, { op: "remove", sectionId: "experience", id: "role-2" }, { op: "move", sectionId: "experience", id: "role-4", index: 0 }] },
    ]) {
      const { stored, merged, before } = patched(edit)
      expect(plain(stored)).toEqual(plain(merged))
      expect(plain(stored)).not.toEqual(plain(before))
    }
  })

  it("clears header fields and links instead of falling back to the portfolio", () => {
    const { stored } = patched({ content: { phone: null, profileExtras: null } })
    expect(stored.content.phone).toBe("")
    expect(stored.content.profileExtras).toEqual({ drivingLicences: [], references: [] })
    const hub = createInitialHub(cloneDefaultContent())
    const project = entriesOf(drafts(hub)[0], "projects")[0]
    const cleared = patched({ entries: [{ op: "update", sectionId: "projects", id: project.id, set: { url: null } }] }, hub)
    expect(entriesOf(cleared.stored, "projects")[0].url).toBe("")
  })

  it("does not bring back a portfolio project's link that the edit left out", () => {
    const hub = createInitialHub(cloneDefaultContent())
    const project = hub.portfolio.projectCategories.flatMap((category) => category.projects)[0]
    project.projectUrl = "https://example.com/project"
    const [original] = entriesOf(drafts(hub)[0], "projects")
    expect(original.url).toBe("https://example.com/project")
    const { id, title, subtitle } = original
    const replaced = patched({ sections: [{ op: "update", id: "projects", set: { data: { type: "log", entries: [{ id, title, subtitle }] } } }] }, hub)
    expect(entriesOf(replaced.stored, "projects")).toMatchObject([{ id, url: "" }])
    const removed = patched({ entries: [{ op: "remove", sectionId: "projects", id }] }, hub).next
    const added = patched({ entries: [{ op: "add", sectionId: "projects", entry: { title, subtitle }, index: 0 }] }, removed)
    expect(entriesOf(added.stored, "projects")[0]).toMatchObject({ id, url: "" })
  })

  it("generates IDs and reports the stored ones", () => {
    const { before, stored } = patched({ entries: [{ op: "add", sectionId: "experience", entry: { title: "Engineer" }, index: 0 }] })
    const created = createdIds(before, stored)
    expect(created).toEqual({ sections: [], entries: [{ sectionId: "experience", id: entriesOf(stored, "experience")[0].id }] })
    expect(created.entries[0].id).toMatch(/^entry-/)
  })

  it("drops the page break of a removed section", () => {
    const hub = save(fixtureHub(), drafts(fixtureHub()).map((cv) => ({ ...cv, design: { ...cv.design, pageBreakBefore: ["education", "projects"] } })), "one")
    expect(patched({ sections: [{ op: "remove", id: "education" }] }, hub).stored.design.pageBreakBefore).toEqual(["projects"])
  })

  it("rejects unknown keys, unknown IDs and edits the hub cannot store", () => {
    for (const edit of [
      {}, { design: {} }, { nope: 1 }, { design: { fontSize: 9 } }, { metadata: { id: "x" } }, { content: { cvDescription: "lost" } },
      { sections: [{ op: "update", id: "profile", set: {} }] },
      { sections: [{ op: "update", id: "profile", set: { data: { type: "text", content: "x", extra: 1 } } }] },
      { entries: [{ op: "add", sectionId: "experience", entry: { titel: "x" } }] },
      { metadata: { name: null } }, { design: { marginMm: null } },
    ]) rejects(edit).toThrow()
    rejects({ sections: [{ op: "remove", id: "awards" }] }).toThrow(/does not exist/)
    rejects({ entries: [{ op: "remove", sectionId: "experience", id: "ghost" }] }).toThrow(/does not exist/)
    rejects({ entries: [{ op: "add", sectionId: "skills", entry: {} }] }).toThrow(/no entries/)
    rejects({ sections: [{ op: "move", id: "skills", index: 99 }] }).toThrow(/out of range/)
    rejects({ sections: [{ op: "add", section: { id: "skills", title: "x", placement: "main", data: { type: "text", content: "" } } }] }).toThrow(/already exists/)
    rejects({ sections: [{ op: "update", id: "skills", set: { data: { type: "text", content: "x" } } }] }).toThrow(/its data is/)
    rejects({ sections: [{ op: "update", id: "experience", set: { type: "text", data: { type: "text", content: "x" } } }] }).toThrow(/must have type/)
    rejects({ metadata: { documentLanguage: "ru" } }).toThrow(/not valid/)
  })
})

describe("isolation", () => {
  it("deleting a CV leaves the others and the published snapshots as they were", () => {
    const hub = patched({ entries: [{ op: "update", sectionId: "experience", id: "role-0", set: { title: "Edited" } }] }).next
    const seeded = createInitialHub(cloneDefaultContent())
    for (const start of [hub, patched({ entries: [{ op: "update", sectionId: "experience", id: entriesOf(drafts(seeded)[1], "experience")[0].id, set: { title: "Edited" } }] }, seeded, seeded.presets[1].id).next]) {
      const [first, ...rest] = drafts(start)
      const next = save(start, rest, first.id)
      expect(next.presets).toEqual(start.presets.slice(1))
      expect(drafts(next)).toEqual(rest)
      expect(next.publishedPresets).toEqual(start.publishedPresets.filter((cv) => cv.id !== first.id))
    }
  })

  it("editing changes the draft only, and an empty list is a valid hub", () => {
    const { hub, next } = patched({ content: { title: "Other" } })
    expect(next.publishedPresets).toEqual(hub.publishedPresets)
    expect(save(hub, [], "one").presets).toEqual([])
  })

  it("never merges two entries that share a portfolio item's title", () => {
    const hub = createInitialHub(cloneDefaultContent())
    const original = entriesOf(drafts(hub)[0], "experience")
    const twin = { title: original[0].title, subtitle: original[0].subtitle, description: "Twin" }
    const { stored } = patched({ entries: [{ op: "add", sectionId: "experience", entry: twin, index: 0 }] }, hub)
    const ids = entriesOf(stored, "experience").map((entry) => entry.id)
    expect(new Set(ids).size).toBe(original.length + 1)
    expect(entriesOf(stored, "experience")[0].description).toBe("Twin")
    expect(entriesOf(stored, "experience")[1]).toEqual(original[0])
  })

  it("keeps the requested position of an entry matched by title", () => {
    const hub = createInitialHub(cloneDefaultContent())
    const original = entriesOf(drafts(hub)[0], "experience")
    const last = original.at(-1)!
    const removed = patched({ entries: [{ op: "remove", sectionId: "experience", id: last.id }] }, hub).next
    const { stored } = patched({ entries: [{ op: "add", sectionId: "experience", entry: { title: last.title, subtitle: last.subtitle }, index: 0 }] }, removed)
    expect(entriesOf(stored, "experience")[0].id).toBe(last.id)
  })

  it("keeps a local entry local when the portfolio item it resembles is removed", () => {
    const hub = createInitialHub(cloneDefaultContent())
    const original = entriesOf(drafts(hub)[0], "experience")[0]
    const twin = { title: original.title, subtitle: original.subtitle, description: "Twin" }
    const added = patched({ entries: [{ op: "add", sectionId: "experience", entry: twin, index: 0 }] }, hub)
    const local = entriesOf(added.stored, "experience")[0]
    const { stored } = patched({ entries: [{ op: "remove", sectionId: "experience", id: original.id }] }, added.next)
    expect(entriesOf(stored, "experience")[0]).toEqual(local)
  })

  it("copies wording and design into a hidden draft", () => {
    const [source] = drafts(fixtureHub())
    source.design.baseFontPt = 9.5
    source.content.sections[0].title = "Custom"
    const copy = copyPreset(source, { name: "Copy", country: source.targetCountry, locale: source.documentLanguage })
    expect(copy).toEqual({ ...source, id: copy.id, name: "Copy", visible: false })
    expect(copy.id).not.toBe(source.id)
  })
})

describe("page budget", () => {
  it("computes the range", () => {
    expect(pageBudget(3, 2)).toEqual({ count: 3, target: 2, tolerance: 0, min: 2, max: 2, withinRange: false })
    expect(pageBudget(1, 1, 3)).toMatchObject({ min: 1, max: 4, withinRange: true })
    expect(pageBudget(3, undefined, 1)).toMatchObject({ target: null, min: null, max: null, withinRange: null })
  })

  it("parses queries without coercion", () => {
    const query = (search: string) => new Request(`http://x/?${search}`)
    expect(parseCvQuery(query("targetPages=2&tolerance=1&allowOutOfRange=false"), pdfQuerySchema)).toEqual({ targetPages: 2, tolerance: 1, allowOutOfRange: false })
    expect(parseCvQuery(query(""), budgetQuerySchema)).toEqual({ tolerance: 0 })
    for (const search of ["targetPages=0", "targetPages=7", "targetPages=", "tolerance=6", "tolerance=1.5", "target=2", "tolerance=1&tolerance=2"]) expect(() => parseCvQuery(query(search), budgetQuerySchema)).toThrow(CvApiError)
    for (const search of ["", "baseRevision=", "baseRevision=-1", "baseRevision=1&deletePublished=yes"]) expect(() => parseCvQuery(query(search), deleteQuerySchema)).toThrow(CvApiError)
    expect(fitRequestSchema.safeParse({ apply: true }).success).toBe(false)
  })

  it("only shrinks, in half points, down to 9 pt", async () => {
    expect(smallerTextSizes(10.5)).toEqual([10, 9.5, 9])
    expect(smallerTextSizes(10.2)).toEqual([10, 9.5, 9])
    expect(smallerTextSizes(9)).toEqual([])
    expect(smallerTextSizes(8)).toEqual([])
    const fit = (counts: number[], target: number, tolerance = 0) => { let at = 0; return fitTextSize({ currentPt: 10.5, target, tolerance, measure: async () => counts[at++] }) }
    expect(await fit([2], 2)).toMatchObject({ fits: true, baseFontPt: 10.5, attempts: [{ count: 2 }] })
    expect(await fit([3, 3, 2], 2)).toMatchObject({ fits: true, baseFontPt: 9.5 })
    expect(await fit([3, 3, 3, 3], 2)).toMatchObject({ fits: false, reason: "TOO_LONG", baseFontPt: 9 })
    expect(await fit([1], 2)).toMatchObject({ fits: false, reason: "TOO_SHORT", baseFontPt: 10.5 })
    expect(await fit([4, 2], 3)).toMatchObject({ fits: false, reason: "NO_SIZE_IN_RANGE" })
  })
})

describe("render token", () => {
  const claims = { id: "one", snapshot: "abc", baseFontPt: 9.5, targetPages: 2 }
  it("is bound, short-lived and fails closed", () => {
    const token = createCvRenderToken(claims, "secret", 1000)
    expect(verifyCvRenderToken(token, "secret", 2000)).toMatchObject(claims)
    expect(verifyCvRenderToken(token, "secret", 1000 + 60_001)).toBeNull()
    expect(verifyCvRenderToken(token, "other", 2000)).toBeNull()
    expect(verifyCvRenderToken(token, "", 2000)).toBeNull()
    expect(verifyCvRenderToken(undefined, "secret")).toBeNull()
    const forged = Buffer.from(JSON.stringify({ ...claims, id: "two", exp: 9e15 })).toString("base64url")
    expect(verifyCvRenderToken(`${forged}.${token.split(".")[1]}`, "secret", 2000)).toBeNull()
    expect(() => createCvRenderToken(claims, "")).toThrow()
  })

  it("cannot be swapped with a download link", () => {
    const link = createCvDownloadToken({ id: "a", snapshot: "s" }, "secret", 1000).token
    const render = createCvRenderToken({ id: "a", snapshot: "s", baseFontPt: 10 }, "secret", 1000)
    expect(verifyCvDownloadToken(link, "secret", 2000)).toMatchObject({ id: "a", snapshot: "s" })
    expect(verifyCvDownloadToken(link, "secret", 1000 + DOWNLOAD_LIFETIME_MS)).toBeNull()
    expect(verifyCvDownloadToken(link, "other", 2000)).toBeNull()
    expect(verifyCvDownloadToken(render, "secret", 2000)).toBeNull()
    expect(verifyCvRenderToken(link, "secret", 2000)).toBeNull()
    expect(() => createCvDownloadToken({ id: "a", snapshot: "s" }, "")).toThrow()
  })

  it("identifies content, not the revision", () => {
    const [cv] = drafts(fixtureHub())
    expect(cvSnapshotId(cv, [])).toBe(cvSnapshotId(plain(cv), []))
    expect(cvSnapshotId({ ...cv, name: "x" }, [])).not.toBe(cvSnapshotId(cv, []))
  })
})

describe("render origin", () => {
  it("comes from configuration only", () => {
    expect(cvRenderOrigin({ CV_RENDER_ORIGIN: "https://cv.example/path", VERCEL: "1" })).toBe("https://cv.example")
    expect(cvRenderOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: "d.vercel.app", VERCEL_PROJECT_PRODUCTION_URL: "me.dev" })).toBe("https://me.dev")
    expect(cvRenderOrigin({ VERCEL: "1", VERCEL_ENV: "preview", VERCEL_URL: "d.vercel.app", VERCEL_PROJECT_PRODUCTION_URL: "me.dev" })).toBe("https://d.vercel.app")
    expect(cvRenderOrigin({ PORT: "4000" })).toBe("http://localhost:4000")
    expect(() => cvRenderOrigin({ VERCEL: "1" })).toThrow()
  })

  it("lets a CV load public images only", () => {
    const may = (url: string, type = "image") => mayFetchWhileRendering(url, type, "http://localhost:3000")
    expect(may("http://localhost:3000/_next/x.js", "script")).toBe(true)
    expect(may("https://res.cloudinary.com/x.jpg")).toBe(true)
    for (const url of ["http://169.254.169.254/latest", "http://localhost:27017/", "http://[::1]/", "http://2130706433/", "http://db.internal/", "file:///etc/passwd"]) expect(may(url)).toBe(false)
    expect(may("https://evil.example/x.js", "script")).toBe(false)
  })
})

describe("errors and headers", () => {
  it("maps errors without leaking internals", () => {
    expect(cvErrorBody(new Error("mongodb://user:pw@host"))).toEqual({ status: 500, body: { success: false, code: "INTERNAL_ERROR", error: "Unexpected server error" } })
    expect(cvErrorBody(revisionConflict(7))).toMatchObject({ status: 409, body: { code: "REVISION_CONFLICT", revision: 7 } })
  })

  it("builds a header-safe filename", () => {
    for (const name of ["Résumé \"x\"\r\nSet-Cookie: a=b", "简历", "", "../..", "a\ud800b", "x".repeat(500), "50%; it's (1)"]) {
      const value = pdfContentDisposition(name)
      expect(value).toMatch(/^attachment; filename="[^"\\\r\n;%]+\.pdf"; filename\*=UTF-8''[\w.!~%-]+$/)
      expect(() => new Headers({ "Content-Disposition": value })).not.toThrow()
    }
    expect(pdfContentDisposition("Backend CV")).toContain('filename="Backend CV.pdf"')
  })
})
