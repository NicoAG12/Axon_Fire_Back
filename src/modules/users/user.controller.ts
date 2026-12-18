import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { UsuarioService, HttpError } from "./user.service";
import { crearUsuarioDTO } from "./DTO/crear_usuario_dto";
import { actualizarUsuarioDTO } from "./DTO/actualizar_usuario_dto";

export class UsuarioController {
  private usuarioService: UsuarioService;

  constructor() {
    this.usuarioService = new UsuarioService();
  }

  crearUsuario = async (req: AuthRequest, res: Response) => {
    try {
      const data: crearUsuarioDTO = req.body;
      const ctx = resolveCuartelContext(req);
      const nuevoUsuario = await this.usuarioService.crearUsuario(data, ctx);
      return res.json({
        id: nuevoUsuario.id,
        nombre_usuario: nuevoUsuario.nombre_usuario,
        rol: nuevoUsuario.rol,
        cuartel_id: nuevoUsuario.cuartel_id,
        cuartel: nuevoUsuario.cuartel,
        msj: nuevoUsuario.bombero ? "Bombero creado exitosamente" : "Usuario creado exitosamente",
      });
    } catch (error: any) {
      const status = error instanceof HttpError ? error.statusCode : 500;
      return res.status(status).json({ error: error.message });
    }
  };

  obtenerBomberos = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const bomberos = await this.usuarioService.obtenerBomberos(ctx.activeCuartelId);
      return res.json(bomberos);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerRangos = async (_req: AuthRequest, res: Response) => {
    try {
      const rangos = await this.usuarioService.obtenerRangos();
      return res.json(rangos);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  toggleActivo = async (req: AuthRequest, res: Response) => {
    try {
      const id = req.params.id as string;
      const ctx = resolveCuartelContext(req);
      const resultado = await this.usuarioService.toggleActivo(id, ctx);
      const estado = resultado.activo ? "activado" : "desactivado";
      return res.json({ msj: `Usuario ${estado} correctamente`, ...resultado });
    } catch (error: any) {
      const status = error instanceof HttpError ? error.statusCode : 500;
      return res.status(status).json({ error: error.message });
    }
  };

  actualizarUsuario = async (req: AuthRequest, res: Response) => {
    try {
      const id = req.params.id as string;
      const data: actualizarUsuarioDTO = req.body || {};
      const ctx = resolveCuartelContext(req);

      const usuarioActualizado = await this.usuarioService.actualizarUsuario(id, data, ctx);
      return res.json({
        msj: "Usuario actualizado correctamente",
        usuario: usuarioActualizado,
      });
    } catch (error: any) {
      const status = error instanceof HttpError ? error.statusCode : 500;
      return res.status(status).json({ error: error.message, message: error.message });
    }
  };

  eliminarUsuario = async (req: AuthRequest, res: Response) => {
    try {
      const id = req.params.id as string;
      const ctx = resolveCuartelContext(req);

      const eliminado = await this.usuarioService.eliminarUsuario(id, ctx);
      return res.json({
        msj: "Usuario eliminado correctamente",
        id: eliminado.id,
      });
    } catch (error: any) {
      if (error?.code === "P2003") {
        const msg =
          "No se puede eliminar este usuario porque tiene registros operativos asociados. Te recomendamos desactivarlo en su lugar.";
        return res.status(409).json({ error: msg, message: msg });
      }
      const status = error instanceof HttpError ? error.statusCode : 500;
      return res.status(status).json({ error: error.message, message: error.message });
    }
  };
}
