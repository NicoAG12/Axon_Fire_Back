import { prisma } from "../../lib/prisma";
import { crearUsuarioDTO } from "./DTO/crear_usuario_dto";
import { user_roles } from "@prisma/client";
import { randomUUID } from "crypto";
import bcrypt from "bcrypt";

export interface ActualizarUsuarioRepoData {
  passwordHash?: string;
  rol?: user_roles;
  nombre_usuario?: string;
  cuartel_id?: string;
  bombero?: {
    nombre?: string;
    apellido?: string;
    rango?: string;
  };
}

export class UsuarioRepositorio {
  async crearUsuario(data: crearUsuarioDTO, cuartelId: string) {
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(data.password, salt);

    return await prisma.usuarios.create({
      data: {
        id: randomUUID(),
        nombre_usuario: data.nombre_usuario,
        password: passwordHash,
        rol: data.rol,
        cuartel_id: cuartelId,
        bombero: data.bombero
          ? {
              create: {
                id: randomUUID(),
                nombre: data.bombero.nombre,
                apellido: data.bombero.apellido,
                rango: data.bombero.rango,
              },
            }
          : undefined,
      },
      include: {
        bombero: {
          include: {
            rangoBombero: true,
          },
        },
        cuartel: {
          select: {
            id: true,
            nombre: true,
            codigo: true,
            ciudad: true,
          },
        },
      },
    });
  }

  async obtenerUsuarioPorNombreUsuario(nombre_usuario: string) {
    return await prisma.usuarios.findFirst({
      where: {
        nombre_usuario: {
          equals: nombre_usuario.trim(),
          mode: "insensitive",
        },
      },
      include: {
        cuartel: true,
        bombero: {
          include: {
            rangoBombero: true,
          },
        },
      },
    });
  }

  async obtenerUsuarioPorId(id: string) {
    return await prisma.usuarios.findUnique({
      where: { id },
      include: {
        cuartel: true,
        bombero: {
          include: {
            rangoBombero: true,
          },
        },
      },
    });
  }

  async obtenerBomberos(cuartelId: string | null) {
    return await prisma.bomberos.findMany({
      where: cuartelId
        ? {
            usuarioId: {
              cuartel_id: cuartelId,
            },
          }
        : undefined,
      include: {
        usuarioId: {
          select: {
            id: true,
            nombre_usuario: true,
            rol: true,
            activo: true,
            cuartel_id: true,
            cuartel: {
              select: {
                id: true,
                nombre: true,
                codigo: true,
                ciudad: true,
              },
            },
          },
        },
        rangoBombero: true,
      },
    });
  }

  async obtenerRangos() {
    return await prisma.bomberos_rangos.findMany({
      orderBy: {
        nombre_rol: "asc",
      },
    });
  }

  async resolverRango(rangoInput: string) {
    return await prisma.bomberos_rangos.findFirst({
      where: {
        OR: [
          { id: rangoInput },
          { nombre_rol: { equals: rangoInput, mode: "insensitive" } },
        ],
      },
    });
  }

  async contarAdmins(cuartelId?: string) {
    return await prisma.usuarios.count({
      where: {
        rol: { in: ["ADMIN", "SUPERADMIN"] },
        ...(cuartelId ? { cuartel_id: cuartelId } : {}),
      },
    });
  }

