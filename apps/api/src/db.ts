import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "./generated/prisma/client.js";
import { config } from "./config.js";

const adapter = new PrismaNeon({ connectionString: config.DATABASE_URL });

export const prisma = new PrismaClient({ adapter });
