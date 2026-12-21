import { describe, expect, it } from "vitest";
import { calcularMargem, normalizarDecimal, paraCampo, paraUnidades } from "./dinheiro";

describe("normalizarDecimal", () => {
  it("aceita formato brasileiro e ponto decimal", () => {
    expect(normalizarDecimal("1.234,56", 2)).toBe("1234.56");
    expect(normalizarDecimal("30", 2)).toBe("30.00");
    expect(normalizarDecimal("30.5", 2)).toBe("30.50");
    expect(normalizarDecimal("R$ 55,00", 2)).toBe("55.00");
    expect(normalizarDecimal("0,1500", 4)).toBe("0.1500");
  });

  it("rejeita valores inválidos, negativos e com casas demais", () => {
    expect(normalizarDecimal("", 2)).toBeNull();
    expect(normalizarDecimal("-5", 2)).toBeNull();
    expect(normalizarDecimal("abc", 2)).toBeNull();
    expect(normalizarDecimal("NaN", 2)).toBeNull();
    expect(normalizarDecimal("1,234", 2)).toBeNull();
    expect(normalizarDecimal("1e5", 2)).toBeNull();
  });
});

describe("paraUnidades / paraCampo", () => {
  it("converte números e textos do banco sem erro de float", () => {
    expect(paraUnidades(0.15)).toBe(1500);
    expect(paraUnidades("70.01")).toBe(700100);
    expect(paraUnidades(110)).toBe(1100000);
    expect(paraCampo(30)).toBe("30,00");
    expect(paraCampo("0.1500", 4)).toBe("0,15");
    expect(paraCampo("0.1575", 4)).toBe("0,1575");
    expect(paraCampo(1.2, 4)).toBe("1,20");
  });
});

describe("calcularMargem", () => {
  it("CALC-03: revenda R$55 com custo Inovar R$30 → lucro R$25, margem 45,45%", () => {
    const m = calcularMargem(55, 30, 30);
    expect(m.lucroUnidades).toBe(250000);
    expect(m.percentual?.toFixed(2)).toBe("45.45");
    expect(m.abaixoDoMinimo).toBe(false);
  });

  it("CALC-03: revenda R$55 com custo Expresso R$55 → lucro zero, margem 0% em alerta", () => {
    const m = calcularMargem(55, 55, 30);
    expect(m.lucroUnidades).toBe(0);
    expect(m.percentual).toBe(0);
    expect(m.abaixoDoMinimo).toBe(true);
  });

  it("CALC-04: margem exata de 30% não alerta; 29,99% alerta", () => {
    expect(calcularMargem(100, 70, 30).abaixoDoMinimo).toBe(false);
    const quase = calcularMargem(100, "70.01", 30);
    expect(quase.abaixoDoMinimo).toBe(true);
    expect(quase.percentual?.toFixed(2)).toBe("29.99");
  });

  it("CALC-04: preço zero → margem indefinida, sem divisão por zero", () => {
    const m = calcularMargem(0, 10, 30);
    expect(m.percentual).toBeNull();
    expect(m.abaixoDoMinimo).toBe(true);
  });

  it("tabela do documento: cliente final R$80 e urgência R$110 com custo R$30", () => {
    expect(calcularMargem(80, 30, 30).percentual?.toFixed(1)).toBe("62.5");
    expect(calcularMargem(110, 30, 30).percentual?.toFixed(1)).toBe("72.7");
  });
});
