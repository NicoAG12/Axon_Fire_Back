import { Request, Response } from 'express'
import { AuthRequest } from '../../middlewares/auth.middleware'
import { UsuarioService, HttpError } from './user.service'
import { crearUsuarioDTO } from './DTO/crear_usuario_dto'
import { actualizarUsuarioDTO } from './DTO/actualizar_usuario_dto'

export class UsuarioController {
    private usuarioService: UsuarioService;

    constructor() {
        this.usuarioService = new UsuarioService();
    }

    crearUsuario = async (req: Request, res: Response) => {
        try {
            const data: crearUsuarioDTO = req.body;
            const nuevoUsuario = await this.usuarioService.crearUsuario(data);
            if (nuevoUsuario.bombero) {
                return res.json({
                    id: nuevoUsuario.id,
                    nombre_usuario: nuevoUsuario.nombre_usuario,
                    rol: nuevoUsuario.rol,
                    msj: "Bombero creado exitosamente"
                })
            }
            return res.json({ id: nuevoUsuario.id, nombre_usuario: nuevoUsuario.nombre_usuario, rol: nuevoUsuario.rol });
        } catch (error: any) {
            return res.status(500).json({ error: error.message });
        }
    }

    obtenerBomberos = async (req: Request, res: Response) => {
        try {
            const bomberos = await this.usuarioService.obtenerBomberos();
            return res.json(bomberos);
        } catch (error: any) {
            return res.status(500).json({ error: error.message });
        }
    }

    obtenerRangos = async (req: Request, res: Response) => {
        try {
            const rangos = await this.usuarioService.obtenerRangos();
            return res.json(rangos);
        } catch (error: any) {
            return res.status(500).json({ error: error.message });
        }
    }

    toggleActivo = async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const resultado = await this.usuarioService.toggleActivo(id);
            const estado = resultado.activo ? 'activado' : 'desactivado';
            return res.json({ msj: `Usuario ${estado} correctamente`, ...resultado });
        } catch (error: any) {
            return res.status(500).json({ error: error.message });
        }
    }

    actualizarUsuario = async (req: AuthRequest, res: Response) => {
        try {
            const id = req.params.id as string;
            const data: actualizarUsuarioDTO = req.body || {};
            const requester = req.user as { id_usuario: string; rol: string };

            const usuarioActualizado = await this.usuarioService.actualizarUsuario(id, data, requester);
            return res.json({
                msj: "Usuario actualizado correctamente",
                usuario: usuarioActualizado
            });
        } catch (error: any) {
            const status = error instanceof HttpError ? error.statusCode : 500;
            return res.status(status).json({ error: error.message, message: error.message });
        }
    }

    eliminarUsuario = async (req: AuthRequest, res: Response) => {
        try {
            const id = req.params.id as string;
            const requester = req.user as { id_usuario: string; rol: string };

            const eliminado = await this.usuarioService.eliminarUsuario(id, requester);
            return res.json({
                msj: "Usuario eliminado correctamente",
                id: eliminado.id
            });
        } catch (error: any) {
            if (error?.code === 'P2003') {
                const msg = "No se puede eliminar este usuario porque tiene registros operativos asociados. Te recomendamos desactivarlo en su lugar.";
                return res.status(409).json({ error: msg, message: msg });
            }
            const status = error instanceof HttpError ? error.statusCode : 500;
            return res.status(status).json({ error: error.message, message: error.message });
        }
    }
}
