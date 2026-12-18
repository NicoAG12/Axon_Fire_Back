import express from 'express';
import { UsuarioController } from '../modules/users/user.controller';
import { verificarHeaders, verificarRolAdmin } from '../middlewares/auth.middleware';

const router = express.Router();
const usuarioController = new UsuarioController();

router.post('/crear', verificarHeaders, verificarRolAdmin, usuarioController.crearUsuario);
// Permitido a cualquier efectivo autenticado dentro de su cuartel (necesario para PAR, perfil, tripulación y MAYDAY)
router.get('/bomberos', verificarHeaders, usuarioController.obtenerBomberos);
router.get('/rangos', verificarHeaders, usuarioController.obtenerRangos);
router.patch('/:id/toggle-activo', verificarHeaders, verificarRolAdmin, usuarioController.toggleActivo);
router.patch('/:id', verificarHeaders, usuarioController.actualizarUsuario);
router.delete('/:id', verificarHeaders, verificarRolAdmin, usuarioController.eliminarUsuario);

export default router;
