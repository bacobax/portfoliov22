import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DELETE, GET, POST } from "@/app/api/mcp/route"
import { CvApiError, invalidRequest, revisionConflict } from "@/lib/cv-api-error"
import { verifyCvDownloadToken } from "@/lib/cv-download-token"
import { describeSchema, inputs } from "@/lib/cv-mcp/schema"
import { cvTools } from "@/lib/cv-mcp/tools"
import { pageBudget } from "@/lib/cv-page-budget"
import { cvPatchSchema } from "@/lib/cv-patch"
import * as cvs from "@/lib/cv-service"

vi.mock("@/lib/cv-service")
const service = vi.mocked(cvs)
const TOKEN = "test-token"

beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("CV_API_TOKEN", TOKEN); vi.stubEnv("CV_RENDER_SECRET", ""); vi.stubEnv("CV_RENDER_ORIGIN", "https://cv.example") })
afterEach(() => { vi.unstubAllEnvs() })

const call = (name: string, args: unknown) => cvTools.find((tool) => tool.name === name)!.call(args)
const edit = { id: "a", baseRevision: 1, metadata: { name: "New" } }
const measured = (count: number, target?: number, revision = 2) => ({ id: "a", revision, baseFontPt: 10, pages: pageBudget(count, target) })
const saves = () => service.patchCv.mockResolvedValue({ revision: 2, id: "a", created: { sections: [], entries: [] }, editorUrl: "/cv/edit?cv=a" })

