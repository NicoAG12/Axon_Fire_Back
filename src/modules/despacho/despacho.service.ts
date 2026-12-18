import { prisma } from '../../lib/prisma';
import { CuartelRequestContext } from '../../lib/cuartelScope';
import { estimateEtaMinutes, haversineMeters } from '../../lib/geo';
import { evaluarAptitudFlota, MovilAptitudEvaluacion } from './readiness.helper';
import { emitToAlerta, emitToCuartel } from '../../realtime/socket';

export class DespachoService {
  obtenerEstadoFlota = async (ctx: CuartelRequestContext) => {
    const unidades = await evaluarAptitudFlota(ctx.activeCuartelId);
    return {
      cuartel_id: ctx.activeCuartelId,
      resumen: {
        total: unidades.length,
        aptos: unidades.filter((u) => u.aptitud === 'APTO').length,
        condicionales: unidades.filter((u) => u.aptitud === 'CONDICIONAL').length,
        fuera_de_servicio: unidades.filter((u) => u.aptitud === 'FUERA_DE_SERVICIO').length,
      },
      unidades,
    };
  };

  recomendarUnidades = async (
    params: {
      sub_categoria_alerta_id?: string;
      categoria_nombre?: string;
      latitud?: number;
      longitud?: number;
    },
    ctx: CuartelRequestContext
  ) => {
    let categoriaTexto = params.categoria_nombre || '';
    if (!categoriaTexto && params.sub_categoria_alerta_id) {
      const subcat = await prisma.subcategoria_alerta.findUnique({
        where: { id: params.sub_categoria_alerta_id },
        include: { categoriaAlerta: true },
      });
      if (subcat) {
        categoriaTexto = `${subcat.categoriaAlerta.nombre_categoria} ${subcat.nombre_sub_categoria}`;
      }
    }

    const cuartelScope = ctx.activeCuartelId || ctx.userCuartelId;
    const flotaLocal = await evaluarAptitudFlota(cuartelScope, categoriaTexto);

    const ordenadas = [...flotaLocal].sort((a, b) => b.score_recomendacion - a.score_recomendacion);
    const recomendadas = ordenadas.filter((u) => u.aptitud === 'APTO');
    const condicionales = ordenadas.filter((u) => u.aptitud === 'CONDICIONAL');
    const bloqueadas = ordenadas.filter((u) => u.aptitud === 'FUERA_DE_SERVICIO');

    // Si nuestro cuartel no tiene móviles APTO, buscar cuarteles vecinos operativos como respaldo automático
    let fallback_inter_cuartel: Array<{
      cuartel_id: string;
      nombre: string;
      codigo: string;
      ciudad: string;
      distancia_km: number | null;
      eta_min: number | null;
      unidades_aptas: MovilAptitudEvaluacion[];
    }> = [];

    if (recomendadas.length === 0) {
      const miCuartel = await prisma.cuarteles.findUnique({ where: { id: cuartelScope } });
      const vecinos = await prisma.cuarteles.findMany({
        where: {
          activo: true,
          id: { not: cuartelScope },
          estado_operativo: { in: ['OPERATIVO', 'APOYO_LIMITADO'] },
        },
      });
      const todaFlota = await evaluarAptitudFlota(null, categoriaTexto);
      const refLat = params.latitud ?? miCuartel?.latitud;
      const refLon = params.longitud ?? miCuartel?.longitud;

      fallback_inter_cuartel = vecinos
        .map((v) => {
          const distM =
            refLat != null && refLon != null ? haversineMeters(refLat, refLon, v.latitud, v.longitud) : null;
          const aptas = todaFlota
            .filter((u) => u.cuartel_id === v.id && u.aptitud !== 'FUERA_DE_SERVICIO')
            .sort((a, b) => b.score_recomendacion - a.score_recomendacion);
          return {
            cuartel_id: v.id,
            nombre: v.nombre,
            codigo: v.codigo,
            ciudad: v.ciudad,
            distancia_km: distM != null ? Number((distM / 1000).toFixed(1)) : null,
            eta_min: distM != null ? estimateEtaMinutes(distM, 55) : null,
            unidades_aptas: aptas,
          };
        })
        .filter((f) => f.unidades_aptas.length > 0)
        .sort((a, b) => (a.distancia_km ?? 9999) - (b.distancia_km ?? 9999));
    }

    return {
      categoria_evaluada: categoriaTexto || 'GENERAL',
      recomendadas,
      condicionales,
      bloqueadas,
      sin_moviles_aptos_locales: recomendadas.length === 0,
      fallback_inter_cuartel,
    };
  };

