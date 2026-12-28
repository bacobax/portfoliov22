/* ── Section display content (after formatting) ── */
export type CvDisplayContent =
  | { type: "log"; entries: CvDisplayLogEntry[] }
  | { type: "tags"; groups: { category: string; items: string[] }[] }
  | { type: "text"; text: string }
  | { type: "links"; items: { label: string; url: string }[] }
  | { type: "simple-list"; items: string[] }

export interface CvDisplayLogEntry {
  title: string
  subtitle: string
  dates: string
  /** Raw source dates, so the private editor can edit start and end separately. */
  dateStart?: string
  dateEnd?: string
  description: CvDescriptionBlock[]
  tags: string[]
  url?: string
  /** Set only by the private CV builder to keep an entry without rendering it. */
  hidden?: boolean
}

export type CvDescriptionBlock =
  | { type: "paragraph"; text: string; /** Bold lead-in printed inline before the text. */ title?: string }
  | { type: "bullets"; items: string[] }

export interface CvDisplaySection {
  id: string
  title: string
  type: "log" | "tags" | "text" | "links" | "simple-list"
  placement: "sidebar" | "main"
  visible: boolean
  content: CvDisplayContent
}

/* ── Top-level CvData passed to layouts ── */
export type CvData = {
  name: string
  title: string
  location: string
  piva: string
  email: string
  phone: string
  profileExtras?: CvProfileExtras
  /** LinkedIn / GitHub (or portfolio) printed under the email. */
  contactLinks?: CvContactLink[]
  targetCountry?: CvCountry
  documentLanguage?: CvLocale
  regionalOptions?: CvRegionalOptions
  targetRoleOverride?: string
  summaryOverride?: string
  design?: CvDesign
  sections: CvDisplaySection[]
}

export type { CvLayoutId }

export interface CvLayoutMeta {
  id: CvLayoutId
  label: string
}

export const CV_LAYOUTS: CvLayoutMeta[] = [
  { id: "british_irish", label: "British & Irish" },
  { id: "germanic_tabular", label: "Germanic Tabular" },
  { id: "nordic_concise", label: "Nordic Concise" },
  { id: "french_speaking_concise", label: "French-Speaking Concise" },
  { id: "dutch_tailored", label: "Dutch Tailored" },
  { id: "southern_european", label: "Southern European" },
  { id: "europass_friendly_structured", label: "Europass-Friendly" },
  { id: "post_soviet_local_resume", label: "Post-Soviet Local" },
  { id: "us_resume", label: "US Résumé" },
  { id: "canadian_resume", label: "Canadian Résumé" },
]
import type { CvProfileExtras } from "@/lib/cv-content"
import type { CvContactLink } from "@/lib/cv-contact-links"
import type { CvDesign } from "@/lib/cv-document"
import type {
  CvCountry,
  CvLayoutId,
  CvLocale,
  CvRegionalOptions,
} from "@/lib/cv-templates"
