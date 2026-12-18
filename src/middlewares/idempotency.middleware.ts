import { Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { AuthRequest, AuthUserPayload } from './auth.middleware';

/**
 * Garantiza idempotencia en mutaciones reintentadas desde la cola Outbox offline (SQLite).
 * Si llega el header X-Idempotency-Key y la operación ya fue procesada, devuelve la respuesta guardada sin duplicar registros.
 */
export const idempotente = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const rawHeader = req.headers['x-idempotency-key'];
  const headerKey = typeof rawHeader === 'string' ? rawHeader.trim() : '';
  const bodyKey = typeof req.body?.idempotency_key === 'string' ? req.body.idempotency_key.trim() : '';
  const key = headerKey || bodyKey;

  if (!key) {
    return next();
  }

  const user = req.user as AuthUserPayload | undefined;
  const usuarioId = user?.id_usuario;
  if (!usuarioId) {
    return next();
  }

  try {
    const existing = await prisma.idempotency_logs.findUnique({ where: { key } });
    if (existing) {
      res.setHeader('X-Idempotency-Replay', 'true');
      return res.status(existing.status_code).json(existing.response_body);
    }
  } catch (err) {
    console.warn('No se pudo consultar idempotency_logs:', (err as Error)?.message);
  }

  const originalJson = res.json.bind(res);
  let persisted = false;

  res.json = ((body: any) => {
    const statusCode = res.statusCode || 200;
    if (!persisted && statusCode >= 200 && statusCode < 300) {
      persisted = true;
      const safeBody = body === undefined ? { ok: true } : JSON.parse(JSON.stringify(body));
      prisma.idempotency_logs
        .create({
          data: {
            key,
            usuario_id: usuarioId,
            method: req.method,
            path: req.originalUrl,
            status_code: statusCode,
            response_body: safeBody,
          },
        })
        .catch((err) => {
          if (err?.code !== 'P2002') {
            console.warn('Error guardando idempotency_log:', err?.message);
          }
        });
    }
    return originalJson(body);
  }) as any;

  next();
};
