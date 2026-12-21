import { Request, Response } from "express";
import { AuthService, AuthHttpError } from "../auth/auth.service";
import { AuthRequest, AuthUserPayload } from "../../middlewares/auth.middleware";
import { loginDTO } from "../users/DTO/login_dto";

export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  listarCuarteles = async (_req: Request, res: Response) => {
    try {
      const cuarteles = await this.authService.listarCuartelesAcceso();
      return res.json(cuarteles);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  login = async (req: Request, res: Response) => {
    try {
      const data: loginDTO = req.body;
      const { usuario: usuarioLogueado, selectedCuartelId, selectedCuartel } = await this.authService.login(data);
      const token = await this.authService.generarToken({
        id_usuario: usuarioLogueado.id,
        rol: usuarioLogueado.rol,
        cuartel_id: usuarioLogueado.cuartel_id,
      });

      return res.json({
        id: usuarioLogueado.id,
        nombre_usuario: usuarioLogueado.nombre_usuario,
        rol: usuarioLogueado.rol,
        cuartel_id: usuarioLogueado.cuartel_id,
        cuartel: (usuarioLogueado as any).cuartel || null,
        selected_cuartel_id: selectedCuartelId,
        selected_cuartel: selectedCuartel,
        bombero: (usuarioLogueado as any).bombero || null,
        token,
        msj: "Usuario Logueado Correctamente",
      });
    } catch (error: any) {
      const status = error instanceof AuthHttpError ? error.statusCode : 500;
      return res.status(status).json({ error: error.message });
    }
  };

  perfil = async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user as AuthUserPayload;
      const perfil = await this.authService.obtenerPerfil(user.id_usuario);
      return res.json(perfil);
    } catch (error: any) {
      const status = error instanceof AuthHttpError ? error.statusCode : 404;
      return res.status(status).json({ error: error.message });
    }
  };
}
