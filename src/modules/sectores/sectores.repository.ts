import { prisma } from "../../lib/prisma";
import { CrearSectorDTO, ActualizarSectorDTO } from "./DTO/sectores_DTO";
import { randomUUID } from "crypto";

export class SectoresRepositorio {
    async crear(data: CrearSectorDTO) {
        return await prisma.sectores_camion.create({
            data: {
                id: randomUUID(),
                camion_id: data.camionId,
                nombre_sector: data.nombre_sector
            }
        });
    }

    async obtenerPorCamion(camionId: string) {
        return await prisma.sectores_camion.findMany({
            where: { camion_id: camionId },
            orderBy: { nombre_sector: 'asc' }
        });
    }

    async obtenerPorId(id: string) {
        return await prisma.sectores_camion.findUnique({
            where: { id }
        });
    }

    async actualizar(id: string, data: ActualizarSectorDTO) {
        return await prisma.sectores_camion.update({
            where: { id },
            data: {
                nombre_sector: data.nombre_sector
            }
        });
    }

    async eliminar(id: string) {
        return await prisma.$transaction(async (tx) => {
            const inventarios = await tx.camiones_inventario.findMany({
                where: { sector_id: id }
            });

            if (inventarios.length > 0) {
                const detalleCount = await tx.checklist_detalle.count({
                    where: { inventario_id: { in: inventarios.map((i) => i.id) } }
                });
                if (detalleCount > 0) {
                    const err: any = new Error("No se puede eliminar este compartimento porque sus herramientas tienen controles diarios históricos asociados.");
                    err.statusCode = 409;
                    throw err;
                }

                for (const inv of inventarios) {
                    await tx.herramientas.update({
                        where: { id: inv.herramienta_id },
                        data: { cantidad_disponible: { increment: inv.cantidad_herramienta } }
                    });
                }
            }

            return await tx.sectores_camion.delete({
                where: { id }
            });
        });
    }
}