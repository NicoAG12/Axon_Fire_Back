import { prisma } from "../../lib/prisma";
import { CrearBolsoDTO, ActualizarBolsoDTO } from "./DTO/bolsos_DTO";
import { randomUUID } from "crypto";
import { estado_camion } from "@prisma/client";
import { DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class BolsosRepositorio {
  async obtenerTodos(cuartelId: string | null) {
    return await prisma.bolsos.findMany({
      where: cuartelId ? { cuartel_id: cuartelId } : undefined,
      include: {
        camionId: { select: { id: true, nombre_camion: true } },
        cuartel: { select: { id: true, nombre: true, codigo: true } },
      },
      orderBy: { nombre_bolso: "asc" },
    });
  }

  async obtenerPorId(id: string) {
    return await prisma.bolsos.findUnique({
      where: { id },
      include: {
        camionId: { select: { id: true, nombre_camion: true } },
      },
    });
  }

  async crear(data: CrearBolsoDTO) {
    const estadoValue: estado_camion = data.estado === "INACTIVO" ? "INACTIVO" : "ACTIVO";
    return await prisma.bolsos.create({
      data: {
        id: randomUUID(),
        nombre_bolso: data.nombre_bolso,
        estado: estadoValue,
        cuartel_id: data.cuartel_id || DEFAULT_CUARTEL_ID,
        camion_id: data.camion_id || null,
      },
    });
  }

  async actualizar(id: string, data: ActualizarBolsoDTO) {
    return await prisma.bolsos.update({
      where: { id },
      data: {
        ...(data.nombre_bolso !== undefined ? { nombre_bolso: data.nombre_bolso } : {}),
        ...(data.estado !== undefined ? { estado: data.estado as estado_camion } : {}),
        ...(data.camion_id !== undefined ? { camion_id: data.camion_id } : {}),
      },
    });
  }

  async eliminar(id: string) {
    return await prisma.$transaction(async (tx) => {
      const checklistsCount = await tx.checklist_bolsos_emergencia.count({ where: { bolso_id: id } });
      if (checklistsCount > 0) {
        const err: any = new Error(
          "No se puede eliminar este bolso porque tiene controles históricos asociados. Te recomendamos desactivarlo en su lugar."
        );
        err.statusCode = 409;
        throw err;
      }

      const inventarios = await tx.bolsos_inventario.findMany({ where: { bolso_id: id } });
      if (inventarios.length > 0) {
        const detalleCount = await tx.checklist_detalle_bolso.count({
          where: { inventario_id: { in: inventarios.map((i) => i.id) } },
        });
        if (detalleCount > 0) {
          const err: any = new Error(
            "No se puede eliminar este bolso porque tiene controles históricos asociados. Te recomendamos desactivarlo en su lugar."
          );
          err.statusCode = 409;
          throw err;
        }

        for (const inv of inventarios) {
          await tx.herramientas.update({
            where: { id: inv.herramienta_id },
            data: { cantidad_disponible: { increment: inv.cantidad_herramienta } },
          });
        }
        await tx.bolsos_inventario.deleteMany({ where: { bolso_id: id } });
      }

      return await tx.bolsos.delete({ where: { id } });
    });
  }
}
