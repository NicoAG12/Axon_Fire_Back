import express from 'express';
import { EscenaController } from '../modules/escena/escena.controller';
import { verificarHeaders } from '../middlewares/auth.middleware';
import { idempotente } from '../middlewares/idempotency.middleware';

const router = express.Router();
const controller = new EscenaController();

router.get('/:alertaId', verificarHeaders, controller.obtenerEscena);
router.post('/:alertaId/zona-caliente', verificarHeaders, idempotente, controller.gestionarZonaCaliente);
router.post('/:alertaId/era/ingreso', verificarHeaders, idempotente, controller.registrarIngresoEra);
router.patch('/era/:registroId/egreso', verificarHeaders, idempotente, controller.registrarEgresoEra);
router.post('/:alertaId/mayday', verificarHeaders, idempotente, controller.declararMayday);
router.patch('/mayday/:maydayId/resolver', verificarHeaders, idempotente, controller.resolverMayday);

export default router;
