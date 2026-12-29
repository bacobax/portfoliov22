/** Header-safe download name: an ASCII fallback plus the real name in RFC 5987 form. */
export function pdfContentDisposition(name: string): string {
  // Lone surrogates would make encodeURIComponent throw.
  const clean = name.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().replace(/^\.+/, "")
  const base = Array.from(clean).slice(0, 100).join("").trim() || "CV"
  const ascii = base.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/[%;]/g, "").trim() || "CV"
  const encoded = encodeURIComponent(`${base}.pdf`).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}.pdf"; filename*=UTF-8''${encoded}`
}
