import { origen_mayday, estado_mayday } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { CuartelRequestContext } from '../../lib/cuartelScope';
import { emitToAlerta, emitToCuartel, emitProvincialAll } from '../../realtime/socket';
import { NotificacionesService } from '../notificaciones/notificaciones.service';

export class EscenaService {
  private notiService = new NotificacionesService();

  private static enrichRegistroEra(r: any, nowMs: number) {
    const ingresoMs = new Date(r.ingreso_en).getTime();
    const totalMs = Math.max(1, r.autonomia_min) * 60 * 1000;
    const reservaMs = new Date(r.alerta_reserva_en).getTime();
    const segundosRestantesTotal = Math.max(0, Math.floor((ingresoMs + totalMs - nowMs) / 1000));
    const segundosHastaReserva = Math.max(0, Math.floor((reservaMs - nowMs) / 1000));
    return {
      ...r,
      segundos_restantes_total: r.estado === 'EGRESADO' ? 0 : segundosRestantesTotal,
      segundos_hasta_reserva: r.estado === 'EGRESADO' ? 0 : segundosHastaReserva,
      en_reserva: r.estado === 'RESERVA' || (r.estado === 'ADENTRO' && nowMs >= reservaMs),
      aire_vencido: r.estado !== 'EGRESADO' && nowMs >= ingresoMs + totalMs,
    };
  }

  obtenerEstadoEscena = async (alertaId: string) => {
    const alerta = await prisma.alerta.findUnique({
      where: { id: alertaId },
      select: {
        id: true,
        ubicacion: true,
        cuartel_id: true,
        zona_caliente_estado: true,
        zona_caliente_activada_en: true,
        zona_caliente_controlada_en: true,
        hora_arribo_escena: true,
        hora_regreso_base: true,
      },
    });
    if (!alerta) throw new Error('Alerta no encontrada');

    const [registrosRaw, maydays] = await Promise.all([
      prisma.registros_zona_caliente.findMany({
        where: { alerta_id: alertaId },
        include: {
          usuario: {
            select: {
              id: true,
              nombre_usuario: true,
              bombero: { include: { rangoBombero: true } },
            },
          },
        },
        orderBy: { ingreso_en: 'desc' },
      }),
      prisma.alertas_mayday.findMany({
        where: { alerta_id: alertaId },
        include: {
          usuario_afectado: { select: { id: true, nombre_usuario: true, bombero: true } },
          reportado_por: { select: { id: true, nombre_usuario: true, bombero: true } },
        },
        orderBy: { fecha_hora: 'desc' },
      }),
    ]);

    const nowMs = Date.now();
    const registros_era = registrosRaw.map((r) => EscenaService.enrichRegistroEra(r, nowMs));
    const adentroCount = registros_era.filter((r) => r.estado !== 'EGRESADO').length;
    const maydayActivoCount = maydays.filter((m) => m.estado === 'ACTIVO').length;

    return {
      alerta,
      registros_era,
      maydays,
      efectivos_adentro_count: adentroCount,
      maydays_activos_count: maydayActivoCount,
      puede_desactivar_zona: adentroCount === 0 && maydayActivoCount === 0,
      puede_finalizar_alerta: adentroCount === 0 && maydayActivoCount === 0,
    };
  };

