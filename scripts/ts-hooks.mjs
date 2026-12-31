// Para correr con Node los .ts del proyecto sin dependencias nuevas: resuelve "@/..." y los imports sin extensión, y
// traduce cada .ts con el compilador de TypeScript que ya trae el proyecto. Solo lo usan los comandos de scripts/.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const RAIZ = new URL("../", import.meta.url);
const TERMINACIONES = [".ts", ".tsx", "/index.ts"];

const archivoDe = (base) => TERMINACIONES.map((t) => base + t).find((f) => existsSync(f));

export function resolve(specifier, context, next) {
  const deProyecto = specifier.startsWith("@/")
    ? new URL(specifier.slice(2), RAIZ)
    : specifier.startsWith(".") && context.parentURL?.endsWith(".ts")
      ? new URL(specifier, context.parentURL)
      : null;
  if (deProyecto) {
    const archivo = archivoDe(fileURLToPath(deProyecto));
    if (archivo) return { url: pathToFileURL(archivo).href, shortCircuit: true };
  }
  return next(specifier, context);
}

export function load(url, context, next) {
  if (!url.endsWith(".ts") && !url.endsWith(".tsx")) return next(url, context);
  const codigo = readFileSync(fileURLToPath(url), "utf8");
  const { outputText } = ts.transpileModule(codigo, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: fileURLToPath(url),
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
