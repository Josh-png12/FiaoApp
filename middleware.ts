// =====================================================================
// middleware.ts — Puerta barata en el Edge (R2 paso 2, docs/R2-AUTENTICACION.md §4.2).
//
// NO consulta la base de datos. Solo:
//   1. valida el Origin en POST/PUT/PATCH/DELETE sobre /api/** (lib/origin.ts)
//   2. deja pasar las rutas públicas, por coincidencia EXACTA (no startsWith: "/login-x" NO es pública)
//   3. exige un token con firma y vencimiento válidos (lib/token.ts); si no, 401 (/api) o redirige a /login
//   4. renueva el token deslizante cuando falta menos de la mitad de su vigencia
//
// La validación contra la BD (usuario activo, tokenVersion, rol actual, tienda) se hace UNA vez por
// petición en Node: getSession() en páginas y route() en /api. Por eso un token con firma buena puede
// pasar el middleware y aun así ser rechazado más adentro.
// =====================================================================
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { isAllowedOrigin, isMutatingMethod } from "@/lib/origin";
import { SESSION_COOKIE, renewToken, sessionCookieOptions, verifyToken } from "@/lib/token";

// Coincidencia EXACTA (se tolera una barra final).
const PUBLIC_PAGES = new Set(["/login", "/registro"]);
const PUBLIC_API = new Set(["/api/auth/login", "/api/auth/register", "/api/auth/expired"]);
// Estas respuestas ya manejan la cookie por su cuenta: no se renueva encima.
const NO_RENEW = new Set(["/api/auth/logout", "/api/auth/expired"]);

const normalizePath = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);

export async function middleware(req: NextRequest) {
  const pathname = normalizePath(req.nextUrl.pathname);
  const isApi = pathname === "/api" || pathname.startsWith("/api/");

  // 1. CSRF: aplica a TODO /api que modifica, también a las rutas públicas.
  if (isApi && isMutatingMethod(req.method)) {
    if (!isAllowedOrigin(req.headers.get("origin"), req.headers.get("host"))) {
      return jsonError(403, "BAD_ORIGIN", "Origen no permitido");
    }
  }

  const isPublicPage = PUBLIC_PAGES.has(pathname);
  const isPublic = isPublicPage || PUBLIC_API.has(pathname);

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifyToken(token) : null;

  // 2. Rutas públicas
  if (isPublic) {
    // Con firma válida, a Hoy. Si la BD la rechaza, el layout manda a /api/auth/expired, que borra la cookie.
    if (claims && isPublicPage) return NextResponse.redirect(new URL("/hoy", req.url));
    return NextResponse.next();
  }

  // 3. Todo lo demás exige token con firma válida
  if (!claims) {
    const res = isApi
      ? jsonError(401, "UNAUTHORIZED", "No autorizado")
      : NextResponse.redirect(new URL("/login", req.url));
    if (token) res.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0)); // cookie inservible: se limpia
    return res;
  }

  // 4. Renovación deslizante
  const res = NextResponse.next();
  if (!NO_RENEW.has(pathname)) {
    const renewed = await renewToken(claims);
    if (renewed) res.cookies.set(SESSION_COOKIE, renewed.token, sessionCookieOptions(renewed.maxAge));
  }
  return res;
}

export const config = {
  // Todo excepto estáticos de Next
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.json|icons).*)"],
};
