import { createHash, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"

import { SESSION_COOKIE_NAME, validateSession } from "@/lib/session"

const digest = (value: string) => createHash("sha256").update(value).digest()

/** Hashing first gives equal lengths, so neither content nor length leaks through timing. */
export function isValidCvApiToken(authorization: string | null, configured: string | undefined = process.env.CV_API_TOKEN): boolean {
  const expected = configured?.trim()
  const presented = authorization?.match(/^Bearer +(\S+) *$/i)?.[1]
  if (!expected || !presented) return false
  return timingSafeEqual(digest(presented), digest(expected))
}

/** Owner session or API token. Only for the CV document routes; publishing stays session-only. */
export async function isCvApiAuthorized(request: Request): Promise<boolean> {
  if (isValidCvApiToken(request.headers.get("authorization"))) return true
  return validateSession((await cookies()).get(SESSION_COOKIE_NAME)?.value)
}
