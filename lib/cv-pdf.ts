import { existsSync } from "node:fs"
import type { Browser, BrowserContext, Page } from "playwright-core"
import { PDFDocument } from "pdf-lib"

import { loadCvHub, requireCv, requireRevision } from "@/lib/cv-api"
import { CvApiError, revisionConflict } from "@/lib/cv-api-error"
import type { ContentHubDocument } from "@/lib/content-hub"
import type { CvPreset } from "@/lib/cv-presets"
import { cvRenderOrigin, mayFetchWhileRendering } from "@/lib/cv-render-origin"
import { CV_RENDER_COOKIE, CV_RENDER_PATH, createCvRenderToken, cvSnapshotId } from "@/lib/cv-render-token"
import { cvSigningSecret } from "@/lib/cv-signed-token"

const LAUNCH_TIMEOUT_MS = 30_000
const STEP_TIMEOUT_MS = 30_000
const QUEUE_TIMEOUT_MS = 30_000
/** Each browser takes a few hundred MB. */
const MAX_BROWSERS = 2
/** Reads again after a concurrent edit this many times before giving up. */
const MAX_SNAPSHOTS = 3

export interface RenderedCv {
  bytes: Uint8Array
  /** Counted in the PDF itself. */
  pageCount: number
  /** What the on-screen proof settled on; should always agree. */
  proofPages: number
  /** Body lines past `overflowAfter` pages, as measured by the proof. */
  overflowLines: number
}

export type RenderCv = (options?: { baseFontPt?: number; overflowAfter?: number }) => Promise<RenderedCv>

class StaleSnapshotError extends Error {}

const unavailable = (message: string) => new CvApiError("PDF_RENDERER_UNAVAILABLE", message)

/* ── Concurrency ── shared through globalThis: every route is bundled with its own copy of this module. */
const pool = ((globalThis as { __cvRenderPool?: { active: number; waiting: (() => void)[] } }).__cvRenderPool ??= { active: 0, waiting: [] })

async function acquireSlot(): Promise<() => void> {
  if (pool.active >= MAX_BROWSERS) {
    // A released slot is handed straight to the next in line, so `active` does not change.
    await new Promise<void>((resolve, reject) => {
      const start = () => { clearTimeout(timer); resolve() }
      const timer = setTimeout(() => {
        pool.waiting.splice(pool.waiting.indexOf(start), 1)
        reject(unavailable("The PDF renderer is busy; try again shortly"))
      }, QUEUE_TIMEOUT_MS)
      pool.waiting.push(start)
    })
  } else pool.active += 1
  return () => {
    const next = pool.waiting.shift()
    if (next) next()
    else pool.active -= 1
  }
}

/* ── Browser ── */
const LOCAL_BROWSERS: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
  win32: ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"],
}

async function launchBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright-core")
  const configured = process.env.CV_CHROME_PATH?.trim()
  if (!configured && (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)) {
    const { default: serverless } = await import("@sparticuz/chromium")
    return chromium.launch({ executablePath: await serverless.executablePath(), args: serverless.args, headless: true, timeout: LAUNCH_TIMEOUT_MS })
  }
  const executablePath = configured ?? LOCAL_BROWSERS[process.platform]?.find((path) => existsSync(path))
  if (!executablePath) throw new Error("No Chrome found; set CV_CHROME_PATH")
  return chromium.launch({ executablePath, headless: true, timeout: LAUNCH_TIMEOUT_MS })
}

async function openContext(browser: Browser, origin: string): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, serviceWorkers: "block" })
  context.setDefaultTimeout(STEP_TIMEOUT_MS)
  // Lets the renderer through Vercel Deployment Protection on preview deployments.
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  await context.route("**/*", async (route) => {
    const request = route.request()
    if (!mayFetchWhileRendering(request.url(), request.resourceType(), origin)) return route.abort()
    if (bypass && new URL(request.url()).origin === origin) return route.continue({ headers: { ...request.headers(), "x-vercel-protection-bypass": bypass } })
    return route.continue()
  })
  return context
}

