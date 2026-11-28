import type { RequestHandler } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import type { UsuarioEnSesion } from "../middleware/auth.middleware.js";
import {
    EVENTOS_AUTOMATIZACION,
    type AutomatizacionService,
} from "../modules/ia/automatizacion.service.js";
import type { IaAdminService } from "../modules/ia/ia-admin.service.js";
import type { WebhookWhatsappHandler } from "../modules/ia/whatsapp-webhook.service.js";
import { PROVEEDORES_IA } from "../modules/ia/ia.types.js";

const requireIdentity = (usuario: UsuarioEnSesion | undefined) => {
    if (!usuario) {
        throw new AppError(
            "NO_AUTENTICADO",
            "Debes iniciar sesión para continuar.",
            401,
        );
    }
    return usuario;
};

const validateId = (value: string | string[] | undefined) => {
    const resultado = z
        .string()
        .uuid()
        .safeParse(typeof value === "string" ? value : "");
    if (!resultado.success) {
        throw new AppError(
            "IDENTIFICADOR_INVALIDO",
            "El identificador no es válido.",
            400,
        );
    }
    return resultado.data;
};

const textoCorto = z.string().trim().max(500);
const textoLargo = z.string().trim().max(2000);

const configuracionSchema = z
    .object({
        activo: z.boolean().optional(),
        tono: z.string().trim().min(3).max(200).optional(),
        saludo: textoCorto.nullable().optional(),
        mensajeFueraHorario: textoCorto.nullable().optional(),
        horarioJson: z.string().trim().max(2000).nullable().optional(),
        instruccionesComerciales: textoLargo.nullable().optional(),
        proveedorPrincipal: z.enum(PROVEEDORES_IA).optional(),
        modeloPrincipal: z.string().trim().max(120).nullable().optional(),
        proveedorFallback: z.enum(PROVEEDORES_IA).nullable().optional(),
        modeloFallback: z.string().trim().max(120).nullable().optional(),
        apiKey: z.string().trim().max(300).nullable().optional(),
        temperatura: z.number().min(0).max(2).optional(),
        maxTokens: z.number().int().min(128).max(8192).optional(),
        timeoutMs: z.number().int().min(5000).max(120000).optional(),
        maxIteracionesHerramientas: z
            .number()
            .int()
            .min(1)
            .max(10)
            .optional(),
        maxMensajesContexto: z.number().int().min(4).max(60).optional(),
        permitirPedidos: z.boolean().optional(),
        permitirSeguimiento: z.boolean().optional(),
        permitirRecomendaciones: z.boolean().optional(),
        permitirCrearClientes: z.boolean().optional(),
        notificarCambiosPedido: z.boolean().optional(),
        plantillaNotificacion: z
            .string()
            .trim()
            .max(120)
            .nullable()
            .optional(),
        plantillaNotificacionIdioma: z
            .string()
            .trim()
            .max(20)
            .nullable()
            .optional(),
    })
    .strict();

const cuentaWhatsappSchema = z
    .object({
        phoneNumberId: z.string().trim().max(40).optional(),
        wabaId: z.string().trim().max(40).nullable().optional(),
        numeroTelefono: z.string().trim().max(20).nullable().optional(),
        accessToken: z.string().trim().max(500).nullable().optional(),
        appSecret: z.string().trim().max(300).nullable().optional(),
        verifyToken: z.string().trim().max(120).nullable().optional(),
    })
    .strict();

const conversacionEstadoSchema = z
    .object({
        estado: z.enum([
            "IA_ACTIVA",
            "HUMANO_PENDIENTE",
            "HUMANO_ACTIVO",
            "CERRADA",
        ]),
    })
    .strict();

const respuestaSchema = z
    .object({ contenido: z.string().trim().min(1).max(4000) })
    .strict();

