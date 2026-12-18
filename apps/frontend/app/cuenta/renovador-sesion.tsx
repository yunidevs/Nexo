"use client";

import { useEffect } from "react";
import { apiRequest } from "@/app/lib/api";

/**
 * Renueva la sesión del comprador de forma deslizante (la cookie JWT dura
 * 8 h). Se ejecuta al montar y cada 20 minutos, y al volver el foco a la
 * pestaña. Los errores se ignoran: si la sesión ya no es válida, la
 * próxima carga de `useCuentaCliente` redirige al ingreso.
 */
export function RenovadorSesionCliente() {
    useEffect(() => {
        async function renovar() {
            try {
                await apiRequest("/cuenta-clientes/renovar-sesion", "POST");
            } catch {
                // Sesión inválida o API caída: se reintenta en el próximo
                // ciclo; la guardia de cada página gestiona el redirect.
            }
        }

        function alRecuperarFoco() {
            if (document.visibilityState === "visible") {
                void renovar();
            }
        }

        void renovar();
        const intervalo = window.setInterval(
            () => void renovar(),
            20 * 60 * 1000,
        );
        document.addEventListener("visibilitychange", alRecuperarFoco);

        return () => {
            window.clearInterval(intervalo);
            document.removeEventListener("visibilitychange", alRecuperarFoco);
        };
    }, []);

    return null;
}
