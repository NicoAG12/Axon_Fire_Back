import { Request, Response, NextFunction } from 'express';
import jsonwebtoken from 'jsonwebtoken';
import { prisma } from '../lib/prisma';

export interface AuthUserPayload extends jsonwebtoken.JwtPayload {
  id_usuario: string;
  rol: string;
  cuartel_id?: string;
}

export interface AuthRequest extends Request {
  user?: string | AuthUserPayload;
}

export const verificarHeaders = async (req: AuthRequest, res: Response, next: NextFunction) => {
  let token: string | undefined;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'No existe autorizacion' });
  }

  try {
    const decoded = jsonwebtoken.verify(token, process.env.JWT_SECRET as string) as AuthUserPayload;

    // Backwards compatibility para tokens emitidos antes de incorporar cuartel_id al JWT
    if (!decoded.cuartel_id && decoded.id_usuario) {
      const dbUser = await prisma.usuarios.findUnique({
        where: { id: decoded.id_usuario },
        select: { cuartel_id: true, rol: true },
      });
      if (dbUser) {
        decoded.cuartel_id = dbUser.cuartel_id;
        decoded.rol = dbUser.rol;
      }
    }

    req.user = decoded;
    next();
  } catch (_error) {
    return res.status(401).json({ message: 'Token invalido o expirado' });
  }
};

export const verificarRolAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ message: 'No autenticado' });
  }

  const user = req.user as AuthUserPayload;

  if (user.rol !== 'ADMIN' && user.rol !== 'SUPERADMIN') {
    return res.status(403).json({ message: 'No tiene permisos de administrador' });
  }

  next();
};

export const verificarRolSuperAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ message: 'No autenticado' });
  }

  const user = req.user as AuthUserPayload;

  if (user.rol !== 'SUPERADMIN') {
    return res.status(403).json({ message: 'Requiere permisos de Comando Provincial (SUPERADMIN)' });
  }

  next();
};
