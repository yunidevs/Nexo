-- CreateTable
CREATE TABLE "eventos_notificacion_n8n" (
    "eventId" VARCHAR(120) NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "pedido_id" UUID,
    "empresa_id" UUID,
    "estado_http" INTEGER,
    "error" VARCHAR(500),
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eventos_notificacion_n8n_pkey" PRIMARY KEY ("eventId")
);

-- CreateIndex
CREATE INDEX "eventos_notificacion_n8n_pedido_id_creado_en_idx" ON "eventos_notificacion_n8n"("pedido_id", "creado_en");
