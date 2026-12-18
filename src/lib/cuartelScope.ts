import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { AuthRequest } from '../middlewares/auth.middleware';

export interface CuartelRequestContext {
  id_usuario: string;
  rol: string;
  userCuartelId: string;
  /** Cuartel efectivo para filtrar consultas (null únicamente si SUPERADMIN eligió 'ALL') */
  activeCuartelId: string | null;
  isSuperAdmin: boolean;
  isAllProvincial: boolean;
}

export const DEFAULT_CUARTEL_ID = 'cuartel_yb';

export function resolveCuartelContext(req: AuthRequest): CuartelRequestContext {
  const user = (req.user || {}) as Record<string, any>;
  const id_usuario = String(user.id_usuario || '');
  const rol = String(user.rol || 'USER');
  const userCuartelId = String(user.cuartel_id || DEFAULT_CUARTEL_ID);
  const isSuperAdmin = rol === 'SUPERADMIN';

  if (!isSuperAdmin) {
    return {
      id_usuario,
      rol,
      userCuartelId,
      activeCuartelId: userCuartelId,
      isSuperAdmin: false,
      isAllProvincial: false,
    };
  }

  const headerScope = req.headers['x-cuartel-id'];
  const queryScope = req.query?.cuartelId;
  const requested = typeof queryScope === 'string'
    ? queryScope.trim()
    : typeof headerScope === 'string'
      ? headerScope.trim()
      : '';

  if (requested === 'ALL') {
    return {
      id_usuario,
      rol,
      userCuartelId,
      activeCuartelId: null,
      isSuperAdmin: true,
      isAllProvincial: true,
    };
  }

  return {
    id_usuario,
    rol,
    userCuartelId,
    activeCuartelId: requested || userCuartelId,
    isSuperAdmin: true,
    isAllProvincial: false,
  };
}

/**
 * Filtro Prisma multi-cuartel para alertas visibles por una estación:
 * Incluye alertas propias del cuartel Y alertas donde el cuartel participa por apoyo mutuo activo.
 */
export function buildAlertaScopeWhere(ctx: CuartelRequestContext): Prisma.alertaWhereInput {
  if (ctx.isAllProvincial || !ctx.activeCuartelId) {
    return {};
  }
  const cId = ctx.activeCuartelId;
  return {
    OR: [
      { cuartel_id: cId },
      { cuartel_comandante_id: cId },
      {
        apoyos_cuarteles: {
          some: {
            OR: [
              { cuartel_destino_id: cId, estado: { in: ['PENDIENTE', 'ACEPTADO', 'FINALIZADO'] } },
              { cuartel_solicitante_id: cId, estado: { in: ['PENDIENTE', 'ACEPTADO', 'FINALIZADO'] } },
            ],
          },
        },
      },
    ],
  };
}

/**
 * Verifica que un usuario/cuartel tenga permiso operativo sobre una alerta específica.
 */
export async function assertAlertaAccess(alertaId: string, ctx: CuartelRequestContext): Promise<boolean> {
  if (ctx.isSuperAdmin) return true;
  const target = await prisma.alerta.findFirst({
    where: {
      id: alertaId,
      ...buildAlertaScopeWhere(ctx),
    },
    select: { id: true },
  });
  return Boolean(target);
}
