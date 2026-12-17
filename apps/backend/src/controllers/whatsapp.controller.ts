import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import type { UsuarioEnSesion } from "../middleware/auth.middleware.js";
import type { WhatsappService } from "../modules/whatsapp/whatsapp.service.js";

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

const queryLista = z.object({
    busqueda: z.string().trim().max(120).optional(),
    pagina: z
        .string()
        .regex(/^[1-9]\d{0,5}$/)
        .optional(),
    limite: z
        .string()
        .regex(/^[1-9]\d{0,2}$/)
        .optional(),
});

const mensajeSchema = z
    .object({ cuerpo: z.string().trim().min(1).max(4000) })
    .strict();

const conversacionPatchSchema = z
    .object({
        estado: z
            .enum(["ABIERTA", "CERRADA", "ARCHIVADA"])
            .optional(),
        clienteId: z.string().uuid().nullable().optional(),
    })
    .strict();

const cuentaSchema = z
    .object({
        accountSid: z.string().trim().max(60).optional(),
        authToken: z.string().trim().max(200).optional(),
        whatsappFrom: z.string().trim().max(40).optional(),
        codigoSandbox: z.string().trim().max(60).nullable().optional(),
        entorno: z.enum(["sandbox", "production"]).optional(),
        activa: z.boolean().optional(),
    })
    .strict();

export function createWhatsappController(servicio: WhatsappService) {
    // ---------- Webhooks públicos (sin JWT: los llama Twilio) ----------

    const recibirWebhook: RequestHandler = async (req, res) => {
        await servicio.procesarWebhookEntrante(req);
        // Twilio exige una respuesta 200 con cuerpo TwiML o vacío.
        res.type("text/xml").send("<Response></Response>");
    };

    const recibirEstado: RequestHandler = async (req, res) => {
        await servicio.procesarWebhookEstado(req);
        res.type("text/xml").send("<Response></Response>");
    };

    // ---------- Bandeja ----------

    const listarConversaciones: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const query = queryLista.safeParse(req.query);
        if (!query.success) {
            throw new AppError("DATOS_INVALIDOS", "Parámetros no válidos.", 400);
        }
        const datos = await servicio.listarConversaciones(
            usuario.empresaId,
            query.data.busqueda ?? "",
            Number(query.data.pagina ?? "1"),
            Number(query.data.limite ?? "20"),
        );
        res.json({ exito: true, datos });
    };

    const obtenerConversacion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const datos = await servicio.obtenerConversacion(
            usuario.empresaId,
            validateId(req.params["id"]),
        );
        res.json({ exito: true, datos });
    };

    const enviarMensaje: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const cuerpo = mensajeSchema.safeParse(req.body);
        if (!cuerpo.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "El mensaje es obligatorio (máx. 4000 caracteres).",
                400,
            );
        }
        const datos = await servicio.enviarMensaje(
            usuario.empresaId,
            validateId(req.params["id"]),
            cuerpo.data.cuerpo,
        );
        res.status(201).json({ exito: true, datos });
    };

    const marcarLeida: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        await servicio.marcarLeida(
            usuario.empresaId,
            validateId(req.params["id"]),
        );
        res.json({ exito: true, mensaje: "Conversación marcada como leída." });
    };

    const actualizarConversacion: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const cuerpo = conversacionPatchSchema.safeParse(req.body);
        if (!cuerpo.success) {
            throw new AppError("DATOS_INVALIDOS", "Datos no válidos.", 400);
        }
        await servicio.actualizarConversacion(
            usuario.empresaId,
            validateId(req.params["id"]),
            cuerpo.data,
        );
        res.json({ exito: true, mensaje: "Conversación actualizada." });
    };

    // ---------- Cuenta Twilio ----------

    const obtenerCuenta: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        res.json({
            exito: true,
            datos: await servicio.obtenerCuenta(usuario.empresaId),
        });
    };

    const guardarCuenta: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const cuerpo = cuentaSchema.safeParse(req.body);
        if (!cuerpo.success) {
            throw new AppError("DATOS_INVALIDOS", "Datos no válidos.", 400);
        }
        const datos = await servicio.guardarCuenta(
            usuario.empresaId,
            cuerpo.data,
        );
        res.json({
            exito: true,
            datos,
            mensaje: "La cuenta de Twilio se guardó.",
        });
    };

    const verificarCuenta: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const datos = await servicio.verificarCuenta(usuario.empresaId);
        res.json({ exito: datos.ok, datos });
    };

    const probarEnvioSchema = z
        .object({ telefono: z.string().trim().min(5).max(30) })
        .strict();

    const probarEnvio: RequestHandler = async (req, res) => {
        const usuario = requireIdentity(req.usuario);
        const cuerpo = probarEnvioSchema.safeParse(req.body);
        if (!cuerpo.success) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "Indica un número de teléfono válido.",
                400,
            );
        }
        const datos = await servicio.probarEnvio(
            usuario.empresaId,
            cuerpo.data.telefono,
        );
        res.json({ exito: datos.ok, datos });
    };

    return {
        recibirWebhook,
        recibirEstado,
        listarConversaciones,
        obtenerConversacion,
        enviarMensaje,
        marcarLeida,
        actualizarConversacion,
        obtenerCuenta,
        guardarCuenta,
        verificarCuenta,
        probarEnvio,
    };
}
