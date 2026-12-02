import express from 'express';
import 'dotenv/config';
import cors from 'cors';
import { prisma } from './lib/prisma';
import { verificarHeaders } from './middlewares/auth.middleware';

import rutasUsuarios from './routes/user.routes';
import rutaAuth from './routes/auth.route'
import rutaAlerta from './routes/alerta.route'
import rutaRespuestasAlertas from './routes/respuestas_alertas.route'
import rutaNotificaciones from './routes/notificaciones.route'
import rutaRegistrosComunicacion from './routes/registros_comunicacion.route'
import rutaHerramientas from './routes/herramientas.route'
import rutaCamiones from './routes/camiones.route'
import rutaSectores from './routes/sectores.route'
import rutaCamionesInventario from './routes/camiones_inventario.route'
import rutaBolsos from './routes/bolsos.route'
import rutaBolsosInventario from './routes/bolsos_inventario.route'
import rutaChecklist from './routes/checklist.route'
import rutaChecklistBolsos from './routes/checklist_bolsos.route'
import rutaChecklistCuartel from './routes/checklist_cuartel.route'
import rutaSeed from './routes/seed.route'
import rutaMetricas from './routes/metricas.route'
import rutaInformes from './routes/informes.route'
import rutaPois from './routes/pois.routes'
import rutaMaps from './routes/maps.route'
import rutaControlFluidos from './routes/control_fluidos.route'
import rutaMantenimientoHerramientas from './routes/mantenimiento_herramientas.route'

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(express.json());
app.use(cors());

async function ensureDatabaseSchema() {
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_camion') THEN
        CREATE TYPE "estado_camion" AS ENUM ('ACTIVO', 'INACTIVO');
      END IF;

      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'bolsos'
      ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'bolsos' AND column_name = 'estado'
      ) THEN
        ALTER TABLE "bolsos" ADD COLUMN "estado" "estado_camion" NOT NULL DEFAULT 'ACTIVO';
      END IF;

      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'users'
      ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'activo'
      ) THEN
        ALTER TABLE "users" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
      END IF;
    END $$;
  `);
}

async function main() {
  try {
    // 1. Verificar conexión con la DB
    await prisma.$connect();
    console.log('✅ Conectado a PostgreSQL correctamente');
    await ensureDatabaseSchema();

    // 2. Asociar nuestras rutas a Express
    app.use('/usuarios', verificarHeaders, rutasUsuarios);
    app.use('/auth', rutaAuth);
    app.use('/alerta', rutaAlerta);
    app.use('/respuestas_alertas', rutaRespuestasAlertas);
    app.use('/registros_comunicacion', rutaRegistrosComunicacion);
    app.use('/notificaciones', rutaNotificaciones);
    app.use('/herramientas', verificarHeaders, rutaHerramientas);
    app.use('/camiones', verificarHeaders, rutaCamiones);
    app.use('/sectores', verificarHeaders, rutaSectores);
    app.use('/camiones_inventario', verificarHeaders, rutaCamionesInventario);
    app.use('/bolsos', verificarHeaders, rutaBolsos);
    app.use('/bolsos_inventario', verificarHeaders, rutaBolsosInventario);
    app.use('/checklist', verificarHeaders, rutaChecklist);
    app.use('/checklist_bolsos', verificarHeaders, rutaChecklistBolsos);
    app.use('/checklist_cuartel', verificarHeaders, rutaChecklistCuartel);
    app.use('/seed', rutaSeed);
    app.use('/metricas', rutaMetricas);
    app.use('/informes', rutaInformes);
    app.use('/api/maps/pois', rutaPois);
    app.use('/api/maps', rutaMaps);
    app.use('/control_fluidos', verificarHeaders, rutaControlFluidos);
    app.use('/mantenimiento_herramientas', verificarHeaders, rutaMantenimientoHerramientas);

    // 3. Poner el servidor a escuchar peticiones
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Servidor Express corriendo en http://localhost:${PORT}`);
      console.log(`   Y accesible desde la red en http://0.0.0.0:${PORT}`);
    });
  } catch (error) {
    console.error('❌ Error al conectar con la base de datos:', error);
    process.exit(1);
  }
}

main();

// Cierre limpio de la conexión al terminar el proceso
process.on('SIGINT', async () => {
  await prisma.$disconnect();
  console.log('🔌 Conexión cerrada correctamente');
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
