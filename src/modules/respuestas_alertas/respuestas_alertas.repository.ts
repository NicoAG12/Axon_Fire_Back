import { prisma } from "../../lib/prisma";
import { crearRespuestaAlertaDTO, modificarRespuestaAlertaDTO } from "./DTO/respuestas_alertas_DTO";
import { modalidad_respuesta, tipos_comunicacion } from "@prisma/client";
import { estimateEtaMinutes, haversineMeters } from "../../lib/geo";
import { emitToAlerta, emitToCuartel } from "../../realtime/socket";

export class RespuestasAlertasRepositorio {
  async crearRespuestaAlerta(data: crearRespuestaAlertaDTO) {
    return await prisma.respuestas_alertas.create({
      data: {
        alerta_id: data.alerta_id,
        usuario_id: data.usuario_id,
        estado_respuesta: data.estado_respuesta,
        modalidad_respuesta: (data.modalidad_respuesta || "CUARTEL") as modalidad_respuesta,
        latitud_respuesta: data.latitud_respuesta ?? null,
        longitud_respuesta: data.longitud_respuesta ?? null,
        eta_minutos: data.eta_minutos ?? null,
        movil_asignado_id: data.movil_asignado_id ?? null,
        origen_offline: Boolean(data.origen_offline),
        fecha_hora: new Date(data.fecha_hora),
      },
    });
  }

  async obtenerRespuestasPorAlerta(id_alerta: string) {
    return await prisma.respuestas_alertas.findMany({
      where: { alerta_id: id_alerta },
      include: {
        movilAsignado: {
          select: { id: true, nombre_camion: true },
        },
        usuarioId: {
          select: {
            nombre_usuario: true,
            rol: true,
            cuartel_id: true,
            cuartel: { select: { id: true, nombre: true, codigo: true } },
            bombero: {
              select: {
                nombre: true,
                rangoBombero: true,
                apellido: true,
              },
            },
          },
        },
      },
    });
  }

  async obtenerRespuestaAlertaPorId(id: string) {
    return await prisma.respuestas_alertas.findUnique({
      where: { id },
      include: {
        alertaId: true,
        usuarioId: {
          select: {
            nombre_usuario: true,
            bombero: { select: { nombre: true } },
          },
        },
      },
    });
  }

  async actualizarRespuestaAlerta(id: string, data: Partial<modificarRespuestaAlertaDTO>) {
    return await prisma.respuestas_alertas.update({
      where: { id },
      data: {
        ...(data.estado_respuesta !== undefined ? { estado_respuesta: data.estado_respuesta } : {}),
        ...(data.modalidad_respuesta !== undefined ? { modalidad_respuesta: data.modalidad_respuesta } : {}),
        ...(data.movil_asignado_id !== undefined ? { movil_asignado_id: data.movil_asignado_id } : {}),
      },
    });
  }

  async eliminarRespuestaAlerta(id: string) {
    return await prisma.respuestas_alertas.delete({ where: { id } });
  }

  async contarAsistenciasPorAlerta(alertaId: string) {
    return await prisma.respuestas_alertas.count({
      where: { alerta_id: alertaId, estado_respuesta: "ACEPTADO" },
    });
  }

