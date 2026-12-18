import { NotificacionesRepositorio } from "./notificaciones.repository";
import { registrarTokenDTO } from "./DTO/notificaciones_DTO";

export interface PushGenericoPayload {
  title: string;
  body: string;
  sound?: string | null;
  priority?: "default" | "normal" | "high";
  channelId?: string;
  data?: Record<string, any>;
}

export class NotificacionesService {
  private repositorio = new NotificacionesRepositorio();

  async registrarToken(data: registrarTokenDTO) {
    return await this.repositorio.guardarToken(data);
  }

  async obtenerTokensPorUsuarioId(usuarioId: string) {
    return await this.repositorio.obtenerTokensPorUsuarioId(usuarioId);
  }

  private async dispatchExpoPush(messages: any[], contextTag: string) {
    if (!messages || messages.length === 0) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
      };

      const expoAccessToken = process.env.EXPO_ACCESS_TOKEN?.trim();
      if (expoAccessToken) {
        headers["Authorization"] = `Bearer ${expoAccessToken}`;
      }

      let response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers,
        body: JSON.stringify(messages),
      });

      let data = await response.json();

      if (data.errors?.some((e: any) => e.code === "AUTHENTICATION_ERROR")) {
        console.warn(`⚠️ [${contextTag}] Token Expo inválido, reintentando sin Authorization...`);
        delete headers["Authorization"];
        response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers,
          body: JSON.stringify(messages),
        });
        data = await response.json();
      }

      return data;
    } catch (error) {
      console.error(`❌ [${contextTag}] Error enviando push notification:`, error);
      return null;
    }
  }

  async enviarPushGenerico(usuariosIds: string[], payload: PushGenericoPayload) {
    const tokens = await this.repositorio.obtenerTokensPorUsuarios(usuariosIds);
    if (!tokens || tokens.length === 0) return null;

    const messages = tokens.map((token) => ({
      to: token,
      title: payload.title,
      body: payload.body,
      sound: payload.sound !== undefined ? payload.sound : "default",
      priority: payload.priority || "high",
      channelId: payload.channelId || "emergency",
      data: payload.data || {},
    }));

    return await this.dispatchExpoPush(messages, payload.channelId || "PushGenerico");
  }

  async enviarPushCheckListSemanal(usuariosIds: string[], payload: any) {
    const tokens = await this.repositorio.obtenerTokensPorUsuarios(usuariosIds);
    if (!tokens || tokens.length === 0) return null;

    const messages = tokens.map((token) => ({
      to: token,
      title: payload.title || "CONTROL SEMANAL",
      body: payload.body || "COMPLETE EL CONTROL SEMANAL DEL CUARTEL",
      data: { id: payload.id },
    }));

    return await this.dispatchExpoPush(messages, "ChecklistSemanal");
  }

  async enviarPush(usuariosIds: string[], payload: any) {
    const tokens = await this.repositorio.obtenerTokensPorUsuarios(usuariosIds);
    if (!tokens || tokens.length === 0) return null;

    const subcatName =
      payload.sub_categoria_alerta_id === "1"
        ? "INCENDIO ESTRUCTURAL"
        : payload.sub_categoria_alerta_id === "2"
          ? "RESCATE AUTOMOVIL"
          : payload.sub_categoria_alerta_id;

    const messages = tokens.map((token) => ({
      to: token,
      title: payload.title || subcatName,
      body: payload.body || `Ubicación: ${payload.ubicacion}`,
      sound: (payload.silent ? null : "siren.mp3") as any,
      priority: (payload.silent ? "normal" : "high") as any,
      channelId: payload.silent ? "default" : "emergency",
      data: { alertaId: payload.id, silent: !!payload.silent },
    }));

    return await this.dispatchExpoPush(messages, "Alerta");
  }
}
