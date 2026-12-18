import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { BolsosService } from "./bolsos.service";
import { CrearBolsoDTO, ActualizarBolsoDTO } from "./DTO/bolsos_DTO";

export class BolsosController {
  private service = new BolsosService();

  obtenerTodos = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.obtenerTodos(ctx.activeCuartelId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerPorId = async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params as { id: string };
      const resultado = await this.service.obtenerPorId(id);
      if (!resultado) return res.status(404).json({ error: "Bolso no encontrado" });
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  crear = async (req: AuthRequest, res: Response) => {
    try {
      const data: CrearBolsoDTO = req.body;
      if (!data.nombre_bolso) return res.status(400).json({ error: "nombre_bolso es requerido" });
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
      const data: ActualizarBolsoDTO = req.body;
      if (data.nombre_bolso !== undefined && !data.nombre_bolso.trim()) {
        return res.status(400).json({ error: "nombre_bolso no puede estar vacío" });
      }
      if (data.estado !== undefined && data.estado !== "ACTIVO" && data.estado !== "INACTIVO") {
        return res.status(400).json({ error: "estado debe ser ACTIVO o INACTIVO" });
      }
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.actualizar(
        id,
        {
          ...(data.nombre_bolso !== undefined ? { nombre_bolso: data.nombre_bolso.trim() } : {}),
          ...(data.estado !== undefined ? { estado: data.estado } : {}),
          ...(data.camion_id !== undefined ? { camion_id: data.camion_id } : {}),
        },
        ctx
      );
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error?.statusCode === 403) return res.status(403).json({ error: error.message });
      if (error?.code === "P2025") return res.status(404).json({ error: "Bolso no encontrado" });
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
            : "No se puede eliminar este bolso porque tiene controles históricos asociados. Te recomendamos desactivarlo en su lugar.";
        return res.status(409).json({ error: msg });
      }
      if (error?.code === "P2025") return res.status(404).json({ error: "Bolso no encontrado" });
      return res.status(500).json({ error: error.message });
    }
  };
}
