import express from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { createSession, requireAuth } from "../auth.js";
import { config } from "../config.js";
import { prisma } from "../db.js";

export const authRouter = express.Router();

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: config.COOKIE_SECURE
};

authRouter.post("/signup", async (req, res) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Valid email and 8-character password are required" });
  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return res.status(409).json({ error: "An account with this email already exists" });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await prisma.user.create({ data: { email, passwordHash } });
  res.cookie("session", createSession(user.id), sessionCookieOptions);
  res.status(201).json({ id: user.id, email: user.email });
});

authRouter.post("/login", async (req, res) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid credentials" });
  const email = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  res.cookie("session", createSession(user.id), sessionCookieOptions);
  res.json({ id: user.id, email: user.email });
});

authRouter.post("/logout", requireAuth, (_req, res) => {
  res.clearCookie("session");
  res.status(204).send();
});

authRouter.get("/me", requireAuth, async (_req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: res.locals.userId },
    select: { id: true, email: true }
  });
  res.json(user);
});
