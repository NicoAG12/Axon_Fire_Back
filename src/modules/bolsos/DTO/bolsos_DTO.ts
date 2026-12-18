export interface CrearBolsoDTO {
    nombre_bolso: string;
    estado?: 'ACTIVO' | 'INACTIVO';
    cuartel_id?: string;
    camion_id?: string | null;
}

export interface ActualizarBolsoDTO {
    nombre_bolso?: string;
    estado?: 'ACTIVO' | 'INACTIVO';
    camion_id?: string | null;
}
