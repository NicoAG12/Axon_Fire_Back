import bcrypt from "bcrypt";
import { user_roles } from "@prisma/client";
import { UsuarioRepositorio } from "./user.repository";
import { crearUsuarioDTO } from "./DTO/crear_usuario_dto";
import { actualizarUsuarioDTO } from "./DTO/actualizar_usuario_dto";
import { CuartelRequestContext, DEFAULT_CUARTEL_ID } from "../../lib/cuartelScope";
import { prisma } from "../../lib/prisma";

export class HttpError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export class UsuarioService {
  private usuarioRepo: UsuarioRepositorio;

  constructor() {
    this.usuarioRepo = new UsuarioRepositorio();
  }

  crearUsuario = async (data: crearUsuarioDTO, requester: CuartelRequestContext) => {
    const usuario = await this.usuarioRepo.obtenerUsuarioPorNombreUsuario(data.nombre_usuario);
    if (usuario) {
      throw new HttpError("El usuario ya existe", 409);
    }

    const cuartelId =
      requester.isSuperAdmin && data.cuartel_id
        ? data.cuartel_id
        : requester.activeCuartelId || requester.userCuartelId || DEFAULT_CUARTEL_ID;

    const cuartelExiste = await prisma.cuarteles.findUnique({ where: { id: cuartelId } });
    if (!cuartelExiste) {
      throw new HttpError("El cuartel especificado no existe", 400);
    }

    if (data.rol === "SUPERADMIN" && !requester.isSuperAdmin) {
      throw new HttpError("Solo Comando Provincial puede asignar rol SUPERADMIN", 403);
    }

    return await this.usuarioRepo.crearUsuario(data, cuartelId);
  };

  obtenerBomberos = async (cuartelId: string | null) => {
    return await this.usuarioRepo.obtenerBomberos(cuartelId);
  };

  obtenerRangos = async () => {
    return await this.usuarioRepo.obtenerRangos();
  };

  toggleActivo = async (id: string, requester: CuartelRequestContext) => {
    const target = await this.usuarioRepo.obtenerUsuarioPorId(id);
    if (!target) {
      throw new HttpError("Usuario no encontrado", 404);
    }
    if (!requester.isSuperAdmin && target.cuartel_id !== requester.userCuartelId) {
      throw new HttpError("No tiene permisos sobre personal de otro cuartel", 403);
    }
    return await this.usuarioRepo.toggleActivo(id);
  };

  actualizarUsuario = async (id: string, data: actualizarUsuarioDTO, requester: CuartelRequestContext) => {
    const usuarioActual = await this.usuarioRepo.obtenerUsuarioPorId(id);
    if (!usuarioActual) {
      throw new HttpError("Usuario no encontrado", 404);
    }

    const esAdmin = requester.rol === "ADMIN" || requester.rol === "SUPERADMIN";
    if (!esAdmin) {
      if (requester.id_usuario !== id) {
        throw new HttpError("No tiene permisos para modificar otro usuario", 403);
      }
      if (
        data.rol !== undefined ||
        data.rango !== undefined ||
        data.nombre_usuario !== undefined ||
        data.bombero !== undefined ||
        data.cuartel_id !== undefined
      ) {
        throw new HttpError("Solo tiene permisos para modificar su propia contraseña", 403);
      }
      if (!data.password || !data.password.trim()) {
        throw new HttpError("La contraseña no puede estar vacía", 400);
      }
    } else if (!requester.isSuperAdmin && usuarioActual.cuartel_id !== requester.userCuartelId) {
      throw new HttpError("No tiene permisos para modificar personal de otro cuartel", 403);
    }

    let passwordHash: string | undefined;
    if (data.password !== undefined && data.password !== "") {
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
      if (data.rol === "SUPERADMIN" && !requester.isSuperAdmin) {
        throw new HttpError("Solo Comando Provincial puede asignar rol SUPERADMIN", 403);
      }
      if (id === requester.id_usuario && data.rol !== requester.rol) {
        throw new HttpError("No podés cambiar tu propio rol en el sistema", 400);
      }
      if (usuarioActual.rol === "ADMIN" && data.rol === "USER") {
        const totalAdmins = await this.usuarioRepo.contarAdmins(usuarioActual.cuartel_id);
        if (totalAdmins <= 1) {
          throw new HttpError("Debe permanecer al menos un administrador en el cuartel", 400);
        }
      }
      rolActualizado = data.rol;
    }

    let cuartelActualizado: string | undefined;
    if (data.cuartel_id !== undefined && data.cuartel_id !== usuarioActual.cuartel_id) {
      if (!requester.isSuperAdmin) {
        throw new HttpError("Solo Comando Provincial puede reasignar personal entre cuarteles", 403);
      }
      const cExiste = await prisma.cuarteles.findUnique({ where: { id: data.cuartel_id } });
      if (!cExiste) {
        throw new HttpError("El cuartel destino no existe", 400);
      }
      cuartelActualizado = data.cuartel_id;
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
    if (rangoSolicitado !== undefined && rangoSolicitado !== "") {
      const rangoValido = await this.usuarioRepo.resolverRango(rangoSolicitado.trim());
      if (!rangoValido) {
        throw new HttpError("El rango seleccionado no es válido", 400);
      }
      bomberoUpdate.rango = rangoValido.id;
    }

    if (data.bombero?.nombre !== undefined) {
      const nombreTrimmed = data.bombero.nombre.trim();
      if (!nombreTrimmed) throw new HttpError("El nombre no puede estar vacío", 400);
      bomberoUpdate.nombre = nombreTrimmed;
    }

    if (data.bombero?.apellido !== undefined) {
      const apellidoTrimmed = data.bombero.apellido.trim();
      if (!apellidoTrimmed) throw new HttpError("El apellido no puede estar vacío", 400);
      bomberoUpdate.apellido = apellidoTrimmed;
    }

    const hasChanges =
      passwordHash !== undefined ||
      rolActualizado !== undefined ||
      nombreUsuarioActualizado !== undefined ||
      cuartelActualizado !== undefined ||
      Object.keys(bomberoUpdate).length > 0;

    if (!hasChanges) {
      throw new HttpError("No se enviaron cambios para actualizar", 400);
    }

    return await this.usuarioRepo.actualizarUsuario(id, {
      passwordHash,
      rol: rolActualizado,
      nombre_usuario: nombreUsuarioActualizado,
      cuartel_id: cuartelActualizado,
      bombero: Object.keys(bomberoUpdate).length > 0 ? bomberoUpdate : undefined,
    });
  };

  eliminarUsuario = async (id: string, requester: CuartelRequestContext) => {
    if (id === requester.id_usuario) {
      throw new HttpError("No podés eliminar tu propio usuario", 400);
    }

    const usuarioActual = await this.usuarioRepo.obtenerUsuarioPorId(id);
    if (!usuarioActual) {
      throw new HttpError("Usuario no encontrado", 404);
    }

    if (!requester.isSuperAdmin && usuarioActual.cuartel_id !== requester.userCuartelId) {
      throw new HttpError("No tiene permisos para eliminar personal de otro cuartel", 403);
    }

    if (usuarioActual.rol === "ADMIN" || usuarioActual.rol === "SUPERADMIN") {
      const totalAdmins = await this.usuarioRepo.contarAdmins(usuarioActual.cuartel_id);
      if (totalAdmins <= 1) {
        throw new HttpError("No se puede eliminar al último administrador del cuartel", 400);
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
  };
}
