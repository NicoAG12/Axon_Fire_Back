import { Response } from "express";
import { AuthRequest } from "../../middlewares/auth.middleware";
import { resolveCuartelContext } from "../../lib/cuartelScope";
import { AlertaService } from "./alerta.service";
import { crearAlertaDTO, crearAlertaConNotificacionDTO } from "./DTO/crear_alerta_dto";

export class AlertaController {
  private alertaService: AlertaService;

  constructor() {
    this.alertaService = new AlertaService();
  }

  crearAlerta = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      if (!ctx.id_usuario) return res.status(401).json({ error: "Usuario no autenticado en el token" });
      const data: crearAlertaDTO = req.body;
      const nuevaAlerta = await this.alertaService.crearAlerta(
        { ...data, usuario_alta_alerta: ctx.id_usuario },
        ctx
      );
      return res.json({
        id: nuevaAlerta.id,
        fecha_hora: nuevaAlerta.fecha_hora,
        ubicacion: nuevaAlerta.ubicacion,
        latitud: nuevaAlerta.latitud,
        longitud: nuevaAlerta.longitud,
        observaciones: nuevaAlerta.observaciones,
        sub_categoria_alerta_id: nuevaAlerta.sub_categoria_alerta_id,
        estado_alerta_id: nuevaAlerta.estado_alerta_id,
        prioridad: nuevaAlerta.prioridad,
        cuartel_id: nuevaAlerta.cuartel_id,
      });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  crearAlertaYNotificar = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      if (!ctx.id_usuario) return res.status(401).json({ error: "Usuario no autenticado en el token" });
      const data: crearAlertaConNotificacionDTO = req.body;
      const alerta = await this.alertaService.crearAlertaYNotificar(
        { ...data, usuario_alta_alerta: ctx.id_usuario },
        ctx
      );
      return res.status(201).json(alerta);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerAlertasPorFecha = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const { fecha_desde, fecha_hasta } = req.query as { fecha_desde: string; fecha_hasta: string };
      const alertas = await this.alertaService.obtenerAlertasPorFechas(fecha_desde, fecha_hasta, ctx);
      return res.json({ alertas });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  obtenerAlertaPorID = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const id_alerta = req.params.id_alerta as string;
      const alerta = await this.alertaService.obtenerAlertaPorID(id_alerta, ctx);
      if (!alerta) return res.status(404).json({ error: "Alerta no encontrada" });
      return res.json(alerta);
    } catch (error: any) {
      return res.status(error?.statusCode || 500).json({ error: error.message });
    }
  };

  obtenerAlertasPorUsuario = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const id_usuario = req.params.id_usuario as string;
      const alertas = await this.alertaService.obtenerAlertasPorUsuario(id_usuario, ctx);
      return res.json(alertas);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };

  registrarGeofence = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const id_alerta = req.params.id_alerta as string;
      const { evento, movil_id, origen } = req.body;
      if (evento !== "ARRIBO_ESCENA" && evento !== "REGRESO_BASE") {
        return res.status(400).json({ error: "evento debe ser ARRIBO_ESCENA o REGRESO_BASE" });
      }
      const updated = await this.alertaService.registrarGeofence(id_alerta, { evento, movil_id, origen }, ctx);
      return res.json(updated);
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }
  };

  finalizarAlerta = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const id_alerta = req.params.id_alerta as string;
      const alerta = await this.alertaService.finalizarAlerta(id_alerta, ctx);
      return res.json(alerta);
    } catch (error: any) {
      return res.status(error?.statusCode || 500).json({ error: error.message });
    }
  };

  limpiarTodo = async (req: AuthRequest, res: Response) => {
    try {
      const ctx = resolveCuartelContext(req);
      const resultado = await this.alertaService.limpiarTodo(ctx);
      return res.json(resultado);
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  };
}
