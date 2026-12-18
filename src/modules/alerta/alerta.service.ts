import { AlertaRepositorio } from "./alerta.repository";
import { crearAlertaDTO, crearAlertaConNotificacionDTO } from "./DTO/crear_alerta_dto";
import { NotificacionesService } from "../notificaciones/notificaciones.service";
import { getLocalDate, formatToARTString } from "../../lib/utils";
import {
  assertAlertaAccess,
  CuartelRequestContext,
  DEFAULT_CUARTEL_ID,
} from "../../lib/cuartelScope";
import { prisma } from "../../lib/prisma";
import { emitToAlerta, emitToCuartel } from "../../realtime/socket";

export class AlertaService {
  private alertaRepo: AlertaRepositorio;
  private notiService: NotificacionesService;

  constructor() {
    this.alertaRepo = new AlertaRepositorio();
    this.notiService = new NotificacionesService();
  }

  crearAlerta = async (data: crearAlertaDTO, ctx: CuartelRequestContext) => {
    const cuartelId =
      ctx.isSuperAdmin && data.cuartel_id
        ? data.cuartel_id
        : ctx.activeCuartelId || ctx.userCuartelId || DEFAULT_CUARTEL_ID;
    const alerta = await this.alertaRepo.crearAlerta(data, cuartelId);
    emitToCuartel(cuartelId, "alerta:nueva", alerta);
    return alerta;
  };

  crearAlertaYNotificar = async (
    data: crearAlertaConNotificacionDTO,
    ctx: CuartelRequestContext
  ) => {
    const cuartelId =
      ctx.isSuperAdmin && data.cuartel_id
        ? data.cuartel_id
        : ctx.activeCuartelId || ctx.userCuartelId || DEFAULT_CUARTEL_ID;

    let idsNotificar = data.destinatariosIds;
    if (!idsNotificar || idsNotificar.length === 0) {
      idsNotificar = await this.alertaRepo.buscarTodosLosBomberosIds(cuartelId);
    }

    const estadoInicial = await this.alertaRepo.buscarEstadoPorNombre("PENDIENTE");
    if (!estadoInicial) throw new Error("Estado inicial no configurado en DB");

    if (!data.sub_categoria_alerta_id) {
      data.sub_categoria_alerta_id = "3";
    }

    const creatorId = data.usuario_alta_alerta;
    const idsSinCreador = idsNotificar.filter((id) => id !== creatorId);
    const estadoCreador = data.auto_asistir === true ? "ACEPTADO" : "PENDIENTE";

    const nuevaAlerta = await this.alertaRepo.crearAlertaCompletaTx(
      data,
      idsSinCreador,
      estadoInicial.id,
      cuartelId,
      creatorId,
      estadoCreador
    );

    emitToCuartel(cuartelId, "alerta:nueva", nuevaAlerta);
    this.notiService.enviarPush(idsSinCreador, nuevaAlerta).catch(console.error);

    return nuevaAlerta;
  };

  obtenerAlertasPorFechas = async (
    fecha_desde: string,
    fecha_hasta: string,
    ctx: CuartelRequestContext
  ) => {
    return await this.alertaRepo.buscarAlertaPorFecha(fecha_desde, fecha_hasta, ctx);
  };

  obtenerAlertaPorID = async (alerta_id: string, ctx: CuartelRequestContext) => {
    const allowed = await assertAlertaAccess(alerta_id, ctx);
    if (!allowed) {
      const err: any = new Error("No tiene permisos para ver emergencias de otro cuartel");
      err.statusCode = 403;
      throw err;
    }
    return await this.alertaRepo.buscarAlertaPorID(alerta_id);
  };

  obtenerAlertasPorUsuario = async (usuario_id: string, ctx: CuartelRequestContext) => {
    return await this.alertaRepo.buscarAlertaPorUsuario(usuario_id, ctx);
  };

  registrarGeofence = async (
    alertaId: string,
    params: {
      evento: "ARRIBO_ESCENA" | "REGRESO_BASE";
      movil_id?: string;
      origen?: "GEOFENCE" | "MANUAL" | "AUTOMATICO";
    },
    ctx: CuartelRequestContext
  ) => {
    const updated = await this.alertaRepo.registrarGeofence(alertaId, {
      ...params,
      usuarioId: ctx.id_usuario,
    });
    emitToAlerta(alertaId, "alerta:actualizada", updated, [updated.cuartel_id]);
    return updated;
  };

  finalizarAlerta = async (alertaId: string, ctx: CuartelRequestContext) => {
    const allowed = await assertAlertaAccess(alertaId, ctx);
    if (!allowed) {
      const err: any = new Error("No tiene permisos sobre esta alerta");
      err.statusCode = 403;
      throw err;
    }

    const estadoFinalizado = await this.alertaRepo.buscarEstadoPorNombre("FINALIZADO");
    if (!estadoFinalizado) throw new Error("Estado FINALIZADO no configurado en DB");

    const alertaActual = await this.alertaRepo.buscarAlertaPorID(alertaId);
    if (!alertaActual) throw new Error("No se encuentra la alerta");

    // Guardia de Seguridad Humana: impedir finalizar emergencia con personal en Zona Caliente o MAYDAY activo
    const [eraAdentro, maydayActivo] = await Promise.all([
      prisma.registros_zona_caliente.count({
        where: { alerta_id: alertaId, estado: { in: ["ADENTRO", "RESERVA", "MAYDAY"] } },
      }),
      prisma.alertas_mayday.count({
        where: { alerta_id: alertaId, estado: "ACTIVO" },
      }),
    ]);

    if (eraAdentro > 0 || maydayActivo > 0) {
      const err: any = new Error(
        `No se puede finalizar la emergencia: hay ${eraAdentro} bombero(s) adentro de Zona Caliente sin egreso y ${maydayActivo} MAYDAY activo(s).`
      );
      err.statusCode = 409;
      throw err;
    }

    const fecha_hora_finalizacion = getLocalDate();
    const duracion = fecha_hora_finalizacion.getTime() - alertaActual.fecha_hora.getTime();
    const alertaActualizada = await this.alertaRepo.actualizarEstadoAlerta(
      alertaId,
      estadoFinalizado.id,
      fecha_hora_finalizacion,
      duracion
    );

    const payload = {
      ...alertaActualizada,
      fecha_hora: formatToARTString(alertaActualizada.fecha_hora),
      fecha_hora_finalizacion: formatToARTString(alertaActualizada.fecha_hora_finalizacion),
    };

    emitToAlerta(alertaId, "alerta:finalizada", payload, [alertaActualizada.cuartel_id]);
    emitToCuartel(alertaActualizada.cuartel_id, "alerta:actualizada", payload);
    return payload;
  };

  limpiarTodo = async (ctx: CuartelRequestContext) => {
    return await this.alertaRepo.limpiarTodo(ctx.activeCuartelId);
  };
}
