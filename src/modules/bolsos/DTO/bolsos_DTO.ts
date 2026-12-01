export interface CrearBolsoDTO {
    nombre_bolso: string;
    estado?: 'ACTIVO' | 'INACTIVO';
}

export interface ActualizarBolsoDTO {
    nombre_bolso?: string;
    estado?: 'ACTIVO' | 'INACTIVO';
}