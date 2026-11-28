import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import type { UsuarioEnSesion } from "../middleware/auth.middleware.js";
import type { ContabilidadService } from "../modules/contabilidad/contabilidad.service.js";

const fechaSchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener el formato AAAA-MM-DD.")
    .optional();

const consultaSchema = z.object({ hasta: fechaSchema }).strict();

const resultadosSchema = z
    .object({ desde: fechaSchema, hasta: fechaSchema })
    .strict();

const asientosSchema = z
    .object({
        desde: fechaSchema,
        hasta: fechaSchema,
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

const parsear = <T>(schema: z.ZodType<T>, datos: unknown): T => {
    const resultado = schema.safeParse(datos);
    if (!resultado.success) {
        throw new AppError(
            "DATOS_INVALIDOS",
            "Los parámetros de consulta no son válidos.",
            400,
        );
    }
    return resultado.data;
};

const aFechaInicio = (valor?: string) =>
    valor ? new Date(`${valor}T00:00:00.000`) : undefined;
const aFechaFin = (valor?: string) =>
    valor ? new Date(`${valor}T23:59:59.999`) : undefined;

export const createContabilidadController = (
    service: ContabilidadService,
) => {
    const obtenerSaldos: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const { hasta } = parsear(consultaSchema, req.query);
            const saldos = await service.saldos(
                usuario.empresaId,
                aFechaFin(hasta),
            );
            res.json({ exito: true, datos: saldos });
        } catch (error) {
            next(error);
        }
    };

    const obtenerBalance: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const { hasta } = parsear(consultaSchema, req.query);
            const balance = await service.balance(
                usuario.empresaId,
                aFechaFin(hasta),
            );
            res.json({ exito: true, datos: balance });
        } catch (error) {
            next(error);
        }
    };

    const obtenerResultados: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const { desde, hasta } = parsear(resultadosSchema, req.query);
            const hoy = new Date();
            const inicio =
                aFechaInicio(desde) ??
                new Date(hoy.getFullYear(), hoy.getMonth(), 1);
            const fin = aFechaFin(hasta) ?? hoy;
            const resultados = await service.resultados(
                usuario.empresaId,
                inicio,
                fin,
            );
            res.json({ exito: true, datos: resultados });
        } catch (error) {
            next(error);
        }
    };

    const listarAsientos: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const { pagina, limite, desde, hasta } = parsear(
                asientosSchema,
                req.query,
            );
            const resultado = await service.asientos(usuario.empresaId, {
                pagina: pagina ?? 1,
                limite: limite ?? 20,
                ...(aFechaInicio(desde) ? { desde: aFechaInicio(desde) } : {}),
                ...(aFechaFin(hasta) ? { hasta: aFechaFin(hasta) } : {}),
            });
            res.json({ exito: true, datos: resultado });
        } catch (error) {
            next(error);
        }
    };

    const listarCuentas: RequestHandler = async (req, res, next) => {
        try {
            const usuario = requireIdentity(req.usuario);
            const cuentas = await service.cuentas(usuario.empresaId);
            res.json({ exito: true, datos: cuentas });
        } catch (error) {
            next(error);
        }
    };

    return {
        obtenerSaldos,
        obtenerBalance,
        obtenerResultados,
        listarAsientos,
        listarCuentas,
    };
};
