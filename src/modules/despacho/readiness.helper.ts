import { estado_aptitud_movil } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export interface MovilAptitudEvaluacion {
  camion_id: string;
  nombre_camion: string;
  cuartel_id: string;
  especialidad: string | null;
  patente: string | null;
  estado_base: string;
  aptitud: estado_aptitud_movil;
  score_recomendacion: number;
  bloqueadores: string[];
  advertencias: string[];
  herramientas_clave: string[];
  ultimo_checklist_diario: Date | null;
  ultimo_control_fluidos: Date | null;
  bolsos_vinculados: Array<{ id: string; nombre_bolso: string; estado: string }>;
  razon_resumen: string;
}

const REGEX_CRITICO = /(critico|crítico|vacio|vacío|fuga|rota|roto|danad|dañad|inoperat|falla)/i;
const REGEX_ADVERTENCIA = /(bajo|desviacion|desviación|regular|pendiente|preventivo|obs|leve|suci)/i;

function detectarKeywordsIncidente(categoriaTexto: string): RegExp {
  const txt = categoriaTexto.toUpperCase();
  if (txt.includes('INCENDIO') || txt.includes('FUEGO')) {
    return /(manguera|lanza|autobomba|cisterna|ataque|era|autonomo|autónomo|espuma|hacha|motobomba|hidrante|piton|pitón)/i;
  }
  if (txt.includes('RESCATE') || txt.includes('VEHIC') || txt.includes('AUTO')) {
    return /(hidraul|hidrául|cizalla|expansor|ram|separador|camilla|tabla|trauma|cuerda|arnes|arnés|rescate|cuña|chaleco)/i;
  }
  if (txt.includes('HAZMAT') || txt.includes('QUIM') || txt.includes('MAT')) {
    return /(traje|hazmat|detector|absorb|dique|descontam|era|autonomo)/i;
  }
  return /(bolso|trauma|linterna|cono|radio|hacha|botiquin|botiquín)/i;
}