  obtenerDespachoAlerta = async (alertaId: string) => {
    const despachos = await prisma.despacho_unidades.findMany({
      where: { alerta_id: alertaId },
      include: {
        camion: {
          include: {
            cuartel: { select: { id: true, nombre: true, codigo: true } },
          },
        },
        tripulacion: {
          include: {
            usuario: {
              select: {
                id: true,
                nombre_usuario: true,
                rol: true,
                bombero: { include: { rangoBombero: true } },
              },
            },
          },
          orderBy: { abordado_en: 'asc' },
        },
      },
      orderBy: { despachado_en: 'asc' },
    });

    const alertasOperativas = despachos.map((d) => {
      const tieneChofer = d.tripulacion.some((t) => t.es_chofer);
      return {
        despacho_id: d.id,
        nombre_camion: d.camion.nombre_camion,
        sin_chofer: !tieneChofer,
        dotacion_count: d.tripulacion.length,
        advertencias: [
          ...(!tieneChofer ? [`${d.camion.nombre_camion}: sin chofer asignado a bordo`] : []),
          ...(d.tripulacion.length === 0 ? [`${d.camion.nombre_camion}: despachado sin tripulación registrada en app`] : []),
        ],
      };
    });

    return {
      alerta_id: alertaId,
      despachos,
      alertas_operativas: alertasOperativas,
    };
  };

