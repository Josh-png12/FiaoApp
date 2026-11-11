// Normaliza teléfono colombiano: quita espacios/guiones, admite +57. Puro: lo usan servidor y navegador.
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s\-().+]/g, "");
  if (/^57\d{10}$/.test(digits)) return digits.slice(2); // quita indicativo
  if (/^3\d{9}$/.test(digits)) return digits; // celular colombiano
  return null;
}
