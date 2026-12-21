import { describe, expect, it } from "vitest";
import type { Contexto, ProdutoOrc } from "@/lib/orcamento/calculo";
import { custoPedido, entradaVendida, medidasTexto, type ItemVendido } from "./custos";

const produto = (p: Partial<ProdutoOrc> & Pick<ProdutoOrc, "id" | "nome">): ProdutoOrc => ({
  unidade: "m2",
  papel: "principal",
  cobrar_area_consumida: true,
  margem_corte_cm: "0",
  sobreposicao_emenda_cm: "0",
  usa_laser: false,
  tempo_corte_min: null,
  forma_laser_padrao: null,
  precos: {},
  larguras_padrao: [],
  ...p,
});

const ctx: Contexto = {
  produtos: {
    adesivo: produto({ id: "adesivo", nome: "Adesivo vinil impresso", precos: { t: "80.00", tc: "100.00" } }),
    laminacao: produto({ id: "laminacao", nome: "Laminação", papel: "adicional", precos: { t: "18.00" } }),
    aplicacao: produto({ id: "aplicacao", nome: "Aplicação", papel: "aplicacao" }),
    acrilico: produto({ id: "acrilico", nome: "Peça em acrílico", unidade: "unidade", usa_laser: true, tempo_corte_min: "4.5", precos: { t: "90.00" } }),
  },
  tabela: { id: "t", nome: "Cliente final", inclui_aplicacao: false },
  laser: { largura_cm: "60", altura_cm: "40" },
  custo: {
    custos: {
      adesivo: [
        { id: "c-inovar", fornecedor_id: "inovar", custo: "30.0000", padrao: true },
        { id: "c-expresso", fornecedor_id: "expresso", custo: "55.0000", padrao: false },
      ],
      laminacao: [{ id: "c-lam", fornecedor_id: "inovar", custo: "7.0000", padrao: true }],
      aplicacao: [{ id: "c-inst", fornecedor_id: "instalador", custo: "15.0000", padrao: true }],
      acrilico: [
        { id: "c-mat", fornecedor_id: null, custo: "10.0000", padrao: true },
        { id: "c-laser", fornecedor_id: "laser", custo: "50.0000", padrao: false },
      ],
    },
    larguras: { adesivo: [{ fornecedor_id: null, largura_m: "1.000" }] },
    fornecedores: {
      inovar: { nome: "Gráfica Inovar", categoria: "Impressão terceirizada", preco_minuto_corte: null, frete_padrao: null },
      expresso: { nome: "Expresso", categoria: "Impressão terceirizada", preco_minuto_corte: null, frete_padrao: null },
      instalador: { nome: "Instalador", categoria: "Acabamento e instalação", preco_minuto_corte: null, frete_padrao: null },
      laser: { nome: "Laser Parceira", categoria: "Corte a laser", preco_minuto_corte: "3.0000", frete_padrao: "15.00" },
    },
  },
};

const adesivo: ItemVendido = {
  produto_id: "adesivo",
  unidade: "m2",
  largura_m: 2.4,
  altura_m: 0.8,
  quantidade: 1,
  preco_unitario: 80,
  com_aplicacao: false,
  adicionais: [],
};

describe("custo no pedido", () => {
  it("adesivo 2,40 × 0,80 com a Inovar: R$ 72,00 e pedido ao fornecedor Inovar", () => {
    const r = custoPedido(ctx, entradaVendida(adesivo, {}));
    expect(r.fornecedor_id).toBe("inovar");
    expect(r.fornecedor_nome).toBe("Gráfica Inovar");
    expect(r.custo.custo_total).toBe("72.00");
    expect(r.custo.linhas).toEqual([expect.objectContaining({ tipo: "produto", fornecedor_id: "inovar", custo: "72.00", base: "2.40000000" })]);
  });

  it("trocar para a Expresso recalcula: R$ 132,00", () => {
    const r = custoPedido(ctx, entradaVendida(adesivo, { custo_id: "c-expresso" }));
    expect(r.fornecedor_nome).toBe("Expresso");
    expect(r.custo.custo_total).toBe("132.00");
  });

  it("preço vendido fica travado mesmo se o catálogo mudar", () => {
    const caro = { ...ctx, produtos: { ...ctx.produtos, adesivo: { ...ctx.produtos.adesivo, precos: { t: "999.00" } } } };
    const e = entradaVendida(adesivo, {});
    expect(e.travado?.preco_unitario).toBe("80.00");
    expect(custoPedido(caro, e).custo.custo_total).toBe("72.00");
  });

  it("adicional e aplicação viram linhas com o fornecedor de cada um", () => {
    const comTudo: ItemVendido = {
      ...adesivo,
      com_aplicacao: true,
      adicionais: [
        { produto_id: "laminacao", unidade: "m2", base: 2.4, preco_unitario: 18, incluso: false },
        { produto_id: "aplicacao", unidade: "m2", base: 1.92, preco_unitario: 0, incluso: true },
      ],
    };
    const ctxCom = { ...ctx, tabela: { id: "tc", nome: "Com aplicação", inclui_aplicacao: true }, produtos: { ...ctx.produtos, laminacao: { ...ctx.produtos.laminacao, precos: { tc: "18.00" } } } };
    const r = custoPedido(ctxCom, entradaVendida(comTudo, {}));
    const linhas = r.custo.linhas as { tipo: string; fornecedor_id: string | null; custo: string | null }[];
    expect(linhas.map((l) => [l.tipo, l.fornecedor_id, l.custo])).toEqual([
      ["produto", "inovar", "72.00"],
      ["adicional", "inovar", "16.80"],
      ["aplicacao", "instalador", "28.80"],
    ]);
    expect(r.custo.custo_total).toBe("117.60");
  });

  it("laser levando nosso material: o fornecedor recebe só o corte", () => {
    const peca: ItemVendido = { produto_id: "acrilico", unidade: "unidade", largura_m: 1, altura_m: 0.3, quantidade: 1, preco_unitario: 90, com_aplicacao: false, adicionais: [] };
    const r = custoPedido(ctx, entradaVendida(peca, { forma_laser: "material_minutos" }));
    const produtoLinha = (r.custo.linhas as { fornecedor_id: string | null; custo: string }[])[0];
    expect(r.fornecedor_id).toBe("laser");
    expect(Number(produtoLinha.custo)).toBeCloseTo(Number(r.custo.custo_produto) - 10, 2);
  });

  it("peça que cabe na nossa laser não gera pedido ao fornecedor", () => {
    const pequena: ItemVendido = { produto_id: "acrilico", unidade: "unidade", largura_m: 0.5, altura_m: 0.3, quantidade: 1, preco_unitario: 90, com_aplicacao: false, adicionais: [] };
    const r = custoPedido(ctx, entradaVendida(pequena, {}));
    expect(r.fornecedor_id).toBeNull();
    expect(r.fornecedor_nome).toBeNull();
  });

  it("produto sumido do catálogo: custo desconhecido, sem quebrar a aprovação", () => {
    const r = custoPedido(ctx, entradaVendida({ ...adesivo, produto_id: "apagado" }, {}));
    expect(r.custo.custo_total).toBeNull();
    expect(r.custo.linhas).toEqual([]);
  });

  it("medidas para produção e fornecedor", () => {
    expect(medidasTexto(adesivo)).toBe("2,40 × 0,80 m · 1 peça");
    expect(medidasTexto({ unidade: "unidade", largura_m: null, altura_m: null, quantidade: 500 })).toBe("500 peças");
  });
});
