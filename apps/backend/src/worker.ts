import "dotenv/config";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { prisma } from "./database.js";
import { loadConfig } from "./config.js";
import { createMarketplaceService } from "./modules/marketplace/marketplace.service.js";
import { createAsistenteService } from "./modules/ia/asistente.service.js";
import { createAutomatizacionService } from "./modules/ia/automatizacion.service.js";
import { reintentarEventosN8nPendientes } from "./modules/n8n/n8n.service.js";
import { enviarCorreoSmtp, type DatosCorreo } from "./lib/correo.js";
import { redisPing, redisUrl } from "./lib/redis.js";

/**
 * Proceso trabajador de NexoERP.
 *
 * Ejecuta tareas programadas fuera del ciclo de requests HTTP, de modo que
 * el API permanece stateless y puede escalar horizontalmente. Arranque:
 *
 *   npm run worker            (desarrollo)
 *   npm run start:worker      (producción, requiere build previo)
 *
 * Las tareas se registran en `tareas` con su intervalo en milisegundos.
 * Cada ejecución está protegida: un fallo se registra y no detiene el worker.
 */

interface TareaProgramada {
    nombre: string;
    intervaloMs: number;
    ejecutar: () => Promise<unknown>;
}

const tareas: TareaProgramada[] = [];

function registrarTarea(tarea: TareaProgramada) {
    tareas.push(tarea);
    console.info(
        JSON.stringify({
            nivel: "info",
            mensaje: "worker_tarea_registrada",
            tarea: tarea.nombre,
            intervaloMs: tarea.intervaloMs,
        }),
    );
}

// Liberación de pedidos vencidos del marketplace.
// Sustituye al barrido perezoso que corre dentro de los requests de
// checkout/estado: con este worker el stock reservado se libera aunque no
// haya tráfico. Usa el mismo servicio que la API para no duplicar reglas.
registrarTarea({
    nombre: "pedidos-vencidos",
    intervaloMs: 60_000,
    ejecutar: () => marketplaceService.liberarPedidosVencidos(),
});

const config = loadConfig();
const marketplaceService = createMarketplaceService(prisma, config);

// Nexo AI Automation: el worker barre los mensajes de WhatsApp pendientes
// (el webhook solo los persiste), detecta oportunidades comerciales y
// envía recordatorios. El procesamiento usa los mismos servicios que la
// API para no duplicar reglas.
const automatizacionService = createAutomatizacionService({
    prisma,
    config,
    marketplace: marketplaceService,
});
const asistenteService = createAsistenteService({
    prisma,
    config,
    marketplace: marketplaceService,
    onEventoPedido: (evento) =>
        automatizacionService
            .procesarEvento({
                empresaId: evento.empresaId,
                tipo: evento.tipo,
                pedidoId: evento.pedidoId,
                datos: { detalle: evento.detalle },
            })
            .catch(() => {}),
});

registrarTarea({
    nombre: "ia-mensajes-pendientes",
    intervaloMs: 5_000,
    ejecutar: () => asistenteService.procesarLote(10),
});
registrarTarea({
    nombre: "ia-oportunidades",
    intervaloMs: 10 * 60_000,
    ejecutar: () => automatizacionService.revisarOportunidades(),
});
registrarTarea({
    nombre: "ia-recordatorios",
    intervaloMs: 60 * 60_000,
    ejecutar: () => automatizacionService.enviarRecordatoriosOportunidades(),
});

// Reintento de eventos n8n cuya entrega falló (n8n caído, timeout,
// reinicio del API). El payload queda persistido en
// eventos_notificacion_n8n; sin este barrido un evento fallido solo se
// recuperaría si la transición de estado se volviera a disparar.
registrarTarea({
    nombre: "n8n-eventos-pendientes",
    intervaloMs: 60_000,
    ejecutar: () => reintentarEventosN8nPendientes({ prisma, config }),
});

// Con Redis configurado, el worker también consume la cola de correos:
// los envíos transaccionales (recuperación de contraseña, etc.) se hacen
// aquí de forma asíncrona con reintentos, fuera del request HTTP.
let workerCorreos: Worker<DatosCorreo> | null = null;
let conexionCola: Redis | null = null;

async function iniciarColaCorreos() {
    const url = redisUrl();
    if (!url) return;

    // Si Redis está configurado pero caído, no iniciar el consumidor:
    // evita spam de reconexión y los correos siguen yéndose por SMTP
    // síncrono desde el API hasta que Redis vuelva y se reinicie el worker.
    if (!(await redisPing())) {
        console.warn(
            JSON.stringify({
                nivel: "warn",
                mensaje: "worker_cola_correos_omitida",
                detalle: "Redis no responde; cola de correos desactivada.",
            }),
        );
        return;
    }

    conexionCola = new Redis(url, { maxRetriesPerRequest: null });
    workerCorreos = new Worker<DatosCorreo>(
        "emails",
        async (job) => {
            await enviarCorreoSmtp(config, job.data);
        },
        { connection: conexionCola, concurrency: 5 },
    );
    workerCorreos.on("failed", (job, error) => {
        console.error(
            JSON.stringify({
                nivel: "error",
                mensaje: "worker_correo_fallido",
                jobId: job?.id,
                destinatario: job?.data.destinatario,
                detalle: error.message,
            }),
        );
    });
}

async function ejecutarTarea(tarea: TareaProgramada) {
    try {
        await tarea.ejecutar();
    } catch (error) {
        console.error(
            JSON.stringify({
                nivel: "error",
                mensaje: "worker_tarea_fallida",
                tarea: tarea.nombre,
                detalle: error instanceof Error ? error.message : String(error),
            }),
        );
    }
}

async function principal() {
    console.info(
        JSON.stringify({
            nivel: "info",
            mensaje: "worker_iniciado",
            tareas: tareas.map((t) => t.nombre),
            redis: redisUrl() ? "configurada" : "no_configurada",
        }),
    );

    void iniciarColaCorreos();

    // Primera ejecución inmediata de cada tarea y luego por intervalo.
    for (const tarea of tareas) {
        void ejecutarTarea(tarea);
        setInterval(() => void ejecutarTarea(tarea), tarea.intervaloMs);
    }
}

async function apagar() {
    await workerCorreos?.close();
    conexionCola?.disconnect();
    await prisma.$disconnect();
    process.exit(0);
}

process.once("SIGINT", () => void apagar());
process.once("SIGTERM", () => void apagar());

void principal();
