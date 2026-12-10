import 'dotenv/config';
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from '@prisma/adapter-pg';

// Singleton para reutilizar la conexión en toda la app
const globalForPrisma = global as unknown as { prisma: PrismaClient };

export function getDatabaseTargetInfo(connectionString = process.env.DATABASE_URL || '') {
  const trimmed = connectionString.trim();
  const isLocalHost = /(localhost|127\.0\.0\.1)/i.test(trimmed);
  const useSsl =
    process.env.DATABASE_SSL !== 'false' &&
    (process.env.DATABASE_SSL === 'true' ||
      /(\.render\.com|dpg-|sslmode=require)/i.test(trimmed) ||
      (!isLocalHost && process.env.NODE_ENV === 'production'));

  let host = '(no configurado)';
  let port = '5432';
  let database = '(desconocida)';

  if (trimmed) {
    try {
      const normalized = trimmed.replace(/^postgres(ql)?:\/\//i, 'postgresql://');
      const parsed = new URL(normalized);
      host = parsed.hostname || host;
      port = parsed.port || '5432';
      database = parsed.pathname.replace(/^\//, '') || database;
    } catch {
      host = '(URL inválida)';
    }
  }

  return {
    configured: Boolean(trimmed),
    isLocalHost: !trimmed || isLocalHost,
    host,
    port,
    database,
    useSsl,
  };
}

export function createPgPoolConfig(connectionString = process.env.DATABASE_URL || '') {
  const { useSsl } = getDatabaseTargetInfo(connectionString);

  return {
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

const adapter = new PrismaPg(createPgPoolConfig());

export const prisma = globalForPrisma.prisma || new PrismaClient({ adapter });

