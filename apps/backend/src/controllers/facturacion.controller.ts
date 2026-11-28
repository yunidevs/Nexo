import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import type { UsuarioEnSesion } from "../middleware/auth.middleware.js";
import type { FacturacionService } from "../modules/facturacion/facturacion.service.js";

const listarSchema = z
    .object({
        pagina: z.coerce.number().int().min(1).default(1),
        limite: z.coerce.number().int().min(1).max(100).default(20),
    })
    .strict();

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

export const createFacturacionController = (service: FacturacionService) => {
    const listar: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const parsed = listarSchema.safeParse(req.query);
            if (!parsed.success) {
                throw new AppError(
                    "DATOS_INVALIDOS",
                    "Los parámetros de consulta no son válidos.",
                    400,
                );
            }
            const resultado = await service.listar(usuario.empresaId, {
                pagina: parsed.data.pagina ?? 1,
                limite: parsed.data.limite ?? 20,
            });
            res.json({ exito: true, datos: resultado });
        } catch (error) {
            next(error);
        }
    };

    const obtener: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const id = req.params.id;
            if (typeof id !== "string") {
                throw new AppError(
                    "DATOS_INVALIDOS",
                    "El identificador de factura no es válido.",
                    400,
                );
            }
            const factura = await service.obtener(usuario.empresaId, id);
            res.json({ exito: true, datos: factura });
        } catch (error) {
            next(error);
        }
    };

    return { listar, obtener };
};
