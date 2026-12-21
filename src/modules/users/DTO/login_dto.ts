export interface loginDTO {
    nombre_usuario: string;
    password: string;
    cuartel_id?: string;
}

export interface tokenDTO {
    id_usuario: string;
    rol: string;
    cuartel_id?: string;
}