  gestionarZonaCaliente = async (
    alertaId: string,
    action: 'ACTIVAR' | 'CONTROLAR' | 'REABRIR',
    ctx: CuartelRequestContext
  ) => {
    const alerta = await prisma.alerta.findUnique({ where: { id: alertaId } });
    if (!alerta) throw new Error('Alerta no encontrada');

    if (action === 'CONTROLAR') {
      const [adentro, maydays] = await Promise.all([
        prisma.registros_zona_caliente.count({
          where: { alerta_id: alertaId, estado: { in: ['ADENTRO', 'RESERVA', 'MAYDAY'] } },
        }),
        prisma.alertas_mayday.count({
          where: { alerta_id: alertaId, estado: 'ACTIVO' },
        }),
      ]);
      if (adentro > 0 || maydays > 0) {
        const err: any = new Error(
          `No se puede cerrar la Zona Caliente: quedan ${adentro} efectivo(s) adentro sin registrar egreso y ${maydays} MAYDAY activo(s).`
        );
        err.statusCode = 409;
        throw err;
      }
    }

    const nuevoEstado = action === 'CONTROLAR' ? 'CONTROLADA' : 'ACTIVA';
    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.alerta.update({
        where: { id: alertaId },
        data: {
          zona_caliente_estado: nuevoEstado,
          ...(action !== 'CONTROLAR'
            ? { zona_caliente_activada_en: alerta.zona_caliente_activada_en || new Date() }
            : { zona_caliente_controlada_en: new Date() }),
        },
      });

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: alertaId,
          usuario_id: ctx.id_usuario,
          mensaje:
            action === 'CONTROLAR'
              ? 'Zona Caliente marcada como CONTROLADA / Desmovilizada.'
              : 'Zona Caliente ACTIVADA en escena (Control ERA / Seguridad térmica iniciado).',
          tipo_comunicacion: 'INFORMACION',
          fecha_hora: new Date(),
        },
      });

      return res;
    });

    emitToAlerta(alertaId, 'escena:zona_caliente', {
      alerta_id: alertaId,
      zona_caliente_estado: updated.zona_caliente_estado,
    }, [alerta.cuartel_id]);

    return updated;
  };

  registrarIngresoEra = async (
    alertaId: string,
    params: {
      usuario_id: string;
      pareja_o_sector?: string;
      presion_inicial_bar?: number;
      capacidad_litros?: number;
      consumo_l_min?: number;
      autonomia_min?: number;
      observaciones?: string;
    },
    ctx: CuartelRequestContext
  ) => {
    const alerta = await prisma.alerta.findUnique({ where: { id: alertaId } });
    if (!alerta) throw new Error('Alerta no encontrada');

    const yaAdentro = await prisma.registros_zona_caliente.findFirst({
      where: {
        alerta_id: alertaId,
        usuario_id: params.usuario_id,
        estado: { in: ['ADENTRO', 'RESERVA', 'MAYDAY'] },
      },
    });
    if (yaAdentro) {
      throw new Error('Este efectivo ya figura ADENTRO de Zona Caliente con un cilindro activo.');
    }

    const presionBar = Number(params.presion_inicial_bar || 300);
    const capacidadL = Number(params.capacidad_litros || 6.8);
    const consumoLMin = Number(params.consumo_l_min || 50);
    const autonomiaCalc = Math.max(
      5,
      Math.round((presionBar * capacidadL) / Math.max(20, consumoLMin))
    );
    const autonomiaMin = params.autonomia_min ? Number(params.autonomia_min) : autonomiaCalc;
    const reservaMin = Math.max(1, autonomiaMin - Math.min(7, Math.floor(autonomiaMin * 0.25)));
    const now = new Date();
    const alertaReservaEn = new Date(now.getTime() + reservaMin * 60 * 1000);

    const created = await prisma.$transaction(async (tx) => {
      if (alerta.zona_caliente_estado !== 'ACTIVA') {
        await tx.alerta.update({
          where: { id: alertaId },
          data: {
            zona_caliente_estado: 'ACTIVA',
            zona_caliente_activada_en: alerta.zona_caliente_activada_en || now,
          },
        });
      }

      const registro = await tx.registros_zona_caliente.create({
        data: {
          alerta_id: alertaId,
          usuario_id: params.usuario_id,
          registrado_por_id: ctx.id_usuario,
          pareja_o_sector: params.pareja_o_sector || 'Binomio Alpha',
          presion_inicial_bar: presionBar,
          capacidad_litros: capacidadL,
          consumo_l_min: consumoLMin,
          autonomia_min: autonomiaMin,
          ingreso_en: now,
          alerta_reserva_en: alertaReservaEn,
          estado: 'ADENTRO',
          observaciones: params.observaciones || null,
        },
        include: {
          usuario: { select: { id: true, nombre_usuario: true, bombero: true } },
        },
      });

      const nombre = registro.usuario?.bombero
        ? `${registro.usuario.bombero.nombre} ${registro.usuario.bombero.apellido}`
        : registro.usuario.nombre_usuario;

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: alertaId,
          usuario_id: ctx.id_usuario,
          mensaje: `Ingreso ERA a Zona Caliente: ${nombre} (${presionBar} bar, autonomía ${autonomiaMin} min, sector ${registro.pareja_o_sector}).`,
          tipo_comunicacion: 'INFORMACION',
          fecha_hora: now,
        },
      });

      return registro;
    });

    const enriched = EscenaService.enrichRegistroEra(created, Date.now());
    emitToAlerta(alertaId, 'escena:era_actualizado', { alerta_id: alertaId, registro: enriched }, [alerta.cuartel_id]);
    return enriched;
  };

  registrarEgresoEra = async (
    registroId: string,
    params: { presion_salida_bar?: number; observaciones?: string },
    ctx: CuartelRequestContext
  ) => {
    const existing = await prisma.registros_zona_caliente.findUnique({
      where: { id: registroId },
      include: { alerta: true, usuario: { include: { bombero: true } } },
    });
    if (!existing) throw new Error('Registro ERA no encontrado');

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.registros_zona_caliente.update({
        where: { id: registroId },
        data: {
          estado: 'EGRESADO',
          egreso_en: now,
          presion_salida_bar: params.presion_salida_bar ?? null,
          ...(params.observaciones ? { observaciones: params.observaciones } : {}),
        },
        include: { usuario: { select: { id: true, nombre_usuario: true, bombero: true } } },
      });

      const nombre = existing.usuario?.bombero
        ? `${existing.usuario.bombero.nombre} ${existing.usuario.bombero.apellido}`
        : existing.usuario.nombre_usuario;

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: existing.alerta_id,
          usuario_id: ctx.id_usuario,
          mensaje: `Egreso seguro de Zona Caliente: ${nombre}${
            params.presion_salida_bar != null ? ` (${params.presion_salida_bar} bar remanentes)` : ''
          }.`,
          tipo_comunicacion: 'INFORMACION',
          fecha_hora: now,
        },
      });

      return res;
    });

    emitToAlerta(existing.alerta_id, 'escena:era_actualizado', {
      alerta_id: existing.alerta_id,
      registro: updated,
    }, [existing.alerta.cuartel_id]);

    return updated;
  };

  declararMayday = async (
    alertaId: string,
    params: {
      usuario_afectado_id?: string;
      origen: origen_mayday;
      motivo: string;
      latitud?: number;
      longitud?: number;
    },
    reporterId: string
  ) => {
    const alerta = await prisma.alerta.findUnique({
      where: { id: alertaId },
      include: { apoyos_cuarteles: true },
    });
    if (!alerta) throw new Error('Alerta no encontrada');

    const afectadoId = params.usuario_afectado_id || reporterId;

    const mayday = await prisma.$transaction(async (tx) => {
      const created = await tx.alertas_mayday.create({
        data: {
          alerta_id: alertaId,
          usuario_afectado_id: afectadoId,
          reportado_por_id: reporterId,
          origen: params.origen,
          motivo: params.motivo.trim() || 'EMERGENCIA BOMBERO - MAYDAY ACTIVADO',
          latitud: params.latitud ?? alerta.latitud ?? null,
          longitud: params.longitud ?? alerta.longitud ?? null,
          estado: 'ACTIVO',
        },
        include: {
          usuario_afectado: { select: { id: true, nombre_usuario: true, bombero: true } },
          reportado_por: { select: { id: true, nombre_usuario: true, bombero: true } },
          alerta: { select: { id: true, ubicacion: true, cuartel_id: true } },
        },
      });

      await tx.registros_zona_caliente.updateMany({
        where: {
          alerta_id: alertaId,
          usuario_id: afectadoId,
          estado: { in: ['ADENTRO', 'RESERVA'] },
        },
        data: { estado: 'MAYDAY' },
      });

      const nombreAfectado = created.usuario_afectado?.bombero
        ? `${created.usuario_afectado.bombero.nombre} ${created.usuario_afectado.bombero.apellido}`
        : created.usuario_afectado.nombre_usuario;

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: alertaId,
          usuario_id: reporterId,
          mensaje: `🚨 MAYDAY ACTIVADO (${params.origen}) - Efectivo: ${nombreAfectado} - Motivo: ${params.motivo}`,
          tipo_comunicacion: 'APOYO',
          fecha_hora: new Date(),
        },
      });

      return created;
    });

    const involvedCuarteles = [
      alerta.cuartel_id,
      ...alerta.apoyos_cuarteles.map((a) => a.cuartel_destino_id),
    ];

    emitToAlerta(alertaId, 'mayday:critico', mayday, involvedCuarteles);
    for (const cId of involvedCuarteles) {
      emitToCuartel(cId, 'mayday:critico', mayday);
    }

    // Notificar urgentemente vía Push a todos los efectivos de los cuarteles involucrados
    const usuarios = await prisma.usuarios.findMany({
      where: { cuartel_id: { in: involvedCuarteles }, activo: true },
      select: { id: true },
    });
    if (usuarios.length > 0) {
      const nombre = mayday.usuario_afectado?.bombero
        ? `${mayday.usuario_afectado.bombero.nombre} ${mayday.usuario_afectado.bombero.apellido}`
        : mayday.usuario_afectado.nombre_usuario;
      this.notiService
        .enviarPushGenerico(
          usuarios.map((u) => u.id),
          {
            title: `🚨 MAYDAY - ${nombre}`,
            body: `${params.motivo} | ${alerta.ubicacion}`,
            sound: 'siren.mp3',
            priority: 'high',
            channelId: 'emergency',
            data: { alertaId, maydayId: mayday.id, tipo: 'MAYDAY' },
          }
        )
        .catch(() => undefined);
    }

    return mayday;
  };

  resolverMayday = async (
    maydayId: string,
    params: { estado: estado_mayday; notas_resolucion?: string },
    ctx: CuartelRequestContext
  ) => {
    const existing = await prisma.alertas_mayday.findUnique({
      where: { id: maydayId },
      include: { alerta: true },
    });
    if (!existing) throw new Error('Registro MAYDAY no encontrado');

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.alertas_mayday.update({
        where: { id: maydayId },
        data: {
          estado: params.estado,
          resuelto_en: new Date(),
          notas_resolucion: params.notas_resolucion || null,
        },
        include: {
          usuario_afectado: { select: { id: true, nombre_usuario: true, bombero: true } },
        },
      });

      // Si el afectado seguía marcado en MAYDAY en ERA, regresarlo a EGRESADO al ser rescatado
      if (params.estado === 'RESCATADO') {
        await tx.registros_zona_caliente.updateMany({
          where: { alerta_id: existing.alerta_id, usuario_id: existing.usuario_afectado_id, estado: 'MAYDAY' },
          data: { estado: 'EGRESADO', egreso_en: new Date() },
        });
      }

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: existing.alerta_id,
          usuario_id: ctx.id_usuario,
          mensaje: `MAYDAY ${params.estado}: ${params.notas_resolucion || 'Situación controlada por equipo RIT / Comando'}`,
          tipo_comunicacion: 'INFORMACION',
          fecha_hora: new Date(),
        },
      });

      return res;
    });

    emitToAlerta(existing.alerta_id, 'mayday:actualizado', updated, [existing.alerta.cuartel_id]);
    emitProvincialAll('mayday:actualizado', updated);
    return updated;
  };
}

