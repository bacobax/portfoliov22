import { inspect } from "node:util"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  resource: vi.fn(),
  uploadStream: vi.fn(),
  privateDownloadUrl: vi.fn(),
  loadHubPortfolio: vi.fn(),
}))

vi.mock("cloudinary", () => ({
  v2: {
    config: vi.fn(),
    api: { resource: mocks.resource },
    uploader: { upload_stream: mocks.uploadStream },
    utils: { private_download_url: mocks.privateDownloadUrl },
  },
}))
vi.mock("@/lib/content-hub-db", () => ({ loadHubPortfolio: mocks.loadHubPortfolio }))
vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/session", () => ({
  SESSION_COOKIE_NAME: "session",
  validateSession: async () => true,
}))

import { GET as openDocument } from "@/app/api/content/document/open/route"
import { POST as uploadDocument } from "@/app/api/content/document/route"
import { POST as uploadImage } from "@/app/api/content/image/route"
import { loadProjectDocument, loadProjectImage } from "@/lib/cloudinary"
import { cloneDefaultContent, type ProjectDocument, type ProjectImage } from "@/lib/default-content"
import { loadPortfolioContent } from "@/lib/portfolio-content"

const FAKE_KEY = "fake-key-for-tests"
const FAKE_SECRET = "fake-secret-for-tests"

const image: ProjectImage = {
  assetId: "a1",
  publicId: "portfolio/projects/shot",
  version: 7,
  format: "png",
  resourceType: "image",
  createdAt: "2026-01-01T00:00:00Z",
  width: 10,
  height: 10,
  bytes: 100,
  secureUrl: "https://res.cloudinary.com/demo/image/upload/v7/portfolio/projects/shot.png",
}
const pdf: ProjectDocument = {
  assetId: "d1",
  publicId: "portfolio/projects/documents/paper",
  version: 3,
  format: "pdf",
  resourceType: "image",
  createdAt: "2026-01-01T00:00:00Z",
  bytes: 100,
  secureUrl: "https://res.cloudinary.com/demo/image/upload/v3/portfolio/projects/documents/paper.pdf",
}

const requestOptions = { auth: `${FAKE_KEY}:${FAKE_SECRET}`, headers: {} }
/** Shape of admin API rejections: status and message are nested next to the request options. */
const adminError = (http_code: number, message: string) => ({
  request_options: requestOptions,
  query_params: "",
  error: { message, http_code },
})

let consoleError: ReturnType<typeof vi.spyOn>
const logged = () => inspect(consoleError.mock.calls, { depth: null, showHidden: true })
const expectSafeLog = (...parts: string[]) => {
  expect(consoleError).toHaveBeenCalled()
  const output = logged()
  expect(output).not.toContain(FAKE_KEY)
  expect(output).not.toContain(FAKE_SECRET)
  expect(output).not.toContain("request_options")
  for (const part of parts) expect(output).toContain(part)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo")
  vi.stubEnv("CLOUDINARY_API_KEY", FAKE_KEY)
  vi.stubEnv("CLOUDINARY_API_SECRET", FAKE_SECRET)
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  consoleError.mockRestore()
  vi.unstubAllEnvs()
})

