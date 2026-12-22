"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import type { StaticImageData } from "next/image"
import { ArrowLeft, PencilLine, Wand2 } from "lucide-react"
import { CvPrintButton } from "./cv-print-button"

import type { CvData, CvLayoutId } from "./cv-types"
import { CvDocsToolbar } from "./cv-docs-toolbar"
import { CvDocumentTitle } from "./cv-document-title"
import { CvPagedProof, CvPrintCopy, type CvPaginationState } from "./cv-paged-proof"
import { CvScaleToFit } from "./cv-scale-to-fit"
import { cvDesignSchema, type CvDesign } from "@/lib/cv-document"

export interface PresetView {
  id: string
  name: string
  layout: CvLayoutId
  data: CvData
}

/** Shown when every preset is hidden; editors still need a way into the editor. */
export function CvEmptyState({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <div className="proof-empty">
      <p>{isAuthenticated ? "Every CV is hidden. Make one visible in the editor to publish it." : "No CV has been published yet."}</p>
      <div className="proof-empty__actions">
        {isAuthenticated && (
          <>
            <Link href="/cv/edit" className="proof-btn proof-btn--primary"><PencilLine size={16} /> Open editor</Link>
            <Link href="/cv/tailor" className="proof-btn proof-btn--quiet"><Wand2 size={16} /> Tailor</Link>
          </>
        )}
        <Link href="/" className="proof-btn"><ArrowLeft size={16} /> Back to the portfolio</Link>
      </div>
    </div>
  )
}

export function CvLayoutSwitcher({
  presets,
  profilePicture,
}: {
  presets: PresetView[]
  profilePicture: StaticImageData
}) {
  const [activeId, setActiveId] = useState<string>(presets[0]?.id ?? "")
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isSessionLoading, setIsSessionLoading] = useState(true)
  /** A visitor's text size and page budget, per CV. Only for this visit: never saved. */
  const [designs, setDesigns] = useState<Record<string, CvDesign>>({})
  const [pagination, setPagination] = useState<CvPaginationState>({ pageCount: 0, caretPage: null, overflowPx: 0, linePx: 0, oversized: 0, fontPt: 0 })

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/auth/session")
        const d = (await res.json()) as { authenticated?: boolean }
        if (d.authenticated) setIsAuthenticated(true)
      } catch {
      } finally {
        setIsSessionLoading(false)
      }
    })()
  }, [])

  const active = presets.find((p) => p.id === activeId) ?? presets[0]


  if (!active) return <CvEmptyState isAuthenticated={!isSessionLoading && isAuthenticated} />

  const design = designs[active.id] ?? cvDesignSchema.parse(active.data.design ?? {})
  const data = { ...active.data, design }

  return (
    <>
      <header className="toolbar proof-masthead">
        <div className="proof-masthead__identity">
          <Link href="/" className="proof-masthead__back"><ArrowLeft size={15} /> Portfolio</Link>
          <h1 className="proof-masthead__name">{active.data.name || "Curriculum vitae"}</h1>
          <p className="proof-masthead__meta">Curriculum vitae · {design.page}</p>
        </div>

        {presets.length > 1 && (
          <div className="proof-versions" role="group" aria-label="Choose CV version">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active.id === preset.id}
                onClick={() => setActiveId(preset.id)}
                className="proof-versions__tab"
              >
                {preset.name}
              </button>
            ))}
          </div>
        )}

        <div className="proof-masthead__actions">
          {isSessionLoading ? (
            <span className="proof-masthead__auth-skeleton app-skeleton-block" role="status" aria-label="Checking editor session" />
          ) : isAuthenticated && (
            <>
              <Link href="/cv/tailor" className="proof-btn proof-btn--quiet"><Wand2 size={16} /> Tailor</Link>
              <Link href="/cv/edit" className="proof-btn proof-btn--quiet"><PencilLine size={16} /> Edit</Link>
            </>
          )}
          <CvPrintButton className="proof-btn proof-btn--primary" variant="design" />
        </div>
      </header>

      {/* Keyed by CV so a running or failed "Shrink to fit" never carries over to another one. */}
      <CvDocsToolbar
        key={active.id}
        design={design}
        pagination={pagination}
        onDesign={(next) => setDesigns((current) => ({ ...current, [active.id]: next }))}
      />

      {/* The editor's proof and print copy, so both pages count and print the same way. */}
      <CvDocumentTitle name={data.name} />
      <CvScaleToFit page={design.page} proof exact>
        <CvPagedProof key={active.id} layout={active.layout} data={data} profilePicture={profilePicture} onPagination={setPagination} />
      </CvScaleToFit>
      <CvPrintCopy layout={active.layout} data={data} profilePicture={profilePicture} />
    </>
  )
}
