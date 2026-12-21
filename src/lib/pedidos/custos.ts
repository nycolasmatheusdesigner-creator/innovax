import "server-only";
// Custo de cada item na hora da venda (aprovação) e na troca de fornecedor.
// Os preços e as medidas vendidos nunca mudam: entram "travados"; só o custo é calculado.
import { type Contexto, type ItemCalculado, type ItemEntrada, calcularItem } from "@/lib/orcamento/calculo";
import { intParaDecimal } from "@/lib/orcamento/numeros";
import { textoMedidas } from "@/lib/orcamento/textos";

export type ItemVendido = {
  produto_id: string;
  unidade: string;
  largura_m: number | null;
  altura_m: number | null;
  quantidade: number;
  preco_unitario: number;
  com_aplicacao: boolean;
  adicionais: { produto_id: string; unidade: string; base: number; preco_unitario: number; incluso: boolean }[];
};

export type Escolhas = Partial<Pick<ItemEntrada, "so_area_peca" | "custo_id" | "aplicacao_custo_id" | "forma_laser" | "minutos_corte">>;

const decimalTexto = (v: number | null) => (v === null || v === undefined ? "" : Number(v).toFixed(4));

function quantidadeAdicional(a: ItemVendido["adicionais"][number]): string {
  if (a.unidade === "m2") return "";
  if (a.unidade === "milheiro") return String(Math.round(Number(a.base) * 1000));
  if (a.unidade === "unidade") return String(Math.round(Number(a.base)));
  return Number(a.base).toFixed(4);
}

export function entradaVendida(i: ItemVendido, escolhas: Escolhas): ItemEntrada {
  const comuns = i.adicionais.filter((a) => !a.incluso);
  return {
    produto_id: i.produto_id,
    largura: decimalTexto(i.largura_m),
    altura: decimalTexto(i.altura_m),
    quantidade: i.quantidade,
    adicionais: comuns.map((a) => ({ produto_id: a.produto_id, quantidade: quantidadeAdicional(a) })),
    com_aplicacao: i.com_aplicacao,
    so_area_peca: Boolean(escolhas.so_area_peca),
    custo_id: escolhas.custo_id ?? null,
    aplicacao_custo_id: escolhas.aplicacao_custo_id ?? null,
    forma_laser: escolhas.forma_laser ?? null,
    minutos_corte: escolhas.minutos_corte ?? "",
    travado: {
      preco_unitario: Number(i.preco_unitario).toFixed(2),
      adicionais: Object.fromEntries(comuns.map((a) => [a.produto_id, Number(a.preco_unitario).toFixed(2)])),
    },
  };
}

const dec = (v: bigint | null, casas: number) => (v === null ? null : intParaDecimal(v, casas));

export type CustoPedido = {
  fornecedor_id: string | null;
  fornecedor_nome: string | null;
  custo: Record<string, unknown>;
};

/** Custo do item para o pedido, com as linhas que viram pedidos ao fornecedor. Sem cálculo possível → custo desconhecido. */
export function custoPedido(ctx: Contexto, entrada: ItemEntrada): CustoPedido {
  const r = calcularItem(ctx, entrada);
  if (!r.ok || !r.custo) {
    return { fornecedor_id: null, fornecedor_nome: null, custo: { custo_total: null, escolhas: semTravado(entrada), linhas: [] } };
  }
  return { fornecedor_id: r.custo.fornecedor_id, fornecedor_nome: r.custo.fornecedor_id ? r.custo.fornecedor_nome : null, custo: payloadCusto(r) };
}

function semTravado(e: ItemEntrada) {
  return { so_area_peca: e.so_area_peca, custo_id: e.custo_id, aplicacao_custo_id: e.aplicacao_custo_id, forma_laser: e.forma_laser, minutos_corte: e.minutos_corte };
}

function payloadCusto(r: ItemCalculado) {
  const c = r.custo!;
  const linhas = [
    {
      tipo: "produto",
      produto_id: r.produto_id,
      descricao: r.descricao,
      fornecedor_id: c.fornecedor_id,
      fornecedor_nome: c.fornecedor_nome,
      base: intParaDecimal(c.base_custo, 8),
      unidade: r.unidade,
      custo: dec(c.fornecedor_id ? c.custo_fornecedor : c.custo_produto, 2),
    },
    ...r.adicionais.map((a) => ({
      tipo: a.incluso ? "aplicacao" : "adicional",
      produto_id: a.produto_id,
      descricao: a.descricao,
      fornecedor_id: a.fornecedor_id,
      fornecedor_nome: a.fornecedor_nome,
      base: intParaDecimal(a.base, 8),
      unidade: a.unidade,
      custo: dec(a.custo, 2),
    })),
  ];
  return {
    produto_custo_id: c.produto_custo_id,
    fornecedor_nome: c.fornecedor_nome,
    custo_unitario: dec(c.custo_unitario4, 4),
    base_custo: intParaDecimal(c.base_custo, 8),
    custo_produto: dec(c.custo_produto, 2),
    custo_adicionais: dec(c.custo_adicionais, 2),
    custo_total: dec(c.custo_total, 2),
    forma_laser: c.forma_laser,
    escolhas: c.escolhas,
    linhas,
    detalhe: JSON.parse(JSON.stringify({ laser: c.laser }, (_, x) => (typeof x === "bigint" ? x.toString() : x))),
  };
}

/** "2,40 × 0,80 m · 1 peça" para a produção e o fornecedor. */
export function medidasTexto(i: Pick<ItemVendido, "unidade" | "largura_m" | "altura_m" | "quantidade">): string {
  const medidas = textoMedidas(i.unidade, i.largura_m === null ? null : Number(i.largura_m), i.altura_m === null ? null : Number(i.altura_m), 1);
  return [medidas, `${i.quantidade} ${i.quantidade > 1 ? "peças" : "peça"}`].filter(Boolean).join(" · ");
}
