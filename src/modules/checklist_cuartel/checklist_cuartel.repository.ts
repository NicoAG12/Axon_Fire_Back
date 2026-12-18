import { prisma } from "../../lib/prisma";
import { GuardarChecklistCuartelDTO } from "./DTO/checklist_cuartel_DTO";
import { randomUUID } from "crypto";
import { getLocalDate } from "../../lib/utils";
import { DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class ChecklistCuartelRepositorio {
  async crearChecklist(data: GuardarChecklistCuartelDTO, cuartelId?: string) {
    return await prisma.$transaction(async (tx) => {
      const checklist = await tx.checklist_cuartel.create({
        data: {
          id: randomUUID(),
          usuario_id: data.usuarioId,
          cuartel_id: cuartelId || DEFAULT_CUARTEL_ID,
          fecha_control: getLocalDate(),
        },
      });

      const detalles = data.detalles.map((d) => ({
        id: randomUUID(),
        checklist_id: checklist.id,
        herramienta_id: d.herramientaId,
        controlado: d.controlado,
        observaciones: d.observaciones || null,
      }));

      await tx.checklist_detalle_cuartel.createMany({ data: detalles });
      return checklist;
    });
  }

  async obtenerHistorialChecklists(cuartelId: string | null) {
    return await prisma.checklist_cuartel.findMany({
      where: cuartelId ? { cuartel_id: cuartelId } : undefined,
      include: {
        cuartel: { select: { id: true, nombre: true, codigo: true } },
        usuario: {
          select: {
            id: true,
            nombre_usuario: true,
            bombero: { select: { nombre: true, apellido: true } },
          },
        },
        detalles: {
          include: { herramienta: true },
        },
      },
      orderBy: { fecha_control: "desc" },
    });
  }

  async obtenerDetalleChecklist(id: string) {
    return await prisma.checklist_cuartel.findUnique({
      where: { id },
      include: {
        cuartel: { select: { id: true, nombre: true, codigo: true } },
        usuario: {
          select: {
            id: true,
            nombre_usuario: true,
            bombero: { select: { nombre: true, apellido: true } },
          },
        },
        detalles: {
          include: { herramienta: true },
        },
      },
    });
  }
}
