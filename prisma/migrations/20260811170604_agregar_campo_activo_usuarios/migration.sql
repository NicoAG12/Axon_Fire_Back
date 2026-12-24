-- DropForeignKey (idempotent)
ALTER TABLE "checklist_bolsos_emergencia" DROP CONSTRAINT IF EXISTS "checklist_bolsos_emergencia_alerta_id_fkey";

-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "activo" BOOLEAN NOT NULL DEFAULT true;

-- AddForeignKey (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'checklist_bolsos_emergencia_alerta_id_fkey'
  ) THEN
    ALTER TABLE "checklist_bolsos_emergencia"
      ADD CONSTRAINT "checklist_bolsos_emergencia_alerta_id_fkey"
      FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
