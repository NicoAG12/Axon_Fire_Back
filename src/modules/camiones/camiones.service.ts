import { CamionesRepositorio } from "./camiones.repository";
import { CrearCamionDTO, ActualizarCamionDTO } from "./DTO/camiones_DTO";
import { CuartelRequestContext, DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";

export class CamionesService {
  private repositorio = new CamionesRepositorio();

  async obtenerTodos(cuartelId: string | null) {
    return await this.repositorio.obtenerTodos(cuartelId);
  }

  async obtenerActivos(cuartelId: string | null) {
    return await this.repositorio.obtenerActivos(cuartelId);
  }

  async obtenerPorId(id: string) {
    return await this.repositorio.obtenerPorId(id);
  }

  async crear(data: CrearCamionDTO, ctx: CuartelRequestContext) {
    const cuartelId =
      ctx.isSuperAdmin && data.cuartel_id
        ? data.cuartel_id
        : ctx.activeCuartelId || ctx.userCuartelId || DEFAULT_CUARTEL_ID;
    return await this.repositorio.crear({ ...data, cuartel_id: cuartelId });
  }

  async actualizar(id: string, data: ActualizarCamionDTO, ctx: CuartelRequestContext) {
    const existing = await this.repositorio.obtenerPorId(id);
    if (!existing) throw Object.assign(new Error("Camión no encontrado"), { code: "P2025" });
    if (!ctx.isSuperAdmin && existing.cuartel_id !== ctx.userCuartelId) {
      throw Object.assign(new Error("No tiene permisos sobre vehículos de otro cuartel"), { statusCode: 403 });
    }
    return await this.repositorio.actualizar(id, data);
  }

  async eliminar(id: string, ctx: CuartelRequestContext) {
    const existing = await this.repositorio.obtenerPorId(id);
    if (!existing) throw Object.assign(new Error("Camión no encontrado"), { code: "P2025" });
    if (!ctx.isSuperAdmin && existing.cuartel_id !== ctx.userCuartelId) {
      throw Object.assign(new Error("No tiene permisos sobre vehículos de otro cuartel"), { statusCode: 403 });
    }
    return await this.repositorio.eliminar(id);
  }
}
