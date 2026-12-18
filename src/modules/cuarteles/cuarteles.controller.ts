import { Response } from 'express';
import { AuthRequest } from '../../middlewares/auth.middleware';
import { resolveCuartelContext } from '../../lib/cuartelScope';
import { CuartelesService } from './cuarteles.service';

export class CuartelesController {
  private service = new CuartelesService();

  listarCuarteles = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const lat = req.query.lat ? Number(req.query.lat) : undefined;
      const lng = req.query.lng ? Number(req.query.lng) : undefined;
      const cuarteles = await this.service.listarCuarteles(ctx, lat, lng);
      return res.json(cuarteles);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerPorId = async (req: AuthRequest, res: Response) => {
    try {
      const cuartel = await this.service.obtenerCuartelPorId(req.params.id as string);
      return res.json(cuartel);
    } catch (error: any) {
      return res.status(404).json({ error: error.message });
    }
  };

  crearCuartel = async (req: AuthRequest, res: Response) => {
    try {
      const nuevo = await this.service.crearCuartel(req.body);
      return res.status(201).json(nuevo);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  actualizarCuartel = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const updated = await this.service.actualizarCuartel(req.params.id as string, req.body, ctx);
      return res.json(updated);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  resumenProvincial = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const resumen = await this.service.obtenerResumenProvincial(ctx);
      return res.json(resumen);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  listarApoyos = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const apoyos = await this.service.listarApoyos(ctx);
      return res.json(apoyos);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  solicitarApoyo = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { alerta_id, cuartel_destino_id, recurso_solicitado, notas } = req.body;
      if (!alerta_id || !cuartel_destino_id || !recurso_solicitado) {
        return res.status(400).json({ error: 'Faltan campos requeridos: alerta_id, cuartel_destino_id, recurso_solicitado' });
      }
      const apoyo = await this.service.solicitarApoyoMutuo(
        { alerta_id, cuartel_destino_id, recurso_solicitado, notas },
        ctx
      );
      return res.status(201).json(apoyo);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  responderApoyo = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { estado, notas_respuesta } = req.body;
      if (!estado) {
        return res.status(400).json({ error: 'Debe indicar estado (ACEPTADO | RECHAZADO | FINALIZADO)' });
      }
      const updated = await this.service.responderApoyoMutuo(
        req.params.id as string,
        { estado, notas_respuesta },
        ctx
      );
      return res.json(updated);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  traspasarMando = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { cuartel_nuevo_id, comandante_nuevo, motivo } = req.body;
      if (!cuartel_nuevo_id || !comandante_nuevo) {
        return res.status(400).json({ error: 'Debe indicar cuartel_nuevo_id y comandante_nuevo' });
      }
      const result = await this.service.traspasarMando(
        req.params.alertaId as string,
        { cuartel_nuevo_id, comandante_nuevo, motivo },
        ctx
      );
      return res.json(result);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };
}
