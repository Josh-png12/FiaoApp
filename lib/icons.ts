// Claves de los dibujos de producto (docs/DISENO-VISUAL.md §7). Sin dependencias: sirve en servidor y navegador.
// La API solo acepta estas; al DIBUJAR, una clave desconocida muestra el empaque genérico.
export const ICON_KEYS = [
  // granos y abarrotes
  "arroz", "azucar", "sal", "panela", "aceite", "harina", "pasta", "frijol", "lenteja", "cafe", "chocolate", "caldo",
  // frescos
  "huevo", "pan", "leche", "queso", "salchicha", "pollo", "mantequilla", "yogur", "hielo",
  // verduras
  "papa", "tomate", "cebolla", "platano", "yuca", "limon",
  // bebidas
  "gaseosa", "agua", "jugo", "cerveza",
  // latas y salsas
  "atun", "salsa",
  // mecato
  "galletas", "dulces", "paquete",
  // aseo y hogar
  "jabon", "detergente", "papelhigienico", "cremadental",
] as const;

export type IconKey = (typeof ICON_KEYS)[number];
