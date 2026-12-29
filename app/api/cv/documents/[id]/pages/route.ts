import { cvJson, cvRoute, type CvRouteContext } from "@/lib/cv-api"
import { budgetQuerySchema, parseCvQuery } from "@/lib/cv-page-budget"
import { measureCvPages } from "@/lib/cv-service"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

export const GET = cvRoute<CvRouteContext>(async (request, context) =>
  cvJson({ success: true, ...await measureCvPages((await context.params).id, parseCvQuery(request, budgetQuerySchema)) }))
