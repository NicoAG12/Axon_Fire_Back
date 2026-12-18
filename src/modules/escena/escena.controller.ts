import { Response } from 'express';
import { AuthRequest } from '../../middlewares/auth.middleware';
import { resolveCuartelContext } from '../../lib/cuartelScope';
import { EscenaService } from './escena.service';

export class EscenaController {
  private service = new EscenaService();

  obtenerEscena = async (req: AuthRequest, res: Response) => {
    try {
      const data = await this.service.obtenerEstadoEscena(req.params.alertaId as string);
      return res.json(data);
    } catch (error: any) {
      return res.status(404).json({ error: error.message });
    }
  };

  gestionarZonaCaliente = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { action } = req.body;
      if (!['ACTIVAR', 'CONTROLAR', 'REABRIR'].includes(action)) {
        return res.status(400).json({ error: 'action debe ser ACTIVAR, CONTROLAR o REABRIR' });
      }
      const data = await this.service.gestionarZonaCaliente(req.params.alertaId as string, action, ctx);
      return res.json(data);
    } catch (error: any) {
      return res.status(error?.statusCode || 400).json({ error: error.message });
    }
  };

  registrarIngresoEra = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { usuario_id, pareja_o_sector, presion_inicial_bar, capacidad_litros, consumo_l_min, autonomia_min, observaciones } =
        req.body;
      if (!usuario_id) return res.status(400).json({ error: 'usuario_id es requerido' });
      const data = await this.service.registrarIngresoEra(
        req.params.alertaId as string,
        { usuario_id, pareja_o_sector, presion_inicial_bar, capacidad_litros, consumo_l_min, autonomia_min, observaciones },
        ctx
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  registrarEgresoEra = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const data = await this.service.registrarEgresoEra(
        req.params.registroId as string,
        req.body || {},
        ctx
      );
      return res.json(data);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  declararMayday = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { usuario_afectado_id, origen, motivo, latitud, longitud } = req.body;
      const data = await this.service.declararMayday(
        req.params.alertaId as string,
        {
          usuario_afectado_id,
          origen: origen || 'SOS_PERSONAL',
          motivo: motivo || 'EMERGENCIA BOMBERO EN ESCENA',
          latitud,
          longitud,
        },
        ctx.id_usuario
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  resolverMayday = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { estado, notas_resolucion } = req.body;
      if (!['RESCATADO', 'FALSO_POS'].includes(estado)) {
        return res.status(400).json({ error: 'estado debe ser RESCATADO o FALSO_POS' });
      }
      const data = await this.service.resolverMayday(
        req.params.maydayId as string,
        { estado, notas_resolucion },
        ctx
      );
      return res.json(data);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };
}
