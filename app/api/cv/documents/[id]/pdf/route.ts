import { cvRoute, pdfResponse, type CvRouteContext } from "@/lib/cv-api"
import { parseCvQuery, pdfQuerySchema } from "@/lib/cv-page-budget"
import { renderCvPdf } from "@/lib/cv-service"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

export const GET = cvRoute<CvRouteContext>(async (request, context) =>
  pdfResponse(await renderCvPdf((await context.params).id, parseCvQuery(request, pdfQuerySchema))))
