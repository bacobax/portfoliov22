import { z } from "zod"
import { zodToJsonSchema } from "zod-to-json-schema"

import { cvCreateSchema, fitRequestSchema, targetPagesSchema, toleranceSchema } from "@/lib/cv-page-budget"
import { cvPatchSchema } from "@/lib/cv-patch"
import { COUNTRY_LOCALES, CV_COUNTRIES, CV_TEMPLATES } from "@/lib/cv-templates"

/* Built from the REST schemas, so enums and limits cannot drift. zod-to-json-schema is used
   directly because the MCP SDK's conversion replaces repeated parts with `$ref`s into
   sibling union branches, which many clients do not resolve. */

const id = z.string().min(1)
const baseRevision = z.number().int().nonnegative()
const tolerance = toleranceSchema.optional()
const targetPages = targetPagesSchema.optional()

export const inputs = {
  list: z.object({}).strict(),
  get: z.object({ id }).strict(),
  create: cvCreateSchema.extend({ tolerance }).strict(),
  update: z.object({ id }).merge(cvPatchSchema.innerType()).extend({ tolerance }).strict(),
  delete: z.object({ id, baseRevision, deletePublished: z.boolean().default(false) }).strict(),
  pages: z.object({ id, targetPages, tolerance }).strict(),
  fit: z.object({ id }).merge(fitRequestSchema.innerType()).strict(),
  download: z.object({ id, targetPages, tolerance, allowOutOfRange: z.boolean().default(false) }).strict(),
}

/* ── Descriptions ──
   Keyed by the end of a property's path ("set.title"); the longest match wins, and a
   leading dot anchors a key to the top level. */

type Texts = Record<string, string>
interface JsonSchema { type?: unknown; properties?: Record<string, JsonSchema>; items?: JsonSchema; anyOf?: JsonSchema[]; description?: string; const?: unknown; [key: string]: unknown }

export function describeSchema(schema: JsonSchema, texts: Texts): JsonSchema {
  const unused = new Set(Object.keys(texts))
  const keys = [...unused].sort((a, b) => b.length - a.length)
  const visit = (node: JsonSchema, path: string) => {
    for (const [name, child] of Object.entries(node.properties ?? {})) {
      const here = `${path}.${name}`
      const key = keys.find((candidate) => here === candidate || (!candidate.startsWith(".") && here.endsWith(`.${candidate}`)))
      // A discriminator such as `op: "add"` explains itself.
      if (key && child.const === undefined) { child.description = texts[key]; unused.delete(key) }
      visit(child, here)
    }
    if (node.items) visit(node.items, path)
    node.anyOf?.forEach((branch) => visit(branch, path))
  }
  visit(schema, "")
  if (unused.size) throw new Error(`Descriptions without a property: ${[...unused].join(", ")}`)
  return schema
}

const ID = "CV ID, from cv_list"
const REVISION = "The revision you last read, from cv_list or cv_get, or returned by your last write. All CVs share one revision"
const TOLERANCE = "Pages accepted either side of the target, 0 to 5. Default 0. Not saved, so pass it on every call"
const TARGET_ONCE = "Page target for this call only, 1 to 6; not saved. Omit to use the CV's design.targetPages"
const LAYOUTS = `Regional template. ${CV_TEMPLATES.map((item) => `${item.id}: ${item.pageGuidance}`).join("; ")}`
const LOCALES = `CV language. en is offered for every country; the others are: ${CV_COUNTRIES.flatMap((country) => {
  const others = COUNTRY_LOCALES[country].filter((locale) => locale !== "en")
  return others.length ? [`${country} ${others.join("/")}`] : []
}).join(", ")}`

