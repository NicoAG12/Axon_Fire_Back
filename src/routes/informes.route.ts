import express from 'express';
import { InformesController } from '../modules/informes/informes.controller';
import { verificarHeaders } from '../middlewares/auth.middleware';
import { idempotente } from '../middlewares/idempotency.middleware';

const router = express.Router();
const informesController = new InformesController();

router.get('/:alertaId/pdf', verificarHeaders, informesController.generarPDF);
router.get('/:alertaId/datos', verificarHeaders, informesController.obtenerDatosInforme);
router.patch('/:alertaId/guardar', verificarHeaders, idempotente, informesController.guardarInforme);

export default router;
