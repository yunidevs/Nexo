-- CreateEnum
CREATE TYPE "DireccionMensajeWhatsapp" AS ENUM ('ENTRANTE', 'SALIENTE');

-- CreateEnum
CREATE TYPE "EstadoMensajeWhatsapp" AS ENUM ('RECIBIDO', 'ENVIADO', 'ENTREGADO', 'LEIDO', 'FALLIDO');

-- CreateEnum
CREATE TYPE "EstadoConversacionWhatsapp" AS ENUM ('ABIERTA', 'CERRADA', 'ARCHIVADA');

-- AlterEnum
ALTER TYPE "CanalConversacionIA" ADD VALUE 'TWILIO';

-- CreateTable
CREATE TABLE "cuentas_twilio_whatsapp" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "account_sid" VARCHAR(60) NOT NULL,
    "auth_token_cifrado" TEXT NOT NULL,
    "whatsapp_from" VARCHAR(40) NOT NULL,
    "codigo_sandbox" VARCHAR(60),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "ultimo_error" VARCHAR(500),
    "ultima_verificacion_en" TIMESTAMP(3),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cuentas_twilio_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversaciones_whatsapp" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cliente_id" UUID,
    "telefono" VARCHAR(20) NOT NULL,
    "ultimo_mensaje" VARCHAR(500),
    "ultimo_mensaje_en" TIMESTAMP(3),
    "no_leidos" INTEGER NOT NULL DEFAULT 0,
    "estado" "EstadoConversacionWhatsapp" NOT NULL DEFAULT 'ABIERTA',
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversaciones_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mensajes_whatsapp" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "conversacion_id" UUID NOT NULL,
    "twilio_message_sid" VARCHAR(60),
    "direccion" "DireccionMensajeWhatsapp" NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'TEXTO',
    "cuerpo" TEXT NOT NULL,
    "estado" "EstadoMensajeWhatsapp" NOT NULL DEFAULT 'RECIBIDO',
    "codigo_error" VARCHAR(20),
    "error_mensaje" VARCHAR(300),
    "media_url" VARCHAR(1000),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mensajes_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cuentas_twilio_whatsapp_empresa_id_key" ON "cuentas_twilio_whatsapp"("empresa_id");

-- CreateIndex
CREATE INDEX "conversaciones_whatsapp_empresa_id_ultimo_mensaje_en_idx" ON "conversaciones_whatsapp"("empresa_id", "ultimo_mensaje_en");

-- CreateIndex
CREATE INDEX "conversaciones_whatsapp_cliente_id_idx" ON "conversaciones_whatsapp"("cliente_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversaciones_whatsapp_empresa_id_telefono_key" ON "conversaciones_whatsapp"("empresa_id", "telefono");

-- CreateIndex
CREATE INDEX "mensajes_whatsapp_conversacion_id_creada_en_idx" ON "mensajes_whatsapp"("conversacion_id", "creada_en");

-- CreateIndex
CREATE UNIQUE INDEX "mensajes_whatsapp_empresa_id_twilio_message_sid_key" ON "mensajes_whatsapp"("empresa_id", "twilio_message_sid");

-- AddForeignKey
ALTER TABLE "cuentas_twilio_whatsapp" ADD CONSTRAINT "cuentas_twilio_whatsapp_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversaciones_whatsapp" ADD CONSTRAINT "conversaciones_whatsapp_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversaciones_whatsapp" ADD CONSTRAINT "conversaciones_whatsapp_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensajes_whatsapp" ADD CONSTRAINT "mensajes_whatsapp_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensajes_whatsapp" ADD CONSTRAINT "mensajes_whatsapp_conversacion_id_fkey" FOREIGN KEY ("conversacion_id") REFERENCES "conversaciones_whatsapp"("id") ON DELETE CASCADE ON UPDATE CASCADE;
