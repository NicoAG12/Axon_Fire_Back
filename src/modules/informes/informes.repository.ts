import { prisma } from "../../lib/prisma";
import { ActualizarBorradorDTO } from "./DTO/informes_dto";

export class InformesRepositorio {
  async obtenerDatosParaInforme(alertaId: string) {
    return await prisma.alerta.findUnique({
      where: { id: alertaId },
      include: {
        cuartel: true,
        cuartelComandante: true,
        subCategoriaAlerta: {
          include: { categoriaAlerta: true },
        },
        estadoAlerta: true,
        respuestas: {
          where: { estado_respuesta: "ACEPTADO" },
          include: {
            movilAsignado: { select: { id: true, nombre_camion: true } },
            usuarioId: {
              select: {
                cuartel: { select: { codigo: true, nombre: true } },
                bombero: {
                  select: {
                    nombre: true,
                    apellido: true,
                    rangoBombero: { select: { nombre_rol: true } },
                  },
                },
              },
            },
          },
        },
        unidades_despachadas: {
          include: {
            camion: {
              include: {
                cuartel: { select: { nombre: true, codigo: true } },
              },
            },
            tripulacion: {
              include: {
                usuario: {
                  select: {
                    nombre_usuario: true,
                    bombero: { select: { nombre: true, apellido: true } },
                  },
                },
              },
            },
          },
        },
        apoyos_cuarteles: {
          include: {
            cuartel_solicitante: { select: { nombre: true, codigo: true } },
            cuartel_destino: { select: { nombre: true, codigo: true } },
          },
        },
        logs_comando: { orderBy: { fecha_hora: "asc" } },
        registros_zona_caliente: {
          include: {
            usuario: {
              select: {
                nombre_usuario: true,
                bombero: { select: { nombre: true, apellido: true } },
              },
            },
          },
          orderBy: { ingreso_en: "asc" },
        },
        alertas_mayday: {
          include: {
            usuario_afectado: {
              select: {
                nombre_usuario: true,
                bombero: { select: { nombre: true, apellido: true } },
              },
            },
          },
          orderBy: { fecha_hora: "asc" },
        },
        informe: true,
      },
    });
  }

  async obtenerBorradorPorAlerta(alertaId: string) {
    return await prisma.informes_emergencia.findUnique({
      where: { alerta_id: alertaId },
    });
  }

  async crearOObtenerBorrador(alertaId: string, creadoPor: string) {
    return await prisma.informes_emergencia.upsert({
      where: { alerta_id: alertaId },
      create: {
        alerta_id: alertaId,
        creado_por: creadoPor,
      },
      update: {},
    });
  }

  async actualizarBorrador(alertaId: string, datos: ActualizarBorradorDTO) {
    return await prisma.informes_emergencia.update({
      where: { alerta_id: alertaId },
      data: { observaciones_admin: datos.observaciones_admin },
    });
  }

  async actualizarInforme(alertaId: string, data: any, userId: string) {
    return await prisma.informes_emergencia.upsert({
      where: { alerta_id: alertaId },
      create: {
        alerta_id: alertaId,
        creado_por: userId,
        observaciones_admin: data.observaciones_admin,
        ...(data.detalles_propiedad !== undefined ? { detalles_propiedad: data.detalles_propiedad } : {}),
        fecha_creacion: new Date(),
        fecha_actualizacion: new Date(),
      },
      update: {
        observaciones_admin: data.observaciones_admin,
        ...(data.detalles_propiedad !== undefined ? { detalles_propiedad: data.detalles_propiedad } : {}),
        fecha_actualizacion: new Date(),
      },
    });
  }

  async finalizarInforme(alertaId: string) {
    return await prisma.informes_emergencia.update({
      where: { alerta_id: alertaId },
      data: { estado_informe: "FINALIZADO" },
    });
  }
}
