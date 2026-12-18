-- CreateEnums (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_operativo_cuartel') THEN
    CREATE TYPE "estado_operativo_cuartel" AS ENUM ('OPERATIVO', 'APOYO_LIMITADO', 'FUERA_DE_SERVICIO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'modalidad_respuesta') THEN
    CREATE TYPE "modalidad_respuesta" AS ENUM ('CUARTEL', 'DIRECTO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_aptitud_movil') THEN
    CREATE TYPE "estado_aptitud_movil" AS ENUM ('APTO', 'CONDICIONAL', 'FUERA_DE_SERVICIO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_apoyo_cuartel') THEN
    CREATE TYPE "estado_apoyo_cuartel" AS ENUM ('PENDIENTE', 'ACEPTADO', 'RECHAZADO', 'FINALIZADO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_zona_caliente') THEN
    CREATE TYPE "estado_zona_caliente" AS ENUM ('INACTIVA', 'ACTIVA', 'CONTROLADA');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_era_personal') THEN
    CREATE TYPE "estado_era_personal" AS ENUM ('ADENTRO', 'RESERVA', 'EGRESADO', 'MAYDAY');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'origen_mayday') THEN
    CREATE TYPE "origen_mayday" AS ENUM ('RADIO_COMANDO', 'AIRE_VENCIDO', 'SOS_PERSONAL', 'HOMBRE_CAIDO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_mayday') THEN
    CREATE TYPE "estado_mayday" AS ENUM ('ACTIVO', 'RESCATADO', 'FALSO_POS');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'origen_tiempo_alerta') THEN
    CREATE TYPE "origen_tiempo_alerta" AS ENUM ('MANUAL', 'GEOFENCE', 'AUTOMATICO');
  END IF;
END $$;

-- AlterEnum
ALTER TYPE "user_roles" ADD VALUE IF NOT EXISTS 'SUPERADMIN';

-- CreateTable cuarteles first so backfill FKs resolve
CREATE TABLE IF NOT EXISTS "cuarteles" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "ciudad" TEXT NOT NULL,
    "jurisdiccion" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "telefono" TEXT,
    "resolucion" TEXT,
    "latitud" DOUBLE PRECISION NOT NULL,
    "longitud" DOUBLE PRECISION NOT NULL,
    "radio_geofence_m" INTEGER NOT NULL DEFAULT 120,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "estado_operativo" "estado_operativo_cuartel" NOT NULL DEFAULT 'OPERATIVO',
    "fecha_creacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cuarteles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cuarteles_codigo_key" ON "cuarteles"("codigo");

-- Seed default Yerba Buena station so existing rows satisfy cuartel_id FK
INSERT INTO "cuarteles" ("id", "nombre", "codigo", "ciudad", "jurisdiccion", "direccion", "telefono", "resolucion", "latitud", "longitud", "radio_geofence_m", "activo", "estado_operativo")
VALUES (
  'cuartel_yb',
  'ASOCIACIÓN CUERPO DE RESCATE Y BOMBEROS VOLUNTARIOS DE YERBA BUENA',
  'YB-01',
  'Yerba Buena',
  'Yerba Buena / Gran San Miguel Oeste',
  'Salas y Valdez 1050, Yerba Buena, Tucumán',
  '+54 381 425-0000',
  'Resolución D.P.P.J. N° 100/2003 - Matrícula Provincial N° 654',
  -26.8167,
  -65.3167,
  120,
  true,
  'OPERATIVO'
)
ON CONFLICT ("id") DO NOTHING;

-- AlterTable existing tables
ALTER TABLE "alerta"
  ADD COLUMN IF NOT EXISTS "comandante_incidente_nombre" TEXT,
  ADD COLUMN IF NOT EXISTS "cuartel_comandante_id" TEXT,
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT NOT NULL DEFAULT 'cuartel_yb',
  ADD COLUMN IF NOT EXISTS "hora_arribo_escena" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "hora_regreso_base" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "origen_tiempos" "origen_tiempo_alerta" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS "zona_caliente_activada_en" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "zona_caliente_controlada_en" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "zona_caliente_estado" "estado_zona_caliente" NOT NULL DEFAULT 'INACTIVA';

ALTER TABLE "bolsos"
  ADD COLUMN IF NOT EXISTS "camion_id" TEXT,
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT NOT NULL DEFAULT 'cuartel_yb';

ALTER TABLE "camiones"
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT NOT NULL DEFAULT 'cuartel_yb',
  ADD COLUMN IF NOT EXISTS "especialidad" TEXT,
  ADD COLUMN IF NOT EXISTS "patente" TEXT;

ALTER TABLE "checklist_cuartel"
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT NOT NULL DEFAULT 'cuartel_yb';