export async function evaluarAptitudFlota(
  cuartelId: string | null,
  incidentCategoryText = ''
): Promise<MovilAptitudEvaluacion[]> {
  const camiones = await prisma.camiones.findMany({
    where: cuartelId ? { cuartel_id: cuartelId } : undefined,
    include: {
      inventario: {
        include: {
          herramientaId: true,
        },
      },
      bolsos: {
        include: {
          checklists: {
            orderBy: { fecha_control: 'desc' },
            take: 1,
            include: {
              detalles: {
                where: { controlado: 'FALTANTE' },
                include: {
                  inventarioId: {
                    include: { herramientaId: true },
                  },
                },
              },
            },
          },
        },
      },
      checklists: {
        orderBy: { fecha_control: 'desc' },
        take: 1,
        include: {
          detalles: {
            where: { controlado: 'FALTANTE' },
            include: {
              inventarioId: {
                include: { herramientaId: true },
              },
            },
          },
        },
      },
      controles_fluidos: {
        orderBy: { fecha_control: 'desc' },
        take: 1,
      },
    },
    orderBy: { nombre_camion: 'asc' },
  });

  // Batch: traer último mantenimiento por cada herramienta cargada en la flota (1 consulta en lugar de N*M)
  const herramientaIds = Array.from(
    new Set(camiones.flatMap((c) => c.inventario.map((inv) => inv.herramienta_id)))
  );
  const mantenimientos = herramientaIds.length
    ? await prisma.mantenimiento_herramientas.findMany({
        where: { herramienta_id: { in: herramientaIds } },
        orderBy: { fecha_mantenimiento: 'desc' },
      })
    : [];

  const ultimoMantPorHerramienta = new Map<string, (typeof mantenimientos)[0]>();
  for (const m of mantenimientos) {
    if (!ultimoMantPorHerramienta.has(m.herramienta_id)) {
      ultimoMantPorHerramienta.set(m.herramienta_id, m);
    }
  }

  const incidentRegex = incidentCategoryText ? detectarKeywordsIncidente(incidentCategoryText) : null;
  const nowMs = Date.now();

  return camiones.map((camion) => {
    const bloqueadores: string[] = [];
    const advertencias: string[] = [];

    if (camion.estado !== 'ACTIVO') {
      bloqueadores.push('Unidad marcada INACTIVA / fuera de servicio en base');
    }

    // 1. Último checklist diario del móvil
    const lastChecklist = camion.checklists[0] || null;
    if (!lastChecklist) {
      advertencias.push('Sin checklist diario registrado');
    } else {
      const hoursSince = (nowMs - new Date(lastChecklist.fecha_control).getTime()) / 3600000;
      if (hoursSince > 48) {
        advertencias.push(`Checklist diario desactualizado (${Math.floor(hoursSince)}h)`);
      }
      if (lastChecklist.detalles.length >= 3) {
        bloqueadores.push(`${lastChecklist.detalles.length} faltantes en último checklist diario`);
      } else {
        for (const det of lastChecklist.detalles) {
          const nombreH = det.inventarioId?.herramientaId?.nombre_herramienta || 'Elemento';
          const obs = det.observaciones ? ` (${det.observaciones})` : '';
          if (det.observaciones && REGEX_CRITICO.test(det.observaciones)) {
            bloqueadores.push(`Checklist crítico en ${nombreH}${obs}`);
          } else {
            advertencias.push(`Faltante en unidad: ${nombreH}${obs}`);
          }
        }
      }
    }

    // 2. Último control de fluidos
    const lastFluids = camion.controles_fluidos[0] || null;
    if (!lastFluids) {
      advertencias.push('Sin control de fluidos registrado');
    } else {
      const fields: Array<[string, string]> = [
        ['Aceite motor', lastFluids.aceite_motor],
        ['Refrigerante', lastFluids.liquido_refrigerante],
        ['Frenos', lastFluids.liquido_frenos],
        ['Dirección', lastFluids.liquido_direccion],
      ];
      for (const [label, val] of fields) {
        if (!val) continue;
        if (REGEX_CRITICO.test(val)) {
          bloqueadores.push(`Fluido crítico (${label}: ${val})`);
        } else if (REGEX_ADVERTENCIA.test(val)) {
          advertencias.push(`Fluido en atención (${label}: ${val})`);
        }
      }
      if (lastFluids.observaciones && REGEX_CRITICO.test(lastFluids.observaciones)) {
        bloqueadores.push(`Observación crítica de fluidos: ${lastFluids.observaciones}`);
      }
    }

    // 3. Mantenimiento de herramientas cargadas a bordo
    const herramientasClave: string[] = [];
    for (const inv of camion.inventario) {
      const nombreH = inv.herramientaId?.nombre_herramienta || '';
      if (nombreH) herramientasClave.push(nombreH);

      const mant = ultimoMantPorHerramienta.get(inv.herramienta_id);
      if (mant) {
        const campos = [
          ['Aceite', mant.nivel_aceite],
          ['Mangueras', mant.estado_mangueras],
          ['Presión', mant.presion_trabajo],
          ['Limpieza', mant.estado_limpieza],
        ] as Array<[string, string]>;

        for (const [cName, cVal] of campos) {
          if (!cVal) continue;
          if (REGEX_CRITICO.test(cVal)) {
            bloqueadores.push(`Herramienta ${nombreH} con daño crítico (${cName}: ${cVal})`);
          } else if (REGEX_ADVERTENCIA.test(cVal)) {
            advertencias.push(`Herramienta ${nombreH} con mantenimiento pendiente (${cName}: ${cVal})`);
          }
        }
      }
    }

    // 4. Bolsos asignados al camión
    for (const bolso of camion.bolsos) {
      if (bolso.estado !== 'ACTIVO') {
        advertencias.push(`Bolso "${bolso.nombre_bolso}" marcado INACTIVO`);
      }
      const ultCb = bolso.checklists[0];
      if (ultCb && ultCb.detalles.length > 0) {
        const names = ultCb.detalles
          .map((d) => d.inventarioId?.herramientaId?.nombre_herramienta || 'Ítem')
          .slice(0, 3)
          .join(', ');
        advertencias.push(`Bolso "${bolso.nombre_bolso}" con faltantes: ${names}`);
      }
    }

    let aptitud: estado_aptitud_movil = 'APTO';
    if (bloqueadores.length > 0) {
      aptitud = 'FUERA_DE_SERVICIO';
    } else if (advertencias.length > 0) {
      aptitud = 'CONDICIONAL';
    }

    // Score táctico para recomendación automática
    let score = aptitud === 'APTO' ? 100 : aptitud === 'CONDICIONAL' ? 45 : -500;
    if (incidentRegex) {
      const matchSpec = camion.especialidad && incidentRegex.test(camion.especialidad) ? 35 : 0;
      const matchTools = herramientasClave.filter((h) => incidentRegex.test(h)).length * 10;
      score += matchSpec + Math.min(matchTools, 40);
    }

    const razon_resumen =
      bloqueadores[0] ||
      advertencias[0] ||
      'Unidad verificada y operativa para despacho inmediato';

    return {
      camion_id: camion.id,
      nombre_camion: camion.nombre_camion,
      cuartel_id: camion.cuartel_id,
      especialidad: camion.especialidad,
      patente: camion.patente,
      estado_base: camion.estado,
      aptitud,
      score_recomendacion: score,
      bloqueadores,
      advertencias,
      herramientas_clave: herramientasClave.slice(0, 8),
      ultimo_checklist_diario: lastChecklist ? lastChecklist.fecha_control : null,
      ultimo_control_fluidos: lastFluids ? lastFluids.fecha_control : null,
      bolsos_vinculados: camion.bolsos.map((b) => ({
        id: b.id,
        nombre_bolso: b.nombre_bolso,
        estado: b.estado,
      })),
      razon_resumen,
    };
  });
}
