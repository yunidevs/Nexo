import { ImageResponse } from "next/og";

export const alt = "ProNexoHub — Ecosistema empresarial y comercial";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Imagen Open Graph generada en servidor: paleta de la portada
// (crema, verde bosque, lima) sin depender de assets externos.
export default function OpengraphImage() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    background: "#F4F1E8",
                    padding: "72px 80px",
                    fontFamily: "sans-serif",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "16px",
                    }}
                >
                    <div
                        style={{
                            width: 56,
                            height: 56,
                            borderRadius: 14,
                            background: "#25382A",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#F4F1E8",
                            fontSize: 30,
                            fontWeight: 700,
                        }}
                    >
                        PH
                    </div>
                    <div
                        style={{
                            fontSize: 34,
                            fontWeight: 700,
                            letterSpacing: -1,
                            color: "#25382A",
                        }}
                    >
                        PRONEXOHUB
                    </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column" }}>
                    <div
                        style={{
                            fontSize: 76,
                            fontWeight: 400,
                            lineHeight: 1.05,
                            letterSpacing: -2,
                            color: "#25382A",
                            maxWidth: 900,
                        }}
                    >
                        Tu negocio evoluciona cuando todo está conectado.
                    </div>
                    <div
                        style={{
                            marginTop: 28,
                            fontSize: 30,
                            color: "#697A52",
                        }}
                    >
                        Gestión empresarial + Marketplace
                    </div>
                </div>

                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "14px",
                    }}
                >
                    <div
                        style={{
                            width: 14,
                            height: 14,
                            borderRadius: 999,
                            background: "#D9E8A5",
                        }}
                    />
                    <div style={{ fontSize: 26, color: "#55584F" }}>
                        pronexohub — ecosistema empresarial y comercial
                    </div>
                </div>
            </div>
        ),
        size,
    );
}
