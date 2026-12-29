import { cvJson, cvRoute, readCvBody } from "@/lib/cv-api"
import { cvCreateSchema } from "@/lib/cv-page-budget"
import { createCv, listCvs } from "@/lib/cv-service"

export const dynamic = "force-dynamic"

export const GET = cvRoute(async () => cvJson({ success: true, ...await listCvs() }))

export const POST = cvRoute(async (request) =>
  cvJson({ success: true, ...await createCv(await readCvBody(request, cvCreateSchema, { message: "Invalid CV" })) }, 201))
