import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import type { UsuarioEnSesion } from "../middleware/auth.middleware.js";
import type { CxcCxpService } from "../modules/cxc-cxp/cxc-cxp.service.js";

const consultaSchema = z
    .object({
        estado: z.enum(["pendiente", "pagada"]).optional(),
        contraparteId: z.string().uuid().optional(),
        pagina: z.coerce.number().int().min(1).default(1),
        porPagina: z.coerce.number().int().min(1).max(100).default(20),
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

export const createCxcCxpController = (service: CxcCxpService) => {
    const listar: (
        tipo: "cxc" | "cxp",
    ) => RequestHandler =
        (tipo) =>
        async (req, res, next) => {
            try {
                const usuario = requireIdentity(req.usuario);
                const parsed = consultaSchema.safeParse(req.query);
                if (!parsed.success) {
                    throw new AppError(
                        "DATOS_INVALIDOS",
                        "Los parámetros de consulta no son válidos.",
                        400,
                    );
                }
                const base = {
                    ...(parsed.data.estado ? { estado: parsed.data.estado } : {}),
                    pagina: parsed.data.pagina ?? 1,
                    porPagina: parsed.data.porPagina ?? 20,
                };
                const resultado =
                    tipo === "cxc"
                        ? await service.listarCxc(usuario.empresaId, {
                              ...base,
                              ...(parsed.data.contraparteId
                                  ? { clienteId: parsed.data.contraparteId }
                                  : {}),
                          })
                        : await service.listarCxp(usuario.empresaId, {
                              ...base,
                              ...(parsed.data.contraparteId
                                  ? { proveedorId: parsed.data.contraparteId }
                                  : {}),
                          });
                res.json({ exito: true, datos: resultado });
            } catch (error) {
                next(error);
            }
        };

    return {
        listarCxc: listar("cxc"),
        listarCxp: listar("cxp"),
    };
};
