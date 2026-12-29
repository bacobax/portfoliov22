import type { NextConfig } from "next";

/** Chromium is read from disk at run time, which import tracing cannot see. */
const pdfRendererFiles = ["./node_modules/@sparticuz/chromium/bin/**/*"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright-core", "@sparticuz/chromium"],
  // Keys are globs: `*` stands for the literal `[id]`, which would read as a character class.
  outputFileTracingIncludes: {
    "/api/mcp": pdfRendererFiles,
    "/api/cv/download/*": pdfRendererFiles,
    "/api/cv/documents/*/pages": pdfRendererFiles,
    "/api/cv/documents/*/fit": pdfRendererFiles,
    "/api/cv/documents/*/pdf": pdfRendererFiles,
  },
};

export default nextConfig;
