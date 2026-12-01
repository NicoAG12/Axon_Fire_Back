import { Request, Response } from 'express';
import { SectoresService } from './sectores.service';
import { CrearSectorDTO, ActualizarSectorDTO } from './DTO/sectores_DTO';

export class SectoresController {
    private service = new SectoresService();

    crear = async (req: Request, res: Response) => {
        try {
            const data: CrearSectorDTO = req.body;
            if (!data.camionId || !data.nombre_sector?.trim()) {
                return res.status(400).json({ error: 'camionId y nombre_sector son requeridos' });
            }
            const resultado = await this.service.crear({
                camionId: data.camionId,
                nombre_sector: data.nombre_sector.trim()
            });
            return res.status(201).json(resultado);
        } catch (error: any) {
            console.error('Error al crear sector:', error);
            return res.status(500).json({ error: error.message });
        }
    };

    obtenerPorCamion = async (req: Request, res: Response) => {
        try {
            const { camionId } = req.params as { camionId: string };
            if (!camionId) {
                return res.status(400).json({ error: 'camionId es requerido' });
            }
            const resultado = await this.service.obtenerPorCamion(camionId);
            return res.status(200).json(resultado);
        } catch (error: any) {
            console.error('Error al obtener sectores:', error);
            return res.status(500).json({ error: error.message });
        }
    };

    actualizar = async (req: Request, res: Response) => {
        try {
            const { id } = req.params as { id: string };
            const data: ActualizarSectorDTO = req.body;
            if (!data.nombre_sector?.trim()) {
                return res.status(400).json({ error: 'nombre_sector es requerido' });
            }
            const resultado = await this.service.actualizar(id, { nombre_sector: data.nombre_sector.trim() });
            return res.status(200).json(resultado);
        } catch (error: any) {
            console.error('Error al actualizar sector:', error);
            if (error?.code === 'P2025') {
                return res.status(404).json({ error: 'Compartimento no encontrado' });
            }
            return res.status(500).json({ error: error.message });
        }
    };

    eliminar = async (req: Request, res: Response) => {
        try {
            const { id } = req.params as { id: string };
            await this.service.eliminar(id);
            return res.status(204).send();
        } catch (error: any) {
            console.error('Error al eliminar sector:', error);
            if (error?.statusCode === 409 || error?.code === 'P2003') {
                const msg = error?.statusCode === 409
                    ? error.message
                    : 'No se puede eliminar este compartimento porque tiene controles históricos asociados.';
                return res.status(409).json({ error: msg });
            }
            if (error?.code === 'P2025') {
                return res.status(404).json({ error: 'Compartimento no encontrado' });
            }
            return res.status(500).json({ error: error.message });
        }
    };
}