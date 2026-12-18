import { Response } from 'express';
import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { InformesRepositorio } from './informes.repository';
import { ActualizarBorradorDTO } from './DTO/informes_dto';
import { formatToARTString } from '../../lib/utils';
import { AlertaRepositorio } from '../alerta/alerta.repository';

function resolveAssetPath(filename: string): string | null {
  const candidates = [
    path.resolve(__dirname, '../../../utils', filename),
    path.join(process.cwd(), 'utils', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export class InformesService {
  private repo: InformesRepositorio;
  private alertaRepo: AlertaRepositorio;

  constructor() {
    this.repo = new InformesRepositorio();
    this.alertaRepo = new AlertaRepositorio();
  }

  guardarInforme = async (alertaId: string, data: ActualizarBorradorDTO, userId: string) => {
    const alerta = await this.alertaRepo.buscarAlertaPorID(alertaId);
    if (!alerta) return { success: false, message: 'Alerta no existente' };
    if (alerta.estadoAlerta.nombre_estado !== 'FINALIZADO') {
      return { success: false, message: 'Alerta no finalizada' };
    }

    const resultado = await this.repo.actualizarInforme(alertaId, data, userId);
    if (resultado) return { success: true, message: 'Informe guardado exitosamente' };
    return { success: false, message: 'Error al guardar informe' };
  };

  obtenerDatosInforme = async (alertaId: string) => {
    const alerta = await this.repo.obtenerDatosParaInforme(alertaId);
    if (!alerta) throw new Error('Alerta no encontrada');
    return {
      ...(alerta.informe || { alerta_id: alertaId, observaciones_admin: '', detalles_propiedad: '' }),
      alerta,
    };
  };

  generarPDF = (alertaId: string, res: Response) => {
    return new Promise<void>(async (resolve, reject) => {
      try {
        const alerta = await this.repo.obtenerDatosParaInforme(alertaId);
        if (!alerta) return reject(new Error('Alerta no encontrada'));

        const informe = alerta.informe;
        const cuartel = alerta.cuartel;
        const buffers: Buffer[] = [];
        const doc = new PDFDocument({
          size: 'A4',
          margins: { top: 125, bottom: 50, left: 50, right: 50 },
          info: {
            Title: 'Constancia de Intervención - Axion Fire',
            Author: `Axion Fire - ${cuartel?.nombre || 'Red Provincial'}`,
          },
        });

        doc.on('data', (chunk: Buffer) => buffers.push(chunk));
        doc.on('end', () => {
          const pdfBuffer = Buffer.concat(buffers);
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader(
            'Content-Disposition',
            `inline; filename="informe_emergencia_${alertaId.substring(0, 8)}.pdf"`
          );
          res.end(pdfBuffer);
          resolve();
        });
        doc.on('error', reject);

        const logoCentro = resolveAssetPath('prueba_2.png');
        const logoIzq = resolveAssetPath('prueba.png');

        const nombreCuartel = (
          cuartel?.nombre || 'ASOCIACIÓN CUERPO DE RESCATE Y BOMBEROS VOLUNTARIOS DE YERBA BUENA'
        ).toUpperCase();
        const dirCuartel = cuartel?.direccion || 'PERU ESQ J.I. THAMES';
        const telCuartel = cuartel?.telefono || '0381-4252670';
        const resCuartel = cuartel?.resolucion || 'D.P.J. 228/08';
        const ciudadCuartel = cuartel?.ciudad || 'Yerba Buena';

        const addHeader = () => {
          const originalY = doc.y;

          if (logoCentro) {
            const centerImageWidth = 250;
            const centerX = doc.page.width / 2 - centerImageWidth / 2;
            doc.image(logoCentro, centerX, 15, { width: centerImageWidth });
          }

          if (logoIzq) {
            doc.image(logoIzq, 50, 25, { width: 60 });
          }

          doc.fontSize(9).font('Helvetica-Bold');
          doc.text(nombreCuartel, 0, 28, { align: 'center', width: doc.page.width });
          doc.fontSize(8).font('Helvetica');
          doc.text(`DOMICILIO: ${dirCuartel} – TELEFONO: ${telCuartel}`, 0, 42, {
            align: 'center',
            width: doc.page.width,
          });
          doc.text(`RESOLUCION: ${resCuartel} | CÓDIGO CUARTEL: ${cuartel?.codigo || 'YB-01'}`, 0, 54, {
            align: 'center',
            width: doc.page.width,
          });

          doc.moveTo(50, 115).lineTo(545, 115).stroke();
          doc.y = Math.max(originalY, 125);
          doc.x = 50;
        };

        doc.on('pageAdded', addHeader);
        addHeader();

        const fechaActual = new Date().toLocaleDateString('es-AR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
        doc.fontSize(10).font('Helvetica').text(`Ciudad de ${ciudadCuartel}, ${fechaActual}`, { align: 'right' });
        doc.moveDown(1.2);

        doc.fontSize(18).font('Helvetica-Bold').text('Constancia Oficial de Intervención', { align: 'center' });
        doc.moveDown(0.3);
        doc
          .fontSize(9)
          .font('Helvetica')
          .text(`Expediente / Siniestro #${alerta.id.substring(0, 8).toUpperCase()}`, { align: 'center' });
        doc.moveDown(1.2);

        // Datos de la emergencia
        doc.fontSize(12).font('Helvetica-Bold').text('Datos de la Emergencia y Cronología');
        doc.moveDown(0.4);

        const duracionHoras = ((alerta.duracion_total_alerta || 0) / 3_600_000).toFixed(2);
        const datosGenerales = [
          ['Cuartel Actuante', `${cuartel?.nombre || 'N/A'} (${cuartel?.codigo || 'N/A'})`],
          ['Comando de Incidente', alerta.comandante_incidente_nombre || alerta.cuartelComandante?.nombre || 'Comando Local'],
          ['Tipo de siniestro', alerta.subCategoriaAlerta?.nombre_sub_categoria || 'No especificado'],
          ['Categoría / Prioridad', `${alerta.subCategoriaAlerta?.categoriaAlerta?.nombre_categoria || 'N/A'} (${alerta.prioridad})`],
          ['Estado', alerta.estadoAlerta?.nombre_estado || 'No especificado'],
          ['Ubicación', alerta.ubicacion || 'No especificada'],
          ['Fecha/hora despacho', formatToARTString(alerta.fecha_hora) || 'N/A'],
          ['Arribo a escena', alerta.hora_arribo_escena ? `${formatToARTString(alerta.hora_arribo_escena)} (${alerta.origen_tiempos})` : 'No registrado'],
          ['Regreso a base', alerta.hora_regreso_base ? `${formatToARTString(alerta.hora_regreso_base)} (${alerta.origen_tiempos})` : 'No registrado'],
          ['Finalización / Duración', `${formatToARTString(alerta.fecha_hora_finalizacion) || 'En curso'} (${duracionHoras} horas)`],
        ];

        doc.fontSize(10);
        for (const [label, valor] of datosGenerales) {
          doc.font('Helvetica-Bold').text(`${label}: `, { continued: true });
          doc.font('Helvetica').text(String(valor));
        }

        // Unidades desplegadas e historial de aptitud de salida
        doc.moveDown(1);
        doc.fontSize(12).font('Helvetica-Bold').text('Unidades Desplegadas y Estado de Aptitud');
        doc.moveDown(0.4);
        if (!alerta.unidades_despachadas || alerta.unidades_despachadas.length === 0) {
          doc.fontSize(10).font('Helvetica').text('Sin móviles asignados en sistema de despacho.');
        } else {
          for (const d of alerta.unidades_despachadas) {
            const trip = d.tripulacion
              .map((t: any) => {
                const nom = t.usuario?.bombero
                  ? `${t.usuario.bombero.nombre} ${t.usuario.bombero.apellido}`
                  : t.usuario?.nombre_usuario;
                return `${nom}${t.es_chofer ? ' (Chofer)' : ''}`;
              })
              .join(', ');
            doc
              .fontSize(10)
              .font('Helvetica-Bold')
              .text(`• ${d.camion.nombre_camion} [${d.aptitud_salida}] (${d.camion.cuartel?.codigo || 'Base'})`);
            doc
              .fontSize(9)
              .font('Helvetica')
              .text(`  Condición de salida: ${d.observaciones_salida || 'Conforme'}`);
            doc.text(`  Dotación a bordo: ${trip || 'Sin tripulantes registrados en aplicación'}`);
          }
        }

        // Personal asistente
        doc.moveDown(1);
        doc.fontSize(12).font('Helvetica-Bold').text('Personal Asistente Confirmado');
        doc.moveDown(0.4);

        if (!alerta.respuestas || alerta.respuestas.length === 0) {
          doc.fontSize(10).font('Helvetica').text('No se registraron asistencias confirmadas.');
        } else {
          const tableTop = doc.y;
          const col1 = 50;
          const col2 = 75;
          const col3 = 220;
          const col4 = 340;
          const col5 = 425;

          doc.fontSize(9).font('Helvetica-Bold');
          doc.text('#', col1, tableTop);
          doc.text('Nombre y Apellido', col2, tableTop);
          doc.text('Rango', col3, tableTop);
          doc.text('Modalidad', col4, tableTop);
          doc.text('Cuartel / Móvil', col5, tableTop);
          doc.moveDown(0.3);
          doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
          doc.moveDown(0.3);

          doc.fontSize(9).font('Helvetica');
          alerta.respuestas.forEach((r: any, i: number) => {
            const bombero = r.usuarioId?.bombero;
            const y = doc.y;
            const nombreFull = bombero ? `${bombero.nombre} ${bombero.apellido}` : 'N/A';
            const mod = r.modalidad_respuesta === 'DIRECTO' ? 'Directo Escena' : 'Cuartel';
            const movilTxt = r.movilAsignado?.nombre_camion || r.usuarioId?.cuartel?.codigo || '-';
            doc.text(`${i + 1}`, col1, y);
            doc.text(nombreFull, col2, y, { width: 140 });
            doc.text(bombero?.rangoBombero?.nombre_rol || 'N/A', col3, y, { width: 110 });
            doc.text(mod, col4, y, { width: 80 });
            doc.text(movilTxt, col5, y, { width: 115 });
            doc.moveDown(0.3);
          });
          doc.x = 50;
        }

        // Control ERA / Zona Caliente y Seguridad
        if (alerta.registros_zona_caliente?.length > 0 || alerta.alertas_mayday?.length > 0) {
          doc.moveDown(1);
          doc.fontSize(12).font('Helvetica-Bold').text('Seguridad en Escena (Zona Caliente / ERA / MAYDAY)');
          doc.moveDown(0.4);
          for (const reg of alerta.registros_zona_caliente) {
            const nom = reg.usuario?.bombero
              ? `${reg.usuario.bombero.nombre} ${reg.usuario.bombero.apellido}`
              : reg.usuario?.nombre_usuario;
            doc
              .fontSize(9)
              .font('Helvetica')
              .text(
                `• ERA ${nom} (${reg.pareja_o_sector || 'Zona Caliente'}): Ingreso ${formatToARTString(
                  reg.ingreso_en
                )} / Egreso ${reg.egreso_en ? formatToARTString(reg.egreso_en) : 'Sin egreso'} (${reg.presion_inicial_bar} bar)`
              );
          }
          for (const md of alerta.alertas_mayday) {
            const nom = md.usuario_afectado?.bombero
              ? `${md.usuario_afectado.bombero.nombre} ${md.usuario_afectado.bombero.apellido}`
              : md.usuario_afectado?.nombre_usuario;
            doc
              .fontSize(9)
              .font('Helvetica-Bold')
              .text(
                `• ALERTA MAYDAY [${md.origen} - ${md.estado}] Efectivo: ${nom} | ${md.motivo}${
                  md.notas_resolucion ? ` (${md.notas_resolucion})` : ''
                }`
              );
          }
        }

        // Apoyo Inter-Cuarteles y Traspaso de Mando
        if (alerta.apoyos_cuarteles?.length > 0 || alerta.logs_comando?.length > 0) {
          doc.moveDown(1);
          doc.fontSize(12).font('Helvetica-Bold').text('Coordinación Inter-Cuarteles y Mando');
          doc.moveDown(0.4);
          for (const ap of alerta.apoyos_cuarteles) {
            doc
              .fontSize(9)
              .font('Helvetica')
              .text(
                `• Apoyo ${ap.cuartel_solicitante.codigo} -> ${ap.cuartel_destino.codigo}: ${ap.recurso_solicitado} [${ap.estado}]`
              );
          }
          for (const lm of alerta.logs_comando) {
            doc
              .fontSize(9)
              .font('Helvetica')
              .text(
                `• Relevo de Mando: ${lm.comandante_anterior || 'Base'} -> ${lm.comandante_nuevo} (${lm.motivo || 'Coordinación'})`
              );
          }
        }

        doc.moveDown(1);
        doc.fontSize(12).font('Helvetica-Bold').text('Observaciones de la Emergencia');
        doc.moveDown(0.4);
        doc.fontSize(10).font('Helvetica').text(alerta.observaciones || 'Sin observaciones registradas.', {
          align: 'justify',
        });

        if (informe?.observaciones_admin) {
          doc.moveDown(1);
          doc.fontSize(12).font('Helvetica-Bold').text('Informe Post-Emergencia / Observaciones del Comando');
          doc.moveDown(0.4);
          doc.fontSize(10).font('Helvetica').text(informe.observaciones_admin, { align: 'justify' });
        }

        if (informe?.detalles_propiedad) {
          doc.moveDown(1);
          doc.fontSize(12).font('Helvetica-Bold').text('Detalles de la Propiedad Afectada');
          doc.moveDown(0.4);
          doc.fontSize(10).font('Helvetica').text(informe.detalles_propiedad, { align: 'justify' });
        }

        doc.moveDown(2);
        doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
        doc.moveDown(0.5);
        doc
          .fontSize(8)
          .font('Helvetica')
          .text(
            `Documento generado el ${new Date().toLocaleDateString('es-AR')} a las ${new Date().toLocaleTimeString('es-AR')}`,
            { align: 'center' }
          );
        doc.text(
          'Este documento es válido para presentación ante aseguradoras, defensa civil y organismos de desarrollo social.',
          { align: 'center' }
        );

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  };
}
