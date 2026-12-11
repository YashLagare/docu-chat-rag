import express from "express";
import multer from "multer";
import fs from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "../../node_modules/.prisma/client/index.js";
import { requireAuth } from "../auth.js";
import { config } from "../config.js";
import { ingestVersion } from "../services/ingest.js";

const prisma = new PrismaClient();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf")) cb(null, true);
    else cb(new Error("Only PDF files are supported"));
  }
});

export const documentsRouter = express.Router();
documentsRouter.use(requireAuth);

documentsRouter.get("/", async (_req, res) => {
  const documents = await prisma.document.findMany({
    where: { ownerId: res.locals.userId },
    include: { versions: { orderBy: { createdAt: "desc" }, take: 5 } },
    orderBy: { createdAt: "desc" }
  });
  res.json(documents);
});

documentsRouter.post("/", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "A PDF file is required" });

  const title = req.body.title?.trim() || req.file.originalname.replace(/\.pdf$/i, "");
  let document = await prisma.document.findFirst({
    where: { ownerId: res.locals.userId, title }
  });
  if (!document) {
    document = await prisma.document.create({ data: { ownerId: res.locals.userId, title } });
  }

  await fs.mkdir(path.resolve(config.STORAGE_DIR), { recursive: true });
  const filename = `${Date.now()}-${req.file.originalname.replace(/[^a-zA-Z0-9_.-]/g, "_")}`;
  const relativePath = path.join(document.id, filename).replace(/\\/g, "/");
  await fs.mkdir(path.resolve(config.STORAGE_DIR, document.id), { recursive: true });
  await fs.writeFile(path.resolve(config.STORAGE_DIR, relativePath), req.file.buffer);

  const version = await prisma.documentVersion.create({
    data: {
      documentId: document.id,
      filename: req.file.originalname,
      storagePath: relativePath,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      status: "UPLOADING",
      active: false
    }
  });

  void ingestVersion(version.id);
  res.status(202).json({ documentId: document.id, versionId: version.id, status: "UPLOADING" });
});

documentsRouter.get("/:id", async (req, res) => {
  const document = await prisma.document.findFirst({
    where: { id: req.params.id, ownerId: res.locals.userId },
    include: { versions: { orderBy: { createdAt: "desc" } } }
  });
  if (!document) return res.status(404).json({ error: "Document not found" });
  res.json(document);
});

documentsRouter.delete("/:id", async (req, res) => {
  const document = await prisma.document.findFirst({
    where: { id: req.params.id, ownerId: res.locals.userId },
    include: { versions: true }
  });
  if (!document) return res.status(404).json({ error: "Document not found" });

  await prisma.$transaction(async (tx) => {
    await tx.chat.deleteMany({ where: { userId: res.locals.userId, documentIds: { has: document.id } } });
    await tx.document.delete({ where: { id: document.id } });
  });
  for (const version of document.versions) {
    const absolute = path.resolve(config.STORAGE_DIR, version.storagePath);
    await fs.unlink(absolute).catch(() => undefined);
  }
  await fs.rm(path.resolve(config.STORAGE_DIR, document.id), { recursive: true, force: true });
  res.status(204).send();
});
