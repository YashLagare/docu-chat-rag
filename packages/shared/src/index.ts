export type IngestionStatus = "UPLOADING" | "PROCESSING" | "READY" | "FAILED";

export interface Citation {
  documentId: string;
  versionId: string;
  documentTitle: string;
  filename: string;
  pageStart: number;
  pageEnd: number;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
}
