import { isIP } from "node:net"

type Env = Record<string, string | undefined>

/**
 * Where the server reaches its own render page. Never taken from the request: a forged Host
 * header would send the render token elsewhere. See "Rendering" in docs/cv-api.md.
 */
export function cvRenderOrigin(env: Env = process.env): string {
  const configured = env.CV_RENDER_ORIGIN?.trim()
  if (configured) {
    const url = new URL(configured)
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("CV_RENDER_ORIGIN must be an http(s) origin")
    return url.origin
  }
  if (env.VERCEL) {
    const host = env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL ?? env.VERCEL_URL : env.VERCEL_URL
    if (!host) throw new Error("Expose Vercel's system environment variables or set CV_RENDER_ORIGIN")
    return `https://${host}`
  }
  // Next sets PORT to the port it is listening on.
  return `http://localhost:${env.PORT || 3000}`
}

/**
 * The document needs its own origin and, at most, a portrait hosted elsewhere. The portrait's
 * address is CV content, so it must not make the server fetch from its own network.
 */
export function mayFetchWhileRendering(url: string, resourceType: string, origin: string): boolean {
  let target: URL
  try { target = new URL(url) } catch { return false }
  if (target.origin === origin || target.protocol === "data:" || target.protocol === "blob:") return true
  if (resourceType !== "image" || (target.protocol !== "https:" && target.protocol !== "http:")) return false
  const host = target.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "")
  return !isIP(host) && host.includes(".") && !/\.(localhost|local|internal|lan|home|test)$/.test(host)
}