  async contarHistorialOperativo(usuarioId: string) {
    const [
      alertas,
      respuestas,
      comunicaciones,
      checklistsCamiones,
      checklistsBolsos,
      checklistsCuartel,
      pois,
      fluidos,
      mantenimientos,
      eraRegistros,
      maydays,
      tripulaciones,
    ] = await Promise.all([
      prisma.alerta.count({ where: { usuario_alta_alerta: usuarioId } }),
      prisma.respuestas_alertas.count({ where: { usuario_id: usuarioId } }),
      prisma.registros_comunicacion.count({ where: { usuario_id: usuarioId } }),
      prisma.checklist_camiones_diario.count({ where: { usuario_id: usuarioId } }),
      prisma.checklist_bolsos_emergencia.count({ where: { usuario_id: usuarioId } }),
      prisma.checklist_cuartel.count({ where: { usuario_id: usuarioId } }),
      prisma.puntos_interes.count({ where: { creado_por: usuarioId } }),
      prisma.control_fluidos.count({ where: { usuario_id: usuarioId } }),
      prisma.mantenimiento_herramientas.count({ where: { usuario_id: usuarioId } }),
      prisma.registros_zona_caliente.count({
        where: { OR: [{ usuario_id: usuarioId }, { registrado_por_id: usuarioId }] },
      }),
      prisma.alertas_mayday.count({
        where: { OR: [{ usuario_afectado_id: usuarioId }, { reportado_por_id: usuarioId }] },
      }),
      prisma.tripulacion_despacho.count({ where: { usuario_id: usuarioId } }),
    ]);

    const total =
      alertas +
      respuestas +
      comunicaciones +
      checklistsCamiones +
      checklistsBolsos +
      checklistsCuartel +
      pois +
      fluidos +
      mantenimientos +
      eraRegistros +
      maydays +
      tripulaciones;

    return {
      total,
      alertas,
      respuestas,
      comunicaciones,
      checklists: checklistsCamiones + checklistsBolsos + checklistsCuartel,
      pois,
      fluidos,
      mantenimientos,
    };
  }

  async toggleActivo(id: string) {
    const usuario = await prisma.usuarios.findUnique({
      where: { id },
      select: { activo: true, rol: true, cuartel_id: true },
    });

    if (!usuario) {
      throw new Error("Usuario no encontrado");
    }

    if (usuario.rol === "ADMIN" || usuario.rol === "SUPERADMIN") {
      throw new Error("No se puede desactivar a un administrador");
    }

    return prisma.usuarios.update({
      where: { id },
      data: { activo: !usuario.activo },
      select: { id: true, activo: true },
    });
  }

  async actualizarUsuario(id: string, data: ActualizarUsuarioRepoData) {
    return await prisma.$transaction(async (tx) => {
      const userUpdateData: {
        password?: string;
        rol?: user_roles;
        nombre_usuario?: string;
        cuartel_id?: string;
      } = {};

      if (data.passwordHash !== undefined) userUpdateData.password = data.passwordHash;
      if (data.rol !== undefined) userUpdateData.rol = data.rol;
      if (data.nombre_usuario !== undefined) userUpdateData.nombre_usuario = data.nombre_usuario;
      if (data.cuartel_id !== undefined) userUpdateData.cuartel_id = data.cuartel_id;

      if (Object.keys(userUpdateData).length > 0) {
        await tx.usuarios.update({
          where: { id },
          data: userUpdateData,
        });
      }

      if (data.bombero && Object.keys(data.bombero).length > 0) {
        const existeBombero = await tx.bomberos.findUnique({
          where: { usuario_id: id },
        });

        if (existeBombero) {
          await tx.bomberos.update({
            where: { usuario_id: id },
            data: data.bombero,
          });
        }
      }

      return await tx.usuarios.findUnique({
        where: { id },
        select: {
          id: true,
          nombre_usuario: true,
          rol: true,
          activo: true,
          cuartel_id: true,
          cuartel: {
            select: {
              id: true,
              nombre: true,
              codigo: true,
              ciudad: true,
            },
          },
          bombero: {
            include: {
              rangoBombero: true,
            },
          },
        },
      });
    });
  }

  async eliminarUsuario(id: string) {
    return await prisma.$transaction(async (tx) => {
      await tx.tokens_dispositivos.deleteMany({
        where: { usuario_id: id },
      });

      await tx.bomberos.deleteMany({
        where: { usuario_id: id },
      });

      return await tx.usuarios.delete({
        where: { id },
        select: { id: true, nombre_usuario: true },
      });
    });
  }
}