describe("route", () => {
  const post = (body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` }) => POST(new Request("http://x/api/mcp", {
    method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
  }))
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" }

  it("accepts the API token only", async () => {
    for (const headers of [{}, { Authorization: "Bearer wrong" }, { Cookie: "portfolio_session=x" }] as Record<string, string>[]) {
      const response = await post(list, headers)
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toBe("Bearer")
    }
    vi.stubEnv("CV_API_TOKEN", "")
    expect((await post(list)).status).toBe(401)
  })

  it("answers each request on its own, and offers no stream", async () => {
    const response = await post(list)
    expect(response.status).toBe(200)
    expect(response.headers.has("mcp-session-id")).toBe(false)
    const text = await response.text()
    for (const { name } of cvTools) expect(text).toContain(`"${name}"`)
    expect(GET().status).toBe(405)
    expect(DELETE().status).toBe(405)
  })
})

describe("tool schemas", () => {
  type Node = { properties?: Record<string, Node>; items?: Node; anyOf?: Node[]; description?: string; const?: unknown }
  const undescribed = (node: Node, path: string): string[] => [
    ...Object.entries(node.properties ?? {}).flatMap(([name, child]) => [
      ...(child.description || child.const !== undefined ? [] : [`${path}.${name}`]), ...undescribed(child, `${path}.${name}`),
    ]),
    ...(node.items ? undescribed(node.items, path) : []), ...(node.anyOf ?? []).flatMap((branch) => undescribed(branch, path)),
  ]

  it("are self-contained objects with every field described", () => {
    for (const tool of cvTools) {
      expect(tool.inputSchema.type).toBe("object")
      expect(JSON.stringify(tool.inputSchema)).not.toContain("$ref")
      expect(undescribed(tool.inputSchema as Node, tool.name)).toEqual([])
    }
    expect(() => describeSchema({ properties: {} }, { gone: "x" })).toThrow("gone")
  })

  it("offers every PATCH field and marks what is destructive", () => {
    expect(Object.keys(inputs.update.shape).sort()).toEqual([...Object.keys(cvPatchSchema.innerType().shape), "id", "tolerance"].sort())
    const hints = Object.fromEntries(cvTools.map(({ name, annotations }) => [name, annotations.readOnlyHint ? "read" : annotations.destructiveHint ? "destructive" : "write"]))
    expect(hints).toEqual({ cv_list: "read", cv_get: "read", cv_create: "write", cv_update: "destructive", cv_delete: "destructive", cv_check_pages: "read", cv_fit_pages: "write", cv_download_pdf: "read" })
  })
})

describe("arguments", () => {
  it("rejects bad ones before anything runs", async () => {
    for (const [name, args] of [
      ["cv_update", { ...edit, tolerance: 9 }], ["cv_update", { id: "a", baseRevision: 1 }], ["cv_update", { ...edit, content: { titel: "x" } }],
      ["cv_get", { id: "a", extra: 1 }], ["cv_fit_pages", { id: "a", apply: true }], ["cv_delete", { id: "a" }], ["cv_get", undefined],
    ] as const) {
      const { isError, result } = await call(name, args)
      expect(isError).toBe(true)
      expect(result).toMatchObject({ code: "INVALID_REQUEST", details: { issues: expect.any(Array) } })
      expect(result).not.toHaveProperty("outcome")
    }
    for (const run of [service.patchCv, service.getCv, service.fitCv, service.deleteCv]) expect(run).not.toHaveBeenCalled()
  })

  it("passes a patch on without the tool's own fields", async () => {
    saves()
    service.measureCvPages.mockResolvedValue(measured(1, 1))
    await call("cv_update", { ...edit, tolerance: 1 })
    expect(service.patchCv).toHaveBeenCalledWith("a", { baseRevision: 1, metadata: { name: "New" } })
    expect(service.measureCvPages).toHaveBeenCalledWith("a", { tolerance: 1 })
  })

  it("deletes a published CV only on request", async () => {
    service.deleteCv.mockResolvedValue({ revision: 2, id: "a" })
    await call("cv_delete", { id: "a", baseRevision: 1 })
    expect(service.deleteCv).toHaveBeenCalledWith("a", { baseRevision: 1, deletePublished: false })
  })
})

describe("page status after a write", () => {
  it("returns the count and what to do about it", async () => {
    saves()
    for (const [count, target, hint] of [[3, 1, "cv_fit_pages"], [1, 2, "Too short"], [2, undefined, "No page target"]] as const) {
      service.measureCvPages.mockResolvedValue(measured(count, target))
      expect((await call("cv_update", edit)).result).toMatchObject({ saved: true, revision: 2, pages: { count }, nextStep: expect.stringContaining(hint) })
    }
    service.measureCvPages.mockResolvedValue(measured(1, 1))
    expect((await call("cv_update", edit)).result).not.toHaveProperty("nextStep")
  })

  it("still reports the write as saved when measuring fails", async () => {
    saves()
    service.measureCvPages.mockRejectedValue(new CvApiError("PDF_RENDERER_UNAVAILABLE", "No Chrome"))
    expect(await call("cv_update", edit)).toMatchObject({ isError: false, result: { saved: true, revision: 2, pages: null, measuringFailed: { code: "PDF_RENDERER_UNAVAILABLE" } } })
  })

  it("keeps the write's own revision when someone else saved in between", async () => {
    saves()
    service.measureCvPages.mockResolvedValue(measured(1, 1, 5))
    expect((await call("cv_update", edit)).result).toMatchObject({ revision: 2, measuredAtRevision: 5, warning: expect.any(String) })
  })
})

describe("failures", () => {
  it("explains conflicts and invalid edits", async () => {
    service.patchCv.mockRejectedValue(revisionConflict(7))
    const conflict = await call("cv_update", edit)
    expect(conflict).toMatchObject({ isError: true, result: { code: "REVISION_CONFLICT", latestRevision: 7, nextStep: expect.stringContaining("cv_get") } })
    expect(conflict.result).not.toHaveProperty("outcome")
    service.patchCv.mockRejectedValue(invalidRequest("Bad", { formErrors: [], fieldErrors: {}, knownIds: ["k"] }))
    expect((await call("cv_update", edit)).result.details).toEqual({ knownIds: ["k"] })
  })

  it("says when a write may have been saved, and hides inner errors", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    for (const run of [service.patchCv, service.fitCv, service.getCv]) run.mockRejectedValue(new Error("inner detail"))
    const outcome = async (name: string, args: object) => {
      const { result } = await call(name, args)
      expect(JSON.stringify(result)).not.toContain("inner")
      return [result.code, result.outcome]
    }
    expect(await outcome("cv_update", edit)).toEqual(["INTERNAL_ERROR", "unknown"])
    expect(await outcome("cv_fit_pages", { id: "a", apply: true, baseRevision: 1 })).toEqual(["INTERNAL_ERROR", "unknown"])
    expect(await outcome("cv_fit_pages", { id: "a" })).toEqual(["INTERNAL_ERROR", undefined])
    expect(await outcome("cv_get", { id: "a" })).toEqual(["INTERNAL_ERROR", undefined])
    log.mockRestore()
  })
})

describe("download links", () => {
  it("names one version of one CV", async () => {
    service.renderCvPdf.mockResolvedValue({ name: "CV", bytes: new Uint8Array(), revision: 3, snapshot: "snap", pages: pageBudget(1, 1) })
    const { result } = await call("cv_download_pdf", { id: "a" })
    expect(result).toMatchObject({ revision: 3, pages: { count: 1, withinRange: true } })
    const url = String(result.url)
    expect(url).toMatch(/^https:\/\/cv\.example\/api\/cv\/download\//)
    expect(verifyCvDownloadToken(url.split("/").pop())).toMatchObject({ id: "a", snapshot: "snap" })
  })

  it("are refused out of range, with fitting advice", async () => {
    for (const [count, target, hint] of [[3, 1, "cv_fit_pages"], [1, 2, "too short"]] as const) {
      service.renderCvPdf.mockRejectedValue(new CvApiError("PAGE_BUDGET_EXCEEDED", "Out", { body: { revision: 3, pages: pageBudget(count, target) } }))
      expect(await call("cv_download_pdf", { id: "a" })).toMatchObject({ isError: true, result: { code: "PAGE_BUDGET_EXCEEDED", pages: { count }, nextStep: expect.stringContaining(hint) } })
    }
  })
})
