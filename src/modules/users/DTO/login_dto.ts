export interface loginDTO {
    nombre_usuario: string;
    password: string;
}

export interface tokenDTO {
    id_usuario: string;
    rol: string;
    cuartel_id?: string;
}
