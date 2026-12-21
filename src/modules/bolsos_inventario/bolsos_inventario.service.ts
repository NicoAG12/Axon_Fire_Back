import { BolsosInventarioRepositorio } from "./bolsos_inventario.repository";
import { AgregarInventarioBolsoDTO, ActualizarInventarioBolsoDTO } from "./DTO/bolsos_inventario_DTO";
import { HerramientasRepositorio } from "../herramientas/herramientas.repository";
import { prisma } from "../../lib/prisma";

export class BolsosInventarioService {
    private repositorio = new BolsosInventarioRepositorio();
    private herramientasRepositorio = new HerramientasRepositorio();

    async agregarInventario(data: AgregarInventarioBolsoDTO) {
        const [herramienta, bolso] = await Promise.all([
            this.herramientasRepositorio.obtenerPorId(data.herramientaId),
            prisma.bolsos.findUnique({ where: { id: data.bolsoId }, select: { id: true, cuartel_id: true } }),
        ]);
        if (!herramienta) {
            throw Object.assign(new Error("Herramienta no encontrada"), { statusCode: 404 });
        }
        if (!bolso) {
            throw Object.assign(new Error("Bolso no encontrado"), { statusCode: 404 });
        }
        if (herramienta.cuartel_id !== bolso.cuartel_id) {
            throw Object.assign(new Error("La herramienta seleccionada pertenece a otro cuartel."), { statusCode: 400 });
        }
        if (herramienta.cantidad_disponible < data.cantidad) {
            throw Object.assign(new Error("No hay suficiente stock"), { statusCode: 400 });
        }
        return await this.repositorio.agregarInventario(data);
    }

    async obtenerPorBolso(bolsoId: string) {
        return await this.repositorio.obtenerPorBolso(bolsoId);
    }

    async obtenerPorId(id: string) {
        return await this.repositorio.obtenerPorId(id);
    }

    async actualizar(id: string, data: ActualizarInventarioBolsoDTO) {
        return await this.repositorio.actualizar(id, data);
    }

    async eliminar(id: string) {
        return await this.repositorio.eliminar(id);
    }
}