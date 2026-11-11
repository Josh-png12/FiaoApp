// =====================================================================
// lib/auth-service.ts — Consultas de login y registro (antes vivían en app/api/auth/*).
// Se mueven a lib/ para retirar la excepción temporal de ESLint que permitía importar Prisma crudo
// desde app/api/auth/** (R2 paso 2). El comportamiento visible NO cambia.
// El endurecimiento (límite de intentos, pepper, 409 en la carrera, compare simulado) es el paso 3.
// =====================================================================
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateStoreCode } from "@/lib/store-code";

export interface AuthenticatedUser {
  id: string;
  name: string;
  tokenVersion: number;
  storeName: string;
}

/** Celular + PIN → usuario autenticado, o null (mismo resultado para todo fallo). */
export async function authenticate(phone: string, pin: string): Promise<AuthenticatedUser | null> {
  const user = await prisma.user.findUnique({
    where: { phone },
    select: {
      id: true,
      name: true,
      pinHash: true,
      isActive: true,
      tokenVersion: true,
      store: { select: { name: true, isActive: true } },
    },
  });
  if (!user || !user.isActive || !user.store.isActive) return null;

  const ok = await bcrypt.compare(pin, user.pinHash);
  if (!ok) return null;

  return { id: user.id, name: user.name, tokenVersion: user.tokenVersion, storeName: user.store.name };
}

export type RegisterResult =
  | { kind: "phone_taken" }
  | { kind: "ok"; user: { id: string; name: string; tokenVersion: number }; storeName: string };

/** Crea tienda + usuario OWNER. Store.code se genera aquí y se reintenta si choca con otro. */
export async function registerOwnerStore(input: {
  storeName: string;
  ownerName: string;
  phone: string;
  pin: string;
}): Promise<RegisterResult> {
  const existing = await prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } });
  if (existing) return { kind: "phone_taken" };

  const pinHash = await bcrypt.hash(input.pin, 10);

  for (let attempt = 1; ; attempt++) {
    try {
      const store = await prisma.store.create({
        data: {
          code: generateStoreCode(),
          name: input.storeName,
          ownerName: input.ownerName,
          phone: input.phone,
          users: { create: { name: input.ownerName, phone: input.phone, pinHash, role: "OWNER" } },
        },
        include: { users: true },
      });
      const user = store.users[0];
      return { kind: "ok", user: { id: user.id, name: user.name, tokenVersion: user.tokenVersion }, storeName: store.name };
    } catch (e) {
      const codeCollision =
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002" &&
        String(e.meta?.target ?? "").includes("code");
      if (!codeCollision || attempt >= 5) throw e;
    }
  }
}
