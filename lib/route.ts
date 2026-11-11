// =====================================================================
// lib/route.ts — Envoltorio OBLIGATORIO de todos los route handlers de /api (R2 paso 2, §4.3 y §4.4).
//
//   export const POST = route({ action: "sale.void" }, async ({ user, store, db }, req) => { ... });
//   export const POST = route({ public: true }, async (req) => { ... });   // solo login/registro/expired
//
// route({ action }) hace, UNA vez por petición y en Node:
//   1. lee la cookie del propio request y valida la sesión contra la BD (lib/auth.resolveSession)
//   2. 401 si no hay sesión válida (y borra la cookie vieja)
//   3. 403 si el rol no puede hacer la acción (lib/permissions.can) o si debe cambiar el PIN primero
//   4. entrega al handler { user, store, db } ya resueltos; `db` es storeDb(store.id)
// Ningún handler lee storeId del body, la URL ni la cookie: sale de la sesión, y solo de ahí.
//
// Para que sea imposible olvidar el chequeo hay dos redes: la regla de ESLint (no se puede exportar
// GET/POST/... sin route()) y lib/route-coverage.test.ts (recorre app/api/**/route.ts).
// =====================================================================
import { NextResponse, type NextRequest } from "next/server";
import { resolveSession, type SessionStore, type SessionUser } from "@/lib/auth";
import { RelatedEntityError, storeDb } from "@/lib/db";
import { HttpError, errorResponse, forbidden, jsonError } from "@/lib/http";
import { can, type Action } from "@/lib/permissions";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/token";

/** Segundo argumento que Next 15 le pasa a los route handlers (params es una promesa). */
export interface NextRouteArgs {
  params: Promise<Record<string, string | string[]>>;
}

export interface RouteContext {
  user: SessionUser;
  store: SessionStore;
  /** storeDb ya ligado a la tienda de la sesión. */
  db: ReturnType<typeof storeDb>;
  params: NextRouteArgs["params"];
}

type RouteResult = Response | Promise<Response>;
export type NextRouteHandler = (req: NextRequest, args: NextRouteArgs) => Promise<Response>;

export function route(
  options: { public: true },
  handler: (req: NextRequest, args: NextRouteArgs) => RouteResult
): NextRouteHandler;
export function route(
  options: { action: Action },
  handler: (ctx: RouteContext, req: NextRequest) => RouteResult
): NextRouteHandler;
export function route(
  options: { public: true } | { action: Action },
  handler: ((req: NextRequest, args: NextRouteArgs) => RouteResult) | ((ctx: RouteContext, req: NextRequest) => RouteResult)
): NextRouteHandler {
  return async (req, args) => {
    try {
      if ("public" in options) {
        return await (handler as (req: NextRequest, args: NextRouteArgs) => RouteResult)(req, args);
      }

      const token = req.cookies.get(SESSION_COOKIE)?.value;
      const session = token ? await resolveSession(token) : null;
      if (!session) {
        const res = jsonError(401, "UNAUTHORIZED", "No autorizado");
        // Cookie presente pero inservible (revocada, usuario desactivado, vencida): se limpia.
        if (token) res.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0));
        return res;
      }

      // Con un PIN temporal solo se puede cambiar el PIN (R2 §3.3 / §3.6).
      if (session.user.mustChangePin && options.action !== "pin.change") {
        throw new HttpError(403, "PIN_CHANGE_REQUIRED", "Primero cambia tu PIN para seguir.");
      }
      if (!can(session.user.role, options.action)) throw forbidden();

      const ctx: RouteContext = {
        user: session.user,
        store: session.store,
        db: storeDb(session.store.id),
        params: args?.params ?? Promise.resolve({}),
      };
      return await (handler as (ctx: RouteContext, req: NextRequest) => RouteResult)(ctx, req);
    } catch (e) {
      if (e instanceof RelatedEntityError) return jsonError(e.status, e.code, e.message);
      return errorResponse(e);
    }
  };
}

/** Respuesta JSON con la cookie de sesión puesta (login/registro). */
export function withSessionCookie<T extends NextResponse>(res: T, token: string, maxAge: number): T {
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(maxAge));
  return res;
}

/** Respuesta con la cookie de sesión borrada (logout, sesión vencida). */
export function withoutSessionCookie<T extends NextResponse>(res: T): T {
  res.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0));
  return res;
}