const texts: Record<keyof typeof inputs, Texts> = {
  list: {},
  get: { ".id": ID },
  create: {
    ".baseRevision": REVISION,
    ".name": "Name of the CV in the editor's list, not the person's name",
    ".country": "Country whose CV conventions apply",
    ".locale": LOCALES,
    ".layout": `${LAYOUTS}. Omit for the country's own template or, with copyFrom, the copied CV's`,
    ".targetPages": "Page target to save on the CV, 1 to 6. Recommended: without it no page count is enforced",
    ".copyFrom": "ID of a CV whose wording, design and options to copy. Omit to start from the portfolio's content",
    ".tolerance": TOLERANCE,
  },
  update: {
    ".id": ID,
    ".baseRevision": REVISION,
    ".tolerance": TOLERANCE,
    ".metadata": "Settings of the CV",
    "metadata.name": "Name in the editor's list, not the person's name",
    "metadata.layout": `${LAYOUTS}. A change also reorders sections`,
    "metadata.targetCountry": "Country whose CV conventions apply",
    "metadata.documentLanguage": "Language of headings and dates; must be offered for the country (see locale in cv_create). A change translates template headings only, not your text",
    "metadata.visible": "Whether the public CV page lists it once published",
    "metadata.targetRoleOverride": "Printed instead of content.title. null removes it",
    "metadata.summaryOverride": "Printed instead of the text of the profile section. null removes it",
    "metadata.regionalOptions": "Optional personal details to print",
    "regionalOptions.showPhoto": "Print the photo",
    "regionalOptions.personalFields": "Which content.profileExtras fields to print",
    "regionalOptions.showSignature": "Print a signature line",
    "regionalOptions.documentDate": "Date printed beside the signature; empty for none",
    "regionalOptions.customFooter": "Footer text; empty for none",
    ".design": "Look and page budget. To save space, shorten text first, then reduce spacing, then margins, and text size last (cv_fit_pages does that)",
    "design.page": "Paper size",
    "design.marginMm": "Page margin, 6 to 30 mm",
    "design.columns": "One column, or a main column with a sidebar",
    "design.sidebarPosition": "Side of the sidebar",
    "design.sidebarWidthMm": "Sidebar width, 38 to 80 mm",
    "design.fontFamily": "Typeface",
    "design.baseFontPt": "Body text size, 7 to 13 pt. Below 9 is hard to read",
    "design.lineHeight": "Line height, 1.1 to 1.9",
    "design.accent": "Accent colour, #rrggbb",
    "design.ink": "Text colour, #rrggbb",
    "design.muted": "Secondary text colour, #rrggbb",
    "design.sectionGapMm": "Space between sections, 1 to 16 mm",
    "design.entryGapMm": "Space between entries, 1 to 12 mm",
    "design.photoShape": "Photo shape",
    "design.appearance": "professional: compact and plain. regional: the template's own look",
    "design.datePlacement": "Where entry dates go",
    "design.photoSizeMm": "Photo size, 16 to 32 mm",
    "design.headingStyle": "Section headings with a line, or with space only",
    "design.showTaxId": "Print content.piva",
    "design.showLocation": "Print the location",
    "design.locationLabel": "Printed instead of content.location, at most 160 characters",
    "design.showProjectStatus": "Print project status labels",
    "design.pageBreakBefore": "Section IDs that start a new page. Replaces the list; prefer automatic flow",
    "design.targetPages": "Page target saved on the CV, 1 to 6. null removes it",
    ".content": "Header fields. null or an empty string leaves the field blank",
    "content.name": "The person's name",
    "content.title": "Job title under the name; metadata.targetRoleOverride wins when set",
    "content.location": "City and country",
    "content.email": "Email address",
    "content.phone": "Phone number",
    "content.piva": "Italian VAT number (Partita IVA); printed only with design.showTaxId",
    "content.profileExtras": "Personal details; printed only if listed in metadata.regionalOptions.personalFields. null clears them all",
    "profileExtras.dateOfBirth": "Date of birth",
    "profileExtras.placeOfBirth": "Place of birth",
    "profileExtras.nationality": "Nationality",
    "profileExtras.workAuthorization": "Work authorization",
    "profileExtras.drivingLicences": "Driving licences. Replaces the list",
    "profileExtras.references": "Referees. Replaces the list",
    "references.id": "Unique ID, any text",
    "references.name": "Referee's name",
    "references.role": "Referee's role",
    "references.organization": "Referee's organization",
    "references.email": "Referee's email",
    "references.phone": "Referee's phone",
    "profileExtras.profileImage": "Photo; printed only with metadata.regionalOptions.showPhoto",
    "profileImage.url": "http or https URL",
    "profileImage.alt": "Alternative text",
    ".sections": "Operations on whole sections, applied in order. To change single entries of a log section use entries instead",
    "sections.id": "ID of an existing section, from cv_get",
    "sections.index": "Final position in the list of all sections, from 0. Omit to append",
    "sections.set": "Fields to change; at least one. Others stay as they are",
    "sections.section": "The new section",
    "section.id": "Omit to generate one",
    title: "Section heading",
    titleMode: "template: the heading follows the CV language. custom: it stays as written",
    placement: "Column, when design.columns is sidebar",
    visible: "Whether it is printed. Hiding a section saves space and loses nothing",
    type: "Omit, or give the same value as data.type. experience, projects and education must stay log",
    data: "The section's whole content; replaces what is there. log: dated entries; tags: grouped keywords; text: a paragraph; links: labelled URLs; simple-list: plain items",
    "data.entries": "Entries, in print order",
    "data.groups": "Keyword groups",
    "groups.category": "Group name",
    "groups.items": "Keywords",
    "data.content": "The text",
    "data.items": "Items, in print order",
    "items.label": "Link text",
    "items.url": "http or https URL, or an email address",
    "entries.id": "ID of an existing entry, from cv_get",
    "entries.sectionId": "ID of the log section that holds the entry",
    ".entries": "Operations on single entries of log sections (experience, projects, education…), applied in order, after sections",
    "entries.index": "Final position in the section's list, from 0. Omit to append",
    "entries.set": "Fields to change; at least one. Others stay as they are",
    "entries.entry": "The new entry; give only the fields it uses",
    "entry.id": "Omit to generate one",
    "data.entries.id": "Keep an existing entry's ID; omit for a new one",
    ...Object.fromEntries(["set", "entry", "data.entries"].flatMap((parent) => Object.entries({
      title: "Job title, project or degree",
      subtitle: "Employer, client or school",
      dateStart: "YYYY-MM, printed in the CV language; other text prints as is",
      dateEnd: "YYYY-MM, or empty",
      description: "Plain text. A blank line starts a paragraph; lines starting with \"- \" are bullets",
      tags: "Technologies or skills",
      url: "http or https URL; empty for none",
    }).map(([name, text]) => [`${parent === "set" ? "entries.set" : parent}.${name}`, text]))),
  },
  delete: {
    ".id": ID, ".baseRevision": REVISION,
    ".deletePublished": "Must be true to delete a published CV, which also removes it from the public site. Set it only when the user has agreed to that",
  },
  pages: { ".id": ID, ".targetPages": TARGET_ONCE, ".tolerance": TOLERANCE },
  fit: {
    ".id": ID, ".targetPages": `${TARGET_ONCE}. One of the two is required`, ".tolerance": TOLERANCE,
    ".apply": "false (default): only report the size that fits. true: save it; requires baseRevision",
    ".baseRevision": `${REVISION}. Required with apply`,
  },
  download: {
    ".id": ID, ".targetPages": TARGET_ONCE, ".tolerance": TOLERANCE,
    ".allowOutOfRange": "Return a link even if the page count is out of range. Set it only when the user accepts that",
  },
}

/** The JSON Schema shown to the model. Refinements do not survive conversion; the texts state them. */
export function toolInputSchema(name: keyof typeof inputs): JsonSchema & { type: "object" } {
  const schema = zodToJsonSchema(inputs[name] as z.ZodTypeAny, { $refStrategy: "none", strictUnions: true, pipeStrategy: "input" }) as JsonSchema
  delete schema.$schema
  return describeSchema(schema, texts[name]) as JsonSchema & { type: "object" }
}
