-- AlterTable
ALTER TABLE "empresas" ADD COLUMN     "acepta_efectivo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "acepta_transferencia" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "instrucciones_pago_local" VARCHAR(1000);

-- AlterTable
ALTER TABLE "pedidos_marketplace" ADD COLUMN     "metodo_pago" "MetodoPago" NOT NULL DEFAULT 'PAYPAL';
