-- AlterTable
ALTER TABLE "detalles_compras" ADD COLUMN     "impuesto" DECIMAL(12,2),
ADD COLUMN     "tasa_iva" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "detalles_pedidos_marketplace" ADD COLUMN     "impuesto" DECIMAL(12,2),
ADD COLUMN     "tasa_iva" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "detalles_ventas" ADD COLUMN     "impuesto" DECIMAL(12,2),
ADD COLUMN     "tasa_iva" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "empresas" ADD COLUMN     "pais" VARCHAR(2) NOT NULL DEFAULT 'UY';

-- AlterTable
ALTER TABLE "facturas" ADD COLUMN     "cfe_estado" VARCHAR(20),
ADD COLUMN     "cfe_fecha" TIMESTAMP(3),
ADD COLUMN     "cfe_numero" VARCHAR(80);

-- AlterTable
ALTER TABLE "productos" ADD COLUMN     "tasa_iva" DECIMAL(5,2);
