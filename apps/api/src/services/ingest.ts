import fs from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "../../node_modules/.prisma/client/index.js";
import { config } from "../config.js";
import { embedText } from "../openrouter.js";
import { extractPdfChunks } from "./pdf.js";

const prisma = new PrismaClient();

export async function ingestVersion(versionId: string) {
  await prisma.documentVersion.update({ where: { id: versionId }, data: { status: "PROCESSING", error: null } });
  try {
    const version = await prisma.documentVersion.findUnique({
      where: { id: versionId },
      include: { document: true }
    });
    if (!version) throw new Error("Document version not found");

    const buffer = await fs.readFile(path.resolve(config.STORAGE_DIR, version.storagePath));
    const chunks = await extractPdfChunks(buffer);
    await prisma.chunk.deleteMany({ where: { versionId } });

    for (const chunk of chunks) {
      const embedding = await embedText(chunk.text);
      const vector = `[${embedding.join(",")}]`;
      const created = await prisma.chunk.create({
        data: {
          versionId,
          text: chunk.text,
          pageStart: chunk.pageStart,
          pageEnd: chunk.pageEnd
        }
      });
      await prisma.$executeRawUnsafe(
        `UPDATE "Chunk" SET embedding = $1::vector WHERE id = $2`,
        vector,
        created.id
      );
    }

    await prisma.$transaction([
      prisma.documentVersion.updateMany({
        where: { documentId: version.documentId, id: { not: versionId } },
        data: { active: false }
      }),
      prisma.documentVersion.update({
        where: { id: versionId },
        data: { active: true, status: "READY" }
      })
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingestion failed";
    await prisma.documentVersion.update({ where: { id: versionId }, data: { status: "FAILED", error: message } });
  }
}