describe("Cloudinary error logging", () => {
  const loaders = [
    ["image", () => loadProjectImage({ ...image, secureUrl: undefined }), image],
    ["document", () => loadProjectDocument({ ...pdf, secureUrl: undefined }), pdf],
  ] as const

  it.each(loaders)("logs only safe details and falls back when the %s lookup is rate limited", async (_kind, load, asset) => {
    mocks.resource.mockRejectedValue(adminError(420, "Rate Limit Exceeded"))
    expect((await load())?.secureUrl).toBe(asset.secureUrl)
    expectSafeLog("420", "Rate Limit Exceeded", asset.publicId)
  })

  it.each([
    ["flat", { message: "Unexpected status", http_code: 502, request_options: requestOptions }, "Unexpected status"],
    ["Error", Object.assign(new Error("socket hang up"), { request_options: requestOptions }), "socket hang up"],
    ["wrapped Error message", { message: new Error("aborted"), http_code: 500, request_options: requestOptions }, "aborted"],
    ["message quoting the key", adminError(401, `Unknown api_key ${FAKE_KEY}`), "Unknown api_key [redacted]"],
    ["no message", { request_options: requestOptions }, "Unknown error"],
  ])("handles the %s error shape", async (_shape, error, message) => {
    mocks.resource.mockRejectedValue(error)
    await loadProjectImage({ ...image, secureUrl: undefined })
    expectSafeLog(message, image.publicId)
  })

  it.each([
    ["image", uploadImage, "image/png"],
    ["document", uploadDocument, "application/pdf"],
  ])("does not leak credentials from the %s upload route", async (_kind, post, type) => {
    mocks.uploadStream.mockImplementation((_options, callback) => ({
      on: () => {},
      end: () => callback({ message: "Upload refused", http_code: 403, request_options: requestOptions }),
    }))
    const body = new FormData()
    body.set("file", new File(["x"], "file", { type }))
    const response = await post(new Request("http://localhost/upload", { method: "POST", body }))
    expect(response.status).toBe(500)
    expectSafeLog("403", "Upload refused")
  })

  it("does not leak credentials from the open document route", async () => {
    mocks.privateDownloadUrl.mockImplementation(() => {
      throw Object.assign(new Error("Cannot sign"), { request_options: requestOptions })
    })
    const response = await openDocument(new Request("http://localhost/open?publicId=paper&format=pdf"))
    expect(response.status).toBe(500)
    expectSafeLog("Cannot sign", "paper")
  })
})

describe("Cloudinary admin lookups", () => {
  it("returns stored records that have a secure URL without a lookup", async () => {
    expect(await loadProjectImage(image)).toEqual(image)
    expect(await loadProjectDocument(pdf)).toEqual(pdf)
    expect(mocks.resource).not.toHaveBeenCalled()
  })

  it.each([undefined, "", "http://res.cloudinary.com/demo/shot.png"])("looks up records whose secure URL is %j", async (secureUrl) => {
    mocks.resource.mockResolvedValue({ public_id: image.publicId, version: 8, secure_url: "https://example.com/v8.png" })
    expect((await loadProjectImage({ ...image, secureUrl }))?.secureUrl).toBe("https://example.com/v8.png")
    expect(mocks.resource).toHaveBeenCalledTimes(1)
  })

  it("drops a record without a URL when Cloudinary says the asset is gone", async () => {
    mocks.resource.mockRejectedValue(adminError(404, "Resource not found"))
    expect(await loadProjectImage({ ...image, secureUrl: undefined })).toBeUndefined()
    expect(await loadProjectDocument({ ...pdf, secureUrl: undefined })).toBeUndefined()
    expect(consoleError).not.toHaveBeenCalled()
  })

  it("makes no lookups across content loads and shows editor changes on the next load", async () => {
    const hubWith = (assets: { image?: ProjectImage; document?: ProjectDocument }) => {
      const content = cloneDefaultContent()
      const category = content.projectCategories[0]
      category.projects = [{ ...category.projects[0], image: undefined, document: undefined, ...assets }]
      return content
    }
    const loadProject = async () => (await loadPortfolioContent()).projectCategories[0].projects[0]

    mocks.loadHubPortfolio.mockResolvedValue(hubWith({ image, document: pdf }))
    expect(await loadProject()).toMatchObject({ image, document: pdf })
    expect(await loadProject()).toMatchObject({ image, document: pdf })

    const replacement = { ...image, publicId: "portfolio/projects/new", secureUrl: "https://example.com/new.png" }
    mocks.loadHubPortfolio.mockResolvedValue(hubWith({ image: replacement }))
    const updated = await loadProject()
    expect(updated.image).toEqual(replacement)
    expect(updated.document).toBeUndefined()

    expect(mocks.resource).not.toHaveBeenCalled()
  })
})
