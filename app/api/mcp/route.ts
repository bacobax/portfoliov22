import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"

import { isValidCvApiToken } from "@/lib/cv-api-auth"
import { createCvMcpServer } from "@/lib/cv-mcp/server"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
/** cv_fit_pages renders once per text size. */
export const maxDuration = 300

const rpcError = (status: number, message: string, headers: Record<string, string>) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers: { "Cache-Control": "no-store", ...headers } })

/** MCP over Streamable HTTP. Stateless: any instance can answer any request. Setup: docs/cv-api.md. */
export async function POST(request: Request): Promise<Response> {
  // The API token only. A session cookie would let another site's page act for a signed-in owner.
  if (!isValidCvApiToken(request.headers.get("authorization"))) return rpcError(401, "Unauthorized", { "WWW-Authenticate": "Bearer" })
  try {
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    await createCvMcpServer().connect(transport)
    return await transport.handleRequest(request)
  } catch (error) {
    console.error(`[cv-mcp] ${error instanceof Error ? `${error.name}: ${error.message}` : "request failed"}`)
    return rpcError(500, "Internal server error", {})
  }
}

/** Without sessions there is no stream to open and nothing to end. */
const notAllowed = () => rpcError(405, "Method not allowed", { Allow: "POST" })
export { notAllowed as GET, notAllowed as DELETE }
