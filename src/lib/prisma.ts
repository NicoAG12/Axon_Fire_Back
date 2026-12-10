import 'dotenv/config';
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from '@prisma/adapter-pg';

// Singleton para reutilizar la conexión en toda la app
const globalForPrisma = global as unknown as { prisma: PrismaClient };

export function createPgPoolConfig(connectionString = process.env.DATABASE_URL || '') {
  const isLocalHost = /(localhost|127\.0\.0\.1)/i.test(connectionString);
  const useSsl =
    process.env.DATABASE_SSL !== 'false' &&
    (process.env.DATABASE_SSL === 'true' ||
      /(\.render\.com|dpg-|sslmode=require)/i.test(connectionString) ||
      (!isLocalHost && process.env.NODE_ENV === 'production'));

  return {
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

const adapter = new PrismaPg(createPgPoolConfig());

export const prisma = globalForPrisma.prisma || new PrismaClient({ adapter });

