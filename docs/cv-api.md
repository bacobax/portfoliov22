# CV API

REST routes for automating CVs, written for an LLM client. The same operations are available as MCP tools at `/api/mcp`; both use `lib/cv-service.ts`.

## Authentication

Send `Authorization: Bearer $CV_API_TOKEN`, or the editor's session cookie. Without `CV_API_TOKEN` in the server environment, bearer access is off. The token covers the routes below only. Publishing needs the session cookie: automation can prepare drafts, not make them public.

## Concurrency

All CVs live in one document with one `revision`. Every write takes the `baseRevision` you last read. If anything changed since, including an editor autosave on another CV, the write returns `409 REVISION_CONFLICT` with the latest `revision`. Read again, reconcile, retry. Writes return the new `revision`.

Edits change the draft only. A published CV keeps its public version until it is published again; deleting it removes both.

## Routes

| Method and path | Purpose |
| --- | --- |
| `GET /api/cv/documents` | List CVs and the current `revision` |
| `POST /api/cv/documents` | Create a draft: `{baseRevision, name, country, locale, layout?, targetPages?, copyFrom?}`. `copyFrom` is a CV ID; the copy keeps its wording, design and options |
| `GET /api/cv/documents/:id` | Read a full document |
| `PUT /api/cv/documents/:id` | Replace a full document |
| `PATCH /api/cv/documents/:id` | Edit parts of a document |
| `DELETE /api/cv/documents/:id?baseRevision=N` | Delete; a published CV also needs `&deletePublished=true` |
| `GET /api/cv/documents/:id/pages` | Measure the page count |
| `POST /api/cv/documents/:id/fit` | Find a text size that meets the page budget |
| `GET /api/cv/documents/:id/pdf` | Download the PDF |
| `GET /api/cv/download/:token` | Open a link made by the `cv_download_pdf` tool. No sign-in |

`PUT` stores the document as sent, with one exception: header fields and project links left out fall back to the portfolio's value. Send `""` to clear them.

### PATCH body

```json
{
  "baseRevision": 12,
  "metadata": { "name": "Backend CV", "targetRoleOverride": "Backend Engineer" },
  "design": { "targetPages": 1 },
  "content": { "title": "Backend Engineer" },
  "sections": [
    { "op": "update", "id": "profile", "set": { "data": { "type": "text", "content": "New summary" } } },
    { "op": "add", "section": { "id": "volunteering", "title": "Volunteering", "type": "simple-list", "placement": "main", "visible": true, "data": { "type": "simple-list", "items": ["Mentor"] } }, "index": 3 },
    { "op": "remove", "id": "awards" },
    { "op": "move", "id": "skills", "index": 0 }
  ],
  "entries": [
    { "op": "update", "sectionId": "experience", "id": "entry-1", "set": { "description": "Shorter text" } },
    { "op": "add", "sectionId": "experience", "entry": { "title": "Engineer" }, "index": 0 },
    { "op": "remove", "sectionId": "experience", "id": "entry-2" },
    { "op": "move", "sectionId": "experience", "id": "entry-3", "index": 0 }
  ]
}
```

The response is `{success, revision, id, created, editorUrl}`; `created` lists the IDs of new sections and entries. Read IDs from there: an entry with the same title and subtitle as a portfolio item is stored under that item's ID.

- Edits apply in the order shown: metadata, design, content, sections, entries. Operations in a list run one after another, and `index` is the final position in the whole list.
- A new entry needs only the fields it uses. IDs are generated when absent.
- Changing `layout` or `documentLanguage` also reorders sections and translates template headings, as in the editor. Setting a section `title` makes it custom, so it is no longer translated.
- The `experience`, `projects` and `education` sections must keep type `log`.
- `metadata.targetRoleOverride` and `metadata.summaryOverride`, when set, are printed instead of `content.title` and the `profile` text.
- Clearing a header field, `profileExtras` or an entry `url` stores it blank. It does not fall back to the portfolio's value.

Every key but `baseRevision` is optional, and at least one edit is required. `null` clears an optional field. Unknown keys and unknown IDs are errors, never ignored. The merged document passes the same validation as `PUT`.

## Page budget

The target is saved on the CV as `design.targetPages` (1 to 6). `/pages`, `/fit` and `/pdf` accept `targetPages` to override it for one request, and `tolerance` (0 to 5, default 0) for how many pages either side are acceptable. The count comes from the generated PDF.

```json
{ "count": 3, "target": 2, "tolerance": 0, "min": 2, "max": 2, "withinRange": false }
```

`/pages` returns `{success, id, revision, baseFontPt, pages}`, with this object as `pages`.

With no target, `target`, `min`, `max` and `withinRange` are `null` and nothing is enforced.

- `/pdf` returns `422 PAGE_BUDGET_EXCEEDED` with this object as `pages` when the count is out of range. Pass `allowOutOfRange=true` to download it anyway. Successful downloads carry `X-CV-Page-Count`, `X-CV-Revision` and, with a target, `X-CV-Within-Range`.
- `/fit` takes `{targetPages?, tolerance?, apply?, baseRevision?}`. It tries smaller text in 0.5 pt steps, down to 9 pt, and stops at the first size in range. It saves only with `apply: true`, which requires `baseRevision`. It never edits or removes content. If no size fits, it returns `fits: false` with the measurement and writing advice, so the caller can shorten the text. A target is required, in the body or on the CV; one passed in the body is not saved. A CV with fewer pages than `min` is reported as too short, not enlarged.

