import { user_roles } from "@prisma/client";

export interface actualizarUsuarioDTO {
    password?: string;
    rol?: user_roles;
    rango?: string;
    nombre_usuario?: string;
    cuartel_id?: string;
    bombero?: {
        nombre?: string;
        apellido?: string;
        rango?: string;
    };
}
