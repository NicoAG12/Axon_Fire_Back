import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { HerramientasService } from "./herramientas.service";
import { CrearHerramientaDTO, ActualizarHerramientaDTO } from "./DTO/herramientas_DTO";

export class HerramientasController {
  private service = new HerramientasService();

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
      if (!resultado) return res.status(404).json({ error: "Herramienta no encontrada" });
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  crear = async (req: AuthRequest, res: Response) => {
    try {
      const data: CrearHerramientaDTO = req.body;
      if (!data.nombre_herramienta || typeof data.cantidad_disponible !== "number") {
        return res.status(400).json({ error: "nombre_herramienta y cantidad_disponible son requeridos" });
      }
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
      const data: ActualizarHerramientaDTO = req.body;
      if (data.nombre_herramienta !== undefined && !data.nombre_herramienta.trim()) {
        return res.status(400).json({ error: "nombre_herramienta no puede estar vacío" });
      }
      if (
        data.cantidad_disponible !== undefined &&
        (typeof data.cantidad_disponible !== "number" || data.cantidad_disponible < 0)
      ) {
        return res.status(400).json({ error: "cantidad_disponible debe ser un número mayor o igual a 0" });
      }
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.actualizar(
        id,
        {
          ...(data.nombre_herramienta !== undefined ? { nombre_herramienta: data.nombre_herramienta.trim() } : {}),
          ...(data.cantidad_disponible !== undefined ? { cantidad_disponible: data.cantidad_disponible } : {}),
          ...(data.categoria_operativa !== undefined ? { categoria_operativa: data.categoria_operativa } : {}),
        },
        ctx
      );
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error?.statusCode === 403) return res.status(403).json({ error: error.message });
      if (error?.code === "P2025") return res.status(404).json({ error: "Herramienta no encontrada" });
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
      if (error?.code === "P2003") {
        return res.status(409).json({
          error:
            "No se puede eliminar esta herramienta porque está asignada a un móvil, bolso o tiene controles registrados.",
        });
      }
      if (error?.code === "P2025") return res.status(404).json({ error: "Herramienta no encontrada" });
      return res.status(500).json({ error: error.message });
    }
  };
}
