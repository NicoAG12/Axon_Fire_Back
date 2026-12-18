export interface CrearHerramientaDTO {
    nombre_herramienta: string;
    cantidad_disponible: number;
    cuartel_id?: string;
    categoria_operativa?: string;
}

export interface ActualizarHerramientaDTO {
    nombre_herramienta?: string;
    cantidad_disponible?: number;
    categoria_operativa?: string;
}
