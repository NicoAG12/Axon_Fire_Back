export interface crearRespuestaAlertaDTO {
    alerta_id: string;
    usuario_id: string;
    estado_respuesta: 'PENDIENTE' | 'ACEPTADO' | 'RECHAZADO';
    modalidad_respuesta?: 'CUARTEL' | 'DIRECTO';
    latitud_respuesta?: number;
    longitud_respuesta?: number;
    eta_minutos?: number;
    movil_asignado_id?: string | null;
    origen_offline?: boolean;
    fecha_hora: Date | string;
}

export interface modificarRespuestaAlertaDTO {
    estado_respuesta: 'PENDIENTE' | 'ACEPTADO' | 'RECHAZADO';
    modalidad_respuesta?: 'CUARTEL' | 'DIRECTO';
    latitud_respuesta?: number;
    longitud_respuesta?: number;
    eta_minutos?: number;
    movil_asignado_id?: string | null;
    origen_offline?: boolean;
    fecha_hora?: Date | string;
}
