import bcrypt from "bcrypt";
import jsonwebtoken from "jsonwebtoken";
import { prisma } from "../../lib/prisma";
import { UsuarioRepositorio } from "../users/user.repository";
import { loginDTO, tokenDTO } from "../users/DTO/login_dto";

export class AuthHttpError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export class AuthService {
  private usuarioRepo: UsuarioRepositorio;
  private jwt: typeof jsonwebtoken;

  constructor() {
    this.usuarioRepo = new UsuarioRepositorio();
    this.jwt = jsonwebtoken;
  }

  listarCuartelesAcceso = async () => {
    return await prisma.cuarteles.findMany({
      where: { activo: true },
      select: {
        id: true,
        nombre: true,
        codigo: true,
        ciudad: true,
        jurisdiccion: true,
        estado_operativo: true,
      },
      orderBy: [{ codigo: "asc" }, { nombre: "asc" }],
    });
  };

  login = async (data: loginDTO) => {
    const nombreUsuario = String(data.nombre_usuario || "").trim();
    if (!nombreUsuario || !data.password) {
      throw new AuthHttpError("Debe ingresar usuario y contraseña.", 400);
    }

    const usuario = await this.usuarioRepo.obtenerUsuarioPorNombreUsuario(nombreUsuario);

    if (!usuario) {
      throw new AuthHttpError("No se encuentra un usuario relacionado", 401);
    }

    if (!usuario.password) {
      throw new AuthHttpError("El usuario no tiene contraseña configurada", 401);
    }

    const esCorrecto = await bcrypt.compare(data.password, usuario.password);
    if (!esCorrecto) {
      throw new AuthHttpError("La contraseña es incorrecta", 401);
    }

    if (usuario.activo === false) {
      throw new AuthHttpError("Tu cuenta ha sido desactivada. Contactá a un administrador.", 403);
    }

    const requested = typeof data.cuartel_id === "string" ? data.cuartel_id.trim() : "";
    const isExplicit = Boolean(requested) && requested !== "AUTO";

    if (usuario.rol === "SUPERADMIN") {
      if (!isExplicit || requested === "ALL") {
        return {
          usuario,
          selectedCuartelId: "ALL",
          selectedCuartel: null,
        };
      }

      const targetCuartel = await prisma.cuarteles.findUnique({ where: { id: requested } });
      if (!targetCuartel || !targetCuartel.activo) {
        throw new AuthHttpError("El cuartel seleccionado no existe o se encuentra inactivo.", 404);
      }

      return {
        usuario,
        selectedCuartelId: targetCuartel.id,
        selectedCuartel: targetCuartel,
      };
    }

    if (usuario.cuartel && usuario.cuartel.activo === false) {
      throw new AuthHttpError(
        "El cuartel asignado a tu cuenta se encuentra inactivo. Contactá a Comando Provincial.",
        403
      );
    }

    if (isExplicit) {
      const ownLabel = usuario.cuartel
        ? `${usuario.cuartel.codigo} (${usuario.cuartel.ciudad})`
        : usuario.cuartel_id;

      if (requested === "ALL") {
        throw new AuthHttpError(
          `Solo Comando Provincial (SUPERADMIN) puede ingresar en Vista Provincial. Tu cuenta pertenece a ${ownLabel}.`,
          403
        );
      }

      if (requested !== usuario.cuartel_id) {
        const target = await prisma.cuarteles.findUnique({
          where: { id: requested },
          select: { codigo: true, ciudad: true, nombre: true },
        });
        const targetLabel = target ? `${target.codigo} (${target.ciudad})` : requested;
        throw new AuthHttpError(
          `Tu usuario pertenece al cuartel ${ownLabel}. No tenés autorización para acceder a ${targetLabel}.`,
          403
        );
      }
    }

    return {
      usuario,
      selectedCuartelId: usuario.cuartel_id,
      selectedCuartel: usuario.cuartel || null,
    };
  };

  obtenerPerfil = async (idUsuario: string) => {
    const usuario = await this.usuarioRepo.obtenerUsuarioPorId(idUsuario);
    if (!usuario) {
      throw new AuthHttpError("Usuario no encontrado", 404);
    }
    const { password: _password, ...safe } = usuario;
    return safe;
  };

  generarToken = async (usuario: tokenDTO) => {
    const payload = {
      id_usuario: usuario.id_usuario,
      rol: usuario.rol,
      cuartel_id: usuario.cuartel_id || "cuartel_yb",
    };

    const secret = process.env.JWT_SECRET as string;
    const expiresIn = (process.env.JWT_EXPIRES_IN || "24h") as jsonwebtoken.SignOptions["expiresIn"];
    return this.jwt.sign(payload, secret, { expiresIn });
  };
}
