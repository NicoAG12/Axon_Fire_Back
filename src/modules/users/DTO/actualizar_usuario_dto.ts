import { user_roles } from "@prisma/client";

export interface actualizarUsuarioDTO {
    password?: string;
    rol?: user_roles;
    rango?: string;
    nombre_usuario?: string;
    bombero?: {
        nombre?: string;
        apellido?: string;
        rango?: string;
    };
}
