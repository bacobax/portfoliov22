import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js"

import { cvTools, INSTRUCTIONS } from "@/lib/cv-mcp/tools"

const PROGRESS_MS = 10_000

export function createCvMcpServer(): Server {
  // The low-level class, because McpServer generates its own input schemas (see schema.ts).
  const server = new Server({ name: "portfolio-cv", version: "1.0.0" }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS })

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: cvTools.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })),
  }))

  server.setRequestHandler(CallToolRequestSchema, async ({ params }, { sendNotification }) => {
    const tool = cvTools.find((item) => item.name === params.name)
    if (!tool) throw new McpError(ErrorCode.InvalidParams, `Unknown tool ${params.name}`)
    // Renders can outlast a client's request timeout; progress lets it keep waiting.
    const progressToken = params._meta?.progressToken
    let progress = 0
    const timer = progressToken === undefined ? undefined : setInterval(() => {
      sendNotification({ method: "notifications/progress", params: { progressToken, progress: ++progress, message: `${tool.title}: still working` } }).catch(() => undefined)
    }, PROGRESS_MS)
    try {
      const { result, isError } = await tool.call(params.arguments)
      return { content: [{ type: "text", text: JSON.stringify(result) }], isError }
    } finally { clearInterval(timer) }
  })
  return server
}
