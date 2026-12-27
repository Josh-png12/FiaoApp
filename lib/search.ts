// Búsqueda por nombre sin tildes ni mayúsculas ("cafe" encuentra "Café"). Sin extensiones de Postgres ni migración:
// normalize() + translate() son de fábrica. La columna Y lo que se busca pasan por la MISMA expresión SQL.
// La ñ se busca como n: el tendero escribe "pina" y encuentra "Piña".

const CON = "áàäâãéèëêíìïîóòöôõúùüûÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛñÑ";
const SIN = "aaaaaeeeeiiiiooooouuuuaaaaaeeeeiiiiooooouuuunn";

/** `expr` es SQL escrito en el código (columna o marcador $n), NUNCA un dato del usuario. */
export const sinTildesSql = (expr: string): string => `translate(lower(normalize(${expr}, NFC)), '${CON}', '${SIN}')`;

/** Condición "columna contiene el patrón del parámetro". El patrón se arma con patronContiene(). */
export const contieneSql = (column: string, param: string): string =>
  `${sinTildesSql(column)} LIKE ${sinTildesSql(`${param}::text`)}`;

/** Patrón LIKE con % y _ escapados: lo que escribe la persona se busca tal cual. Vacío → null. */
export const patronContiene = (q: string): string | null => (q ? `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null);

/** La misma regla en el navegador, para filtrar lo que ya está en pantalla. */
export const plegar = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const TILDES = { CON, SIN } as const;