async function withTimeout<T>(work: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out`)), STEP_TIMEOUT_MS) })])
  } finally { clearTimeout(timer) }
}

/* ── One render ── */
async function renderPage(page: Page, origin: string, cv: CvPreset, snapshot: string, { baseFontPt = cv.design.baseFontPt, overflowAfter }: Parameters<RenderCv>[0] = {}): Promise<RenderedCv> {
  await page.context().addCookies([{
    name: CV_RENDER_COOKIE,
    value: createCvRenderToken({ id: cv.id, snapshot, baseFontPt, targetPages: overflowAfter }),
    domain: new URL(origin).hostname, path: CV_RENDER_PATH,
    httpOnly: true, secure: origin.startsWith("https:"), sameSite: "Strict",
  }])
  await page.emulateMedia({ media: "screen" })
  const response = await page.goto(`${origin}${CV_RENDER_PATH}/${encodeURIComponent(cv.id)}`, { waitUntil: "domcontentloaded" })
  if (!response?.ok() || new URL(page.url()).origin !== origin) throw new Error(`Render page answered ${response?.status()} at ${new URL(page.url()).origin}; check CV_RENDER_ORIGIN`)

  // Pages stream, so failures show up in the document rather than in the status.
  await page.waitForSelector('[data-cv-render-state="ready"], [data-cv-render-error]', { state: "attached" })
  if (await page.locator("[data-cv-render-error]").count()) throw new StaleSnapshotError()
  const proof = await page.locator("[data-cv-render-state]").evaluate((element) => ({
    pages: Number(element.getAttribute("data-cv-proof-pages")),
    overflowLines: Number(element.getAttribute("data-cv-overflow-lines")),
  }))

  // Lay the print copy out first: it is hidden on screen, and printing does not wait for fonts or images.
  await page.emulateMedia({ media: "print" })
  await withTimeout(page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => undefined)))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }), "Print layout")
  const bytes = await withTimeout(page.pdf({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false }), "PDF")
  const pageCount = (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount()
  if (pageCount !== proof.pages) console.warn(`[cv-pdf] the proof shows ${proof.pages} pages but the PDF has ${pageCount}`)
  return { bytes, pageCount, proofPages: proof.pages, overflowLines: proof.overflowLines }
}

/**
 * Reads a CV and runs `work` with a renderer for exactly that snapshot, in one browser.
 * If the CV is edited meanwhile, everything runs again on the new version, so the revision
 * handed to `work` is always the one in the PDF. `work` must not write before its last render.
 */
export async function withRenderedCv<T>(
  id: string,
  work: (input: { hub: ContentHubDocument; cv: CvPreset; render: RenderCv }) => Promise<T>,
  { baseRevision, check }: { baseRevision?: number; check?: (cv: CvPreset, hub: ContentHubDocument) => void } = {},
): Promise<T> {
  const read = async () => {
    const hub = await loadCvHub()
    const cv = requireCv(hub, id)
    if (baseRevision !== undefined) requireRevision(hub, baseRevision)
    check?.(cv, hub)
    return { hub, cv }
  }
  let current = await read()
  if (!cvSigningSecret()) {
    console.error("[cv-pdf] set CV_API_TOKEN or CV_RENDER_SECRET to enable rendering")
    throw unavailable("The PDF renderer is not configured")
  }

  const release = await acquireSlot()
  let browser: Browser | undefined
  try {
    const origin = cvRenderOrigin()
    browser = await launchBrowser()
    const page = await (await openContext(browser, origin)).newPage()
    for (let attempt = 1; ; attempt += 1) {
      const { hub, cv } = current
      const snapshot = cvSnapshotId(cv, hub.portfolio.contactData.links)
      try {
        return await work({ hub, cv, render: (options) => renderPage(page, origin, cv, snapshot, options) })
      } catch (error) {
        if (!(error instanceof StaleSnapshotError)) throw error
        current = await read()
        if (attempt === MAX_SNAPSHOTS) throw revisionConflict(current.hub.revision)
      }
    }
  } catch (error) {
    if (error instanceof CvApiError) throw error
    console.error(`[cv-pdf] ${error instanceof Error ? `${error.name}: ${error.message}` : "render failed"}`)
    throw unavailable("The PDF renderer is unavailable")
  } finally {
    await browser?.close().catch(() => undefined)
    release()
  }
}
