import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jsonwebtoken from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { AuthUserPayload } from '../middlewares/auth.middleware';

export interface LiveTelemetryPoint {
  usuario_id: string;
  nombre: string;
  cuartel_id: string;
  alerta_id: string | null;
  movil_id: string | null;
  latitud: number;
  longitud: number;
  rumbo?: number | null;
  velocidad_kmh?: number | null;
  modalidad?: string | null;
  updated_at: string;
}

let ioInstance: Server | null = null;
const liveTelemetry = new Map<string, LiveTelemetryPoint>();

export function initSocketServer(httpServer: HttpServer): Server {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance.use(async (socket, next) => {
    try {
      const rawAuth =
        socket.handshake.auth?.token ||
        (typeof socket.handshake.headers?.authorization === 'string'
          ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
          : '');

      if (!rawAuth) {
        return next(new Error('Token requerido para WebSocket'));
      }

      const decoded = jsonwebtoken.verify(rawAuth, process.env.JWT_SECRET as string) as AuthUserPayload;
      if (!decoded.cuartel_id && decoded.id_usuario) {
        const u = await prisma.usuarios.findUnique({
          where: { id: decoded.id_usuario },
          select: { cuartel_id: true, rol: true },
        });
        if (u) {
          decoded.cuartel_id = u.cuartel_id;
          decoded.rol = u.rol;
        }
      }

      (socket as any).user = decoded;
      return next();
    } catch (_err) {
      return next(new Error('Token inválido en WebSocket'));
    }
  });

  ioInstance.on('connection', async (socket: Socket) => {
    const user = (socket as any).user as AuthUserPayload;
    const cuartelId = user.cuartel_id || 'cuartel_yb';

    socket.join(`user:${user.id_usuario}`);
    socket.join(`cuartel:${cuartelId}`);
    if (user.rol === 'ADMIN' || user.rol === 'SUPERADMIN') {
      socket.join(`cuartel_admin:${cuartelId}`);
    }
    if (user.rol === 'SUPERADMIN') {
      socket.join('provincial');
    }

    // Enviar snapshot inicial de telemetría viva visible al cuartel
    const initialPoints = getLiveTelemetryForCuartel(cuartelId, user.rol === 'SUPERADMIN');
    if (initialPoints.length > 0) {
      socket.emit('gps:snapshot', initialPoints);
    }

    socket.on('alerta:join', async (payload: { alertaId?: string } | string) => {
      const alertaId = typeof payload === 'string' ? payload : payload?.alertaId;
      if (!alertaId) return;
      if (user.rol !== 'SUPERADMIN') {
        const canAccess = await prisma.alerta.findFirst({
          where: {
            id: alertaId,
            OR: [
              { cuartel_id: cuartelId },
              { cuartel_comandante_id: cuartelId },
              {
                apoyos_cuarteles: {
                  some: {
                    OR: [{ cuartel_destino_id: cuartelId }, { cuartel_solicitante_id: cuartelId }],
                  },
                },
              },
            ],
          },
          select: { id: true },
        });
        if (!canAccess) return;
      }
      socket.join(`alerta:${alertaId}`);
    });

    socket.on('alerta:leave', (payload: { alertaId?: string } | string) => {
      const alertaId = typeof payload === 'string' ? payload : payload?.alertaId;
      if (alertaId) socket.leave(`alerta:${alertaId}`);
    });

    socket.on('gps:ubicacion', async (payload: {
      alerta_id?: string | null;
      movil_id?: string | null;
      latitud: number;
      longitud: number;
      rumbo?: number | null;
      velocidad_kmh?: number | null;
      modalidad?: string | null;
      nombre?: string;
    }) => {
      if (
        typeof payload?.latitud !== 'number' ||
        typeof payload?.longitud !== 'number' ||
        Number.isNaN(payload.latitud) ||
        Number.isNaN(payload.longitud)
      ) {
        return;
      }

      const key = payload.movil_id ? `movil:${payload.movil_id}` : `user:${user.id_usuario}`;
      const point: LiveTelemetryPoint = {
        usuario_id: user.id_usuario,
        nombre: payload.nombre || 'Efectivo',
        cuartel_id: cuartelId,
        alerta_id: payload.alerta_id || null,
        movil_id: payload.movil_id || null,
        latitud: payload.latitud,
        longitud: payload.longitud,
        rumbo: payload.rumbo ?? null,
        velocidad_kmh: payload.velocidad_kmh ?? null,
        modalidad: payload.modalidad ?? null,
        updated_at: new Date().toISOString(),
      };

      liveTelemetry.set(key, point);

      ioInstance?.to(`cuartel:${cuartelId}`).emit('gps:actualizacion', point);
      ioInstance?.to('provincial').emit('gps:actualizacion', point);
      if (point.alerta_id) {
        ioInstance?.to(`alerta:${point.alerta_id}`).emit('gps:actualizacion', point);
      }
    });

    socket.on('disconnect', () => {
      // No eliminamos inmediatamente telemetría útil en escena; limpiamos puntos antiguos > 20 min en getLiveTelemetry
    });
  });

  return ioInstance;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function getLiveTelemetryForCuartel(cuartelId: string | null, isAll = false): LiveTelemetryPoint[] {
  const cutoff = Date.now() - 20 * 60 * 1000;
  const result: LiveTelemetryPoint[] = [];
  for (const [k, pt] of liveTelemetry.entries()) {
    if (new Date(pt.updated_at).getTime() < cutoff) {
      liveTelemetry.delete(k);
      continue;
    }
    if (isAll || !cuartelId || pt.cuartel_id === cuartelId) {
      result.push(pt);
    }
  }
  return result;
}

export function emitToCuartel(cuartelId: string, event: string, data: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`cuartel:${cuartelId}`).emit(event, data);
  ioInstance.to('provincial').emit(event, data);
}

export function emitToCuartelAdmins(cuartelId: string, event: string, data: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`cuartel_admin:${cuartelId}`).emit(event, data);
  ioInstance.to('provincial').emit(event, data);
}

export function emitToAlerta(alertaId: string, event: string, data: unknown, involvedCuarteles: string[] = []) {
  if (!ioInstance) return;
  ioInstance.to(`alerta:${alertaId}`).emit(event, data);
  for (const cId of involvedCuarteles) {
    if (cId) ioInstance.to(`cuartel:${cId}`).emit(event, data);
  }
  ioInstance.to('provincial').emit(event, data);
}

export function emitProvincialAll(event: string, data: unknown) {
  if (!ioInstance) return;
  ioInstance.emit(event, data);
}
