"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { StaticImageData } from "next/image"

import type { PresetView } from "./cv-layout-switcher"
import { CvDocumentTitle } from "./cv-document-title"
import { CvPagedProof, CvPrintCopy, type CvPaginationState } from "./cv-paged-proof"

/** The proof re-measures on fonts, images and width; this long without a new result means it is done. */
const SETTLED_MS = 200

/**
 * The page the PDF renderer prints: the same proof and print copy as /cv, without its
 * toolbar. `data-cv-render-state` turns "ready" only once fonts and images are in and the
 * proof has stopped re-measuring; its own page count starts at 1 before any measurement.
 */
export function CvRenderDocument({ view, profilePicture }: { view: PresetView; profilePicture: StaticImageData }) {
  const [assetsReady, setAssetsReady] = useState(false)
  const [settled, setSettled] = useState<CvPaginationState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const fontPt = view.data.design?.baseFontPt

  const onPagination = useCallback((state: CvPaginationState) => {
    clearTimeout(timer.current)
    setSettled(null)
    if (state.pageCount > 0 && state.fontPt === fontPt) timer.current = setTimeout(() => setSettled(state), SETTLED_MS)
  }, [fontPt])

  useEffect(() => {
    let active = true
    void (async () => {
      await document.fonts.ready
      // A portrait that fails to load must not block the download; /cv prints without it too.
      await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => undefined)))
      if (active) setAssetsReady(true)
    })()
    return () => { active = false; clearTimeout(timer.current) }
  }, [])

  const overflowLines = settled?.linePx ? Math.ceil(settled.overflowPx / settled.linePx) : 0
  return (
    <div
      style={{ display: "contents" }}
      data-cv-render-state={assetsReady && settled ? "ready" : "pending"}
      data-cv-proof-pages={settled?.pageCount}
      data-cv-overflow-lines={overflowLines}
    >
      <CvDocumentTitle name={view.data.name} />
      <CvPagedProof layout={view.layout} data={view.data} profilePicture={profilePicture} onPagination={onPagination} />
      <CvPrintCopy layout={view.layout} data={view.data} profilePicture={profilePicture} />
    </div>
  )
}
