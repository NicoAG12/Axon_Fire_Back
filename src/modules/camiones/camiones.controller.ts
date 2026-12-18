import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { CamionesService } from "./camiones.service";
import { CrearCamionDTO, ActualizarCamionDTO } from "./DTO/camiones_DTO";

export class CamionesController {
  private service = new CamionesService();

  obtenerTodos = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.obtenerTodos(ctx.activeCuartelId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerActivos = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.obtenerActivos(ctx.activeCuartelId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerPorId = async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params as { id: string };
      const resultado = await this.service.obtenerPorId(id);
      if (!resultado) return res.status(404).json({ error: "Camión no encontrado" });
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  crear = async (req: AuthRequest, res: Response) => {
    try {
      const data: CrearCamionDTO = req.body;
      if (!data.nombre_camion) return res.status(400).json({ error: "nombre_camion es requerido" });
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.crear(data, ctx);
      return res.status(201).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  actualizar = async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params as { id: string };
      const data: ActualizarCamionDTO = req.body;
      if (data.nombre_camion !== undefined && !data.nombre_camion.trim()) {
        return res.status(400).json({ error: "nombre_camion no puede estar vacío" });
      }
      if (data.estado !== undefined && data.estado !== "ACTIVO" && data.estado !== "INACTIVO") {
        return res.status(400).json({ error: "estado debe ser ACTIVO o INACTIVO" });
      }
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.actualizar(
        id,
        {
          ...(data.nombre_camion !== undefined ? { nombre_camion: data.nombre_camion.trim() } : {}),
          ...(data.estado !== undefined ? { estado: data.estado } : {}),
          ...(data.especialidad !== undefined ? { especialidad: data.especialidad } : {}),
          ...(data.patente !== undefined ? { patente: data.patente } : {}),
        },
        ctx
      );
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error?.statusCode === 403) return res.status(403).json({ error: error.message });
      if (error?.code === "P2025") return res.status(404).json({ error: "Camión no encontrado" });
      return res.status(500).json({ error: error.message });
    }
  };

  eliminar = async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params as { id: string };
      const ctx = resolveCuartelContext(req);
      await this.service.eliminar(id, ctx);
      return res.status(204).send();
    } catch (error: any) {
      if (error?.statusCode === 403) return res.status(403).json({ error: error.message });
      if (error?.statusCode === 409 || error?.code === "P2003") {
        const msg =
          error?.statusCode === 409
            ? error.message
            : "No se puede eliminar este móvil porque tiene controles históricos asociados. Te recomendamos desactivarlo en su lugar.";
        return res.status(409).json({ error: msg });
      }
      if (error?.code === "P2025") return res.status(404).json({ error: "Camión no encontrado" });
      return res.status(500).json({ error: error.message });
    }
  };
}
