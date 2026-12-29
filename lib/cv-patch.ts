import { z } from "zod"

import { cvAgentDocumentSchema } from "@/lib/cv-agent-document"
import { invalidRequest, zodDetails } from "@/lib/cv-api-error"
import { cvLogEntrySchema, cvProfileExtrasSchema, cvSectionSchema, type CvContent, type CvLogEntry, type CvSection } from "@/lib/cv-content"
import { CV_DOCUMENT_SCHEMA_VERSION, cvDesignSchema, type CvDesign } from "@/lib/cv-document"
import { changePresetLanguage, changePresetTemplate, cvPresetSchema, cvRegionalOptionsSchema, type CvPreset } from "@/lib/cv-presets"

/* ── Schemas ──
   Built from the document schemas so limits stay in one place, but strict (a typo is an
   error, not a no-op) and without defaults (an absent key must mean "leave it alone"). */

const optionalKeys = <Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>, clearable: readonly (keyof Shape & string)[] = []) =>
  z.object(Object.fromEntries(Object.entries(schema.shape).map(([key, field]) => {
    let inner: z.ZodTypeAny = field
    while (inner instanceof z.ZodDefault || inner instanceof z.ZodOptional) inner = inner instanceof z.ZodDefault ? inner.removeDefault() : inner.unwrap()
    return [key, (clearable.includes(key) ? inner.nullable() : inner).optional()]
  }))).strict()

const hasKeys = (value: object) => Object.keys(value).length > 0
const NOT_EMPTY = { message: "Set at least one field" }

const index = z.number().int().nonnegative()
const entryFields = cvLogEntrySchema.omit({ id: true, showcaseVisible: true }).strict()

/** A new entry needs only what it has to say; the rest is blank. */
const newEntrySchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().default(""), subtitle: z.string().default(""),
  dateStart: z.string().default(""), dateEnd: z.string().default(""),
  description: z.string().default(""), tags: z.array(z.string()).default([]),
  // Blank, not absent: without a value, a portfolio project's own link comes back.
  url: z.string().default(""),
}).strict()

const sectionDataSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("log"), entries: z.array(newEntrySchema) }).strict(),
  z.object({ type: z.literal("tags"), groups: z.array(z.object({ category: z.string(), items: z.array(z.string()) }).strict()) }).strict(),
  z.object({ type: z.literal("text"), content: z.string() }).strict(),
  z.object({ type: z.literal("links"), items: z.array(z.object({ label: z.string(), url: z.string() }).strict()) }).strict(),
  z.object({ type: z.literal("simple-list"), items: z.array(z.string()) }).strict(),
])

const newSectionSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string(),
  titleMode: z.enum(["template", "custom"]).default("custom"),
  type: cvSectionSchema.shape.type.optional(),
  placement: cvSectionSchema.shape.placement,
  visible: z.boolean().default(true),
  data: sectionDataSchema,
}).strict()

const sectionPatchSchema = z.object({
  title: z.string(), titleMode: z.enum(["template", "custom"]), type: cvSectionSchema.shape.type,
  placement: cvSectionSchema.shape.placement, visible: z.boolean(), data: sectionDataSchema,
}).partial().strict().refine(hasKeys, NOT_EMPTY)

const sectionOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("update"), id: z.string(), set: sectionPatchSchema }).strict(),
  z.object({ op: z.literal("add"), section: newSectionSchema, index: index.optional() }).strict(),
  z.object({ op: z.literal("remove"), id: z.string() }).strict(),
  z.object({ op: z.literal("move"), id: z.string(), index }).strict(),
])

const sectionId = z.string()
const entryOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("update"), sectionId, id: z.string(), set: optionalKeys(entryFields, ["url"]).refine(hasKeys, NOT_EMPTY) }).strict(),
  z.object({ op: z.literal("add"), sectionId, entry: newEntrySchema, index: index.optional() }).strict(),
  z.object({ op: z.literal("remove"), sectionId, id: z.string() }).strict(),
  z.object({ op: z.literal("move"), sectionId, id: z.string(), index }).strict(),
])

const preset = cvPresetSchema.innerType().shape
const metadataSchema = z.object({
  name: z.string().trim().min(1), layout: preset.layout, targetCountry: preset.targetCountry,
  documentLanguage: preset.documentLanguage, visible: z.boolean(),
  targetRoleOverride: z.string().nullable(), summaryOverride: z.string().nullable(),
  regionalOptions: cvRegionalOptionsSchema.partial().strict(),
}).partial().strict()

