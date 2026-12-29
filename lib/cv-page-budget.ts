import { z } from "zod"

import { invalidRequest, zodDetails } from "@/lib/cv-api-error"
import { FONT_MIN_PT, FONT_STEP_PT } from "@/lib/cv-document"
import { CV_COUNTRIES, CV_LOCALES, CV_TEMPLATE_IDS } from "@/lib/cv-templates"

export interface PageBudget {
  count: number
  target: number | null
  tolerance: number
  min: number | null
  max: number | null
  withinRange: boolean | null
}

export const targetPagesSchema = z.number().int().min(1).max(6)
export const toleranceSchema = z.number().int().min(0).max(5)

export const cvCreateSchema = z.object({
  baseRevision: z.number().int().nonnegative(), name: z.string().trim().min(1),
  country: z.enum(CV_COUNTRIES), locale: z.enum(CV_LOCALES),
  layout: z.enum(CV_TEMPLATE_IDS).optional(),
  targetPages: targetPagesSchema.optional(),
  copyFrom: z.string().min(1).optional(),
}).strict()

export function pageBudget(count: number, target: number | undefined, tolerance = 0): PageBudget {
  if (target === undefined) return { count, target: null, tolerance, min: null, max: null, withinRange: null }
  const min = Math.max(1, target - tolerance)
  const max = target + tolerance
  return { count, target, tolerance, min, max, withinRange: count >= min && count <= max }
}

// Exact strings only: coercion would read "" as 0 and "false" as true.
const queryInteger = (schema: z.ZodNumber) => z.string().regex(/^\d{1,9}$/, "Expected a whole number").transform(Number).pipe(schema)
const queryFlag = z.enum(["true", "false"]).transform((value) => value === "true")

export const budgetQuerySchema = z.object({
  targetPages: queryInteger(targetPagesSchema).optional(),
  tolerance: queryInteger(toleranceSchema).default("0"),
}).strict()

export const pdfQuerySchema = budgetQuerySchema.extend({ allowOutOfRange: queryFlag.default("false") }).strict()

export const deleteQuerySchema = z.object({
  baseRevision: queryInteger(z.number().int().nonnegative()),
  deletePublished: queryFlag.default("false"),
}).strict()

export function parseCvQuery<Schema extends z.ZodTypeAny>(request: Request, schema: Schema): z.output<Schema> {
  const params = new URL(request.url).searchParams
  const keys = [...params.keys()]
  const repeated = keys.find((key, index) => keys.indexOf(key) !== index)
  if (repeated) throw invalidRequest(`Query parameter ${repeated} is repeated`)
  const parsed = schema.safeParse(Object.fromEntries(params))
  if (!parsed.success) throw invalidRequest("Invalid query parameters", zodDetails(parsed.error))
  return parsed.data
}

export const fitRequestSchema = z.object({
  targetPages: targetPagesSchema.optional(),
  tolerance: toleranceSchema.default(0),
  apply: z.boolean().default(false),
  baseRevision: z.number().int().nonnegative().optional(),
}).strict().refine((body) => !body.apply || body.baseRevision !== undefined, { path: ["baseRevision"], message: "baseRevision is required with apply" })

/** Smaller half-point sizes below `current`, largest first. */
export function smallerTextSizes(current: number): number[] {
  const sizes: number[] = []
  for (let steps = Math.ceil(current / FONT_STEP_PT) - 1; steps * FONT_STEP_PT >= FONT_MIN_PT; steps -= 1) sizes.push(steps * FONT_STEP_PT)
  return sizes
}

export type FitReason = "TOO_LONG" | "TOO_SHORT" | "NO_SIZE_IN_RANGE"

export interface FitResult {
  fits: boolean
  /** Why nothing fits; null when it does. */
  reason: FitReason | null
  /** The size that fits, or the last one tried. */
  baseFontPt: number
  pages: PageBudget
  attempts: { baseFontPt: number; count: number }[]
}

/** Measures the current size, then only ever smaller ones, until the count is in range. */
export async function fitTextSize({ currentPt, target, tolerance, measure }: {
  currentPt: number
  target: number
  tolerance: number
  measure: (baseFontPt: number) => Promise<number>
}): Promise<FitResult> {
  const attempts: FitResult["attempts"] = []
  let result!: FitResult
  for (const baseFontPt of [currentPt, ...smallerTextSizes(currentPt)]) {
    const count = await measure(baseFontPt)
    attempts.push({ baseFontPt, count })
    const pages = pageBudget(count, target, tolerance)
    result = { fits: pages.withinRange === true, reason: null, baseFontPt, pages, attempts }
    if (result.fits) return result
    // Smaller text only makes it shorter still.
    if (count < pages.min!) return { ...result, reason: attempts.length === 1 ? "TOO_SHORT" : "NO_SIZE_IN_RANGE" }
  }
  return { ...result, reason: "TOO_LONG" }
}
