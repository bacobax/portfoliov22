import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto"
import type { z } from "zod"

/** ADMIN_PSW is deliberately not a source: a signature made with a human password can be guessed offline. */
export const cvSigningSecret = (): string | undefined => process.env.CV_RENDER_SECRET?.trim() || process.env.CV_API_TOKEN?.trim() || undefined

function sign(payload: string, purpose: string, secret: string): Buffer {
  // The purpose keeps each kind of token useless anywhere else, and unrelated to other uses of the secret.
  const key = Buffer.from(hkdfSync("sha256", secret, "", purpose, 32))
  return createHmac("sha256", key).update(payload).digest()
}

export function signClaims(claims: object, purpose: string, secret: string | undefined): string {
  if (!secret) throw new Error("CV_RENDER_SECRET or CV_API_TOKEN must be set")
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url")
  return `${payload}.${sign(payload, purpose, secret).toString("base64url")}`
}

/** The claims of a genuine, unexpired token; null for anything else. */
export function openClaims<Claims extends { exp: number }>(token: string | undefined, schema: z.ZodType<Claims>, purpose: string, secret: string | undefined, now: number): Claims | null {
  if (!token || !secret) return null
  const [payload, signature, ...rest] = token.split(".")
  if (!payload || !signature || rest.length) return null
  const expected = sign(payload, purpose, secret)
  const presented = Buffer.from(signature, "base64url")
  if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) return null
  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")))
    return parsed.success && parsed.data.exp > now ? parsed.data : null
  } catch { return null }
}