const reglaSchema = z
    .object({
        nombre: z.string().trim().min(3).max(120),
        evento: z.enum(EVENTOS_AUTOMATIZACION),
        condiciones: z.record(z.string(), z.unknown()).nullable().optional(),
        accion: z.union([
            z.record(z.string(), z.unknown()),
            z.array(z.record(z.string(), z.unknown())),
        ]),
        activa: z.boolean().optional(),
    })
    .strict();

const oportunidadEstadoSchema = z
    .object({
        estado: z.enum([
            "ABIERTA",
            "RECORDADA",
            "CONVERTIDA",
            "DESCARTADA",
        ]),
    })
    .strict();

const queryPaginacion = z.object({
    pagina: z
        .string()
        .regex(/^[1-9]\d{0,5}$/)
        .optional(),
    limite: z
        .string()
        .regex(/^[1-9]\d{0,2}$/)
        .optional(),
});

export function createIaController(
    admin: IaAdminService,
    webhook: WebhookWhatsappHandler,
    automatizacion?: AutomatizacionService,
) {
    // ---------- Webhook público (sin autenticación: lo llama Meta) ----------

    const verificarWebhook: RequestHandler = (req, res) => {
        const challenge = webhook.verificar(
            String(req.query["hub.mode"] ?? ""),
            String(req.query["hub.verify_token"] ?? ""),
            String(req.query["hub.challenge"] ?? ""),
        );
        res.type("text/plain").send(challenge);
    };

    const recibirWebhook: RequestHandler = async (req, res) => {
        const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody;
        const resultado = await webhook.recibir(
            rawBody,
            req.header("x-hub-signature-256"),
        );
        res.sendStatus(200);
        void resultado;
    };

    // ---------- Configuración del asistente ----------

    const obtenerConfiguracion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        res.json({
            exito: true,
            datos: await admin.obtenerConfiguracion(usuario.empresaId),
        });
    };

    const actualizarConfiguracion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = configuracionSchema.safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "Revisa la configuración del asistente.",
                400,
            );
        }
        const datos = await admin.actualizarConfiguracion(
            usuario.empresaId,
            resultado.data,
        );
        res.json({
            exito: true,
            datos,
            mensaje: "La configuración del asistente se guardó.",
        });
    };

    // ---------- Cuenta de WhatsApp ----------

    const obtenerCuentaWhatsapp: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        res.json({
            exito: true,
            datos: await admin.obtenerCuentaWhatsapp(usuario.empresaId),
        });
    };

    const guardarCuentaWhatsapp: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = cuentaWhatsappSchema.safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "Revisa las credenciales de WhatsApp.",
                400,
            );
        }
        const datos = await admin.guardarCuentaWhatsapp(
            usuario.empresaId,
            resultado.data,
        );
        res.json({
            exito: true,
            datos,
            mensaje: "La cuenta de WhatsApp se guardó correctamente.",
        });
    };

    const verificarWhatsapp: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const datos = await admin.verificarWhatsapp(usuario.empresaId);
        res.json({ exito: true, datos });
    };

    const generarVerifyToken: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        res.json({
            exito: true,
            datos: await admin.generarVerifyToken(usuario.empresaId),
        });
    };

    // ---------- Proveedor de IA ----------

    const probarProveedor: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const proveedor = z
            .enum(PROVEEDORES_IA)
            .safeParse(req.params.proveedor);
        if (!proveedor.success) {
            throw new AppError(
                "PROVEEDOR_INVALIDO",
                "El proveedor indicado no es válido.",
                400,
            );
        }
        const datos = await admin.probarProveedor(
            usuario.empresaId,
            proveedor.data,
        );
        res.json({ exito: true, datos });
    };

    const obtenerUsoProveedores: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const dias = z.coerce
            .number()
            .int()
            .min(1)
            .max(90)
            .catch(7)
            .parse(req.query.dias);
        res.json({
            exito: true,
            datos: await admin.obtenerUsoProveedores(usuario.empresaId, dias),
        });
    };

    // ---------- Conversaciones ----------

    const listarConversaciones: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const query = queryPaginacion.parse(req.query);
        const estado = z
            .enum([
                "IA_ACTIVA",
                "HUMANO_PENDIENTE",
                "HUMANO_ACTIVO",
                "CERRADA",
            ])
            .optional()
            .parse(req.query.estado || undefined);
        const busqueda = z
            .string()
            .trim()
            .max(80)
            .optional()
            .parse(req.query.q || undefined);
        const datos = await admin.listarConversaciones(usuario.empresaId, {
            estado,
            busqueda,
            pagina: Number(query.pagina ?? 1),
            limite: Math.min(Number(query.limite ?? 20), 50),
        });
        res.json({ exito: true, datos });
    };

    const obtenerConversacion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const datos = await admin.obtenerDetalleConversacion(
            usuario.empresaId,
            validateId(req.params.id),
        );
        res.json({ exito: true, datos });
    };

    const cambiarEstadoConversacion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = conversacionEstadoSchema.safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "El estado de la conversación no es válido.",
                400,
            );
        }
        await admin.cambiarEstado(
            usuario.empresaId,
            validateId(req.params.id),
            resultado.data.estado,
            usuario.id,
        );
        res.json({
            exito: true,
            mensaje: "El estado de la conversación se actualizó.",
        });
    };

    const responderConversacion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = respuestaSchema.safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "La respuesta no puede estar vacía.",
                400,
            );
        }
        const datos = await admin.responderConversacion(
            usuario.empresaId,
            validateId(req.params.id),
            resultado.data.contenido,
            usuario.id,
        );
        res.json({
            exito: true,
            datos,
            mensaje: datos.enviada
                ? "Respuesta enviada por WhatsApp."
                : "Respuesta registrada (WhatsApp no configurado).",
        });
    };

    // ---------- Automatizaciones ----------

    const listarReglas: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        res.json({
            exito: true,
            datos: await admin.listarReglas(usuario.empresaId),
        });
    };

    const crearRegla: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = reglaSchema.safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "Revisa los datos de la regla de automatización.",
                400,
            );
        }
        const datos = await admin.crearRegla(usuario.empresaId, {
            nombre: resultado.data.nombre,
            evento: resultado.data.evento,
            condiciones:
                (resultado.data.condiciones ??
                    null) as Prisma.InputJsonValue | null,
            accion: resultado.data.accion as Prisma.InputJsonValue,
            activa: resultado.data.activa,
        });
        res.status(201).json({ exito: true, datos });
    };

    const actualizarRegla: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = reglaSchema.partial().safeParse(req.body);
        if (!resultado.success || !resultado.data.nombre) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "Revisa los datos de la regla de automatización.",
                400,
            );
        }
        const datos = await admin.actualizarRegla(
            usuario.empresaId,
            validateId(req.params.id),
            {
                ...(resultado.data.nombre !== undefined
                    ? { nombre: resultado.data.nombre }
                    : {}),
                ...(resultado.data.evento !== undefined
                    ? { evento: resultado.data.evento }
                    : {}),
                ...(resultado.data.condiciones !== undefined
                    ? {
                          condiciones:
                              resultado.data.condiciones as Prisma.InputJsonValue | null,
                      }
                    : {}),
                ...(resultado.data.accion !== undefined
                    ? {
                          accion:
                              resultado.data.accion as Prisma.InputJsonValue,
                      }
                    : {}),
                ...(resultado.data.activa !== undefined
                    ? { activa: resultado.data.activa }
                    : {}),
            },
        );
        res.json({ exito: true, datos });
    };

    const eliminarRegla: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        await admin.eliminarRegla(
            usuario.empresaId,
            validateId(req.params.id),
        );
        res.json({ exito: true, mensaje: "La regla se eliminó." });
    };

    // ---------- Transferencias y oportunidades ----------

    const listarTransferencias: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const estado = z
            .enum(["PENDIENTE", "ATENDIDA", "CANCELADA"])
            .optional()
            .parse(req.query.estado || undefined);
        res.json({
            exito: true,
            datos: await admin.listarTransferencias(
                usuario.empresaId,
                estado,
            ),
        });
    };

    const listarOportunidades: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const estado = z
            .enum(["ABIERTA", "RECORDADA", "CONVERTIDA", "DESCARTADA"])
            .optional()
            .parse(req.query.estado || undefined);
        res.json({
            exito: true,
            datos: await admin.listarOportunidades(
                usuario.empresaId,
                estado,
            ),
        });
    };

    const actualizarOportunidad: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const resultado = oportunidadEstadoSchema.safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "El estado de la oportunidad no es válido.",
                400,
            );
        }
        await admin.actualizarOportunidad(
            usuario.empresaId,
            validateId(req.params.id),
            resultado.data.estado,
        );
        res.json({ exito: true, mensaje: "La oportunidad se actualizó." });
    };

    // ---------- Registros y estadísticas ----------

    const listarEjecuciones: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const query = queryPaginacion.parse(req.query);
        const estado = z
            .enum(["EXITOSA", "FALLIDA", "RECHAZADA"])
            .optional()
            .parse(req.query.estado || undefined);
        const datos = await admin.listarEjecuciones(usuario.empresaId, {
            pagina: Number(query.pagina ?? 1),
            limite: Math.min(Number(query.limite ?? 20), 50),
            estado,
        });
        res.json({ exito: true, datos });
    };

    const obtenerEstadisticas: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const periodo = z
            .enum(["dia", "semana", "mes"])
            .catch("semana")
            .parse(req.query.periodo || "semana");
        res.json({
            exito: true,
            datos: await admin.obtenerEstadisticas(
                usuario.empresaId,
                periodo,
            ),
        });
    };

    // ---------- Disparo manual de automatización (útil para pruebas) ----------

    const dispararEvento: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        if (!automatizacion) {
            throw new AppError(
                "SERVICIO_NO_DISPONIBLE",
                "El motor de automatizaciones no está disponible.",
                503,
            );
        }
        const resultado = z
            .object({
                tipo: z.enum(EVENTOS_AUTOMATIZACION),
                telefono: z.string().trim().min(7).max(40).optional(),
                conversacionId: z.string().uuid().optional(),
                pedidoId: z.string().uuid().optional(),
                datos: z.record(z.string(), z.unknown()).optional(),
            })
            .strict()
            .safeParse(req.body);
        if (!resultado.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "El evento de automatización no es válido.",
                400,
            );
        }
        await automatizacion.procesarEvento({
            empresaId: usuario.empresaId,
            tipo: resultado.data.tipo,
            ...(resultado.data.telefono !== undefined
                ? { telefono: resultado.data.telefono }
                : {}),
            ...(resultado.data.conversacionId !== undefined
                ? { conversacionId: resultado.data.conversacionId }
                : {}),
            ...(resultado.data.pedidoId !== undefined
                ? { pedidoId: resultado.data.pedidoId }
                : {}),
            ...(resultado.data.datos !== undefined
                ? { datos: resultado.data.datos }
                : {}),
        });
        res.json({ exito: true, mensaje: "Evento procesado." });
    };

    return {
        verificarWebhook,
        recibirWebhook,
        obtenerConfiguracion,
        actualizarConfiguracion,
        obtenerCuentaWhatsapp,
        guardarCuentaWhatsapp,
        verificarWhatsapp,
        generarVerifyToken,
        probarProveedor,
        obtenerUsoProveedores,
        listarConversaciones,
        obtenerConversacion,
        cambiarEstadoConversacion,
        responderConversacion,
        listarReglas,
        crearRegla,
        actualizarRegla,
        eliminarRegla,
        listarTransferencias,
        listarOportunidades,
        actualizarOportunidad,
        listarEjecuciones,
        obtenerEstadisticas,
        dispararEvento,
    };
}
