import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { PoisService } from "./pois.service";
import { CrearPoiDTO, ActualizarPoiDTO } from "./DTO/pois_dto";
import { categoria_poi } from "@prisma/client";

export class PoisController {
  private service = new PoisService();

  crearPOI = async (req: AuthRequest, res: Response) => {
    try {
      const data: CrearPoiDTO = req.body;
      const ctx = resolveCuartelContext(req);
      const resultado = await this.service.crearPoi(data, ctx);
      return res.status(201).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerPOIs = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const type = req.query.type as string | undefined;

      if (type && !Object.values(categoria_poi).includes(type as any)) {
        return res.status(400).json({
          error: `Categoria invalida. Debe ser una de: ${Object.values(categoria_poi).join(", ")}`,
        });
      }

      const resultado = await this.service.obtenerPois(ctx, type as categoria_poi | undefined);
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  actualizarPOI = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { id } = req.params as { id: string };
      const data: ActualizarPoiDTO = req.body;
      const resultado = await this.service.actualizarPoi(id, data, ctx);
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error.message === "POI no encontrado") return res.status(404).json({ error: error.message });
      return res.status(500).json({ error: error.message });
    }
  };

  eliminarPOI = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { id } = req.params as { id: string };
      await this.service.eliminarPoi(id, ctx);
      return res.status(200).json({ message: "POI eliminado correctamente" });
    } catch (error: any) {
      if (error.message === "POI no encontrado") return res.status(404).json({ error: error.message });
      return res.status(500).json({ error: error.message });
    }
  };
}
