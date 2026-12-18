import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { ChecklistCuartelService } from "./checklist_cuartel.service";
import { GuardarChecklistCuartelDTO } from "./DTO/checklist_cuartel_DTO";
import { NotificacionesService } from "../notificaciones/notificaciones.service";
import { UsuarioService } from "../users/user.service";

export class ChecklistCuartelController {
  private service = new ChecklistCuartelService();
  private notiService = new NotificacionesService();
  private userService = new UsuarioService();

  crearChecklist = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const data: GuardarChecklistCuartelDTO = req.body;
      const usuarioId = data.usuarioId || ctx.id_usuario;
      if (!usuarioId) return res.status(400).json({ error: "usuarioId es requerido" });
      if (!data.detalles || !Array.isArray(data.detalles) || data.detalles.length === 0) {
        return res.status(400).json({ error: "El array de detalles no puede estar vacío" });
      }
      const resultado = await this.service.crearChecklist(
        { ...data, usuarioId },
        ctx.activeCuartelId || ctx.userCuartelId
      );
      return res.status(201).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerHistorial = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.obtenerHistorialChecklists(ctx.activeCuartelId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerDetalle = async (req: AuthRequest, res: Response) => {
    try {
      const id = req.params.id as string;
      if (!id) return res.status(400).json({ error: "id es requerido" });
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.obtenerDetalleChecklist(id);
      if (!resultado) return res.status(404).json({ error: "Checklist no encontrado" });
      if (!ctx.isSuperAdmin && resultado.cuartel_id !== ctx.userCuartelId) {
        return res.status(403).json({ error: "No tiene acceso a checklists de otro cuartel" });
      }
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  enviarRecordatorio = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      let usuariosIds: string[] = req.body.usuariosIds;

      if (!usuariosIds || !Array.isArray(usuariosIds) || usuariosIds.length === 0) {
        const bomberos = await this.userService.obtenerBomberos(ctx.activeCuartelId || ctx.userCuartelId);
        usuariosIds = bomberos.map((b) => b.usuario_id);
      }

      const resultado = await this.notiService.enviarPushCheckListSemanal(usuariosIds, {
        title: "CONTROL SEMANAL",
        body: "REALICE EL CONTROL SEMANAL DEL CUARTEL",
        id: "checklist-semanal",
      });
      return res.status(201).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };
}
