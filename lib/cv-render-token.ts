import { createHash } from "node:crypto"
import { z } from "zod"

import { cvDesignSchema, type CvDesign } from "@/lib/cv-document"
import type { CvPreset } from "@/lib/cv-presets"
import { cvSigningSecret, openClaims, signClaims } from "@/lib/cv-signed-token"

/** Sent to the render page only, scoped to its path: never in a URL, a log or a Referer. */
export const CV_RENDER_COOKIE = "cv_render"
export const CV_RENDER_PATH = "/cv/render"
const LIFETIME_MS = 60_000

const claimsSchema = z.object({
  id: z.string().min(1),
  /** The exact content this token may render. */
  snapshot: z.string().min(1),
  baseFontPt: cvDesignSchema.shape.baseFontPt.removeDefault(),
  targetPages: z.number().int().min(1).optional(),
  exp: z.number().int(),
}).strict()

export type CvRenderClaims = z.infer<typeof claimsSchema>

const PURPOSE = "portfolio/cv-render-token/v1"

export const createCvRenderToken = (claims: Omit<CvRenderClaims, "exp">, secret = cvSigningSecret(), now = Date.now()): string =>
  signClaims({ ...claims, exp: now + LIFETIME_MS }, PURPOSE, secret)

export const verifyCvRenderToken = (token: string | undefined, secret = cvSigningSecret(), now = Date.now()): CvRenderClaims | null =>
  openClaims(token, claimsSchema, PURPOSE, secret, now)

/** Everything that shapes the page. The revision alone would not do: it also moves when another CV is saved. */
export const cvSnapshotId = (cv: CvPreset, contactLinks: readonly { url: string }[]): string =>
  createHash("sha256").update(JSON.stringify([cv, contactLinks.map((link) => link.url)])).digest("base64url")

export const renderedDesign = (design: CvDesign, claims: Pick<CvRenderClaims, "baseFontPt" | "targetPages">): CvDesign =>
  ({ ...design, baseFontPt: claims.baseFontPt, targetPages: claims.targetPages })
