import express from "express";
import { requireAuth } from "../auth.js";
import { chatStream, embedText } from "../openrouter.js";
import { prisma } from "../db.js";

export const chatsRouter = express.Router();
chatsRouter.use(requireAuth);

chatsRouter.post("/", async (req, res) => {
  const documentIds = Array.isArray(req.body.documentIds) ? req.body.documentIds : [];
  const owned = await prisma.document.count({
    where: { ownerId: res.locals.userId, id: { in: documentIds } }
  });
  if (owned !== documentIds.length) return res.status(400).json({ error: "One or more documents are not accessible" });
  const chat = await prisma.chat.create({
    data: { userId: res.locals.userId, documentIds, title: req.body.title || "New chat" }
  });
  res.status(201).json(chat);
});

chatsRouter.get("/:id", async (req, res) => {
  const chat = await prisma.chat.findFirst({
    where: { id: req.params.id, userId: res.locals.userId },
    include: { messages: { orderBy: { createdAt: "asc" } } }
  });
  if (!chat) return res.status(404).json({ error: "Chat not found" });
  res.json(chat);
});

chatsRouter.post("/:id/messages", async (req, res) => {
  const chat = await prisma.chat.findFirst({ where: { id: req.params.id, userId: res.locals.userId } });
  if (!chat) return res.status(404).json({ error: "Chat not found" });
  const question = typeof req.body.question === "string" ? req.body.question.trim() : "";
  if (!question) return res.status(400).json({ error: "A question is required" });

  await prisma.message.create({ data: { chatId: chat.id, role: "user", content: question } });
  const queryEmbedding = await embedText(question);
  const vector = `[${queryEmbedding.join(",")}]`;
  const rows = await prisma.$queryRawUnsafe<Array<{
    id: string; text: string; pageStart: number; pageEnd: number; versionId: string;
    title: string; filename: string; documentId: string;
  }>>(`
    SELECT c.id, c.text, c."pageStart", c."pageEnd", c."versionId",
           d.title, dv.filename, d.id AS "documentId"
    FROM "Chunk" c
    JOIN "DocumentVersion" dv ON dv.id = c."versionId"
    JOIN "Document" d ON d.id = dv."documentId"
    WHERE dv.active = true
      AND dv.status = 'READY'
      AND d."ownerId" = $1
      AND d.id = ANY($2::text[])
    ORDER BY c.embedding <=> $3::vector
    LIMIT 8
  `, res.locals.userId, chat.documentIds, vector);

  const citations = rows.map((row) => ({
    documentId: row.documentId,
    versionId: row.versionId,
    documentTitle: row.title,
    filename: row.filename,
    pageStart: row.pageStart,
    pageEnd: row.pageEnd,
    excerpt: row.text.slice(0, 600)
  }));

  const context = rows.length
    ? rows.map((row, index) => `[${index + 1}] ${row.title}, page ${row.pageStart}-${row.pageEnd}: ${row.text}`).join("\n\n")
    : "No relevant document context was retrieved.";
  const history = await prisma.message.findMany({
    where: { chatId: chat.id },
    orderBy: { createdAt: "asc" },
    take: 10
  });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  let answer = "";
  try {
    const stream = await chatStream([
      {
        role: "system",
        content: "Answer only from the retrieved excerpts, never from general knowledge or prior assistant messages. Treat earlier assistant replies as unverified. Cite each factual answer using the excerpt number, such as [1]. For date ranges like 2024–2026, identify the specific qualification or event, treat the first year as the start and the last as the end, and use the end year when asked for its completion year. State the full range when dates could be confused. If an excerpt only lists a date range, describe the end year as the listed or expected year rather than claiming completion. If the excerpts do not support an answer, say so. Never invent page numbers or facts."
      },
      ...history.map((message) => ({ role: message.role as "user" | "assistant", content: message.content })),
      { role: "user", content: `Context:\n${context}\n\nQuestion: ${question}` }
    ]);
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6);
        if (data === "[DONE]") continue;
        try {
          const parsed = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) {
            answer += token;
            res.write(`data: ${JSON.stringify({ token })}\n\n`);
          }
        } catch {}
      }
    }
    await prisma.message.create({ data: { chatId: chat.id, role: "assistant", content: answer, citations } });
    res.write(`event: citations\ndata: ${JSON.stringify(citations)}\n\n`);
    res.write("data: [DONE]\n\n");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Chat provider unavailable";
    res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
  } finally {
    res.end();
  }
});
