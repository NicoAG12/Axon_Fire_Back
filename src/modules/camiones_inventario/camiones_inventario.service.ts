import { CamionesInventarioRepositorio } from "./camiones_inventario.repository";
import { AgregarInventarioDTO, ActualizarInventarioDTO } from "./DTO/camiones_inventario_DTO";
import { HerramientasRepositorio } from "../herramientas/herramientas.repository";
import { prisma } from "../../lib/prisma";

interface InventarioItem {
    inventarioId: string;
    herramienta: string;
    cantidad: number;
}

export type InventarioAgrupado = Record<string, InventarioItem[]>;

export class CamionesInventarioService {
    private repositorio = new CamionesInventarioRepositorio();
    private herramientasRepositorio = new HerramientasRepositorio();

    async agregarInventario(data: AgregarInventarioDTO) {
        const [herramienta, camion] = await Promise.all([
            this.herramientasRepositorio.obtenerPorId(data.herramientaId),
            prisma.camiones.findUnique({ where: { id: data.camionId }, select: { id: true, cuartel_id: true } }),
        ]);
        if (!herramienta) {
            throw Object.assign(new Error("Herramienta no encontrada"), { statusCode: 404 });
        }
        if (!camion) {
            throw Object.assign(new Error("Camión no encontrado"), { statusCode: 404 });
        }
        if (herramienta.cuartel_id !== camion.cuartel_id) {
            throw Object.assign(new Error("La herramienta seleccionada pertenece a otro cuartel."), { statusCode: 400 });
        }
        if (herramienta.cantidad_disponible < data.cantidad) {
            throw Object.assign(new Error("No hay suficiente stock"), { statusCode: 400 });
        }
        return await this.repositorio.agregarInventario(data);
    }

    async obtenerPorCamion(camionId: string) {
        return await this.repositorio.obtenerPorCamion(camionId);
    }

    async obtenerPorCamionAgrupado(camionId: string): Promise<InventarioAgrupado> {
        const inventarios = await this.repositorio.obtenerPorCamion(camionId);
        const agrupado: InventarioAgrupado = {};

        for (const item of inventarios) {
            const nombreSector = item.sectorId.nombre_sector;
            if (!agrupado[nombreSector]) {
                agrupado[nombreSector] = [];
            }
            agrupado[nombreSector].push({
                inventarioId: item.id,
                herramienta: item.herramientaId.nombre_herramienta,
                cantidad: item.cantidad_herramienta
            });
        }

        return agrupado;
    }

    async obtenerPorId(id: string) {
        return await this.repositorio.obtenerPorId(id);
    }

    async actualizar(id: string, data: ActualizarInventarioDTO) {
        return await this.repositorio.actualizar(id, data);
    }

    async eliminar(id: string) {
        return await this.repositorio.eliminar(id);
    }

    async eliminarPorCamion(camionId: string) {
        return await this.repositorio.eliminarPorCamion(camionId);
    }
}