import { prisma } from '../../lib/prisma';
import { CuartelRequestContext, DEFAULT_CUARTEL_ID } from '../../lib/cuartelScope';
import {
  bearingCardinal,
  bearingDegrees,
  calculateHoseLengths,
  estimateEtaMinutes,
  haversineMeters,
} from '../../lib/geo';
import { getLiveTelemetryForCuartel } from '../../realtime/socket';
import { MapsRepository } from './maps.repository';

export class MapsService {
  private repo = new MapsRepository();

  async getConfig(ctx?: CuartelRequestContext) {
    const cuartelId = ctx?.activeCuartelId || ctx?.userCuartelId || DEFAULT_CUARTEL_ID;
    const cuartel = await prisma.cuarteles.findUnique({ where: { id: cuartelId } });
    if (cuartel) {
      return {
        cuartel_id: cuartel.id,
        nombre: cuartel.nombre,
        codigo: cuartel.codigo,
        latitud: cuartel.latitud,
        longitud: cuartel.longitud,
        radio_geofence_m: cuartel.radio_geofence_m,
      };
    }

    const latitud = parseFloat(process.env.CUARTEL_LAT || '0');
    const longitud = parseFloat(process.env.CUARTEL_LNG || '0');

    if (latitud === 0 && longitud === 0) {
      throw new Error('Coordenadas del cuartel no configuradas');
    }

    return { latitud, longitud, radio_geofence_m: 120 };
  }

  async getIncident(id: string) {
    const alerta = await this.repo.buscarAlertaPorId(id);

    if (!alerta) {
      throw new Error('INCIDENT_NOT_FOUND');
    }

    if (alerta.latitud === null || alerta.longitud === null) {
      throw new Error('INCIDENT_NO_COORDS');
    }

    return {
      id: alerta.id,
      id_alerta: alerta.id,
      latitud: alerta.latitud,
      longitud: alerta.longitud,
      tipo_emergencia: alerta.subCategoriaAlerta?.nombre_sub_categoria || 'EMERGENCIA',
      direccion_exacta: alerta.ubicacion,
      nivel_prioridad: alerta.prioridad,
      observaciones: alerta.observaciones || null,
    };
  }

  /**
   * Motor de Inteligencia Geoespacial Táctica:
   * - Rankea hidrantes cercanos con distancia real + cantidad estimada de paños de manga (25m) + rumbo
   * - Detecta riesgos de Materiales Peligrosos (radio 150m y 300m) y centros de Salud cercanos
   * - Calcula distancia/ETA desde estaciones de apoyo cercanas
   */
  async analizarEscena(
    params: { alertaId?: string; latitud?: number; longitud?: number },
    ctx: CuartelRequestContext
  ) {
    let lat = params.latitud;
    let lon = params.longitud;
    let alertaInfo: any = null;

    if (params.alertaId) {
      alertaInfo = await prisma.alerta.findUnique({
        where: { id: params.alertaId },
        include: { subCategoriaAlerta: { include: { categoriaAlerta: true } } },
      });
      if (alertaInfo?.latitud != null && alertaInfo?.longitud != null) {
        lat = alertaInfo.latitud;
        lon = alertaInfo.longitud;
      }
    }

    if (lat == null || lon == null || Number.isNaN(lat) || Number.isNaN(lon)) {
      throw new Error('Se requieren coordenadas válidas (latitud, longitud) o alertaId georreferenciada');
    }

    const scopeCuartel = ctx.activeCuartelId || ctx.userCuartelId;
    const [pois, cuarteles] = await Promise.all([
      prisma.puntos_interes.findMany({
        where: {
          activo: true,
          OR: [{ es_compartido: true }, { cuartel_id: scopeCuartel }, { cuartel_id: null }],
        },
      }),
      prisma.cuarteles.findMany({ where: { activo: true } }),
    ]);

    const enriquecidos = pois.map((p) => {
      const dist = haversineMeters(lat!, lon!, p.latitud, p.longitud);
      const rumbo = bearingDegrees(lat!, lon!, p.latitud, p.longitud);
      return {
        ...p,
        distancia_metros: dist,
        rumbo_grados: rumbo,
        rumbo_cardinal: bearingCardinal(rumbo),
        panos_25m: p.categoria === 'HIDRANTE' ? calculateHoseLengths(dist, 25) : null,
      };
    });

    const hidrantesCercanos = enriquecidos
      .filter((p) => p.categoria === 'HIDRANTE')
      .sort((a, b) => a.distancia_metros - b.distancia_metros)
      .slice(0, 5);

    const hazmatCriticos = enriquecidos
      .filter((p) => p.categoria === 'MATERIAL_PELIGROSO' && p.distancia_metros <= 350)
      .sort((a, b) => a.distancia_metros - b.distancia_metros)
      .map((p) => ({
        ...p,
        nivel_riesgo: p.distancia_metros <= 150 ? 'EVACUACION_INMEDIATA_150M' : 'PRECAUCION_300M',
      }));

    const saludCercanos = enriquecidos
      .filter((p) => p.categoria === 'SALUD')
      .sort((a, b) => a.distancia_metros - b.distancia_metros)
      .slice(0, 3);

    const estacionesCercanas = cuarteles
      .map((c) => {
        const dist = haversineMeters(lat!, lon!, c.latitud, c.longitud);
        return {
          id: c.id,
          nombre: c.nombre,
          codigo: c.codigo,
          estado_operativo: c.estado_operativo,
          distancia_metros: dist,
          distancia_km: Number((dist / 1000).toFixed(1)),
          eta_min: estimateEtaMinutes(dist, 50),
        };
      })
      .sort((a, b) => a.distancia_metros - b.distancia_metros);

    const advertencias: string[] = [];
    if (hidrantesCercanos.length > 0) {
      const top = hidrantesCercanos[0];
      advertencias.push(
        `Hidrante más cercano "${top.nombre}" a ${top.distancia_metros}m (${top.rumbo_cardinal}) — aprox. ${top.panos_25m} paños de 25m`
      );
    } else {
      advertencias.push('Sin hidrantes cercanos registrados: prever unidad cisterna / abastecimiento.');
    }

    for (const hz of hazmatCriticos) {
      advertencias.push(
        `⚠️ PELIGRO HAZMAT (${hz.nombre}) a ${hz.distancia_metros}m (${hz.nivel_riesgo}). Evacuar perímetro y aproximar con viento a favor.`
      );
    }

    for (const sal of saludCercanos.filter((s) => s.distancia_metros <= 300)) {
      advertencias.push(
        `🏥 Centro vulnerable "${sal.nombre}" dentro de radio 300m (${sal.distancia_metros}m).`
      );
    }

    return {
      centro: { latitud: lat, longitud: lon, alerta_id: alertaInfo?.id || null },
      radios_exclusion_sugeridos_m: hazmatCriticos.length > 0 ? [150, 300] : [100],
      hidrantes_cercanos: hidrantesCercanos,
      riesgos_hazmat: hazmatCriticos,
      centros_salud: saludCercanos,
      cuarteles_cercanos: estacionesCercanas,
      advertencias_tacticas: advertencias,
    };
  }

  obtenerTelemetriaViva(ctx: CuartelRequestContext) {
    return getLiveTelemetryForCuartel(ctx.activeCuartelId, ctx.isAllProvincial);
  }
}
