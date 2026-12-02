-- AlterTable
ALTER TABLE "bolsos" ADD COLUMN IF NOT EXISTS "estado" "estado_camion" NOT NULL DEFAULT 'ACTIVO';
