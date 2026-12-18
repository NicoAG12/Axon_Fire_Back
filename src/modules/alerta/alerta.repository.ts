import { prisma } from "../../lib/prisma";
import { crearAlertaDTO, crearAlertaConNotificacionDTO } from "./DTO/crear_alerta_dto";
import { randomUUID } from "crypto";
import { tipos_respuesta } from "@prisma/client";
import { getLocalDate, parseARTDate } from "../../lib/utils";
import { buildAlertaScopeWhere, CuartelRequestContext, DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";
import { evaluarAptitudFlota } from "../despacho/readiness.helper";

const alertaIncludeFull = {
  estadoAlerta: true,
  subCategoriaAlerta: {
    include: { categoriaAlerta: true },
  },
  cuartel: {
    select: { id: true, nombre: true, codigo: true, ciudad: true, latitud: true, longitud: true },
  },
  cuartelComandante: {
    select: { id: true, nombre: true, codigo: true },
  },
  unidades_despachadas: {
    include: {
      camion: true,
      tripulacion: {
        include: {
          usuario: { select: { id: true, nombre_usuario: true, bombero: true } },
        },
      },
    },
  },
  apoyos_cuarteles: {
    include: {
      cuartel_solicitante: { select: { id: true, nombre: true, codigo: true } },
      cuartel_destino: { select: { id: true, nombre: true, codigo: true } },
    },
  },
  alertas_mayday: {
    where: { estado: "ACTIVO" as const },
    include: {
      usuario_afectado: { select: { id: true, nombre_usuario: true, bombero: true } },
    },
  },
  registros_zona_caliente: {
    where: { estado: { in: ["ADENTRO" as const, "RESERVA" as const, "MAYDAY" as const] } },
    select: { id: true, usuario_id: true, estado: true, alerta_reserva_en: true },
  },
};

export class AlertaRepositorio {
  async crearAlerta(data: crearAlertaDTO, cuartelId: string) {
    return await prisma.alerta.create({
      data: {
        id: randomUUID(),
        sub_categoria_alerta_id: data.sub_categoria_alerta_id,
        ubicacion: data.ubicacion,
        latitud: data.latitud,
        longitud: data.longitud,
        observaciones: data.observaciones,
        fecha_hora: parseARTDate(data.fecha_hora),
        estado_alerta_id: data.estado_alerta_id,
        prioridad: data.prioridad || "MEDIA",
        usuario_alta_alerta: data.usuario_alta_alerta,
        cuartel_id: cuartelId,
        cuartel_comandante_id: cuartelId,
      },
    });
  }

  async crearAlertaCompletaTx(
    dataAlerta: crearAlertaConNotificacionDTO,
    idsBomberos: string[],
    idEstadoInicial: string,
    cuartelId: string,
    creatorId?: string,
    estadoCreador?: string
  ) {
    const evalMap = dataAlerta.unidadesIds?.length
      ? new Map((await evaluarAptitudFlota(cuartelId)).map((u) => [u.camion_id, u]))
      : null;

    return await prisma.$transaction(async (tx) => {
      const alerta = await tx.alerta.create({
        data: {
          id: randomUUID(),
          sub_categoria_alerta_id: dataAlerta.sub_categoria_alerta_id,
          ubicacion: dataAlerta.ubicacion,
          latitud: dataAlerta.latitud,
          longitud: dataAlerta.longitud,
          observaciones: dataAlerta.observaciones,
          fecha_hora: getLocalDate(),
          estado_alerta_id: idEstadoInicial,
          prioridad: dataAlerta.prioridad || "MEDIA",
          usuario_alta_alerta: dataAlerta.usuario_alta_alerta,
          cuartel_id: cuartelId,
          cuartel_comandante_id: cuartelId,
          comandante_incidente_nombre: dataAlerta.comandante_incidente_nombre || null,
        },
        include: {
          cuartel: { select: { id: true, nombre: true, codigo: true, ciudad: true } },
          subCategoriaAlerta: { include: { categoriaAlerta: true } },
          estadoAlerta: true,
        },
      });

      const respuestasPendientes = idsBomberos.map((id) => ({
        alerta_id: alerta.id,
        usuario_id: id,
        estado_respuesta: "PENDIENTE" as tipos_respuesta,
        fecha_hora: new Date(),
      }));

      if (respuestasPendientes.length > 0) {
        await tx.respuestas_alertas.createMany({ data: respuestasPendientes });
      }

      if (creatorId && estadoCreador) {
        await tx.respuestas_alertas.create({
          data: {
            alerta_id: alerta.id,
            usuario_id: creatorId,
            estado_respuesta: estadoCreador as tipos_respuesta,
            fecha_hora: new Date(),
          },
        });
      }

      if (dataAlerta.unidadesIds && dataAlerta.unidadesIds.length > 0 && evalMap) {
        for (const camId of dataAlerta.unidadesIds) {
          const ev = evalMap.get(camId);
          if (!ev) continue;
          await tx.despacho_unidades.create({
            data: {
              alerta_id: alerta.id,
              camion_id: camId,
              aptitud_salida: ev.aptitud,
              observaciones_salida:
                ev.bloqueadores[0] || ev.advertencias[0] || "Despacho inicial recomendado",
              despachado_por_id: creatorId || dataAlerta.usuario_alta_alerta,
            },
          });
        }
      }

      return alerta;
    });
  }

  async buscarEstadoPorNombre(nombre: string) {
    return await prisma.estados_alerta.findUnique({ where: { nombre_estado: nombre } });
  }

  async buscarTodosLosBomberosIds(cuartelId?: string | null) {
    const bomberos = await prisma.bomberos.findMany({
      where: cuartelId ? { usuarioId: { cuartel_id: cuartelId, activo: true } } : { usuarioId: { activo: true } },
      select: { usuario_id: true },
    });
    return bomberos.map((b) => b.usuario_id);
  }

  async actualizarEstadoAlerta(
    alertaId: string,
    idEstadoNuevo: string,
    fecha_hora_finalizacion: Date,
    duracion: number
  ) {
    return await prisma.alerta.update({
      where: { id: alertaId },
      data: {
        estado_alerta_id: idEstadoNuevo,
        fecha_hora_finalizacion,
        duracion_total_alerta: duracion,
      },
      include: alertaIncludeFull,
    });
  }

  async buscarAlertaPorFecha(fecha_desde: string, fecha_hasta: string, ctx: CuartelRequestContext) {
    return await prisma.alerta.findMany({
      where: {
        fecha_hora: {
          gte: new Date(fecha_desde),
          lte: new Date(fecha_hasta),
        },
        ...buildAlertaScopeWhere(ctx),
      },
      include: alertaIncludeFull,
      orderBy: { fecha_hora: "desc" },
    });
  }

  async buscarAlertaPorID(id_alerta: string) {
    return await prisma.alerta.findUnique({
      where: { id: id_alerta },
      include: {
        ...alertaIncludeFull,
        logs_comando: { orderBy: { fecha_hora: "desc" } },
      },
    });
  }

  async buscarAlertaPorUsuario(usuario_id: string, ctx: CuartelRequestContext) {
    return await prisma.alerta.findMany({
      where: {
        AND: [
          {
            OR: [
              { usuario_alta_alerta: usuario_id },
              { respuestas: { some: { usuario_id } } },
            ],
          },
          buildAlertaScopeWhere(ctx),
        ],
      },
      include: alertaIncludeFull,
      orderBy: { fecha_hora: "desc" },
    });
  }

  async registrarGeofence(
    alertaId: string,
    params: {
      evento: "ARRIBO_ESCENA" | "REGRESO_BASE";
      movil_id?: string;
      origen?: "GEOFENCE" | "MANUAL" | "AUTOMATICO";
      usuarioId: string;
    }
  ) {
    const now = getLocalDate();
    return await prisma.$transaction(async (tx) => {
      const alertaActual = await tx.alerta.findUnique({ where: { id: alertaId } });
      if (!alertaActual) throw new Error("Alerta no encontrada");

      const dataUpdate: any = {
        origen_tiempos: params.origen || "GEOFENCE",
      };

      if (params.evento === "ARRIBO_ESCENA" && !alertaActual.hora_arribo_escena) {
        dataUpdate.hora_arribo_escena = now;
      }
      if (params.evento === "REGRESO_BASE" && !alertaActual.hora_regreso_base) {
        dataUpdate.hora_regreso_base = now;
      }

      const updated = await tx.alerta.update({
        where: { id: alertaId },
        data: dataUpdate,
        include: alertaIncludeFull,
      });

      if (params.movil_id) {
        await tx.despacho_unidades.updateMany({
          where: { alerta_id: alertaId, camion_id: params.movil_id },
          data:
            params.evento === "ARRIBO_ESCENA"
              ? { arribo_escena_en: now }
              : { regreso_base_en: now },
        });
      }

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: alertaId,
          usuario_id: params.usuarioId,
          mensaje:
            params.evento === "ARRIBO_ESCENA"
              ? `📍 Geofence [${params.origen || "GEOFENCE"}]: Arribo automático registrado en zona de incidente.`
              : `🏁 Geofence [${params.origen || "GEOFENCE"}]: Retorno de unidad registrado en geocerca de base.`,
          tipo_comunicacion: "INFORMACION",
          fecha_hora: now,
        },
      });

      return updated;
    });
  }

  async limpiarTodo(cuartelId?: string | null) {
    const whereScope = cuartelId ? { cuartel_id: cuartelId } : {};
    return await prisma.$transaction(async (tx) => {
      const alerts = await tx.alerta.findMany({ where: whereScope, select: { id: true } });
      const ids = alerts.map((a) => a.id);
      if (ids.length === 0) return { message: "Sin alertas para limpiar" };
      await tx.registros_comunicacion.deleteMany({ where: { alerta_id: { in: ids } } });
      await tx.respuestas_alertas.deleteMany({ where: { alerta_id: { in: ids } } });
      await tx.alerta.deleteMany({ where: { id: { in: ids } } });
      return { message: "Todo limpio", cantidad: ids.length };
    });
  }
}
