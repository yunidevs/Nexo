-- CreateEnum
CREATE TYPE "TipoCuentaContable" AS ENUM ('ACTIVO', 'PASIVO', 'PATRIMONIO', 'INGRESO', 'GASTO');

-- CreateTable
CREATE TABLE "cuentas_contables" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "tipo" "TipoCuentaContable" NOT NULL,
    "es_sistema" BOOLEAN NOT NULL DEFAULT false,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cuentas_contables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asientos_contables" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" VARCHAR(300) NOT NULL,
    "origen_entidad" VARCHAR(40),
    "origen_id" UUID,
    "usuario_id" UUID,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asientos_contables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lineas_asiento" (
    "id" UUID NOT NULL,
    "asiento_id" UUID NOT NULL,
    "cuenta_id" UUID NOT NULL,
    "debe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "haber" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "descripcion" VARCHAR(200),

    CONSTRAINT "lineas_asiento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cuentas_contables_empresa_id_tipo_idx" ON "cuentas_contables"("empresa_id", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "cuentas_contables_empresa_id_codigo_key" ON "cuentas_contables"("empresa_id", "codigo");

-- CreateIndex
CREATE INDEX "asientos_contables_empresa_id_fecha_idx" ON "asientos_contables"("empresa_id", "fecha");

-- CreateIndex
CREATE INDEX "asientos_contables_empresa_id_origen_entidad_origen_id_idx" ON "asientos_contables"("empresa_id", "origen_entidad", "origen_id");

-- CreateIndex
CREATE INDEX "lineas_asiento_asiento_id_idx" ON "lineas_asiento"("asiento_id");

-- CreateIndex
CREATE INDEX "lineas_asiento_cuenta_id_idx" ON "lineas_asiento"("cuenta_id");

-- AddForeignKey
ALTER TABLE "cuentas_contables" ADD CONSTRAINT "cuentas_contables_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_contables" ADD CONSTRAINT "asientos_contables_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_contables" ADD CONSTRAINT "asientos_contables_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lineas_asiento" ADD CONSTRAINT "lineas_asiento_asiento_id_fkey" FOREIGN KEY ("asiento_id") REFERENCES "asientos_contables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lineas_asiento" ADD CONSTRAINT "lineas_asiento_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas_contables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
