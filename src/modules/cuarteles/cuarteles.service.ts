import { estado_apoyo_cuartel, estado_operativo_cuartel } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { CuartelRequestContext } from '../../lib/cuartelScope';
import { estimateEtaMinutes, haversineMeters } from '../../lib/geo';
import { evaluarAptitudFlota } from '../despacho/readiness.helper';
import { emitToAlerta, emitToCuartel, emitProvincialAll } from '../../realtime/socket';
import { NotificacionesService } from '../notificaciones/notificaciones.service';

export class CuartelesService {
  private notiService = new NotificacionesService();

  listarCuarteles = async (ctx: CuartelRequestContext, refLat?: number, refLon?: number) => {
    const cuarteles = await prisma.cuarteles.findMany({
      where: ctx.isSuperAdmin ? undefined : { activo: true },
      orderBy: { nombre: 'asc' },
    });

    const origen = cuarteles.find((c) => c.id === (ctx.activeCuartelId || ctx.userCuartelId)) || cuarteles[0];
    const baseLat = typeof refLat === 'number' && !Number.isNaN(refLat) ? refLat : origen?.latitud;
    const baseLon = typeof refLon === 'number' && !Number.isNaN(refLon) ? refLon : origen?.longitud;

    const flotaCompleta = await evaluarAptitudFlota(null);

    const [usuariosCounts, alertasActivasCounts, apoyosPendientes] = await Promise.all([
      prisma.usuarios.groupBy({
        by: ['cuartel_id'],
        where: { activo: true },
        _count: { _all: true },
      }),
      prisma.alerta.groupBy({
        by: ['cuartel_id'],
        where: { estadoAlerta: { nombre_estado: { in: ['PENDIENTE', 'EN CURSO'] } } },
        _count: { _all: true },
      }),
      prisma.apoyos_inter_cuarteles.groupBy({
        by: ['cuartel_destino_id'],
        where: { estado: 'PENDIENTE' },
        _count: { _all: true },
      }),
    ]);

    const userMap = new Map(usuariosCounts.map((r) => [r.cuartel_id, r._count._all]));
    const alertMap = new Map(alertasActivasCounts.map((r) => [r.cuartel_id, r._count._all]));
    const apoyoMap = new Map(apoyosPendientes.map((r) => [r.cuartel_destino_id, r._count._all]));

    return cuarteles.map((c) => {
      const unidadesCuartel = flotaCompleta.filter((f) => f.cuartel_id === c.id);
      const distanciaM =
        baseLat != null && baseLon != null ? haversineMeters(baseLat, baseLon, c.latitud, c.longitud) : null;

      return {
        ...c,
        es_mi_cuartel: c.id === ctx.userCuartelId,
        distancia_metros: distanciaM,
        distancia_km: distanciaM != null ? Number((distanciaM / 1000).toFixed(1)) : null,
        eta_aproximado_min: distanciaM != null ? estimateEtaMinutes(distanciaM, 55) : null,
        resumen_flota: {
          total: unidadesCuartel.length,
          aptos: unidadesCuartel.filter((u) => u.aptitud === 'APTO').length,
          condicionales: unidadesCuartel.filter((u) => u.aptitud === 'CONDICIONAL').length,
          fuera_de_servicio: unidadesCuartel.filter((u) => u.aptitud === 'FUERA_DE_SERVICIO').length,
        },
        efectivos_activos: userMap.get(c.id) || 0,
        alertas_activas: alertMap.get(c.id) || 0,
        solicitudes_apoyo_pendientes: apoyoMap.get(c.id) || 0,
      };
    });
  };

  obtenerCuartelPorId = async (id: string) => {
    const cuartel = await prisma.cuarteles.findUnique({ where: { id } });
    if (!cuartel) throw new Error('Cuartel no encontrado');
    const flota = await evaluarAptitudFlota(id);
    return { ...cuartel, flota };
  };

  crearCuartel = async (data: {
    id?: string;
    nombre: string;
    codigo: string;
    ciudad: string;
    jurisdiccion: string;
    direccion: string;
    telefono?: string;
    resolucion?: string;
    latitud: number;
    longitud: number;
    radio_geofence_m?: number;
    estado_operativo?: estado_operativo_cuartel;
  }) => {
    if (!data.nombre?.trim() || !data.codigo?.trim() || !data.ciudad?.trim() || !data.jurisdiccion?.trim() || !data.direccion?.trim()) {
      throw new Error('Nombre, código, ciudad, jurisdicción y dirección son obligatorios');
    }
    const lat = Number(data.latitud);
    const lon = Number(data.longitud);
    if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new Error('Las coordenadas de latitud y longitud deben ser válidas');
    }

