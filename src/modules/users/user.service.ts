import bcrypt from "bcrypt";
import { user_roles } from "@prisma/client";
import { UsuarioRepositorio } from "./user.repository";
import { crearUsuarioDTO } from "./DTO/crear_usuario_dto";
import { actualizarUsuarioDTO } from "./DTO/actualizar_usuario_dto";

export class HttpError extends Error {
    statusCode: number;

    constructor(message: string, statusCode: number) {
        super(message);
        this.statusCode = statusCode;
    }
}

export interface RequesterInfo {
    id_usuario: string;
    rol: string;
}

export class UsuarioService {
    private usuarioRepo: UsuarioRepositorio;

    constructor() {
        this.usuarioRepo = new UsuarioRepositorio();
    }

    crearUsuario = async (data: crearUsuarioDTO) => {
        const usuario = await this.usuarioRepo.obtenerUsuarioPorNombreUsuario(data.nombre_usuario);
        if (usuario) {
            throw new Error("El usuario ya existe")
        }
        const nuevoUsuario = await this.usuarioRepo.crearUsuario(data);
        return nuevoUsuario;
    }

    obtenerBomberos = async () => {
        return await this.usuarioRepo.obtenerBomberos();
    }

    obtenerRangos = async () => {
        return await this.usuarioRepo.obtenerRangos();
    }

    toggleActivo = async (id: string) => {
        return await this.usuarioRepo.toggleActivo(id);
    }

    actualizarUsuario = async (id: string, data: actualizarUsuarioDTO, requester: RequesterInfo) => {
        const usuarioActual = await this.usuarioRepo.obtenerUsuarioPorId(id);
        if (!usuarioActual) {
            throw new HttpError("Usuario no encontrado", 404);
        }

        const esAdmin = requester.rol === 'ADMIN';
        if (!esAdmin) {
            if (requester.id_usuario !== id) {
                throw new HttpError("No tiene permisos para modificar otro usuario", 403);
            }
            if (
                data.rol !== undefined ||
                data.rango !== undefined ||
                data.nombre_usuario !== undefined ||
                data.bombero !== undefined
            ) {
                throw new HttpError("Solo tiene permisos para modificar su propia contraseña", 403);
            }
            if (!data.password || !data.password.trim()) {
                throw new HttpError("La contraseña no puede estar vacía", 400);
            }
        }

        let passwordHash: string | undefined;
        if (data.password !== undefined && data.password !== '') {
            if (data.password.length < 6) {
                throw new HttpError("La contraseña debe tener al menos 6 caracteres", 400);
            }
            const salt = await bcrypt.genSalt(10);
            passwordHash = await bcrypt.hash(data.password, salt);
        }

        let rolActualizado: user_roles | undefined;
        if (data.rol !== undefined) {
            if (!Object.values(user_roles).includes(data.rol)) {
                throw new HttpError("Rol de usuario no válido", 400);
            }
            if (id === requester.id_usuario && data.rol !== 'ADMIN') {
                throw new HttpError("No podés quitar tu propio rol de administrador", 400);
            }
            if (usuarioActual.rol === 'ADMIN' && data.rol !== 'ADMIN') {
                const totalAdmins = await this.usuarioRepo.contarAdmins();
                if (totalAdmins <= 1) {
                    throw new HttpError("Debe permanecer al menos un administrador en el sistema", 400);
                }
            }
            rolActualizado = data.rol;
        }

        let nombreUsuarioActualizado: string | undefined;
        if (data.nombre_usuario !== undefined) {
            const trimmedUser = data.nombre_usuario.trim();
            if (!trimmedUser) {
                throw new HttpError("El nombre de usuario no puede estar vacío", 400);
            }
            if (trimmedUser !== usuarioActual.nombre_usuario) {
                const existente = await this.usuarioRepo.obtenerUsuarioPorNombreUsuario(trimmedUser);
                if (existente && existente.id !== id) {
                    throw new HttpError("El nombre de usuario ya está en uso", 409);
                }
            }
            nombreUsuarioActualizado = trimmedUser;
        }

        const bomberoUpdate: { nombre?: string; apellido?: string; rango?: string } = {};
        const rangoSolicitado = data.rango ?? data.bombero?.rango;
        if (rangoSolicitado !== undefined && rangoSolicitado !== '') {
            const rangoValido = await this.usuarioRepo.resolverRango(rangoSolicitado.trim());
            if (!rangoValido) {
                throw new HttpError("El rango seleccionado no es válido", 400);
            }
            bomberoUpdate.rango = rangoValido.id;
        }

        if (data.bombero?.nombre !== undefined) {
            const nombreTrimmed = data.bombero.nombre.trim();
            if (!nombreTrimmed) {
                throw new HttpError("El nombre no puede estar vacío", 400);
            }
            bomberoUpdate.nombre = nombreTrimmed;
        }

        if (data.bombero?.apellido !== undefined) {
            const apellidoTrimmed = data.bombero.apellido.trim();
            if (!apellidoTrimmed) {
                throw new HttpError("El apellido no puede estar vacío", 400);
            }
            bomberoUpdate.apellido = apellidoTrimmed;
        }

        const hasChanges =
            passwordHash !== undefined ||
            rolActualizado !== undefined ||
            nombreUsuarioActualizado !== undefined ||
            Object.keys(bomberoUpdate).length > 0;

        if (!hasChanges) {
            throw new HttpError("No se enviaron cambios para actualizar", 400);
        }

        return await this.usuarioRepo.actualizarUsuario(id, {
            passwordHash,
            rol: rolActualizado,
            nombre_usuario: nombreUsuarioActualizado,
            bombero: Object.keys(bomberoUpdate).length > 0 ? bomberoUpdate : undefined
        });
    }

    eliminarUsuario = async (id: string, requester: RequesterInfo) => {
        if (id === requester.id_usuario) {
            throw new HttpError("No podés eliminar tu propio usuario", 400);
        }

        const usuarioActual = await this.usuarioRepo.obtenerUsuarioPorId(id);
        if (!usuarioActual) {
            throw new HttpError("Usuario no encontrado", 404);
        }

        if (usuarioActual.rol === 'ADMIN') {
            const totalAdmins = await this.usuarioRepo.contarAdmins();
            if (totalAdmins <= 1) {
                throw new HttpError("No se puede eliminar al último administrador del sistema", 400);
            }
        }

        const historial = await this.usuarioRepo.contarHistorialOperativo(id);
        if (historial.total > 0) {
            throw new HttpError(
                "No se puede eliminar este usuario porque tiene historial operativo registrado (alertas, asistencias o controles). Te recomendamos desactivarlo en su lugar.",
                409
            );
        }

        return await this.usuarioRepo.eliminarUsuario(id);
    }
}