`/fit` returns:

```json
{
  "success": true, "id": "...", "revision": 12, "fits": false, "reason": "TOO_LONG",
  "currentFontPt": 10.5, "baseFontPt": 9, "applied": false,
  "pages": { "count": 3, "target": 2, "tolerance": 0, "min": 2, "max": 2, "withinRange": false },
  "attempts": [{ "baseFontPt": 10.5, "count": 3 }, { "baseFontPt": 9, "count": 3 }],
  "advice": ["Remove roughly 12 lines of text (measured at 9 pt)."]
}
```

`baseFontPt` is the size that fits, or the last one tried. `reason` is `null` when it fits, otherwise `TOO_LONG`, `TOO_SHORT` or `NO_SIZE_IN_RANGE` (one step jumps over the range). `applied` is `false` when the current size already fits.

A render takes 1 to 2 seconds, and `/fit` does one per size. If the CV changes during a render, it starts again on the new version, so the revision returned always matches the PDF.

## Errors

Always JSON: `{ "success": false, "code": "...", "error": "...", "details"?: ... }`.

| Status | Code |
| --- | --- |
| 400 | `INVALID_REQUEST` |
| 401 | `UNAUTHORIZED` |
| 404 | `CV_NOT_FOUND`, `LINK_INVALID` |
| 409 | `REVISION_CONFLICT`, `CV_PUBLISHED`, `LINK_OUTDATED` |
| 422 | `PAGE_BUDGET_EXCEEDED` |
| 503 | `CONTENT_HUB_UNAVAILABLE`, `PDF_RENDERER_UNAVAILABLE` |
| 500 | `INTERNAL_ERROR` |

`REVISION_CONFLICT` also carries `revision`; `PAGE_BUDGET_EXCEEDED` carries `revision` and `pages`. For invalid input, `details.issues` lists each `path` and `message`. The publish route keeps its older error shape.

## MCP server

`/api/mcp` is part of the portfolio's Next.js server, so it is deployed with the site. It speaks MCP over Streamable HTTP, keeps no sessions, and accepts only `Authorization: Bearer $CV_API_TOKEN`, never the editor's cookie.

| Tool | Purpose |
| --- | --- |
| `cv_list` | List CVs and the current revision |
| `cv_get` | Read a full CV |
| `cv_create` | Create a draft, new or copied, and measure its pages |
| `cv_update` | Edit parts of a CV (`PATCH`) and measure its pages |
| `cv_delete` | Delete; a published CV also needs `deletePublished: true` |
| `cv_check_pages` | Measure the page count against the target and tolerance |
| `cv_fit_pages` | Find, and with `apply: true` save, a text size that fits |
| `cv_download_pdf` | Check the page count and return a download link |

There is no tool for `PUT`: `cv_update` covers every edit, and resending a whole CV risks losing text. Publishing stays in the editor.

- After a create or update, the reply has the new `revision` and `pages`. If only the measuring fails, the reply still says `saved: true`, with `pages: null` and `measuringFailed`.
- `tolerance` works as in the routes and is not saved, so the model passes it on every call.
- Failures return the REST `code`, a `message` and usually `nextStep`. `outcome: "unknown"` means a write may have been saved: read before retrying. Nothing is retried automatically.
- A download link works for 10 minutes for anyone who has it, and only while the CV is unchanged. It makes the PDF again when opened.

Connect Claude Code:

```bash
claude mcp add --transport http cv https://YOUR-DOMAIN/api/mcp --scope user --header "Authorization: Bearer YOUR_TOKEN"
```

For local development use `http://localhost:3000/api/mcp`. Clients that only offer OAuth sign-in cannot connect yet. The token is stored in plain text in the client's configuration; do not commit it.

## Rendering

The server opens its own `/cv/render/:id` page in headless Chrome and prints it. That page needs a 60-second signed cookie bound to one CV's exact content; the API token and the session do not open it.

| Variable | Purpose |
| --- | --- |
| `CV_API_TOKEN` | Bearer token. Use a long random value, e.g. `openssl rand -hex 32` |
| `CV_RENDER_SECRET` | Optional signing secret for the render cookie; defaults to `CV_API_TOKEN`. With neither set, rendering returns 503 even for the editor's session |
| `CV_RENDER_ORIGIN` | Optional origin at which the server reaches itself. Never taken from request headers. Default: `https://` plus Vercel's production domain or, on previews, the deployment URL; elsewhere `http://localhost:$PORT` |
| `CV_CHROME_PATH` | Optional Chrome executable. Default: the installed Chrome or, on Vercel, `@sparticuz/chromium` |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Set by Vercel when Protection Bypass for Automation is on. Needed on protected deployments |

On Vercel:

- The CV fonts are missing there, so the render page loads stand-ins from `public/fonts/cv`. Arial matches exactly; see the README there for the others. Set `CV_RENDER_FONTS=bundled` to use them locally.
- Keep `playwright-core` and `@sparticuz/chromium` on the same Chromium major version (now 158).
