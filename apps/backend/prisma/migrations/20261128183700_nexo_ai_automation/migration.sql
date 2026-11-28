-- CreateEnum
CREATE TYPE "CanalConversacionIA" AS ENUM ('WHATSAPP');

-- CreateEnum
CREATE TYPE "EstadoConversacionIA" AS ENUM ('IA_ACTIVA', 'HUMANO_PENDIENTE', 'HUMANO_ACTIVO', 'CERRADA');

-- CreateEnum
CREATE TYPE "EstadoEjecucionHerramientaIA" AS ENUM ('EXITOSA', 'FALLIDA', 'RECHAZADA');

-- CreateEnum
CREATE TYPE "EstadoOportunidadIA" AS ENUM ('ABIERTA', 'RECORDADA', 'CONVERTIDA', 'DESCARTADA');

-- CreateEnum
CREATE TYPE "EstadoTransferenciaIA" AS ENUM ('PENDIENTE', 'ATENDIDA', 'CANCELADA');

-- DropIndex
DROP INDEX "idx_trgm_categorias_descripcion";

-- DropIndex
DROP INDEX "idx_trgm_categorias_nombre";

-- DropIndex
DROP INDEX "idx_trgm_clientes_apellido";

-- DropIndex
DROP INDEX "idx_trgm_clientes_correo";

-- DropIndex
DROP INDEX "idx_trgm_clientes_documento";

-- DropIndex
DROP INDEX "idx_trgm_clientes_nombre";

-- DropIndex
DROP INDEX "idx_trgm_clientes_telefono";

-- DropIndex
DROP INDEX "idx_trgm_empresas_nombre";

-- DropIndex
DROP INDEX "idx_trgm_productos_categoria";

-- DropIndex
DROP INDEX "idx_trgm_productos_nombre";

-- DropIndex
DROP INDEX "idx_trgm_productos_sku";

-- DropIndex
DROP INDEX "idx_trgm_proveedores_correo";

-- DropIndex
DROP INDEX "idx_trgm_proveedores_documento";

-- DropIndex
DROP INDEX "idx_trgm_proveedores_nombre";

-- DropIndex
DROP INDEX "idx_trgm_proveedores_telefono";

-- DropIndex
DROP INDEX "idx_trgm_usuarios_apellido";

-- DropIndex
DROP INDEX "idx_trgm_usuarios_correo";

-- DropIndex
DROP INDEX "idx_trgm_usuarios_nombre";

