import bcrypt from "bcrypt";
import jsonwebtoken from "jsonwebtoken";
import { UsuarioRepositorio } from "../users/user.repository";
import { loginDTO, tokenDTO } from "../users/DTO/login_dto";

export class AuthService {
  private usuarioRepo: UsuarioRepositorio;
  private jwt: typeof jsonwebtoken;

  constructor() {
    this.usuarioRepo = new UsuarioRepositorio();
    this.jwt = jsonwebtoken;
  }

  login = async (data: loginDTO) => {
    const usuario = await this.usuarioRepo.obtenerUsuarioPorNombreUsuario(data.nombre_usuario);

    if (!usuario) {
      throw new Error("No se encuentra un usuario relacionado");
    }

    if (!usuario.password) {
      throw new Error("El usuario no tiene contraseña configurada");
    }

    const esCorrecto = await bcrypt.compare(data.password, usuario.password);
    if (!esCorrecto) {
      throw new Error("La contraseña es incorrecta");
    }

    if (usuario.activo === false) {
      throw new Error("Tu cuenta ha sido desactivada. Contactá a un administrador.");
    }

    return usuario;
  };

  obtenerPerfil = async (idUsuario: string) => {
    const usuario = await this.usuarioRepo.obtenerUsuarioPorId(idUsuario);
    if (!usuario) {
      throw new Error("Usuario no encontrado");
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
