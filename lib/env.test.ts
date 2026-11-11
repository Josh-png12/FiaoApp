import { describe, expect, it } from "vitest";
import { EnvError, envProblems, loadEnv } from "./env";

const A = "a".repeat(32);
const B = "b".repeat(32);
const C = "c".repeat(32);

const prod = {
  JWT_SECRET: A,
  PIN_PEPPER: B,
  IP_HASH_KEY: C,
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_ORIGINS: "https://fiao.midominio.com",
};

describe("producción: no arranca si falta algo", () => {
  it("con todo bien no hay problemas", () => {
    expect(envProblems(prod, true)).toEqual([]);
    expect(loadEnv(prod, true).trustedIpHeader).toBe("x-real-ip");
  });

  it.each(["JWT_SECRET", "PIN_PEPPER", "IP_HASH_KEY", "TRUSTED_IP_HEADER", "APP_ORIGINS"])("falta %s", (name) => {
    const src = { ...prod, [name]: undefined };
    expect(envProblems(src, true).join(" ")).toContain(name);
    expect(() => loadEnv(src, true)).toThrow(EnvError);
  });

  it("secretos cortos se rechazan (nunca se imprime el valor)", () => {
    const problems = envProblems({ ...prod, PIN_PEPPER: "corto" }, true);
    expect(problems.join(" ")).toMatch(/PIN_PEPPER es demasiado corta/);
    expect(problems.join(" ")).not.toContain("corto");
  });

  it("JWT_SECRET, PIN_PEPPER e IP_HASH_KEY deben ser distintas entre sí", () => {
    expect(envProblems({ ...prod, PIN_PEPPER: A }, true).join(" ")).toMatch(/distinta de JWT_SECRET/);
    expect(envProblems({ ...prod, IP_HASH_KEY: B }, true).join(" ")).toMatch(/distinta de PIN_PEPPER/);
    expect(envProblems({ ...prod, IP_HASH_KEY: A }, true).join(" ")).toMatch(/distinta de JWT_SECRET/);
  });

  it("APP_ORIGINS debe ser orígenes limpios", () => {
    expect(envProblems({ ...prod, APP_ORIGINS: "fiao.com" }, true).join(" ")).toMatch(/inválido/);
    expect(envProblems({ ...prod, APP_ORIGINS: "https://fiao.com/" }, true).join(" ")).toMatch(/sin ruta/);
  });

  it("el nombre del header debe ser válido", () => {
    expect(envProblems({ ...prod, TRUSTED_IP_HEADER: "x real ip" }, true).join(" ")).toMatch(/TRUSTED_IP_HEADER/);
  });
});

describe("desarrollo", () => {
  it("exige pepper y clave de IP, pero no TRUSTED_IP_HEADER ni APP_ORIGINS", () => {
    const dev = { JWT_SECRET: "dev", PIN_PEPPER: B, IP_HASH_KEY: C };
    expect(envProblems(dev, false)).toEqual([]);
    expect(loadEnv(dev, false).trustedIpHeader).toBe("");
    expect(envProblems({ JWT_SECRET: "dev" }, false).join(" ")).toMatch(/PIN_PEPPER/);
  });
});