-- CreateTable
CREATE TABLE "configuraciones_asistente_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT false,
    "tono" VARCHAR(200) NOT NULL DEFAULT 'cercano y profesional',
    "saludo" VARCHAR(500),
    "mensaje_fuera_horario" VARCHAR(500),
    "horario_json" VARCHAR(2000),
    "instrucciones_comerciales" VARCHAR(2000),
    "proveedor_principal" VARCHAR(30) NOT NULL DEFAULT 'gemini',
    "modelo_principal" VARCHAR(120),
    "proveedor_fallback" VARCHAR(30),
    "modelo_fallback" VARCHAR(120),
    "api_key_cifrada" TEXT,
    "temperatura" DECIMAL(3,2) NOT NULL DEFAULT 0.3,
    "max_tokens" INTEGER NOT NULL DEFAULT 1024,
    "timeout_ms" INTEGER NOT NULL DEFAULT 30000,
    "max_iteraciones_herramientas" INTEGER NOT NULL DEFAULT 6,
    "max_mensajes_contexto" INTEGER NOT NULL DEFAULT 20,
    "permitir_pedidos" BOOLEAN NOT NULL DEFAULT true,
    "permitir_seguimiento" BOOLEAN NOT NULL DEFAULT true,
    "permitir_recomendaciones" BOOLEAN NOT NULL DEFAULT true,
    "permitir_crear_clientes" BOOLEAN NOT NULL DEFAULT true,
    "notificar_cambios_pedido" BOOLEAN NOT NULL DEFAULT true,
    "plantilla_notificacion" VARCHAR(120),
    "plantilla_notificacion_idioma" VARCHAR(20),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuraciones_asistente_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuentas_whatsapp_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "phone_number_id" VARCHAR(40),
    "waba_id" VARCHAR(40),
    "numero_telefono" VARCHAR(20),
    "access_token_cifrado" TEXT,
    "app_secret_cifrado" TEXT,
    "verify_token" VARCHAR(120),
    "estado" VARCHAR(30) NOT NULL DEFAULT 'NO_CONFIGURADA',
    "ultimo_error" VARCHAR(500),
    "ultimo_mensaje_en" TIMESTAMP(3),
    "webhook_verificado_en" TIMESTAMP(3),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cuentas_whatsapp_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversaciones_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cliente_id" UUID,
    "telefono" VARCHAR(20) NOT NULL,
    "canal" "CanalConversacionIA" NOT NULL DEFAULT 'WHATSAPP',
    "estado" "EstadoConversacionIA" NOT NULL DEFAULT 'IA_ACTIVA',
    "contexto" JSONB,
    "operador_id" UUID,
    "ultima_actividad_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversaciones_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mensajes_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "conversacion_id" UUID NOT NULL,
    "direccion" VARCHAR(10) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'TEXTO',
    "contenido" TEXT NOT NULL,
    "wa_message_id" VARCHAR(200),
    "metadatos" JSONB,
    "procesado_en" TIMESTAMP(3),
    "error_procesamiento" VARCHAR(500),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensajes_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ejecuciones_herramienta_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "conversacion_id" UUID,
    "herramienta" VARCHAR(60) NOT NULL,
    "parametros" JSONB,
    "resultado" JSONB,
    "estado" "EstadoEjecucionHerramientaIA" NOT NULL,
    "duracion_ms" INTEGER,
    "error" VARCHAR(500),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ejecuciones_herramienta_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usos_proveedor_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "proveedor" VARCHAR(30) NOT NULL,
    "modelo" VARCHAR(120),
    "tokens_entrada" INTEGER NOT NULL DEFAULT 0,
    "tokens_salida" INTEGER NOT NULL DEFAULT 0,
    "solicitudes" INTEGER NOT NULL DEFAULT 0,
    "fecha" DATE NOT NULL,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usos_proveedor_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reglas_automatizacion_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "evento" VARCHAR(60) NOT NULL,
    "condiciones" JSONB,
    "accion" JSONB NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "ultima_ejecucion_en" TIMESTAMP(3),
    "ejecuciones" INTEGER NOT NULL DEFAULT 0,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reglas_automatizacion_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transferencias_humanas_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "conversacion_id" UUID NOT NULL,
    "motivo" VARCHAR(500) NOT NULL,
    "estado" "EstadoTransferenciaIA" NOT NULL DEFAULT 'PENDIENTE',
    "operador_id" UUID,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelta_en" TIMESTAMP(3),

    CONSTRAINT "transferencias_humanas_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oportunidades_comerciales_ia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cliente_id" UUID,
    "conversacion_id" UUID,
    "telefono" VARCHAR(20) NOT NULL,
    "motivo" VARCHAR(500) NOT NULL,
    "estado" "EstadoOportunidadIA" NOT NULL DEFAULT 'ABIERTA',
    "recordatorios_enviados" INTEGER NOT NULL DEFAULT 0,
    "ultima_actividad_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "oportunidades_comerciales_ia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "configuraciones_asistente_ia_empresa_id_key" ON "configuraciones_asistente_ia"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "cuentas_whatsapp_ia_empresa_id_key" ON "cuentas_whatsapp_ia"("empresa_id");

-- CreateIndex
CREATE INDEX "conversaciones_ia_empresa_id_estado_ultima_actividad_en_idx" ON "conversaciones_ia"("empresa_id", "estado", "ultima_actividad_en");

