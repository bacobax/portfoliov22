import { cvErrorResponse, pdfResponse } from "@/lib/cv-api"
import { CvApiError } from "@/lib/cv-api-error"
import { verifyCvDownloadToken } from "@/lib/cv-download-token"
import { renderLinkedCvPdf } from "@/lib/cv-service"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

/** Opened in a browser, so the signed link itself is the permission. Links come from cv_download_pdf. */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const claims = verifyCvDownloadToken((await context.params).token)
    if (!claims) throw new CvApiError("LINK_INVALID", "This download link is invalid or has expired")
    return pdfResponse(await renderLinkedCvPdf(claims))
  } catch (error) { return cvErrorResponse(error) }
}