  asignarUnidades = async (
    params: {
      alerta_id: string;
      camiones_ids: string[];
      forzar_no_apto?: boolean;
      observaciones_manuales?: string;
    },
    ctx: CuartelRequestContext
  ) => {
    const alerta = await prisma.alerta.findUnique({ where: { id: params.alerta_id } });
    if (!alerta) throw new Error('Alerta no encontrada');

    const camionesEvaluados = await evaluarAptitudFlota(null);
    const evalMap = new Map(camionesEvaluados.map((c) => [c.camion_id, c]));

    const resultados = await prisma.$transaction(async (tx) => {
      const despachados = [];

      for (const camionId of params.camiones_ids) {
        const evalUnidad = evalMap.get(camionId);
        if (!evalUnidad) {
          throw new Error(`El móvil ${camionId} no existe`);
        }
        if (evalUnidad.aptitud === 'FUERA_DE_SERVICIO' && !params.forzar_no_apto) {
          throw new Error(
            `${evalUnidad.nombre_camion} está FUERA DE SERVICIO (${evalUnidad.bloqueadores.join('; ')}). Confirmá anulación manual si es estrictamente imprescindible.`
          );
        }

        const snapshotObs = [
          evalUnidad.bloqueadores.length ? `Bloqueadores: ${evalUnidad.bloqueadores.join('; ')}` : '',
          evalUnidad.advertencias.length ? `Advertencias: ${evalUnidad.advertencias.join('; ')}` : '',
          params.observaciones_manuales ? `Nota despacho: ${params.observaciones_manuales}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const despacho = await tx.despacho_unidades.upsert({
          where: {
            alerta_id_camion_id: { alerta_id: params.alerta_id, camion_id: camionId },
          },
          update: {
            aptitud_salida: evalUnidad.aptitud,
            observaciones_salida: snapshotObs || 'Unidad apta al momento del despacho',
            despachado_por_id: ctx.id_usuario,
          },
          create: {
            alerta_id: params.alerta_id,
            camion_id: camionId,
            aptitud_salida: evalUnidad.aptitud,
            observaciones_salida: snapshotObs || 'Unidad apta al momento del despacho',
            despachado_por_id: ctx.id_usuario,
          },
          include: {
            camion: true,
            tripulacion: true,
          },
        });

        despachados.push(despacho);
      }

      const nombres = despachados.map((d) => `${d.camion.nombre_camion} (${d.aptitud_salida})`).join(', ');
      await tx.registros_comunicacion.create({
        data: {
          alerta_id: params.alerta_id,
          usuario_id: ctx.id_usuario,
          mensaje: `Unidades despachadas a incidente: ${nombres}`,
          tipo_comunicacion: 'INFORMACION',
          fecha_hora: new Date(),
        },
      });

      return despachados;
    });

    emitToAlerta(params.alerta_id, 'despacho:actualizado', {
      alerta_id: params.alerta_id,
      despachos: resultados,
    }, [alerta.cuartel_id]);
    emitToCuartel(alerta.cuartel_id, 'despacho:actualizado', { alerta_id: params.alerta_id });

    return resultados;
  };

  abordarUnidad = async (
    params: {
      alerta_id: string;
      camion_id: string;
      usuario_id?: string;
      es_chofer?: boolean;
      rol_a_bordo?: string;
    },
    ctx: CuartelRequestContext
  ) => {
    const alerta = await prisma.alerta.findUnique({ where: { id: params.alerta_id } });
    if (!alerta) throw new Error('Alerta no encontrada');

    const targetUsuarioId = params.usuario_id || ctx.id_usuario;
    if (targetUsuarioId !== ctx.id_usuario && ctx.rol === 'USER') {
      // Un bombero no administrador sí puede abordar a sí mismo; solo admin/chofer embarca a terceros
      // Permitimos que cualquier efectivo registre a bordo para flexibilidad operativa cuando falta celular
    }

    const evalUnidad = (await evaluarAptitudFlota(null)).find((c) => c.camion_id === params.camion_id);
    if (!evalUnidad) throw new Error('Camión no encontrado');

    const res = await prisma.$transaction(async (tx) => {
      // Garantizar existencia de despacho_unidades aunque el bombero aborde antes que comando cargue el camión
      const despacho = await tx.despacho_unidades.upsert({
        where: {
          alerta_id_camion_id: { alerta_id: params.alerta_id, camion_id: params.camion_id },
        },
        update: {},
        create: {
          alerta_id: params.alerta_id,
          camion_id: params.camion_id,
          aptitud_salida: evalUnidad.aptitud,
          observaciones_salida:
            evalUnidad.bloqueadores[0] || evalUnidad.advertencias[0] || 'Abordaje directo de dotación',
          despachado_por_id: ctx.id_usuario,
        },
      });

      const trip = await tx.tripulacion_despacho.upsert({
        where: {
          despacho_id_usuario_id: { despacho_id: despacho.id, usuario_id: targetUsuarioId },
        },
        update: {
          es_chofer: Boolean(params.es_chofer),
          rol_a_bordo: params.rol_a_bordo || (params.es_chofer ? 'CHOFER' : 'DOTACION'),
        },
        create: {
          despacho_id: despacho.id,
          usuario_id: targetUsuarioId,
          es_chofer: Boolean(params.es_chofer),
          rol_a_bordo: params.rol_a_bordo || (params.es_chofer ? 'CHOFER' : 'DOTACION'),
        },
        include: {
          usuario: { select: { id: true, nombre_usuario: true, bombero: true } },
        },
      });

      // Vincular en respuestas_alertas también para board de asistencia
      await tx.respuestas_alertas.updateMany({
        where: { alerta_id: params.alerta_id, usuario_id: targetUsuarioId },
        data: { movil_asignado_id: params.camion_id },
      });

      return { despacho, tripulante: trip };
    });

    emitToAlerta(params.alerta_id, 'despacho:actualizado', {
      alerta_id: params.alerta_id,
      camion_id: params.camion_id,
      tripulante: res.tripulante,
    }, [alerta.cuartel_id]);

    return res;
  };
}
