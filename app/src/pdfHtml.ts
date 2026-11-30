import type { Language } from "./story";

export function escapeHtml(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** A5 storybook page for sharing a story as a PDF (design spec: cream page, accent rule under the title). */
export function storyHtml(o: { title: string; paragraphs: string[]; language: Language; footer: string; accent?: string }): string {
  const accent = o.accent ?? "#5B4FD6";
  const body = o.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n");
  return `<!doctype html>
<html lang="${o.language}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(o.title)}</title>
<style>
  @page { size: A5; margin: 16mm 14mm; }
  html, body { background: #FFFBF3; }
  body { margin: 0; color: #2B2620; font-family: Georgia, "Iowan Old Style", "Palatino", serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1 { font-size: 28pt; line-height: 1.15; font-weight: 700; margin: 0 0 8pt; }
  hr { border: 0; height: 2pt; width: 40%; background: ${accent}; margin: 0 0 16pt; }
  p { font-size: 14pt; line-height: 1.6; margin: 0 0 10pt; }
  footer { margin-top: 18pt; font-size: 9pt; color: #8A8070; text-align: center; }
</style>
</head>
<body>
<h1>${escapeHtml(o.title)}</h1>
<hr>
${body}
<footer>${escapeHtml(o.footer)}</footer>
</body>
</html>`;
}
