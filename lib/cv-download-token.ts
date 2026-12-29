import { z } from "zod"

import { cvSigningSecret, openClaims, signClaims } from "@/lib/cv-signed-token"

const PURPOSE = "portfolio/cv-download-link/v1"
export const DOWNLOAD_LIFETIME_MS = 10 * 60_000

const claimsSchema = z.object({
  id: z.string().min(1),
  /** The exact content the link may serve. */
  snapshot: z.string().min(1),
  exp: z.number().int(),
}).strict()

export type CvDownloadClaims = z.infer<typeof claimsSchema>

/** For a link that anyone holding it can open: one CV, one version, ten minutes. */
export function createCvDownloadToken(claims: Omit<CvDownloadClaims, "exp">, secret = cvSigningSecret(), now = Date.now()): { token: string; expiresAt: string } {
  const exp = now + DOWNLOAD_LIFETIME_MS
  return { token: signClaims({ ...claims, exp }, PURPOSE, secret), expiresAt: new Date(exp).toISOString() }
}

export const verifyCvDownloadToken = (token: string | undefined, secret = cvSigningSecret(), now = Date.now()): CvDownloadClaims | null =>
  openClaims(token, claimsSchema, PURPOSE, secret, now)
