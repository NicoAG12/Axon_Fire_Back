import { prisma } from "../../lib/prisma";
import { CrearCamionDTO, ActualizarCamionDTO } from "./DTO/camiones_DTO";
import { randomUUID } from "crypto";
import { estado_camion } from "@prisma/client";
import { DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class CamionesRepositorio {
  async obtenerTodos(cuartelId: string | null) {
    return await prisma.camiones.findMany({
      where: cuartelId ? { cuartel_id: cuartelId } : undefined,
      include: {
        cuartel: { select: { id: true, nombre: true, codigo: true } },
      },
      orderBy: { nombre_camion: "asc" },
    });
  }

  async obtenerActivos(cuartelId: string | null) {
    return await prisma.camiones.findMany({
      where: {
        estado: "ACTIVO",
        ...(cuartelId ? { cuartel_id: cuartelId } : {}),
      },
      include: {
        cuartel: { select: { id: true, nombre: true, codigo: true } },
      },
      orderBy: { nombre_camion: "asc" },
    });
  }

  async obtenerPorId(id: string) {
    return await prisma.camiones.findUnique({
      where: { id },
      include: {
        cuartel: { select: { id: true, nombre: true, codigo: true } },
      },
    });
  }

  async crear(data: CrearCamionDTO) {
    const estadoValue: estado_camion = data.estado === "INACTIVO" ? "INACTIVO" : "ACTIVO";
    return await prisma.camiones.create({
      data: {
        id: randomUUID(),
        nombre_camion: data.nombre_camion,
        estado: estadoValue,
        cuartel_id: data.cuartel_id || DEFAULT_CUARTEL_ID,
        especialidad: data.especialidad || null,
        patente: data.patente || null,
      },
    });
  }

  async actualizar(id: string, data: ActualizarCamionDTO) {
    return await prisma.camiones.update({
      where: { id },
      data: {
        ...(data.nombre_camion !== undefined ? { nombre_camion: data.nombre_camion } : {}),
        ...(data.estado !== undefined ? { estado: data.estado as estado_camion } : {}),
        ...(data.especialidad !== undefined ? { especialidad: data.especialidad } : {}),
        ...(data.patente !== undefined ? { patente: data.patente } : {}),
      },
    });
  }

  async eliminar(id: string) {
    return await prisma.$transaction(async (tx) => {
      const [checklistsCount, fluidosCount, despachosCount] = await Promise.all([
        tx.checklist_camiones_diario.count({ where: { camion_id: id } }),
        tx.control_fluidos.count({ where: { camion_id: id } }),
        tx.despacho_unidades.count({ where: { camion_id: id } }),
      ]);
      if (checklistsCount > 0 || fluidosCount > 0 || despachosCount > 0) {
        const err: any = new Error(
          "No se puede eliminar este móvil porque tiene controles diarios, fluidos o despachos asociados. Te recomendamos desactivarlo en su lugar."
        );
        err.statusCode = 409;
        throw err;
      }

      const inventarios = await tx.camiones_inventario.findMany({
        where: { camion_id: id },
      });

      if (inventarios.length > 0) {
        const detalleCount = await tx.checklist_detalle.count({
          where: { inventario_id: { in: inventarios.map((i) => i.id) } },
        });
        if (detalleCount > 0) {
          const err: any = new Error(
            "No se puede eliminar este móvil porque su inventario tiene controles diarios asociados. Te recomendamos desactivarlo en su lugar."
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
      }

      return await tx.camiones.delete({
        where: { id },
      });
    });
  }
}