let watcherInterval: NodeJS.Timeout | null = null;

/**
 * Vigilante en segundo plano que detecta cilindros en reserva y aire vencido sin egreso,
 * disparando alertas automáticas incluso si el bombero no puede operar su teléfono.
 */
export function startEscenaWatchers() {
  if (watcherInterval) return;
  const service = new EscenaService();

  watcherInterval = setInterval(async () => {
    try {
      const now = new Date();

      // 1. Transicionar ADENTRO -> RESERVA al alcanzar alerta_reserva_en
      const porVencer = await prisma.registros_zona_caliente.findMany({
        where: {
          estado: 'ADENTRO',
          alerta_reserva_en: { lte: now },
        },
        include: { alerta: true, usuario: { include: { bombero: true } } },
      });

      for (const reg of porVencer) {
        await prisma.registros_zona_caliente.update({
          where: { id: reg.id },
          data: { estado: 'RESERVA' },
        });
        emitToAlerta(
          reg.alerta_id,
          'era:alerta_reserva',
          {
            alerta_id: reg.alerta_id,
            registro_id: reg.id,
            usuario_id: reg.usuario_id,
            nombre: reg.usuario?.bombero
              ? `${reg.usuario.bombero.nombre} ${reg.usuario.bombero.apellido}`
              : reg.usuario.nombre_usuario,
          },
          [reg.alerta.cuartel_id]
        );
      }

      // 2. Detectar aire vencido > 2 min sin egreso -> Auto MAYDAY AIRE_VENCIDO
      const activos = await prisma.registros_zona_caliente.findMany({
        where: { estado: 'RESERVA' },
        include: { alerta: true },
      });

      for (const reg of activos) {
        const venceMs = new Date(reg.ingreso_en).getTime() + reg.autonomia_min * 60 * 1000 + 2 * 60 * 1000;
        if (now.getTime() >= venceMs) {
          const yaExisteMayday = await prisma.alertas_mayday.findFirst({
            where: {
              alerta_id: reg.alerta_id,
              usuario_afectado_id: reg.usuario_id,
              estado: 'ACTIVO',
            },
          });
          if (!yaExisteMayday) {
            await service.declararMayday(
              reg.alerta_id,
              {
                usuario_afectado_id: reg.usuario_id,
                origen: 'AIRE_VENCIDO',
                motivo: `SIN EGRESO / AIRE VENCIDO (+${reg.autonomia_min} min ERA en sector ${reg.pareja_o_sector || 'Zona Caliente'})`,
              },
              reg.registrado_por_id
            );
          }
        }
      }
    } catch (err) {
      console.warn('Watcher ERA:', (err as Error)?.message);
    }
  }, 15000);
}
