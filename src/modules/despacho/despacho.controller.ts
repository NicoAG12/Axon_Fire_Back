import { Response } from 'express';
import { AuthRequest } from '../../middlewares/auth.middleware';
import { resolveCuartelContext } from '../../lib/cuartelScope';
import { DespachoService } from './despacho.service';

export class DespachoController {
  private service = new DespachoService();

  estadoFlota = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const data = await this.service.obtenerEstadoFlota(ctx);
      return res.json(data);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  recomendar = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const data = await this.service.recomendarUnidades(req.body || {}, ctx);
      return res.json(data);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerPorAlerta = async (req: AuthRequest, res: Response) => {
    try {
      const data = await this.service.obtenerDespachoAlerta(req.params.alertaId as string);
      return res.json(data);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  asignarUnidades = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { alerta_id, camiones_ids, forzar_no_apto, observaciones_manuales } = req.body;
      if (!alerta_id || !Array.isArray(camiones_ids) || camiones_ids.length === 0) {
        return res.status(400).json({ error: 'Debe especificar alerta_id y camiones_ids[]' });
      }
      const data = await this.service.asignarUnidades(
        { alerta_id, camiones_ids, forzar_no_apto, observaciones_manuales },
        ctx
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  abordarUnidad = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { alerta_id, camion_id, usuario_id, es_chofer, rol_a_bordo } = req.body;
      if (!alerta_id || !camion_id) {
        return res.status(400).json({ error: 'Debe indicar alerta_id y camion_id' });
      }
      const data = await this.service.abordarUnidad(
        { alerta_id, camion_id, usuario_id, es_chofer, rol_a_bordo },
        ctx
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };
}
