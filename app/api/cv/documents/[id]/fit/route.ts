import { cvJson, cvRoute, readCvBody, type CvRouteContext } from "@/lib/cv-api"
import { fitRequestSchema } from "@/lib/cv-page-budget"
import { fitCv } from "@/lib/cv-service"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 300

export const POST = cvRoute<CvRouteContext>(async (request, context) => {
  const body = await readCvBody(request, fitRequestSchema, { message: "Invalid fit request", allowEmpty: true })
  return cvJson({ success: true, ...await fitCv((await context.params).id, body) })
})
