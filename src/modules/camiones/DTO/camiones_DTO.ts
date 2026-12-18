export interface CrearCamionDTO {
    nombre_camion: string;
    estado?: 'ACTIVO' | 'INACTIVO';
    cuartel_id?: string;
    especialidad?: string;
    patente?: string;
}

export interface ActualizarCamionDTO {
    nombre_camion?: string;
    estado?: 'ACTIVO' | 'INACTIVO';
    especialidad?: string;
    patente?: string;
}