ALTER TABLE "herramientas"
  ADD COLUMN IF NOT EXISTS "categoria_operativa" TEXT,
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT NOT NULL DEFAULT 'cuartel_yb';

ALTER TABLE "puntos_interes"
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT,
  ADD COLUMN IF NOT EXISTS "es_compartido" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "respuestas_alertas"
  ADD COLUMN IF NOT EXISTS "eta_minutos" INTEGER,
  ADD COLUMN IF NOT EXISTS "latitud_respuesta" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitud_respuesta" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "modalidad_respuesta" "modalidad_respuesta" NOT NULL DEFAULT 'CUARTEL',
  ADD COLUMN IF NOT EXISTS "movil_asignado_id" TEXT,
  ADD COLUMN IF NOT EXISTS "origen_offline" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "cuartel_id" TEXT NOT NULL DEFAULT 'cuartel_yb';

-- CreateTable nuevas tablas operativas
CREATE TABLE IF NOT EXISTS "despacho_unidades" (
    "id" TEXT NOT NULL,
    "alerta_id" TEXT NOT NULL,
    "camion_id" TEXT NOT NULL,
    "aptitud_salida" "estado_aptitud_movil" NOT NULL DEFAULT 'APTO',
    "observaciones_salida" TEXT,
    "despachado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "arribo_escena_en" TIMESTAMP(3),
    "regreso_base_en" TIMESTAMP(3),
    "despachado_por_id" TEXT,

    CONSTRAINT "despacho_unidades_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tripulacion_despacho" (
    "id" TEXT NOT NULL,
    "despacho_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "rol_a_bordo" TEXT NOT NULL DEFAULT 'DOTACION',
    "es_chofer" BOOLEAN NOT NULL DEFAULT false,
    "abordado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tripulacion_despacho_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "apoyos_inter_cuarteles" (
    "id" TEXT NOT NULL,
    "alerta_id" TEXT NOT NULL,
    "cuartel_solicitante_id" TEXT NOT NULL,
    "cuartel_destino_id" TEXT NOT NULL,
    "recurso_solicitado" TEXT NOT NULL,
    "estado" "estado_apoyo_cuartel" NOT NULL DEFAULT 'PENDIENTE',
    "notas_respuesta" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondido_en" TIMESTAMP(3),
    "finalizado_en" TIMESTAMP(3),

    CONSTRAINT "apoyos_inter_cuarteles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "logs_traspaso_mando" (
    "id" TEXT NOT NULL,
    "alerta_id" TEXT NOT NULL,
    "comandante_anterior" TEXT,
    "comandante_nuevo" TEXT NOT NULL,
    "cuartel_nuevo_id" TEXT NOT NULL,
    "motivo" TEXT,
    "fecha_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "logs_traspaso_mando_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "registros_zona_caliente" (
    "id" TEXT NOT NULL,
    "alerta_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "registrado_por_id" TEXT NOT NULL,
    "pareja_o_sector" TEXT,
    "presion_inicial_bar" INTEGER NOT NULL DEFAULT 300,
    "capacidad_litros" DOUBLE PRECISION NOT NULL DEFAULT 6.8,
    "consumo_l_min" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "autonomia_min" INTEGER NOT NULL DEFAULT 32,
    "ingreso_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "alerta_reserva_en" TIMESTAMP(3) NOT NULL,
    "egreso_en" TIMESTAMP(3),
    "presion_salida_bar" INTEGER,
    "estado" "estado_era_personal" NOT NULL DEFAULT 'ADENTRO',
    "observaciones" TEXT,

    CONSTRAINT "registros_zona_caliente_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "alertas_mayday" (
    "id" TEXT NOT NULL,
    "alerta_id" TEXT NOT NULL,
    "usuario_afectado_id" TEXT NOT NULL,
    "reportado_por_id" TEXT NOT NULL,
    "origen" "origen_mayday" NOT NULL,
    "motivo" TEXT NOT NULL,
    "latitud" DOUBLE PRECISION,
    "longitud" DOUBLE PRECISION,
    "estado" "estado_mayday" NOT NULL DEFAULT 'ACTIVO',
    "fecha_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelto_en" TIMESTAMP(3),
    "notas_resolucion" TEXT,

    CONSTRAINT "alertas_mayday_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "idempotency_logs" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status_code" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes
CREATE UNIQUE INDEX IF NOT EXISTS "despacho_unidades_alerta_id_camion_id_key" ON "despacho_unidades"("alerta_id", "camion_id");
CREATE UNIQUE INDEX IF NOT EXISTS "tripulacion_despacho_despacho_id_usuario_id_key" ON "tripulacion_despacho"("despacho_id", "usuario_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_logs_key_key" ON "idempotency_logs"("key");

-- AddForeignKeys (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_cuartel_id_fkey') THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alerta_cuartel_id_fkey') THEN
    ALTER TABLE "alerta" ADD CONSTRAINT "alerta_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alerta_cuartel_comandante_id_fkey') THEN
    ALTER TABLE "alerta" ADD CONSTRAINT "alerta_cuartel_comandante_id_fkey" FOREIGN KEY ("cuartel_comandante_id") REFERENCES "cuarteles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'respuestas_alertas_movil_asignado_id_fkey') THEN
    ALTER TABLE "respuestas_alertas" ADD CONSTRAINT "respuestas_alertas_movil_asignado_id_fkey" FOREIGN KEY ("movil_asignado_id") REFERENCES "camiones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'camiones_cuartel_id_fkey') THEN
    ALTER TABLE "camiones" ADD CONSTRAINT "camiones_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'herramientas_cuartel_id_fkey') THEN
    ALTER TABLE "herramientas" ADD CONSTRAINT "herramientas_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bolsos_cuartel_id_fkey') THEN
    ALTER TABLE "bolsos" ADD CONSTRAINT "bolsos_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bolsos_camion_id_fkey') THEN
    ALTER TABLE "bolsos" ADD CONSTRAINT "bolsos_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camiones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checklist_cuartel_cuartel_id_fkey') THEN
    ALTER TABLE "checklist_cuartel" ADD CONSTRAINT "checklist_cuartel_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'puntos_interes_cuartel_id_fkey') THEN
    ALTER TABLE "puntos_interes" ADD CONSTRAINT "puntos_interes_cuartel_id_fkey" FOREIGN KEY ("cuartel_id") REFERENCES "cuarteles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'despacho_unidades_alerta_id_fkey') THEN
    ALTER TABLE "despacho_unidades" ADD CONSTRAINT "despacho_unidades_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'despacho_unidades_camion_id_fkey') THEN
    ALTER TABLE "despacho_unidades" ADD CONSTRAINT "despacho_unidades_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tripulacion_despacho_despacho_id_fkey') THEN
    ALTER TABLE "tripulacion_despacho" ADD CONSTRAINT "tripulacion_despacho_despacho_id_fkey" FOREIGN KEY ("despacho_id") REFERENCES "despacho_unidades"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tripulacion_despacho_usuario_id_fkey') THEN
    ALTER TABLE "tripulacion_despacho" ADD CONSTRAINT "tripulacion_despacho_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'apoyos_inter_cuarteles_alerta_id_fkey') THEN
    ALTER TABLE "apoyos_inter_cuarteles" ADD CONSTRAINT "apoyos_inter_cuarteles_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'apoyos_inter_cuarteles_cuartel_solicitante_id_fkey') THEN
    ALTER TABLE "apoyos_inter_cuarteles" ADD CONSTRAINT "apoyos_inter_cuarteles_cuartel_solicitante_id_fkey" FOREIGN KEY ("cuartel_solicitante_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'apoyos_inter_cuarteles_cuartel_destino_id_fkey') THEN
    ALTER TABLE "apoyos_inter_cuarteles" ADD CONSTRAINT "apoyos_inter_cuarteles_cuartel_destino_id_fkey" FOREIGN KEY ("cuartel_destino_id") REFERENCES "cuarteles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'logs_traspaso_mando_alerta_id_fkey') THEN
    ALTER TABLE "logs_traspaso_mando" ADD CONSTRAINT "logs_traspaso_mando_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'registros_zona_caliente_alerta_id_fkey') THEN
    ALTER TABLE "registros_zona_caliente" ADD CONSTRAINT "registros_zona_caliente_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'registros_zona_caliente_usuario_id_fkey') THEN
    ALTER TABLE "registros_zona_caliente" ADD CONSTRAINT "registros_zona_caliente_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'registros_zona_caliente_registrado_por_id_fkey') THEN
    ALTER TABLE "registros_zona_caliente" ADD CONSTRAINT "registros_zona_caliente_registrado_por_id_fkey" FOREIGN KEY ("registrado_por_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alertas_mayday_alerta_id_fkey') THEN
    ALTER TABLE "alertas_mayday" ADD CONSTRAINT "alertas_mayday_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alertas_mayday_usuario_afectado_id_fkey') THEN
    ALTER TABLE "alertas_mayday" ADD CONSTRAINT "alertas_mayday_usuario_afectado_id_fkey" FOREIGN KEY ("usuario_afectado_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alertas_mayday_reportado_por_id_fkey') THEN
    ALTER TABLE "alertas_mayday" ADD CONSTRAINT "alertas_mayday_reportado_por_id_fkey" FOREIGN KEY ("reportado_por_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_logs_usuario_id_fkey') THEN
    ALTER TABLE "idempotency_logs" ADD CONSTRAINT "idempotency_logs_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
