import { prisma } from "../../lib/prisma";
import { AgregarInventarioDTO, ActualizarInventarioDTO } from "./DTO/camiones_inventario_DTO";
import { randomUUID } from "crypto";

export class CamionesInventarioRepositorio {
    async agregarInventario(data: AgregarInventarioDTO) {
        return await prisma.$transaction(async (tx) => {
            const herramienta = await tx.herramientas.findUnique({
                where: { id: data.herramientaId }
            });
            if (!herramienta) {
                const err: any = new Error("Herramienta no encontrada");
                err.statusCode = 404;
                throw err;
            }
            if (herramienta.cantidad_disponible < data.cantidad) {
                const err: any = new Error(`Stock insuficiente. Disponible: ${herramienta.cantidad_disponible}`);
                err.statusCode = 400;
                throw err;
            }

            const inventario = await tx.camiones_inventario.create({
                data: {
                    id: randomUUID(),
                    camion_id: data.camionId,
                    sector_id: data.sectorId,
                    herramienta_id: data.herramientaId,
                    cantidad_herramienta: data.cantidad
                },
                include: {
                    sectorId: true,
                    herramientaId: true
                }
            });
            await tx.herramientas.update({
                where: { id: data.herramientaId },
                data: {
                    cantidad_disponible: { decrement: data.cantidad }
                }
            });
            return inventario;
        });
    }

    async obtenerPorCamion(camionId: string) {
        return await prisma.camiones_inventario.findMany({
            where: { camion_id: camionId },
            include: {
                sectorId: true,
                herramientaId: true
            }
        });
    }

    async obtenerPorId(id: string) {
        return await prisma.camiones_inventario.findUnique({
            where: { id },
            include: {
                sectorId: true,
                herramientaId: true
            }
        });
    }

    async actualizar(id: string, data: ActualizarInventarioDTO) {
        return await prisma.$transaction(async (tx) => {
            const inventario = await tx.camiones_inventario.findUnique({
                where: { id }
            });
            if (!inventario) {
                const err: any = new Error("Registro de inventario no encontrado");
                err.statusCode = 404;
                throw err;
            }

            const nuevaCantidad = data.cantidad !== undefined ? data.cantidad : inventario.cantidad_herramienta;
            if (nuevaCantidad < 1) {
                const err: any = new Error("La cantidad debe ser al menos 1");
                err.statusCode = 400;
                throw err;
            }

            const diff = nuevaCantidad - inventario.cantidad_herramienta;
            if (diff > 0) {
                const herramienta = await tx.herramientas.findUnique({
                    where: { id: inventario.herramienta_id }
                });
                if (!herramienta || herramienta.cantidad_disponible < diff) {
                    const err: any = new Error(`Stock insuficiente para aumentar cantidad. Disponible: ${herramienta?.cantidad_disponible ?? 0}`);
                    err.statusCode = 400;
                    throw err;
                }
                await tx.herramientas.update({
                    where: { id: inventario.herramienta_id },
                    data: { cantidad_disponible: { decrement: diff } }
                });
            } else if (diff < 0) {
                await tx.herramientas.update({
                    where: { id: inventario.herramienta_id },
                    data: { cantidad_disponible: { increment: Math.abs(diff) } }
                });
            }

            return await tx.camiones_inventario.update({
                where: { id },
                data: {
                    cantidad_herramienta: nuevaCantidad
                },
                include: {
                    sectorId: true,
                    herramientaId: true
                }
            });
        });
    }

    async eliminar(id: string) {
        return await prisma.$transaction(async (tx) => {
            const inventario = await tx.camiones_inventario.findUnique({
                where: { id }
            });
            if (!inventario) {
                const err: any = new Error("Registro de inventario no encontrado");
                err.statusCode = 404;
                throw err;
            }
            const detalleCount = await tx.checklist_detalle.count({
                where: { inventario_id: id }
            });
            if (detalleCount > 0) {
                const err: any = new Error("No se puede quitar esta herramienta porque ya fue registrada en checklists diarios.");
                err.statusCode = 409;
                throw err;
            }
            await tx.herramientas.update({
                where: { id: inventario.herramienta_id },
                data: {
                    cantidad_disponible: { increment: inventario.cantidad_herramienta }
                }
            });
            return await tx.camiones_inventario.delete({
                where: { id }
            });
        });
    }

    async eliminarPorCamion(camionId: string) {
        return await prisma.camiones_inventario.deleteMany({
            where: { camion_id: camionId }
        });
    }
}