const HEADER_FIELDS = ["name", "title", "location", "email", "phone", "piva"] as const
// `cvDescription` is absent on purpose: the hub does not store it, so accepting it would lose it.
const contentSchema = z.object({
  ...Object.fromEntries(HEADER_FIELDS.map((key) => [key, z.string().nullable().optional()])) as Record<(typeof HEADER_FIELDS)[number], z.ZodOptional<z.ZodNullable<z.ZodString>>>,
  profileExtras: optionalKeys(cvProfileExtrasSchema, ["dateOfBirth", "placeOfBirth", "nationality", "workAuthorization", "profileImage"])
    .nullable().optional(),
}).strict()

export const cvPatchSchema = z.object({
  baseRevision: z.number().int().nonnegative(),
  metadata: metadataSchema.optional(),
  design: optionalKeys(cvDesignSchema, ["targetPages"]).optional(),
  content: contentSchema.optional(),
  sections: z.array(sectionOperationSchema).optional(),
  entries: z.array(entryOperationSchema).optional(),
}).strict().refine(({ metadata, design, content, sections, entries }) =>
  [metadata, design, content].some((part) => part && hasKeys(part)) || Boolean(sections?.length || entries?.length),
{ message: "At least one edit is required" })

export type CvPatch = z.output<typeof cvPatchSchema>

/* ── Merging ── */

