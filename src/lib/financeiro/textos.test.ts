import { describe, expect, it } from "vitest";
import { brl, margem, mesCurto, mesDoParametro, nomeMes, pct, situacaoMei, somarMeses, variacao } from "./textos";

describe("financeiro · textos", () => {
  it("variação contra o mês anterior", () => {
    expect(variacao(112, 100)).toBe("+12%");
    expect(variacao(95, 100)).toBe("−5%");
    expect(variacao(100, 100)).toBe("0%");
    expect(variacao(50, 0)).toBe("novo");
    expect(variacao(0, 0)).toBeNull();
    expect(variacao(-50, -100)).toBe("+50%");
  });

  it("meses: parâmetro, nome e soma", () => {
    expect(mesDoParametro("2026-03", "2026-12-20")).toBe("2026-03-01");
    expect(mesDoParametro("2026-13", "2026-12-20")).toBe("2026-12-01");
    expect(mesDoParametro(undefined, "2026-12-20")).toBe("2026-12-01");
    expect(nomeMes("2026-12-01")).toBe("dezembro de 2026");
    expect(mesCurto("2027-01-01")).toBe("jan/27");
    expect(somarMeses("2026-12-01", 1)).toBe("2027-01");
    expect(somarMeses("2026-01-01", -1)).toBe("2025-12");
  });

  it("dinheiro e margem", () => {
    expect(brl(1234.5)).toBe("R$ 1.234,50");
    expect(brl(-30)).toBe("− R$ 30,00");
    expect(margem(500, 1000)).toBe(50);
    expect(margem(10, 0)).toBeNull();
    expect(pct(52.08)).toBe("52,1%");
    expect(pct(null)).toBe("—");
  });

  it("limite do MEI avisa a partir de 80%", () => {
    expect(situacaoMei(64000, 81000).alerta).toBe(false);
    expect(situacaoMei(64800, 81000)).toEqual({ pct: 80, alerta: true, passou: false });
    expect(situacaoMei(90000, 81000).passou).toBe(true);
  });
});