-- CreateIndex
CREATE INDEX "conversaciones_ia_cliente_id_idx" ON "conversaciones_ia"("cliente_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversaciones_ia_empresa_id_canal_telefono_key" ON "conversaciones_ia"("empresa_id", "canal", "telefono");

-- CreateIndex
CREATE UNIQUE INDEX "mensajes_ia_wa_message_id_key" ON "mensajes_ia"("wa_message_id");

-- CreateIndex
CREATE INDEX "mensajes_ia_conversacion_id_creada_en_idx" ON "mensajes_ia"("conversacion_id", "creada_en");

-- CreateIndex
CREATE INDEX "mensajes_ia_empresa_id_procesado_en_creada_en_idx" ON "mensajes_ia"("empresa_id", "procesado_en", "creada_en");

-- CreateIndex
CREATE INDEX "ejecuciones_herramienta_ia_empresa_id_creada_en_idx" ON "ejecuciones_herramienta_ia"("empresa_id", "creada_en");

-- CreateIndex
CREATE INDEX "ejecuciones_herramienta_ia_conversacion_id_creada_en_idx" ON "ejecuciones_herramienta_ia"("conversacion_id", "creada_en");

-- CreateIndex
CREATE INDEX "usos_proveedor_ia_empresa_id_fecha_idx" ON "usos_proveedor_ia"("empresa_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "usos_proveedor_ia_empresa_id_proveedor_modelo_fecha_key" ON "usos_proveedor_ia"("empresa_id", "proveedor", "modelo", "fecha");

-- CreateIndex
CREATE INDEX "reglas_automatizacion_ia_empresa_id_evento_activa_idx" ON "reglas_automatizacion_ia"("empresa_id", "evento", "activa");

-- CreateIndex
CREATE INDEX "transferencias_humanas_ia_empresa_id_estado_creada_en_idx" ON "transferencias_humanas_ia"("empresa_id", "estado", "creada_en");

-- CreateIndex
CREATE INDEX "oportunidades_comerciales_ia_empresa_id_estado_ultima_activ_idx" ON "oportunidades_comerciales_ia"("empresa_id", "estado", "ultima_actividad_en");

-- CreateIndex
CREATE INDEX "oportunidades_comerciales_ia_cliente_id_idx" ON "oportunidades_comerciales_ia"("cliente_id");

-- AddForeignKey
ALTER TABLE "configuraciones_asistente_ia" ADD CONSTRAINT "configuraciones_asistente_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuentas_whatsapp_ia" ADD CONSTRAINT "cuentas_whatsapp_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversaciones_ia" ADD CONSTRAINT "conversaciones_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversaciones_ia" ADD CONSTRAINT "conversaciones_ia_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversaciones_ia" ADD CONSTRAINT "conversaciones_ia_operador_id_fkey" FOREIGN KEY ("operador_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensajes_ia" ADD CONSTRAINT "mensajes_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensajes_ia" ADD CONSTRAINT "mensajes_ia_conversacion_id_fkey" FOREIGN KEY ("conversacion_id") REFERENCES "conversaciones_ia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ejecuciones_herramienta_ia" ADD CONSTRAINT "ejecuciones_herramienta_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ejecuciones_herramienta_ia" ADD CONSTRAINT "ejecuciones_herramienta_ia_conversacion_id_fkey" FOREIGN KEY ("conversacion_id") REFERENCES "conversaciones_ia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usos_proveedor_ia" ADD CONSTRAINT "usos_proveedor_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reglas_automatizacion_ia" ADD CONSTRAINT "reglas_automatizacion_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_humanas_ia" ADD CONSTRAINT "transferencias_humanas_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_humanas_ia" ADD CONSTRAINT "transferencias_humanas_ia_conversacion_id_fkey" FOREIGN KEY ("conversacion_id") REFERENCES "conversaciones_ia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_humanas_ia" ADD CONSTRAINT "transferencias_humanas_ia_operador_id_fkey" FOREIGN KEY ("operador_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oportunidades_comerciales_ia" ADD CONSTRAINT "oportunidades_comerciales_ia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oportunidades_comerciales_ia" ADD CONSTRAINT "oportunidades_comerciales_ia_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oportunidades_comerciales_ia" ADD CONSTRAINT "oportunidades_comerciales_ia_conversacion_id_fkey" FOREIGN KEY ("conversacion_id") REFERENCES "conversaciones_ia"("id") ON DELETE SET NULL ON UPDATE CASCADE;
