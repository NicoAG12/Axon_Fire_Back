import { HerramientasRepositorio } from "./herramientas.repository";
import { CrearHerramientaDTO, ActualizarHerramientaDTO } from "./DTO/herramientas_DTO";
import { CuartelRequestContext, DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class HerramientasService {
  private repositorio = new HerramientasRepositorio();

  async obtenerTodos(cuartelId: string | null) {
    return await this.repositorio.obtenerTodos(cuartelId);
  }

  async obtenerPorId(id: string) {
    return await this.repositorio.obtenerPorId(id);
  }

  async crear(data: CrearHerramientaDTO, ctx: CuartelRequestContext) {
    const cuartelId =
      ctx.isSuperAdmin && data.cuartel_id
        ? data.cuartel_id
        : ctx.activeCuartelId || ctx.userCuartelId || DEFAULT_CUARTEL_ID;
    return await this.repositorio.crear({ ...data, cuartel_id: cuartelId });
  }

  async actualizar(id: string, data: ActualizarHerramientaDTO, ctx: CuartelRequestContext) {
    const existing = await this.repositorio.obtenerPorId(id);
    if (!existing) throw Object.assign(new Error("Herramienta no encontrada"), { code: "P2025" });
    if (!ctx.isSuperAdmin && existing.cuartel_id !== ctx.userCuartelId) {
      throw Object.assign(new Error("No tiene permisos sobre equipamiento de otro cuartel"), { statusCode: 403 });
    }
    return await this.repositorio.actualizar(id, data);
  }

  async eliminar(id: string, ctx: CuartelRequestContext) {
    const existing = await this.repositorio.obtenerPorId(id);
    if (!existing) throw Object.assign(new Error("Herramienta no encontrada"), { code: "P2025" });
    if (!ctx.isSuperAdmin && existing.cuartel_id !== ctx.userCuartelId) {
      throw Object.assign(new Error("No tiene permisos sobre equipamiento de otro cuartel"), { statusCode: 403 });
    }
    return await this.repositorio.eliminar(id);
  }

  async actualizarStock(id: string, cantidad: number) {
    return await this.repositorio.actualizarStock(id, cantidad);
  }
}
