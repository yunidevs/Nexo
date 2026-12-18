"use client";

export default function GlobalError({
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    return (
        <html lang="es">
            <body
                style={{
                    margin: 0,
                    minHeight: "100vh",
                    display: "grid",
                    placeItems: "center",
                    background: "#090a0d",
                    color: "#f1f5f9",
                    fontFamily:
                        "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
                }}
            >
                <div style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
                    <h1 style={{ fontSize: 22, fontWeight: 700 }}>
                        Ocurrió un error crítico
                    </h1>
                    <p style={{ color: "#94a3b8", lineHeight: 1.6 }}>
                        La aplicación no pudo cargarse. Recarga la página
                        para continuar.
                    </p>
                    <button
                        type="button"
                        onClick={reset}
                        style={{
                            marginTop: 16,
                            border: 0,
                            borderRadius: 10,
                            background: "#6366f1",
                            color: "#fff",
                            padding: "10px 20px",
                            fontSize: 14,
                            fontWeight: 600,
                            cursor: "pointer",
                        }}
                    >
                        Reintentar
                    </button>
                </div>
            </body>
        </html>
    );
}
