import pdfParse from "pdf-parse";

export interface ExtractedChunk {
  text: string;
  pageStart: number;
  pageEnd: number;
}

export async function extractPdfChunks(buffer: Buffer): Promise<ExtractedChunk[]> {
  const pdf = await pdfParse(buffer);
  const text = pdf.text.replace(/\r/g, "").trim();
  if (!text) throw new Error("The PDF contains no extractable text");

  const words = text.split(/\s+/);
  const chunks: ExtractedChunk[] = [];
  const approxWords = 350;
  for (let i = 0; i < words.length; i += approxWords) {
    const chunkText = words.slice(i, i + approxWords).join(" ");
    const pageEstimate = pdf.numpages > 0 ? Math.max(1, Math.floor((i / words.length) * pdf.numpages) + 1) : 1;
    chunks.push({ text: chunkText, pageStart: pageEstimate, pageEnd: pageEstimate });
  }
  return chunks;
}
