import { prisma } from "../../lib/prisma";
import { AgregarInventarioBolsoDTO, ActualizarInventarioBolsoDTO } from "./DTO/bolsos_inventario_DTO";
import { randomUUID } from "crypto";

export class BolsosInventarioRepositorio {
    async agregarInventario(data: AgregarInventarioBolsoDTO) {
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
                const err: any = new Error(`No hay suficiente stock. Disponible: ${herramienta.cantidad_disponible}`);
                err.statusCode = 400;
                throw err;
            }

            const inventario = await tx.bolsos_inventario.create({
                data: {
                    id: randomUUID(),
                    bolso_id: data.bolsoId,
                    herramienta_id: data.herramientaId,
                    cantidad_herramienta: data.cantidad
                },
                include: {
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

    async obtenerPorBolso(bolsoId: string) {
        return await prisma.bolsos_inventario.findMany({
            where: { bolso_id: bolsoId },
            include: {
                herramientaId: true
            }
        });
    }

    async obtenerPorId(id: string) {
        return await prisma.bolsos_inventario.findUnique({
            where: { id },
            include: {
                herramientaId: true
            }
        });
    }

    async actualizar(id: string, data: ActualizarInventarioBolsoDTO) {
        return await prisma.$transaction(async (tx) => {
            const inventario = await tx.bolsos_inventario.findUnique({
                where: { id }
            });
            if (!inventario) {
                const err: any = new Error("Material del bolso no encontrado");
                err.statusCode = 404;
                throw err;
            }

            const nuevaCantidad = data.cantidad !== undefined ? data.cantidad : inventario.cantidad_herramienta;
            if (nuevaCantidad < 1) {
                const err: any = new Error("La cantidad debe ser al menos 1");
                err.statusCode = 400;
                throw err;
            }

            const nuevaHerramientaId = (data as any).herramientaId || inventario.herramienta_id;

            await tx.herramientas.update({
                where: { id: inventario.herramienta_id },
                data: {
                    cantidad_disponible: { increment: inventario.cantidad_herramienta }
                }
            });

            const herramienta = await tx.herramientas.findUnique({ where: { id: nuevaHerramientaId } });
            if (!herramienta || herramienta.cantidad_disponible < nuevaCantidad) {
                const err: any = new Error(`No hay suficiente stock para la actualización. Disponible: ${herramienta?.cantidad_disponible ?? 0}`);
                err.statusCode = 400;
                throw err;
            }

            await tx.herramientas.update({
                where: { id: nuevaHerramientaId },
                data: {
                    cantidad_disponible: { decrement: nuevaCantidad }
                }
            });

            const newInventario = await tx.bolsos_inventario.update({
                where: { id },
                data: {
                    cantidad_herramienta: nuevaCantidad,
                    herramienta_id: nuevaHerramientaId
                },
                include: {
                    herramientaId: true
                }
            });

            return newInventario;
        });
    }

    async eliminar(id: string) {
        return await prisma.$transaction(async (tx) => {
            const inventario = await tx.bolsos_inventario.findUnique({
                where: { id }
            });
            if (!inventario) {
                const err: any = new Error("Material del bolso no encontrado");
                err.statusCode = 404;
                throw err;
            }
            const detalleCount = await tx.checklist_detalle_bolso.count({
                where: { inventario_id: id }
            });
            if (detalleCount > 0) {
                const err: any = new Error("No se puede quitar este material porque tiene checklists de bolso asociados.");
                err.statusCode = 409;
                throw err;
            }
            await tx.herramientas.update({
                where: { id: inventario.herramienta_id },
                data: {
                    cantidad_disponible: { increment: inventario.cantidad_herramienta }
                }
            });
            return await tx.bolsos_inventario.delete({
                where: { id }
            });
        });
    }
}