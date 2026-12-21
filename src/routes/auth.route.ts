import express from 'express';
import { AuthController } from '../modules/auth/auth.controller';
import { verificarHeaders } from '../middlewares/auth.middleware';

const router = express.Router();
const authController = new AuthController();

router.get('/cuarteles', authController.listarCuarteles);
router.post('/login', authController.login);
router.get('/perfil', verificarHeaders, authController.perfil);

export default router;
