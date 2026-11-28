import { prisma } from "../../lib/prisma"
import { crearUsuarioDTO } from "./DTO/crear_usuario_dto"
import { user_roles } from "@prisma/client"
import { randomUUID } from "crypto"
import bcrypt from "bcrypt"

export interface ActualizarUsuarioRepoData {
  passwordHash?: string;
  rol?: user_roles;
  nombre_usuario?: string;
  bombero?: {
    nombre?: string;
    apellido?: string;
    rango?: string;
  };
}

export class UsuarioRepositorio {

  async crearUsuario(data: crearUsuarioDTO) {

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(data.password, salt);

    return await prisma.usuarios.create({
      data: {
        id: randomUUID(), // Inyectado manualmente para Typescript en cliente desactualizado
        nombre_usuario: data.nombre_usuario,
        password: passwordHash,
        rol: data.rol,
        bombero: data.bombero ? {
          create: {
            id: randomUUID(), // Inyectado manualmente temporalmente para Typescript
            nombre: data.bombero.nombre,
            apellido: data.bombero.apellido,
            rango: data.bombero.rango,
          }
        } : undefined
      },
      include: {
        bombero: true
      }
    })
  }

  async obtenerUsuarioPorNombreUsuario(nombre_usuario: string) {
    return await prisma.usuarios.findUnique({
      where: {
        nombre_usuario
      }
    })
  }

  async obtenerUsuarioPorId(id: string) {
    return await prisma.usuarios.findUnique({
      where: { id },
      include: {
        bombero: {
          include: {
            rangoBombero: true
          }
        }
      }
    });
  }

  async obtenerBomberos() {
    return await prisma.bomberos.findMany({
      include: {
        usuarioId: {
          select: {
            id: true,
            nombre_usuario: true,
            rol: true,
            activo: true
          }
        },
        rangoBombero: true
      }
    });
  }

  async obtenerRangos() {
    return await prisma.bomberos_rangos.findMany({
      orderBy: {
        nombre_rol: 'asc'
      }
    });
  }

  async resolverRango(rangoInput: string) {
    return await prisma.bomberos_rangos.findFirst({
      where: {
        OR: [
          { id: rangoInput },
          { nombre_rol: { equals: rangoInput, mode: 'insensitive' } }
        ]
      }
    });
  }

  async contarAdmins() {
    return await prisma.usuarios.count({
      where: {
        rol: 'ADMIN'
      }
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
      mantenimientos
    ] = await Promise.all([
      prisma.alerta.count({ where: { usuario_alta_alerta: usuarioId } }),
      prisma.respuestas_alertas.count({ where: { usuario_id: usuarioId } }),
      prisma.registros_comunicacion.count({ where: { usuario_id: usuarioId } }),
      prisma.checklist_camiones_diario.count({ where: { usuario_id: usuarioId } }),
      prisma.checklist_bolsos_emergencia.count({ where: { usuario_id: usuarioId } }),
      prisma.checklist_cuartel.count({ where: { usuario_id: usuarioId } }),
      prisma.puntos_interes.count({ where: { creado_por: usuarioId } }),
      prisma.control_fluidos.count({ where: { usuario_id: usuarioId } }),
      prisma.mantenimiento_herramientas.count({ where: { usuario_id: usuarioId } })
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
      mantenimientos;

    return {
      total,
      alertas,
      respuestas,
      comunicaciones,
      checklists: checklistsCamiones + checklistsBolsos + checklistsCuartel,
      pois,
      fluidos,
      mantenimientos
    };
  }

  async toggleActivo(id: string) {
    const usuario = await prisma.usuarios.findUnique({
      where: { id },
      select: { activo: true, rol: true }
    });

    if (!usuario) {
      throw new Error("Usuario no encontrado");
    }

    if (usuario.rol === 'ADMIN') {
      throw new Error("No se puede desactivar a un administrador");
    }

    return prisma.usuarios.update({
      where: { id },
      data: { activo: !usuario.activo },
      select: { id: true, activo: true }
    });
  }

  async actualizarUsuario(id: string, data: ActualizarUsuarioRepoData) {
    return await prisma.$transaction(async (tx) => {
      const userUpdateData: {
        password?: string;
        rol?: user_roles;
        nombre_usuario?: string;
      } = {};

      if (data.passwordHash !== undefined) {
        userUpdateData.password = data.passwordHash;
      }
      if (data.rol !== undefined) {
        userUpdateData.rol = data.rol;
      }
      if (data.nombre_usuario !== undefined) {
        userUpdateData.nombre_usuario = data.nombre_usuario;
      }

      if (Object.keys(userUpdateData).length > 0) {
        await tx.usuarios.update({
          where: { id },
          data: userUpdateData
        });
      }

      if (data.bombero && Object.keys(data.bombero).length > 0) {
        const existeBombero = await tx.bomberos.findUnique({
          where: { usuario_id: id }
        });

        if (existeBombero) {
          await tx.bomberos.update({
            where: { usuario_id: id },
            data: data.bombero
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
          bombero: {
            include: {
              rangoBombero: true
            }
          }
        }
      });
    });
  }

  async eliminarUsuario(id: string) {
    return await prisma.$transaction(async (tx) => {
      await tx.tokens_dispositivos.deleteMany({
        where: { usuario_id: id }
      });

      await tx.bomberos.deleteMany({
        where: { usuario_id: id }
      });

      return await tx.usuarios.delete({
        where: { id },
        select: { id: true, nombre_usuario: true }
      });
    });
  }

}
