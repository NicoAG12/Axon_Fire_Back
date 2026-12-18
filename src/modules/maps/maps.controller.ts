import { Response } from 'express';
import { AuthRequest } from '../../middlewares/auth.middleware';
import { resolveCuartelContext } from '../../lib/cuartelScope';
import { MapsService } from './maps.service';

export class MapsController {
  private service = new MapsService();

  getConfig = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const config = await this.service.getConfig(ctx);
      return res.status(200).json(config);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  getIncident = async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params as { id: string };
      const incident = await this.service.getIncident(id);
      return res.status(200).json(incident);
    } catch (error: any) {
      if (error.message === 'INCIDENT_NOT_FOUND') return res.status(404).json({ error: 'El incidente no existe' });
      if (error.message === 'INCIDENT_NO_COORDS') {
        return res.status(400).json({ error: 'El incidente no tiene coordenadas válidas' });
      }
      return res.status(500).json({ error: error.message });
    }
  };

  analizarEscena = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const alertaId = req.query.alertaId as string | undefined;
      const latitud = req.query.latitud !== undefined ? Number(req.query.latitud) : undefined;
      const longitud = req.query.longitud !== undefined ? Number(req.query.longitud) : undefined;

      const analisis = await this.service.analizarEscena({ alertaId, latitud, longitud }, ctx);
      return res.status(200).json(analisis);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  telemetriaViva = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      return res.status(200).json(this.service.obtenerTelemetriaViva(ctx));
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };
}
