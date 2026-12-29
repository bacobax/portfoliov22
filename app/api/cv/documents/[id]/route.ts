import { cvJson, cvRoute, readCvBody, type CvRouteContext } from "@/lib/cv-api"
import { cvAgentDocumentSchema } from "@/lib/cv-agent-document"
import { deleteQuerySchema, parseCvQuery } from "@/lib/cv-page-budget"
import { cvPatchSchema } from "@/lib/cv-patch"
import { deleteCv, getCv, patchCv, replaceCv } from "@/lib/cv-service"

export const dynamic = "force-dynamic"

export const GET = cvRoute<CvRouteContext>(async (_request, context) =>
  cvJson({ success: true, ...await getCv((await context.params).id) }))

export const PUT = cvRoute<CvRouteContext>(async (request, context) => {
  const document = await readCvBody(request, cvAgentDocumentSchema, { message: "Invalid CV document" })
  return cvJson({ success: true, ...await replaceCv((await context.params).id, document) })
})

export const PATCH = cvRoute<CvRouteContext>(async (request, context) => {
  const patch = await readCvBody(request, cvPatchSchema, { message: "Invalid CV patch" })
  return cvJson({ success: true, ...await patchCv((await context.params).id, patch) })
})

export const DELETE = cvRoute<CvRouteContext>(async (request, context) =>
  cvJson({ success: true, ...await deleteCv((await context.params).id, parseCvQuery(request, deleteQuerySchema)) }))
