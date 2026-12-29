import type { Metadata } from "next"
import { cookies } from "next/headers"
import { notFound } from "next/navigation"

import { CvRenderDocument } from "@/components/cv/cv-render-document"
import { materializeCvPresets } from "@/lib/content-hub"
import { requireContentHub } from "@/lib/content-hub-db"
import { createCvData } from "@/lib/cv-data-transform"
import { CV_RENDER_COOKIE, cvSnapshotId, renderedDesign, verifyCvRenderToken } from "@/lib/cv-render-token"
import profilePicture from "@/app/prof_pic.jpeg"

export const dynamic = "force-dynamic"

export const metadata: Metadata = { title: "CV", robots: { index: false, follow: false, nocache: true } }

/** Serverless Chromium lacks the CV fonts. Set CV_RENDER_FONTS=bundled to see its output elsewhere. */
const usesBundledFonts = () => Boolean(process.env.VERCEL) || process.env.CV_RENDER_FONTS === "bundled"

/** Next passes page params still percent-encoded. */
const decode = (value: string) => { try { return decodeURIComponent(value) } catch { return value } }

/** One CV draft for the PDF renderer (lib/cv-pdf.ts). Opens only with its short-lived token. */
export default async function CvRenderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const claims = verifyCvRenderToken((await cookies()).get(CV_RENDER_COOKIE)?.value)
  if (!claims || claims.id !== decode(id)) notFound()

  const hub = await requireContentHub()
  const cv = materializeCvPresets(hub).find((item) => item.id === claims.id)
  const contactLinks = hub.portfolio.contactData.links
  // The renderer reports the revision it read, so this page must not show anything newer.
  if (!cv || cvSnapshotId(cv, contactLinks) !== claims.snapshot) return <div data-cv-render-error="stale" />

  const preset = { ...cv, design: renderedDesign(cv.design, claims) }
  return (
    <div className="cv-page cv-proof">
      {usesBundledFonts() && <link rel="stylesheet" href="/fonts/cv/cv-fonts.css" precedence="default" />}
      <style>{`:root { color-scheme: light; } @media print { body { background: #ffffff; } .cv-page { padding: 0; display: block; min-height: 0; } }`}</style>
      <CvRenderDocument
        view={{ id: preset.id, name: preset.name, layout: preset.layout, data: createCvData(preset.content, preset, contactLinks) }}
        profilePicture={profilePicture}
      />
    </div>
  )
}
