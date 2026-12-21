import { describe, expect, it } from "vitest";
import { calcularLinhas, centavosDigitados, conferir, precoDoServico, precoUnitario, proximaFaixa, quantidadeDigitada, type Servico } from "./carrinho";

const xerox: Servico = {
  id: "x",
  nome: "Xerox P&B",
  categoria: "Impressos",
  precos: {
    balcao: { base: 0.5, faixas: [{ a_partir_de: 100, preco: 0.35 }, { a_partir_de: 500, preco: 0.3 }] },
    revenda: { base: 0.3, faixas: [] },
  },
};
const plast: Servico = { id: "p", nome: "Plastificação A4", categoria: "Serviços", precos: { balcao: { base: 5, faixas: [] } } };

describe("preço por faixa de quantidade", () => {
  it("usa o preço da tabela até a primeira faixa e a faixa mais alta alcançada depois", () => {
    expect(precoUnitario(xerox.precos.balcao, 1)).toBe(50);
    expect(precoUnitario(xerox.precos.balcao, 99)).toBe(50);
    expect(precoUnitario(xerox.precos.balcao, 100)).toBe(35);
    expect(precoUnitario(xerox.precos.balcao, 499)).toBe(35);
    expect(precoUnitario(xerox.precos.balcao, 500)).toBe(30);
  });
  it("avisa a próxima faixa", () => {
    expect(proximaFaixa(xerox.precos.balcao, 80)).toEqual({ a_partir_de: 100, preco: 0.35 });
    expect(proximaFaixa(xerox.precos.balcao, 600)).toBeNull();
  });
  it("sem preço na tabela → null", () => {
    expect(precoUnitario(undefined, 1)).toBeNull();
    expect(precoUnitario({ base: null, faixas: [{ a_partir_de: 10, preco: 1 }] }, 5)).toBeNull();
  });
  it("cliente cadastrado usa a tabela dele quando há preço; senão a do balcão", () => {
    expect(precoDoServico(xerox, "revenda", "balcao", 10)).toEqual({ preco: 30, tabela: "revenda" });
    expect(precoDoServico(plast, "revenda", "balcao", 1)).toEqual({ preco: 500, tabela: "balcao" });
  });
});

describe("conferência do carrinho", () => {
  it("80 cópias × R$ 0,50 = R$ 40,00; dinheiro R$ 50 → troco R$ 10", () => {
    const linhas = calcularLinhas([{ servico: xerox, quantidade: 80 }], null, "balcao");
    const c = conferir(linhas, 0, [{ meio: "dinheiro", valor: 4000, parcelas: 1 }], 5000);
    expect(c).toMatchObject({ subtotal: 4000, total: 4000, troco: 1000, erro: null });
  });
  it("pagamento dividido: troco só sobre a parte em dinheiro", () => {
    const linhas = calcularLinhas([{ servico: plast, quantidade: 3 }], null, "balcao");
    const c = conferir(linhas, 0, [{ meio: "pix", valor: 1000, parcelas: 1 }, { meio: "dinheiro", valor: 500, parcelas: 1 }], 2000);
    expect(c).toMatchObject({ total: 1500, troco: 1500, erro: null });
  });
  it("recusa desconto igual ao subtotal, falta de pagamento e dinheiro a menos", () => {
    const linhas = calcularLinhas([{ servico: plast, quantidade: 1 }], null, "balcao");
    expect(conferir(linhas, 500, [], null).erro).toMatch(/desconto/);
    expect(conferir(linhas, 0, [{ meio: "pix", valor: 400, parcelas: 1 }], null).erro).toMatch(/Falta/);
    expect(conferir(linhas, 0, [{ meio: "dinheiro", valor: 500, parcelas: 1 }], 200).erro).toMatch(/dinheiro recebido/);
  });
  it("lê valores e quantidades digitados", () => {
    expect(centavosDigitados("12,50")).toBe(1250);
    expect(centavosDigitados("")).toBe(0);
    expect(centavosDigitados("abc")).toBeNull();
    expect(quantidadeDigitada("80")).toBe(80);
    expect(quantidadeDigitada("0")).toBeNull();
    expect(quantidadeDigitada("1,5")).toBeNull();
  });
});
