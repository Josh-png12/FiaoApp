// Los 60 productos de la tienda de demostración. Genéricos: sin marcas. Precios en pesos (por unidad, libra o kilo).
import type { IconKey } from "@/lib/icons";
import type { ProductUnitName } from "@/lib/validators/product";

export interface ProductoDemo {
  name: string;
  unit: ProductUnitName;
  price: number;
  /** null = sin costo anotado. */
  cost: number | null;
  icon: IconKey | null;
  /** Qué tanto se vende (peso relativo). */
  pop: number;
  /** Cómo está el inventario hoy. */
  inv: "bien" | "poco" | "negativo" | "sin";
}

type Fila = [string, ProductUnitName, number, number | null, IconKey | null, number, ProductoDemo["inv"]?];

const FILAS: Fila[] = [
  // Granos
  ["Arroz", "LIBRA", 2300, 1900, "arroz", 30],
  ["Azúcar", "LIBRA", 2400, 2000, "bolsa", 18],
  ["Sal", "LIBRA", 900, 650, "bolsa", 7],
  ["Frijol rojo", "LIBRA", 4800, 3900, "bolsa", 8],
  ["Lenteja", "LIBRA", 3200, 2500, "bolsa", 7],
  ["Harina de maíz", "UNIDAD", 3500, 2800, "bolsa", 12],
  ["Pasta", "UNIDAD", 2000, 1500, "bolsa", 10],
  ["Avena en hojuelas", "UNIDAD", 2500, 1900, "bolsa", 5],
  ["Panela", "UNIDAD", 2800, 2200, "panela", 11],
  // Frescos
  ["Huevo", "UNIDAD", 600, 480, "huevo", 55],
  ["Pan", "UNIDAD", 500, 350, "pan", 45],
  ["Leche entera", "UNIDAD", 4200, 3600, "leche", 26],
  ["Queso costeño", "LIBRA", 11000, 8800, "barra", 14],
  ["Tomate", "LIBRA", 2200, 1500, "suelto", 13],
  ["Cebolla", "LIBRA", 2000, 1300, "suelto", 12],
  ["Papa", "LIBRA", 1800, 1200, "suelto", 14],
  ["Plátano", "UNIDAD", 1200, 800, "suelto", 18],
  ["Limón", "UNIDAD", 300, null, "suelto", 8, "sin"],
  ["Yuca", "LIBRA", 1500, null, "suelto", 7, "sin"],
  ["Pollo", "LIBRA", 7500, 6200, "suelto", 9, "sin"],
  ["Salchichón", "UNIDAD", 4500, 3500, "barra", 8],
  ["Arepa", "UNIDAD", 800, null, "suelto", 10, "sin"],
  // Bebidas
  ["Gaseosa personal", "UNIDAD", 2500, 1800, "gaseosa", 34],
  ["Gaseosa familiar", "UNIDAD", 7000, 5500, "gaseosa", 14],
  ["Agua en bolsa", "UNIDAD", 500, 250, "botella", 20],
  ["Agua en botella", "UNIDAD", 2000, 1200, "botella", 10, "poco"],
  ["Jugo en caja", "UNIDAD", 1800, 1300, "caja", 12],
  ["Cerveza en lata", "UNIDAD", 3500, 2700, "lata", 16],
  ["Malta", "UNIDAD", 2500, 1900, "botella", 8],
  ["Café molido", "UNIDAD", 3000, 2300, "cafe", 11],
  ["Chocolate de mesa", "UNIDAD", 3800, 3000, "barra", 7],
  // Mecato
  ["Papas fritas", "UNIDAD", 2200, 1600, "paquete", 18],
  ["Galletas de sal", "UNIDAD", 1200, 850, "empaque", 16],
  ["Galletas dulces", "UNIDAD", 1500, 1100, "empaque", 13],
  ["Bombón", "UNIDAD", 300, 180, "suelto", 22],
  ["Chicle", "UNIDAD", 200, 100, "suelto", 14],
  ["Chocolatina", "UNIDAD", 1000, 700, "barra", 15],
  ["Ponqué", "UNIDAD", 1800, 1300, "empaque", 9, "poco"],
  ["Chicharrón en paquete", "UNIDAD", 2500, 1800, "paquete", 6],
  // Aseo
  ["Jabón de baño", "UNIDAD", 2800, 2100, "jabon", 7],
  ["Jabón de ropa", "UNIDAD", 2500, 1900, "barra", 8],
  ["Detergente en polvo", "UNIDAD", 4500, 3500, "bolsa", 9],
  ["Papel higiénico", "UNIDAD", 1800, 1300, "rollo", 17],
  ["Crema dental", "UNIDAD", 4200, 3200, "caja", 5],
  ["Champú en sobre", "UNIDAD", 900, 600, "empaque", 10],
  ["Cloro", "UNIDAD", 2000, 1400, "botella", 5, "poco"],
  ["Toallas higiénicas", "UNIDAD", 4000, 3000, "empaque", 4],
  ["Pañal", "UNIDAD", 1500, 1100, "empaque", 6],
  // Papelería
  ["Cuaderno", "UNIDAD", 3500, 2500, "suelto", 3],
  ["Lapicero", "UNIDAD", 1000, 600, "suelto", 4],
  ["Lápiz", "UNIDAD", 800, 450, "suelto", 3],
  ["Borrador", "UNIDAD", 500, null, "suelto", 2, "sin"],
  ["Pegante escolar", "UNIDAD", 2500, null, "frasco", 1, "sin"],
  // Ferretería
  ["Bombillo", "UNIDAD", 4500, 3200, "caja", 2, "poco"],
  ["Pilas", "UNIDAD", 2000, 1400, "empaque", 3],
  ["Cinta aislante", "UNIDAD", 2500, null, "rollo", 1, "sin"],
  ["Puntillas", "LIBRA", 5000, 3800, "caja", 1, "poco"],
  ["Alambre dulce", "KILO", 9000, null, "rollo", 1, "sin"],
  ["Cemento blanco", "KILO", 4500, null, "bolsa", 1, "sin"],
  ["Vela", "UNIDAD", 700, 450, "suelto", 4, "negativo"],
];

export const CATALOGO: ProductoDemo[] = FILAS.map(([name, unit, price, cost, icon, pop, inv = "bien"]) => ({
  name,
  unit,
  price,
  cost,
  icon,
  pop,
  inv,
}));
