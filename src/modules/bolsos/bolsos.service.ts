import { BolsosRepositorio } from "./bolsos.repository";
import { CrearBolsoDTO, ActualizarBolsoDTO } from "./DTO/bolsos_DTO";
import { CuartelRequestContext, DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class BolsosService {
  private repositorio = new BolsosRepositorio();

  async obtenerTodos(cuartelId: string | null) {
    return await this.repositorio.obtenerTodos(cuartelId);
  }

  async obtenerPorId(id: string) {
    return await this.repositorio.obtenerPorId(id);
  }

  async crear(data: CrearBolsoDTO, ctx: CuartelRequestContext) {
    const cuartelId =
      ctx.isSuperAdmin && data.cuartel_id
        ? data.cuartel_id
        : ctx.activeCuartelId || ctx.userCuartelId || DEFAULT_CUARTEL_ID;
    return await this.repositorio.crear({ ...data, cuartel_id: cuartelId });
  }

  async actualizar(id: string, data: ActualizarBolsoDTO, ctx: CuartelRequestContext) {
    const existing = await this.repositorio.obtenerPorId(id);
    if (!existing) throw Object.assign(new Error("Bolso no encontrado"), { code: "P2025" });
    if (!ctx.isSuperAdmin && existing.cuartel_id !== ctx.userCuartelId) {
      throw Object.assign(new Error("No tiene permisos sobre bolsos de otro cuartel"), { statusCode: 403 });
    }
    return await this.repositorio.actualizar(id, data);
  }

  async eliminar(id: string, ctx: CuartelRequestContext) {
    const existing = await this.repositorio.obtenerPorId(id);
    if (!existing) throw Object.assign(new Error("Bolso no encontrado"), { code: "P2025" });
    if (!ctx.isSuperAdmin && existing.cuartel_id !== ctx.userCuartelId) {
      throw Object.assign(new Error("No tiene permisos sobre bolsos de otro cuartel"), { statusCode: 403 });
    }
    return await this.repositorio.eliminar(id);
  }
}
