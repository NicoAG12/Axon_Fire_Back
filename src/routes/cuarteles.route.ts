import express from 'express';
import { CuartelesController } from '../modules/cuarteles/cuarteles.controller';
import { verificarHeaders, verificarRolAdmin, verificarRolSuperAdmin } from '../middlewares/auth.middleware';
import { idempotente } from '../middlewares/idempotency.middleware';

const router = express.Router();
const controller = new CuartelesController();

router.get('/', verificarHeaders, controller.listarCuarteles);
router.get('/provincial/resumen', verificarHeaders, controller.resumenProvincial);
router.get('/apoyos/activos', verificarHeaders, controller.listarApoyos);
router.post('/apoyos/solicitar', verificarHeaders, verificarRolAdmin, idempotente, controller.solicitarApoyo);
router.patch('/apoyos/:id/responder', verificarHeaders, verificarRolAdmin, idempotente, controller.responderApoyo);
router.post('/apoyos/:alertaId/traspaso-mando', verificarHeaders, verificarRolAdmin, idempotente, controller.traspasarMando);
router.get('/:id', verificarHeaders, controller.obtenerPorId);
router.post('/', verificarHeaders, verificarRolSuperAdmin, controller.crearCuartel);
router.patch('/:id', verificarHeaders, verificarRolAdmin, controller.actualizarCuartel);

export default router;
