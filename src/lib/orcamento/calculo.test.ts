import { describe, expect, it } from "vitest";
import { type Contexto, type ItemEntrada, type ProdutoOrc, calcularItem, descontoPrecisaLiberacao, totalizar } from "./calculo";
import { numeroBase, reais } from "./numeros";

const T_SEM = "t-sem";
const T_COM = "t-com";
const T_REV = "t-rev";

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

const produtos: Record<string, ProdutoOrc> = {
  adesivo: produto({
    id: "adesivo",
    nome: "Adesivo vinil impresso",
    precos: { [T_SEM]: "80.00", [T_COM]: "100.00", [T_REV]: "55.00" },
    larguras_padrao: ["1.000", "1.200", "1.500"],
  }),
  brilho: produto({ id: "brilho", nome: "Adesivo brilho", precos: { [T_SEM]: "45.00" } }),
  laminacao: produto({ id: "laminacao", nome: "Laminação", papel: "adicional", precos: { [T_SEM]: "18.00" } }),
  refile: produto({ id: "refile", nome: "Refile", papel: "adicional", precos: { [T_SEM]: "5.00" } }),
  instalacao: produto({ id: "instalacao", nome: "Instalação", papel: "adicional", precos: { [T_SEM]: "32.00" } }),
  ilhos: produto({ id: "ilhos", nome: "Ilhós", papel: "adicional", unidade: "unidade", precos: { [T_SEM]: "1.50" } }),
  aplicacao: produto({ id: "aplicacao", nome: "Aplicação", papel: "aplicacao", precos: {} }),
  cartao: produto({ id: "cartao", nome: "Cartão de visita", unidade: "milheiro", precos: { [T_SEM]: "120.00" } }),
  faixa: produto({ id: "faixa", nome: "Faixa", unidade: "metro_linear", precos: { [T_SEM]: "20.00" } }),
  acrilico: produto({
    id: "acrilico",
    nome: "Peça em acrílico",
    unidade: "unidade",
    usa_laser: true,
    tempo_corte_min: "4.5",
    forma_laser_padrao: "material_minutos",
    precos: { [T_SEM]: "90.00" },
  }),
};

const custo = {
  custos: {
    adesivo: [
      { id: "c-inovar", fornecedor_id: "inovar", custo: "30.0000", padrao: true },
      { id: "c-expresso", fornecedor_id: "expresso", custo: "55.0000", padrao: false },
    ],
    laminacao: [{ id: "c-lam", fornecedor_id: null, custo: "7.0000", padrao: true }],
    aplicacao: [
      { id: "c-instalador", fornecedor_id: "instalador", custo: "18.0000", padrao: true },
      { id: "c-equipe", fornecedor_id: null, custo: "10.0000", padrao: false },
    ],
    acrilico: [
      { id: "c-material", fornecedor_id: null, custo: "10.0000", padrao: true },
      { id: "c-laser", fornecedor_id: "laser", custo: "50.0000", padrao: false },
    ],
  },
  larguras: {
    adesivo: [
      { fornecedor_id: null, largura_m: "1.000" },
      { fornecedor_id: null, largura_m: "1.200" },
      { fornecedor_id: null, largura_m: "1.500" },
    ],
  },
  fornecedores: {
    inovar: { nome: "Gráfica Inovar", categoria: "Impressão terceirizada", preco_minuto_corte: null, frete_padrao: null },
    expresso: { nome: "Expresso", categoria: "Impressão terceirizada", preco_minuto_corte: null, frete_padrao: null },
    instalador: { nome: "Instalador", categoria: "Acabamento e instalação", preco_minuto_corte: null, frete_padrao: null },
    laser: { nome: "Laser Parceira", categoria: "Corte a laser", preco_minuto_corte: "3.0000", frete_padrao: "15.00" },
  },
};

const tabela = (id: string) => ({ id, nome: id, inclui_aplicacao: id === T_COM });
const ctxDono = (t = T_SEM): Contexto => ({ produtos, tabela: tabela(t), laser: { largura_cm: "60", altura_cm: "40" }, custo });
const ctxAtendente = (t = T_SEM): Contexto => ({ produtos, tabela: tabela(t), laser: { largura_cm: "60", altura_cm: "40" } });

const item = (i: Partial<ItemEntrada> & Pick<ItemEntrada, "produto_id">): ItemEntrada => ({
  largura: "",
  altura: "",
  quantidade: 1,
  adicionais: [],
  com_aplicacao: false,
  so_area_peca: false,
  custo_id: null,
  aplicacao_custo_id: null,
  forma_laser: null,
  minutos_corte: "",
  ...i,
});

function ok(ctx: Contexto, e: ItemEntrada) {
  const r = calcularItem(ctx, e);
  if (!r.ok) throw new Error(r.erro);
  return r;
}

