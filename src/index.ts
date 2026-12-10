import express from 'express';
import 'dotenv/config';
import cors from 'cors';
import bcrypt from 'bcrypt';
import { prisma, getDatabaseTargetInfo } from './lib/prisma';
import { verificarHeaders } from './middlewares/auth.middleware';

import rutasUsuarios from './routes/user.routes';
import rutaAuth from './routes/auth.route';
import rutaAlerta from './routes/alerta.route';
import rutaRespuestasAlertas from './routes/respuestas_alertas.route';
import rutaNotificaciones from './routes/notificaciones.route';
import rutaRegistrosComunicacion from './routes/registros_comunicacion.route';
import rutaHerramientas from './routes/herramientas.route';
import rutaCamiones from './routes/camiones.route';
import rutaSectores from './routes/sectores.route';
import rutaCamionesInventario from './routes/camiones_inventario.route';
import rutaBolsos from './routes/bolsos.route';
import rutaBolsosInventario from './routes/bolsos_inventario.route';
import rutaChecklist from './routes/checklist.route';
import rutaChecklistBolsos from './routes/checklist_bolsos.route';
import rutaChecklistCuartel from './routes/checklist_cuartel.route';
import rutaSeed from './routes/seed.route';
import rutaMetricas from './routes/metricas.route';
import rutaInformes from './routes/informes.route';
import rutaPois from './routes/pois.routes';
import rutaMaps from './routes/maps.route';
import rutaControlFluidos from './routes/control_fluidos.route';
import rutaMantenimientoHerramientas from './routes/mantenimiento_herramientas.route';

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.set('trust proxy', 1);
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

async function ensureBaseCatalogs() {
  const rangosCount = await prisma.bomberos_rangos.count();
  if (rangosCount === 0) {
    await prisma.bomberos_rangos.createMany({
      data: [
        { id: 'CAD', nombre_rol: 'CADETE' },
        { id: 'OFI', nombre_rol: 'OFICIAL' },
        { id: 'BOM', nombre_rol: 'BOMBERO' },
      ],
      skipDuplicates: true,
    });
  }

  await prisma.estados_alerta.createMany({
    data: [
      { id: '1', nombre_estado: 'PENDIENTE' },
      { id: '2', nombre_estado: 'EN CURSO' },
      { id: '3', nombre_estado: 'FINALIZADO' },
    ],
    skipDuplicates: true,
  });

  await prisma.categorias_alerta.createMany({
    data: [
      { id: '1', nombre_categoria: 'INCENDIO' },
      { id: '2', nombre_categoria: 'RESCATE' },
      { id: '3', nombre_categoria: 'OTRO' },
    ],
    skipDuplicates: true,
  });

  const categorias = await prisma.categorias_alerta.findMany();
  const catMap = new Map(categorias.map((c) => [c.nombre_categoria, c.id]));

  const subcategorias = [
    { id: '1', categoria_alerta_id: catMap.get('INCENDIO'), nombre_sub_categoria: 'INCENDIO ESTRUCTURAL' },
    { id: '2', categoria_alerta_id: catMap.get('RESCATE'), nombre_sub_categoria: 'RESCATE AUTOMOVIL' },
    { id: '3', categoria_alerta_id: catMap.get('OTRO'), nombre_sub_categoria: 'OTRO TIPO' },
  ].filter(
    (item): item is { id: string; categoria_alerta_id: string; nombre_sub_categoria: string } =>
      Boolean(item.categoria_alerta_id)
  );

  if (subcategorias.length > 0) {
    await prisma.subcategoria_alerta.createMany({
      data: subcategorias,
      skipDuplicates: true,
    });
  }

  const usersCount = await prisma.usuarios.count();
  if (usersCount === 0) {
    const defaultUser = process.env.BOOTSTRAP_ADMIN_USER || 'TEST_1_ADMIN';
    const defaultPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || 'TEST_1_PASSWORD';
    const passwordHash = await bcrypt.hash(defaultPassword, 10);
    const firstRango = await prisma.bomberos_rangos.findFirst();

    await prisma.usuarios.create({
      data: {
        id: 'abc1',
        nombre_usuario: defaultUser,
        password: passwordHash,
        rol: 'ADMIN',
        activo: true,
        ...(firstRango
          ? {
              bombero: {
                create: {
                  rango: firstRango.id,
                  nombre: 'Admin',
                  apellido: 'Cuartel',
                },
              },
            }
          : {}),
      },
    });
    console.log(`👤 Usuario administrador inicial creado: ${defaultUser}`);
  }
}

async function main() {
  try {
    const dbInfo = getDatabaseTargetInfo();
    console.log(
      `🗄️ Base de datos objetivo: host=${dbInfo.host} port=${dbInfo.port} db=${dbInfo.database} ssl=${dbInfo.useSsl}`
    );

    if (!dbInfo.configured) {
      throw new Error(
        'Falta la variable de entorno DATABASE_URL. Configurala en Render -> Environment.'
      );
    }

    if (process.env.RENDER && dbInfo.isLocalHost) {
      throw new Error(
        `DATABASE_URL en Render apunta a localhost (${dbInfo.host}:${dbInfo.port}). Configurá la Internal Database URL de PostgreSQL en Render -> Environment.`
      );
    }

    // 1. Verificar conexión real con la DB
    await prisma.$connect();
    await prisma.$queryRawUnsafe('SELECT 1');
    console.log('✅ Conectado a PostgreSQL correctamente');
    await ensureDatabaseSchema();
    await ensureBaseCatalogs();

    // Health check para Render
    app.get('/', (_req, res) => {
      res.status(200).json({ ok: true, service: 'axon-fire-back' });
    });
    app.get('/health', (_req, res) => {
      res.status(200).json({ ok: true, service: 'axon-fire-back' });
    });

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
    app.use('/metricas', verificarHeaders, rutaMetricas);
    app.use('/informes', verificarHeaders, rutaInformes);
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