/** Copies `patch` over `base`; null removes the key. */
function merge<T extends object>(base: T, patch: object): T {
  const next: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key]
    else if (value !== undefined) next[key] = value
  }
  return next as T
}

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`

/** Portfolio-backed sections: the hub stores them entry by entry and drops any other shape. */
const LOG_ONLY_SECTIONS = ["experience", "projects", "education"]

type NewSectionData = z.output<typeof sectionDataSchema>
const completeEntry = (entry: z.output<typeof newEntrySchema>): CvLogEntry => ({ ...entry, id: entry.id ?? newId("entry") })
const completeData = (data: NewSectionData): CvSection["data"] =>
  data.type === "log" ? { type: "log", entries: data.entries.map(completeEntry) } : data

/** Edits the hub would accept and then drop. Not part of the document schema, so older data stays editable. */
export function checkSectionType(section: CvSection, path: string): CvSection {
  if (section.data.type !== section.type) throw invalidRequest(`${path}: section ${section.id} has type "${section.type}" but its data is "${section.data.type}"`)
  if (LOG_ONLY_SECTIONS.includes(section.id) && section.type !== "log") throw invalidRequest(`${path}: section ${section.id} must have type "log"`)
  return section
}

function find<T extends { id: string }>(items: T[], id: string, path: string, kind: string): number {
  const at = items.findIndex((item) => item.id === id)
  if (at < 0) throw invalidRequest(`${path}: ${kind} "${id}" does not exist`, { knownIds: items.map((item) => item.id) })
  return at
}

function insert<T>(items: T[], item: T, at: number | undefined, path: string): T[] {
  if (at !== undefined && at > items.length) throw invalidRequest(`${path}: index ${at} is out of range (0 to ${items.length})`)
  return items.toSpliced(at ?? items.length, 0, item)
}

type ListOperation<T> =
  | { op: "update"; id: string; apply: (item: T) => T }
  | { op: "add"; item: T; index?: number }
  | { op: "remove"; id: string }
  | { op: "move"; id: string; index: number }

function applyToList<T extends { id: string }>(items: T[], operation: ListOperation<T>, path: string, kind: string): T[] {
  if (operation.op === "add") {
    if (items.some((item) => item.id === operation.item.id)) throw invalidRequest(`${path}: ${kind} "${operation.item.id}" already exists`)
    return insert(items, operation.item, operation.index, path)
  }
  const at = find(items, operation.id, path, kind)
  if (operation.op === "update") return items.with(at, operation.apply(items[at]))
  const rest = items.toSpliced(at, 1)
  return operation.op === "remove" ? rest : insert(rest, items[at], operation.index, path)
}

function applySections(cv: CvPreset, operations: NonNullable<CvPatch["sections"]>): CvPreset {
  let { sections } = cv.content
  let { pageBreakBefore } = cv.design
  operations.forEach((operation, position) => {
    const path = `sections.${position}`
    if (operation.op === "add") {
      const { data, type, id, ...rest } = operation.section
      const section = checkSectionType({ ...rest, id: id ?? newId("section"), type: type ?? data.type, data: completeData(data) }, path)
      sections = applyToList(sections, { op: "add", item: section, index: operation.index }, path, "section")
    } else if (operation.op === "update") {
      const { data, ...set } = operation.set
      sections = applyToList(sections, { op: "update", id: operation.id, apply: (section) => checkSectionType({
        ...section,
        // A template title is rewritten when the language changes, so an explicit one is custom.
        ...(set.title !== undefined ? { titleMode: "custom" as const } : {}),
        ...merge({}, set),
        ...(data ? { data: completeData(data) } : {}),
      }, path) }, path, "section")
    } else {
      sections = applyToList(sections, operation, path, "section")
      if (operation.op === "remove") pageBreakBefore = pageBreakBefore.filter((id) => id !== operation.id)
    }
  })
  return { ...cv, design: { ...cv.design, pageBreakBefore }, content: { ...cv.content, sections } }
}

function applyEntries(cv: CvPreset, operations: NonNullable<CvPatch["entries"]>): CvPreset {
  let { sections } = cv.content
  operations.forEach((operation, position) => {
    const path = `entries.${position}`
    const at = find(sections, operation.sectionId, path, "section")
    const section = sections[at]
    if (section.data.type !== "log") throw invalidRequest(`${path}: section "${section.id}" has no entries (type "${section.data.type}")`)
    const list: ListOperation<CvLogEntry> = operation.op === "add"
      ? { op: "add", item: completeEntry(operation.entry), index: operation.index }
      : operation.op === "update"
        // A cleared link is stored blank: without a value, the portfolio's own link comes back.
        ? { op: "update", id: operation.id, apply: (entry) => merge(entry, { ...operation.set, ...(operation.set.url === null ? { url: "" } : {}) }) }
        : operation
    sections = sections.with(at, { ...section, data: { type: "log", entries: applyToList(section.data.entries, list, path, "entry") } })
  })
  return { ...cv, content: { ...cv.content, sections } }
}

function applyContent(content: CvContent, patch: NonNullable<CvPatch["content"]>): CvContent {
  const next = { ...content }
  // Header fields inherit from the portfolio when absent, so "cleared" has to be stored as blank.
  for (const key of HEADER_FIELDS) if (patch[key] !== undefined) next[key] = patch[key] ?? ""
  const blankExtras = { drivingLicences: [], references: [] }
  if (patch.profileExtras !== undefined) next.profileExtras = patch.profileExtras === null ? blankExtras : merge({ ...blankExtras, ...content.profileExtras }, patch.profileExtras)
  return next
}

/** Merges a patch into a CV and validates the whole document exactly as PUT does. */
export function applyCvPatch(cv: CvPreset, patch: CvPatch): CvPreset {
  let next: CvPreset = structuredClone(cv)
  if (patch.metadata) {
    const { layout, documentLanguage, regionalOptions, ...rest } = patch.metadata
    // Same behaviour as the editor: these also reorder sections and retitle template headings.
    if (layout && layout !== next.layout) next = changePresetTemplate(next, layout)
    if (documentLanguage && documentLanguage !== next.documentLanguage) next = changePresetLanguage(next, documentLanguage)
    next = merge(next, rest)
    if (regionalOptions) next.regionalOptions = merge(next.regionalOptions, regionalOptions)
  }
  if (patch.design) next.design = merge<CvDesign>(next.design, patch.design)
  if (patch.content) next.content = applyContent(next.content, patch.content)
  if (patch.sections) next = applySections(next, patch.sections)
  if (patch.entries) next = applyEntries(next, patch.entries)

  const parsed = cvAgentDocumentSchema.safeParse({ schemaVersion: CV_DOCUMENT_SCHEMA_VERSION, baseRevision: patch.baseRevision, cv: next })
  if (!parsed.success) throw invalidRequest("The edited CV is not valid", zodDetails(parsed.error))
  return parsed.data.cv
}

export interface CreatedIds { sections: string[]; entries: { sectionId: string; id: string }[] }

/** IDs that exist after a save but not before, read from the stored CV: an entry that names a
 * portfolio item (same title and subtitle) is stored under that item's ID, not the one sent. */
export function createdIds(before: CvPreset, after: CvPreset): CreatedIds {
  const known = new Map(before.content.sections.map((section) => [section.id, new Set(section.data.type === "log" ? section.data.entries.map((entry) => entry.id) : [])]))
  return {
    sections: after.content.sections.filter((section) => !known.has(section.id)).map((section) => section.id),
    entries: after.content.sections.flatMap((section) => section.data.type === "log"
      ? section.data.entries.filter((entry) => !known.get(section.id)?.has(entry.id)).map((entry) => ({ sectionId: section.id, id: entry.id }))
      : []),
  }
}