describe("orçamento — exemplos do documento", () => {
  it("adesivo 2,40 × 0,80 m, cliente final R$ 80/m²: bobina 1,00 m, 2,40 m², R$ 192,00, custo Inovar R$ 72,00", () => {
    const r = ok(ctxDono(), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80" }));
    expect(numeroBase(r.area_pecas!)).toBe("1,92");
    expect(numeroBase(r.area_consumida!)).toBe("2,40");
    expect(numeroBase(r.base)).toBe("2,40");
    expect(r.bobina).toBe(10000);
    expect(reais(r.total)).toBe("R$ 192,00");
    expect(r.custo?.custo_total).toBe(7200n);
    expect(r.custo?.fornecedor_nome).toBe("Gráfica Inovar");
  });

  it("atendente calcula o mesmo preço sem receber nenhum custo", () => {
    const r = ok(ctxAtendente(), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80" }));
    expect(r.total).toBe(19200n);
    expect(r.custo).toBeNull();
  });

  it("dono libera cobrar só a área do adesivo: 1,92 m² → R$ 153,60 (custo continua 2,40 m²)", () => {
    const r = ok(ctxDono(), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80", so_area_peca: true }));
    expect(r.total).toBe(15360n);
    expect(r.custo?.custo_total).toBe(7200n);
  });

  it("calculadora com adicionais (teste do documento): 3,20 × 1,50 m = 4,80 m² × R$ 100 = R$ 480,00", () => {
    const r = ok(
      ctxAtendente(),
      item({
        produto_id: "brilho",
        largura: "3.20",
        altura: "1.50",
        adicionais: ["laminacao", "refile", "instalacao"].map((produto_id) => ({ produto_id, quantidade: "" })),
      }),
    );
    expect(numeroBase(r.base)).toBe("4,80");
    expect(r.total_produto).toBe(21600n);
    expect(r.total_adicionais).toBe(26400n);
    expect(reais(r.total)).toBe("R$ 480,00");
  });

  it("Expresso na Revenda: R$ 55 de custo e de venda → lucro zero, aviso de margem baixa", () => {
    const r = ok(ctxDono(T_REV), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80", custo_id: "c-expresso" }));
    expect(r.custo?.custo_total).toBe(13200n);
    const t = totalizar([r], 0n, "30");
    expect(t.lucro).toBe(0n);
    expect(t.abaixoDoMinimo).toBe(true);
  });
});

describe("aplicação", () => {
  it("tabela com aplicação: aplicação sai a R$ 0 para o cliente e o custo do instalador entra no lucro", () => {
    const r = ok(ctxDono(T_COM), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80", com_aplicacao: true }));
    expect(r.total).toBe(24000n); // 2,40 m² × R$ 100
    const ap = r.adicionais.find((a) => a.incluso)!;
    expect(ap.total).toBe(0n);
    expect(ap.custo).toBe(3456n); // 1,92 m² aplicados × R$ 18
    expect(r.custo?.custo_total).toBe(7200n + 3456n);
  });

  it("dono escolhe a equipe para aplicar: custo R$ 10/m²", () => {
    const r = ok(
      ctxDono(T_COM),
      item({ produto_id: "adesivo", largura: "2.40", altura: "0.80", com_aplicacao: true, aplicacao_custo_id: "c-equipe" }),
    );
    expect(r.adicionais[0].custo).toBe(1920n);
  });

  it("nas outras tabelas a aplicação não entra", () => {
    const r = ok(ctxDono(T_SEM), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80", com_aplicacao: true }));
    expect(r.com_aplicacao).toBe(false);
    expect(r.adicionais).toHaveLength(0);
  });
});

describe("unidades de venda", () => {
  it("milheiro: 500 cartões × R$ 120 o milheiro = R$ 60,00", () => {
    expect(ok(ctxAtendente(), item({ produto_id: "cartao", quantidade: 500 })).total).toBe(6000n);
  });
  it("metro linear: 3,50 m × 2 × R$ 20 = R$ 140,00", () => {
    expect(ok(ctxAtendente(), item({ produto_id: "faixa", largura: "3.5", quantidade: 2 })).total).toBe(14000n);
  });
  it("adicional por unidade pede quantidade: 8 ilhoses × R$ 1,50", () => {
    const r = ok(ctxAtendente(), item({ produto_id: "brilho", largura: "1", altura: "1", adicionais: [{ produto_id: "ilhos", quantidade: "8" }] }));
    expect(r.total_adicionais).toBe(1200n);
    const sem = calcularItem(ctxAtendente(), item({ produto_id: "brilho", largura: "1", altura: "1", adicionais: [{ produto_id: "ilhos", quantidade: "" }] }));
    expect(sem.ok).toBe(false);
  });
  it("produto sem preço na tabela não entra (sem valor inventado)", () => {
    const r = calcularItem(ctxAtendente(T_REV), item({ produto_id: "brilho", largura: "1", altura: "1" }));
    expect(r.ok).toBe(false);
  });
  it("adicional sem preço na tabela não entra", () => {
    const r = calcularItem(ctxAtendente(T_REV), item({ produto_id: "adesivo", largura: "1", altura: "1", adicionais: [{ produto_id: "laminacao", quantidade: "" }] }));
    expect(r.ok).toBe(false);
  });
  it("quantidade precisa ser inteira e positiva; m² precisa das duas medidas", () => {
    expect(calcularItem(ctxAtendente(), item({ produto_id: "adesivo", largura: "1", altura: "1", quantidade: 0 })).ok).toBe(false);
    expect(calcularItem(ctxAtendente(), item({ produto_id: "adesivo", largura: "1", altura: "" })).ok).toBe(false);
  });
  it("preço travado de orçamento salvo é mantido até atualizar", () => {
    const r = ok(ctxAtendente(), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80", travado: { preco_unitario: "70.00", adicionais: {} } }));
    expect(r.total).toBe(16800n);
  });
});

describe("laser no orçamento (só o dono vê a comparação)", () => {
  it("70 × 40 cm não cabe: material + minutos (R$ 62) sai mais barato que pronto (R$ 100)", () => {
    const r = ok(ctxDono(), item({ produto_id: "acrilico", largura: "0.70", altura: "0.40", quantidade: 2 }));
    expect(r.custo?.laser?.cabe).toBe(false);
    expect(r.custo?.forma_laser).toBe("material_minutos");
    expect(r.custo?.custo_total).toBe(6200n); // 2 × R$ 10 + 9 min × R$ 3 + R$ 15
    expect(r.total).toBe(18000n); // preço de venda não muda com a forma
  });
  it("dono escolhe a outra forma: produto pronto", () => {
    const r = ok(ctxDono(), item({ produto_id: "acrilico", largura: "0.70", altura: "0.40", quantidade: 2, forma_laser: "pronto" }));
    expect(r.custo?.custo_total).toBe(10000n);
    expect(r.custo?.fornecedor_nome).toBe("Laser Parceira");
  });
  it("50 × 30 cm cabe na nossa laser: na casa, só o material", () => {
    const r = ok(ctxDono(), item({ produto_id: "acrilico", largura: "0.50", altura: "0.30", quantidade: 2 }));
    expect(r.custo?.forma_laser).toBe("na_casa");
    expect(r.custo?.custo_total).toBe(2000n);
  });
});

describe("totais e desconto", () => {
  const a = ok(ctxDono(), item({ produto_id: "adesivo", largura: "2.40", altura: "0.80" })); // 192,00 / custo 72
  const b = ok(ctxDono(), item({ produto_id: "adesivo", largura: "1", altura: "1" })); // 1,00 m² → 80,00 / custo 30

  it("rateio do desconto fecha no centavo", () => {
    const t = totalizar([a, b], 1000n, "30");
    expect(t.subtotal).toBe(27200n);
    expect(t.total).toBe(26200n);
    expect(t.rateio.reduce((s, v) => s + v, 0n)).toBe(1000n);
    expect(t.rateio).toEqual([706n, 294n]);
  });
  it("desconto pequeno não precisa de liberação; desconto que derruba a margem precisa", () => {
    expect(descontoPrecisaLiberacao(totalizar([a, b], 1000n, "30"))).toBe(false);
    // custo R$ 102: total R$ 145,72 deixa 30,002% (passa); R$ 145,71 deixa 29,998% (precisa liberar)
    expect(descontoPrecisaLiberacao(totalizar([a, b], 27200n - 14572n, "30"))).toBe(false);
    expect(descontoPrecisaLiberacao(totalizar([a, b], 27200n - 14571n, "30"))).toBe(true);
    // 30% exatos não é alerta: custo 70 e total 100
    const c = { ...b, total: 10000n, custo: { ...b.custo!, custo_total: 7000n } };
    expect(totalizar([c], 0n, "30").abaixoDoMinimo).toBe(false);
  });
  it("desconto com custo desconhecido precisa de liberação", () => {
    const semCusto = ok(ctxDono(), item({ produto_id: "brilho", largura: "1", altura: "1" }));
    expect(descontoPrecisaLiberacao(totalizar([semCusto], 100n, "30"))).toBe(true);
  });
  it("desconto acima do subtotal é limitado ao subtotal e total zero precisa de liberação", () => {
    const t = totalizar([b], 999999n, "30");
    expect(t.desconto).toBe(8000n);
    expect(descontoPrecisaLiberacao(t)).toBe(true);
  });
});
