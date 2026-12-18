import { prisma } from "../../lib/prisma";
import { CrearHerramientaDTO, ActualizarHerramientaDTO } from "./DTO/herramientas_DTO";
import { randomUUID } from "crypto";
import { DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class HerramientasRepositorio {
  async obtenerTodos(cuartelId: string | null) {
    return await prisma.herramientas.findMany({
      where: cuartelId ? { cuartel_id: cuartelId } : undefined,
      include: {
        cuartel: { select: { id: true, nombre: true, codigo: true } },
      },
      orderBy: { nombre_herramienta: "asc" },
    });
  }

  async obtenerPorId(id: string) {
    return await prisma.herramientas.findUnique({ where: { id } });
  }

  async crear(data: CrearHerramientaDTO) {
    return await prisma.herramientas.create({
      data: {
        id: randomUUID(),
        nombre_herramienta: data.nombre_herramienta,
        cantidad_disponible: data.cantidad_disponible,
        cuartel_id: data.cuartel_id || DEFAULT_CUARTEL_ID,
        categoria_operativa: data.categoria_operativa || null,
      },
    });
  }

  async actualizar(id: string, data: ActualizarHerramientaDTO) {
    return await prisma.herramientas.update({
      where: { id },
      data,
    });
  }

  async eliminar(id: string) {
    return await prisma.herramientas.delete({ where: { id } });
  }

  async actualizarStock(id: string, cantidad: number) {
    return await prisma.herramientas.update({
      where: { id },
      data: { cantidad_disponible: cantidad },
    });
  }
}
