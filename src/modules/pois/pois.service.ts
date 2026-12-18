import { PoisRepository } from "./pois.repository";
import { CrearPoiDTO, ActualizarPoiDTO } from "./DTO/pois_dto";
import { categoria_poi } from "@prisma/client";
import { CuartelRequestContext, DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";
import { emitProvincialAll } from "../../realtime/socket";

export class PoisService {
  private repositorio = new PoisRepository();

  async crearPoi(data: CrearPoiDTO, ctx: CuartelRequestContext) {
    const latitudValida = data.latitud >= -90 && data.latitud <= 90;
    const longitudValida = data.longitud >= -180 && data.longitud <= 180;

    if (!latitudValida || !longitudValida) {
      throw new Error("Latitud debe estar entre -90 y 90, y longitud entre -180 y 180");
    }

    const cuartelId = ctx.activeCuartelId || ctx.userCuartelId || DEFAULT_CUARTEL_ID;
    const created = await this.repositorio.crearPoi(data, ctx.id_usuario, cuartelId);
    emitProvincialAll("poi:actualizado", { tipo: "CREAR", poi: created });
    return created;
  }

  async obtenerPois(ctx: CuartelRequestContext, categoria?: categoria_poi) {
    return await this.repositorio.obtenerPois(ctx.activeCuartelId, categoria);
  }

  async actualizarPoi(id: string, data: ActualizarPoiDTO, ctx: CuartelRequestContext) {
    const poi = await this.repositorio.buscarPoiPorId(id);
    if (!poi) throw new Error("POI no encontrado");
    if (!ctx.isSuperAdmin && poi.cuartel_id && poi.cuartel_id !== ctx.userCuartelId) {
      throw new Error("Solo el cuartel creador o Comando Provincial puede editar este POI");
    }
    const updated = await this.repositorio.actualizarPoi(id, data);
    emitProvincialAll("poi:actualizado", { tipo: "ACTUALIZAR", poi: updated });
    return updated;
  }

  async eliminarPoi(id: string, ctx: CuartelRequestContext) {
    const poi = await this.repositorio.buscarPoiPorId(id);
    if (!poi) throw new Error("POI no encontrado");
    if (!ctx.isSuperAdmin && poi.cuartel_id && poi.cuartel_id !== ctx.userCuartelId) {
      throw new Error("Solo el cuartel creador o Comando Provincial puede eliminar este POI");
    }
    const removed = await this.repositorio.eliminarPoi(id);
    emitProvincialAll("poi:actualizado", { tipo: "ELIMINAR", poi: removed });
    return removed;
  }
}