    try {
      const created = await prisma.cuarteles.create({
        data: {
          ...(data.id ? { id: data.id } : {}),
          nombre: data.nombre.trim(),
          codigo: data.codigo.trim().toUpperCase(),
          ciudad: data.ciudad.trim(),
          jurisdiccion: data.jurisdiccion.trim(),
          direccion: data.direccion.trim(),
          telefono: data.telefono?.trim() || null,
          resolucion: data.resolucion?.trim() || null,
          latitud: lat,
          longitud: lon,
          radio_geofence_m: data.radio_geofence_m ? Number(data.radio_geofence_m) : 120,
          estado_operativo: data.estado_operativo || 'OPERATIVO',
        },
      });
      emitProvincialAll('cuartel:actualizado', created);
      return created;
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new Error('Ya existe un cuartel registrado con ese código');
      }
      throw error;
    }
  };

  actualizarCuartel = async (
    id: string,
    data: Partial<{
      nombre: string;
      codigo: string;
      ciudad: string;
      jurisdiccion: string;
      direccion: string;
      telefono: string;
      resolucion: string;
      latitud: number;
      longitud: number;
      radio_geofence_m: number;
      estado_operativo: estado_operativo_cuartel;
      activo: boolean;
    }>,
    ctx: CuartelRequestContext
  ) => {
    if (!ctx.isSuperAdmin && id !== ctx.userCuartelId) {
      throw new Error('No tiene permisos para modificar otro cuartel');
    }
    if (data.latitud !== undefined && (Number.isNaN(Number(data.latitud)) || Number(data.latitud) < -90 || Number(data.latitud) > 90)) {
      throw new Error('Latitud inválida');
    }
    if (data.longitud !== undefined && (Number.isNaN(Number(data.longitud)) || Number(data.longitud) < -180 || Number(data.longitud) > 180)) {
      throw new Error('Longitud inválida');
    }

    try {
      const updated = await prisma.cuarteles.update({
        where: { id },
        data: {
          ...(data.nombre !== undefined ? { nombre: data.nombre.trim() } : {}),
          ...(data.codigo !== undefined && ctx.isSuperAdmin && data.codigo.trim()
            ? { codigo: data.codigo.trim().toUpperCase() }
            : {}),
          ...(data.ciudad !== undefined ? { ciudad: data.ciudad.trim() } : {}),
          ...(data.jurisdiccion !== undefined ? { jurisdiccion: data.jurisdiccion.trim() } : {}),
          ...(data.direccion !== undefined ? { direccion: data.direccion.trim() } : {}),
          ...(data.telefono !== undefined ? { telefono: data.telefono?.trim() || null } : {}),
          ...(data.resolucion !== undefined ? { resolucion: data.resolucion?.trim() || null } : {}),
          ...(data.latitud !== undefined ? { latitud: Number(data.latitud) } : {}),
          ...(data.longitud !== undefined ? { longitud: Number(data.longitud) } : {}),
          ...(data.radio_geofence_m !== undefined ? { radio_geofence_m: Number(data.radio_geofence_m) } : {}),
          ...(data.estado_operativo !== undefined ? { estado_operativo: data.estado_operativo } : {}),
          ...(data.activo !== undefined && ctx.isSuperAdmin ? { activo: data.activo } : {}),
        },
      });
      emitProvincialAll('cuartel:actualizado', updated);
      return updated;
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new Error('Ya existe otro cuartel registrado con ese código');
      }
      throw error;
    }
  };

  obtenerResumenProvincial = async (ctx: CuartelRequestContext) => {
    const [cuarteles, alertasActivas, apoyosRecientes, maydaysActivos] = await Promise.all([
      this.listarCuarteles(ctx),
      prisma.alerta.findMany({
        where: { estadoAlerta: { nombre_estado: { in: ['PENDIENTE', 'EN CURSO'] } } },
        include: {
          subCategoriaAlerta: { include: { categoriaAlerta: true } },
          estadoAlerta: true,
          cuartel: { select: { id: true, nombre: true, codigo: true, ciudad: true } },
          cuartelComandante: { select: { id: true, nombre: true, codigo: true } },
          unidades_despachadas: { include: { camion: true } },
        },
        orderBy: { fecha_hora: 'desc' },
      }),
      prisma.apoyos_inter_cuarteles.findMany({
        orderBy: { creado_en: 'desc' },
        take: 25,
        include: {
          cuartel_solicitante: { select: { id: true, nombre: true, codigo: true } },
          cuartel_destino: { select: { id: true, nombre: true, codigo: true } },
          alerta: {
            select: {
              id: true,
              ubicacion: true,
              prioridad: true,
              subCategoriaAlerta: true,
              estadoAlerta: true,
            },
          },
        },
      }),
      prisma.alertas_mayday.findMany({
        where: { estado: 'ACTIVO' },
        include: {
          alerta: { select: { id: true, ubicacion: true, cuartel_id: true } },
          usuario_afectado: { include: { bombero: true } },
        },
      }),
    ]);

    return {
      cuarteles,
      alertas_activas: alertasActivas,
      apoyos: apoyosRecientes,
      maydays_activos: maydaysActivos,
    };
  };

  listarApoyos = async (ctx: CuartelRequestContext) => {
    const whereClause = ctx.isAllProvincial || !ctx.activeCuartelId
      ? undefined
      : {
          OR: [
            { cuartel_solicitante_id: ctx.activeCuartelId },
            { cuartel_destino_id: ctx.activeCuartelId },
          ],
        };

    return await prisma.apoyos_inter_cuarteles.findMany({
      where: whereClause,
      orderBy: { creado_en: 'desc' },
      include: {
        cuartel_solicitante: { select: { id: true, nombre: true, codigo: true, ciudad: true } },
        cuartel_destino: { select: { id: true, nombre: true, codigo: true, ciudad: true } },
        alerta: {
          select: {
            id: true,
            ubicacion: true,
            latitud: true,
            longitud: true,
            prioridad: true,
            observaciones: true,
            cuartel_id: true,
            estadoAlerta: true,
            subCategoriaAlerta: { include: { categoriaAlerta: true } },
          },
        },
      },
    });
  };

  solicitarApoyoMutuo = async (
    params: {
      alerta_id: string;
      cuartel_destino_id: string;
      recurso_solicitado: string;
      notas?: string;
    },
    ctx: CuartelRequestContext
  ) => {
    const alerta = await prisma.alerta.findUnique({
      where: { id: params.alerta_id },
      include: { subCategoriaAlerta: true, cuartel: true },
    });
    if (!alerta) throw new Error('Alerta no encontrada');

    const cuartelSolicitanteId = ctx.isSuperAdmin
      ? alerta.cuartel_id
      : ctx.userCuartelId;

    if (params.cuartel_destino_id === cuartelSolicitanteId) {
      throw new Error('No se puede solicitar apoyo mutuo al mismo cuartel');
    }

    const cuartelDestino = await prisma.cuarteles.findUnique({
      where: { id: params.cuartel_destino_id },
    });
    if (!cuartelDestino) throw new Error('Cuartel destino no encontrado');

    const apoyo = await prisma.$transaction(async (tx) => {
      const created = await tx.apoyos_inter_cuarteles.create({
        data: {
          alerta_id: params.alerta_id,
          cuartel_solicitante_id: cuartelSolicitanteId,
          cuartel_destino_id: params.cuartel_destino_id,
          recurso_solicitado: params.recurso_solicitado.trim(),
          notas_respuesta: params.notas || null,
          estado: 'PENDIENTE',
        },
        include: {
          cuartel_solicitante: { select: { id: true, nombre: true, codigo: true, ciudad: true } },
          cuartel_destino: { select: { id: true, nombre: true, codigo: true, ciudad: true } },
          alerta: { select: { id: true, ubicacion: true, prioridad: true } },
        },
      });

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: params.alerta_id,
          usuario_id: ctx.id_usuario,
          mensaje: `Solicitud de Apoyo Mutuo a ${cuartelDestino.nombre} (${cuartelDestino.codigo}): ${params.recurso_solicitado}`,
          tipo_comunicacion: 'APOYO',
          fecha_hora: new Date(),
        },
      });

      return created;
    });

    emitToCuartel(params.cuartel_destino_id, 'apoyo:solicitado', apoyo);
    emitToCuartel(cuartelSolicitanteId, 'apoyo:actualizado', apoyo);
    emitToAlerta(params.alerta_id, 'apoyo:actualizado', apoyo, [cuartelSolicitanteId, params.cuartel_destino_id]);

    // Notificar admins y personal del cuartel destino vía push si tienen tokens
    const usuariosDestino = await prisma.usuarios.findMany({
      where: { cuartel_id: params.cuartel_destino_id, activo: true },
      select: { id: true },
    });
    const ids = usuariosDestino.map((u) => u.id);
    if (ids.length > 0) {
      this.notiService
        .enviarPushGenerico(ids, {
          title: `🤝 APOYO MUTUO REQUERIDO (${alerta.cuartel?.codigo || 'Red'})`,
          body: `${params.recurso_solicitado} en ${alerta.ubicacion}`,
          data: { alertaId: alerta.id, tipo: 'APOYO_MUTUO', apoyoId: apoyo.id },
        })
        .catch(() => undefined);
    }

    return apoyo;
  };

  responderApoyoMutuo = async (
    apoyoId: string,
    params: { estado: estado_apoyo_cuartel; notas_respuesta?: string },
    ctx: CuartelRequestContext
  ) => {
    const apoyoActual = await prisma.apoyos_inter_cuarteles.findUnique({
      where: { id: apoyoId },
      include: {
        cuartel_solicitante: true,
        cuartel_destino: true,
        alerta: true,
      },
    });
    if (!apoyoActual) throw new Error('Solicitud de apoyo no encontrada');

    if (
      !ctx.isSuperAdmin &&
      apoyoActual.cuartel_destino_id !== ctx.userCuartelId &&
      apoyoActual.cuartel_solicitante_id !== ctx.userCuartelId
    ) {
      throw new Error('No tiene permisos para responder este apoyo mutuo');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.apoyos_inter_cuarteles.update({
        where: { id: apoyoId },
        data: {
          estado: params.estado,
          notas_respuesta: params.notas_respuesta ?? apoyoActual.notas_respuesta,
          respondido_en: params.estado === 'ACEPTADO' || params.estado === 'RECHAZADO' ? new Date() : apoyoActual.respondido_en,
          finalizado_en: params.estado === 'FINALIZADO' ? new Date() : apoyoActual.finalizado_en,
        },
        include: {
          cuartel_solicitante: { select: { id: true, nombre: true, codigo: true } },
          cuartel_destino: { select: { id: true, nombre: true, codigo: true } },
          alerta: true,
        },
      });

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: apoyoActual.alerta_id,
          usuario_id: ctx.id_usuario,
          mensaje: `Respuesta Apoyo Mutuo (${apoyoActual.cuartel_destino.codigo}): ${params.estado}${
            params.notas_respuesta ? ` - ${params.notas_respuesta}` : ''
          }`,
          tipo_comunicacion: 'APOYO',
          fecha_hora: new Date(),
        },
      });

      return res;
    });

    emitToAlerta(
      apoyoActual.alerta_id,
      'apoyo:actualizado',
      updated,
      [apoyoActual.cuartel_solicitante_id, apoyoActual.cuartel_destino_id]
    );

    if (params.estado === 'ACEPTADO') {
      emitToCuartel(apoyoActual.cuartel_destino_id, 'alerta:nueva', {
        id: apoyoActual.alerta_id,
        apoyo_mutuo: true,
        ubicacion: apoyoActual.alerta.ubicacion,
      });
    }

    return updated;
  };

  traspasarMando = async (
    alertaId: string,
    params: { cuartel_nuevo_id: string; comandante_nuevo: string; motivo?: string },
    ctx: CuartelRequestContext
  ) => {
    const alerta = await prisma.alerta.findUnique({ where: { id: alertaId } });
    if (!alerta) throw new Error('Alerta no encontrada');

    const cuartelNuevo = await prisma.cuarteles.findUnique({ where: { id: params.cuartel_nuevo_id } });
    if (!cuartelNuevo) throw new Error('Cuartel nuevo no encontrado');

    const anterior = alerta.comandante_incidente_nombre || 'Comando Inicial';

    const resultado = await prisma.$transaction(async (tx) => {
      const updated = await tx.alerta.update({
        where: { id: alertaId },
        data: {
          cuartel_comandante_id: cuartelNuevo.id,
          comandante_incidente_nombre: params.comandante_nuevo.trim(),
        },
        include: {
          cuartelComandante: { select: { id: true, nombre: true, codigo: true } },
        },
      });

      const log = await tx.logs_traspaso_mando.create({
        data: {
          alerta_id: alertaId,
          comandante_anterior: anterior,
          comandante_nuevo: `${params.comandante_nuevo.trim()} (${cuartelNuevo.codigo})`,
          cuartel_nuevo_id: cuartelNuevo.id,
          motivo: params.motivo || 'Coordinación inter-cuartel en escena',
        },
      });

      await tx.registros_comunicacion.create({
        data: {
          alerta_id: alertaId,
          usuario_id: ctx.id_usuario,
          mensaje: `Traspaso de Mando de Incidente -> ${params.comandante_nuevo.trim()} (${cuartelNuevo.codigo}). Motivo: ${params.motivo || 'Relevo operativo'}`,
          tipo_comunicacion: 'INFORMACION',
          fecha_hora: new Date(),
        },
      });

      return { alerta: updated, log };
    });

    emitToAlerta(alertaId, 'mando:traspaso', resultado, [alerta.cuartel_id, cuartelNuevo.id]);
    return resultado;
  };
}
