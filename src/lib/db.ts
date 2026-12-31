import { PrismaClient } from "@prisma/client"

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClient | undefined
}

const url = process.env.DATABASE_URL;
if (!url) {
    console.error("❌ DATABASE_URL is missing in process.env");
} else {
    // Log host only to avoid leaking credentials
    const host = url.split('@')[1] || 'unknown-host';
    console.log(`✅ Prisma Client Initializing. Connecting to: ${host}`);
}

export const prisma = globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma
}
