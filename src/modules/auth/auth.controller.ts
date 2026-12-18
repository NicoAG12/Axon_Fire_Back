import { Request, Response } from "express";
import { AuthService } from "../auth/auth.service";
import { AuthRequest, AuthUserPayload } from "../../middlewares/auth.middleware";
import { loginDTO } from "../users/DTO/login_dto";

export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  login = async (req: Request, res: Response) => {
    try {
      const data: loginDTO = req.body;
      const usuarioLogueado = await this.authService.login(data);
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
        bombero: (usuarioLogueado as any).bombero || null,
        token,
        msj: "Usuario Logueado Correctamente",
      });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  perfil = async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user as AuthUserPayload;
      const perfil = await this.authService.obtenerPerfil(user.id_usuario);
      return res.json(perfil);
    } catch (error: any) {
      return res.status(404).json({ error: error.message });
    }
  };
}
