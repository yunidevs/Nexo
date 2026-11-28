import { PrismaClient } from "@prisma/client";

// La base puede ser remota (Supabase): las transacciones interactivas
// encadenan muchas consultas y el timeout por defecto de 5s es muy ajustado.
export const prisma = new PrismaClient({
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
});
