import express from 'express';
import { DespachoController } from '../modules/despacho/despacho.controller';
import { verificarHeaders, verificarRolAdmin } from '../middlewares/auth.middleware';
import { idempotente } from '../middlewares/idempotency.middleware';

const router = express.Router();
const controller = new DespachoController();

router.get('/flota/estado', verificarHeaders, controller.estadoFlota);
router.post('/recomendar', verificarHeaders, controller.recomendar);
router.get('/alerta/:alertaId', verificarHeaders, controller.obtenerPorAlerta);
router.post('/asignar', verificarHeaders, verificarRolAdmin, idempotente, controller.asignarUnidades);
router.post('/abordar', verificarHeaders, idempotente, controller.abordarUnidad);

export default router;