  async transaccionResponderAviso(
    alertaId: string,
    usuarioId: string,
    data: modificarRespuestaAlertaDTO
  ) {
    const alertaRef = await prisma.alerta.findUnique({
      where: { id: alertaId },
      include: { cuartel: true },
    });
    if (!alertaRef) {
      throw new Error("Alerta no encontrada");
    }

    const modalidad: modalidad_respuesta =
      data.modalidad_respuesta === "DIRECTO" ? "DIRECTO" : "CUARTEL";
    let etaCalculado = data.eta_minutos ?? null;
    let recomendacionModalidad: "CUARTEL" | "DIRECTO" | null = null;

    if (
      typeof data.latitud_respuesta === "number" &&
      typeof data.longitud_respuesta === "number"
    ) {
      const distCuartel = alertaRef.cuartel
        ? haversineMeters(
            data.latitud_respuesta,
            data.longitud_respuesta,
            alertaRef.cuartel.latitud,
            alertaRef.cuartel.longitud
          )
        : null;
      const distIncidente =
        alertaRef.latitud != null && alertaRef.longitud != null
          ? haversineMeters(
              data.latitud_respuesta,
              data.longitud_respuesta,
              alertaRef.latitud,
              alertaRef.longitud
            )
          : null;

      if (distIncidente != null && distCuartel != null) {
        recomendacionModalidad =
          distIncidente <= 2500 || distIncidente < distCuartel ? "DIRECTO" : "CUARTEL";
      }

      if (etaCalculado == null) {
        const refDist = modalidad === "DIRECTO" ? distIncidente : distCuartel;
        if (refDist != null) etaCalculado = estimateEtaMinutes(refDist, 42);
      }
    }

    const fechaEvento = data.fecha_hora ? new Date(data.fecha_hora) : new Date();

    const resultado = await prisma.$transaction(async (tx) => {
      const estadoInicial = await tx.estados_alerta.findUnique({ where: { nombre_estado: "PENDIENTE" } });
      const estadoEnCurso = await tx.estados_alerta.findUnique({ where: { nombre_estado: "EN CURSO" } });
      const estadoFinalizado = await tx.estados_alerta.findUnique({ where: { nombre_estado: "FINALIZADO" } });

      if (alertaRef.estado_alerta_id === estadoFinalizado?.id) {
        throw new Error("No se puede responder una alerta ya finalizada");
      }

      const respuestaActual = await tx.respuestas_alertas.findFirst({
        where: { alerta_id: alertaId, usuario_id: usuarioId },
      });

      const payloadRespuesta = {
        estado_respuesta: data.estado_respuesta,
        modalidad_respuesta: modalidad,
        latitud_respuesta: data.latitud_respuesta ?? null,
        longitud_respuesta: data.longitud_respuesta ?? null,
        eta_minutos: etaCalculado,
        movil_asignado_id: data.movil_asignado_id ?? null,
        origen_offline: Boolean(data.origen_offline),
        fecha_hora: fechaEvento,
      };

      const saved = respuestaActual
        ? await tx.respuestas_alertas.update({
            where: { id: respuestaActual.id },
            data: payloadRespuesta,
            include: {
              movilAsignado: { select: { id: true, nombre_camion: true } },
              usuarioId: { select: { id: true, nombre_usuario: true, bombero: true } },
            },
          })
        : await tx.respuestas_alertas.create({
            data: {
              alerta_id: alertaId,
              usuario_id: usuarioId,
              ...payloadRespuesta,
            },
            include: {
              movilAsignado: { select: { id: true, nombre_camion: true } },
              usuarioId: { select: { id: true, nombre_usuario: true, bombero: true } },
            },
          });

      if (
        data.estado_respuesta === "ACEPTADO" &&
        estadoInicial &&
        estadoEnCurso &&
        alertaRef.estado_alerta_id === estadoInicial.id
      ) {
        await tx.alerta.update({
          where: { id: alertaId },
          data: { estado_alerta_id: estadoEnCurso.id },
        });
        await tx.registros_comunicacion.create({
          data: {
            alerta_id: alertaId,
            usuario_id: usuarioId,
            mensaje: `El efectivo confirmó asistencia (${modalidad === "DIRECTO" ? "Directo a Escena" : "Hacia el Cuartel"}). Estado cambiado a En Curso.`,
            tipo_comunicacion: "INFORMACION" as tipos_comunicacion,
            fecha_hora: new Date(),
          },
        });
      }

      return saved;
    });

    emitToAlerta(
      alertaId,
      "respuesta:actualizada",
      {
        alerta_id: alertaId,
        respuesta: resultado,
        recomendacion_modalidad: recomendacionModalidad,
      },
      [alertaRef.cuartel_id]
    );
    emitToCuartel(alertaRef.cuartel_id, "alerta:actualizada", { id: alertaId });

    return {
      ...resultado,
      recomendacion_modalidad: recomendacionModalidad,
    };
  }
}
