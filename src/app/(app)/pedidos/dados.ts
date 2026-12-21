import "server-only";
import type { Usuario } from "@/lib/auth";
import { carregarCatalogo } from "@/lib/orcamento/carregar";
import { hojeBahia } from "@/lib/orcamento/textos";
import type { EtapaPedido, FormaPagamentoPedido, MeioRecebimento, StatusCompra, TipoMensagem } from "@/lib/pedidos/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export type LinhaPedido = {
  id: string;
  numero: string;
  orcamento_numero: string;
  cliente_nome: string;
  etapa: EtapaPedido;
  data_prevista: string | null;
  total: number;
  pago: number;
  entrada_paga: boolean;
  criado_em: string;
  tem_instalacao: boolean;
};

type Parcela = { ordem: number; valor: number };
type Receb = { valor: number; cancelado_em: string | null };

function resumoPagamento(total: number, parcelas: Parcela[], recebimentos: Receb[]) {
  const pago = recebimentos.filter((r) => !r.cancelado_em).reduce((s, r) => s + Number(r.valor), 0);
  const entrada = [...parcelas].sort((a, b) => a.ordem - b.ordem)[0]?.valor ?? 0;
  return { pago: Math.round(pago * 100) / 100, entrada_paga: Math.round(pago * 100) >= Math.round(Number(entrada) * 100), total };
}

export async function listarPedidos(): Promise<LinhaPedido[]> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("pedidos")
    .select(
      "id, numero, orcamento_numero, cliente_nome, etapa, data_prevista, total, criado_em, tem_instalacao, " +
        "parcelas:pedido_parcelas(ordem, valor), recebimentos:pedido_recebimentos(valor, cancelado_em)",
    )
    .order("criado_em", { ascending: false })
    .limit(500)
    .returns<(Omit<LinhaPedido, "pago" | "entrada_paga"> & { parcelas: Parcela[]; recebimentos: Receb[] })[]>();
  return (data ?? []).map(({ parcelas, recebimentos, ...p }) => ({ ...p, ...resumoPagamento(Number(p.total), parcelas, recebimentos) }));
}

export type ItemPedido = {
  id: string;
  ordem: number;
  produto_id: string;
  descricao: string;
  unidade: string;
  medidas_texto: string;
  quantidade: number;
  base: number;
  preco_unitario: number;
  total: number;
  com_aplicacao: boolean;
  fornecedor_nome: string | null;
  adicionais: { descricao: string; total: number; incluso: boolean }[];
};

export type CompraResumo = {
  id: string;
  fornecedor_nome: string;
  status: StatusCompra;
  enviado_em: string | null;
  prometido_para: string | null;
  chegou_em: string | null;
  problema: string | null;
  itens: { pedido_item_id: string; descricao: string; tipo: string }[];
};

export type Arquivo = {
  id: string;
  tipo: "arte" | "nota";
  nome: string;
  tamanho: number;
  prova_aprovada: boolean;
  aprovada_em: string | null;
  criado_em: string;
  enviado_por_nome: string | null;
};

export type PedidoDetalhe = {
  id: string;
  numero: string;
  orcamento_id: string;
  orcamento_numero: string;
  cliente_nome: string;
  cliente_whatsapp: string | null;
  cliente_endereco: string | null;
  tabela_nome: string;
  etapa: EtapaPedido;
  forma_pagamento: FormaPagamentoPedido;
  subtotal: number;
  desconto: number;
  total: number;
  prazo_dias: number | null;
  prazo_texto: string;
  data_prevista: string | null;
  data_prevista_manual: boolean;
  tem_instalacao: boolean;
  instalacao_em: string | null;
  observacoes: string | null;
  arte_aprovada_em: string | null;
  nota_numero: string | null;
  entregue_em: string | null;
  cancelado_em: string | null;
  cancelado_motivo: string | null;
  criado_em: string;
  criado_por_nome: string | null;
  itens: ItemPedido[];
  parcelas: { id: string; ordem: number; descricao: string; valor: number; quando: string; vence_em_manual: string | null; vence_em: string | null }[];
  recebimentos: {
    id: string;
    valor: number;
    meio: MeioRecebimento;
    parcelas: number;
    recebido_em: string;
    observacao: string | null;
    registrado_por_nome: string | null;
    cancelado_em: string | null;
    cancelado_motivo: string | null;
  }[];
  arquivos: Arquivo[];
  historico: { id: number; descricao: string; criado_em: string; ator_nome: string | null }[];
  compras: CompraResumo[];
  pago: number;
  entrada_paga: boolean;
  // Só para o dono:
  custos?: Record<string, { custo_total: number | null; custo_total_original: number | null; fornecedor_nome: string | null; produto_custo_id: string | null }>;
  contas?: { compra_id: string; valor: number | null; situacao: string }[];
  opcoesFornecedor?: Record<string, { id: string; rotulo: string }[]>;
  margem_minima_pct?: number;
  lucro?: LucroPedido | null;
};

export type LucroPedido = {
  total: number;
  custo_itens: number;
  custo_incompleto: boolean;
  frete: number;
  ajuste: number;
  taxas: number;
  taxa_pendente: boolean;
  despesas: number;
  lucro: number;
};

type Bruto = Omit<PedidoDetalhe, "criado_por_nome" | "pago" | "entrada_paga" | "custos" | "contas" | "opcoesFornecedor" | "arquivos" | "recebimentos" | "historico"> & {
  autor: { nome: string } | null;
  arquivos: (Omit<Arquivo, "enviado_por_nome"> & { autor: { nome: string } | null })[];
  recebimentos: (Omit<PedidoDetalhe["recebimentos"][number], "registrado_por_nome"> & { autor: { nome: string } | null })[];
  historico: { id: number; descricao: string; criado_em: string; ator: { nome: string } | null }[];
};

/** Pedido lido com a sessão do usuário (RLS). Custos, contas e troca de fornecedor só para o dono. */
export async function carregarPedido(id: string, usuario: Usuario): Promise<PedidoDetalhe | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("pedidos")
    .select(
      "id, numero, orcamento_id, orcamento_numero, cliente_nome, cliente_whatsapp, cliente_endereco, tabela_nome, etapa, forma_pagamento, " +
        "subtotal, desconto, total, prazo_dias, prazo_texto, data_prevista, data_prevista_manual, tem_instalacao, instalacao_em, observacoes, " +
        "arte_aprovada_em, nota_numero, entregue_em, cancelado_em, cancelado_motivo, criado_em, " +
        "autor:usuarios!pedidos_criado_por_fkey(nome), " +
        "itens:pedido_itens(id, ordem, produto_id, descricao, unidade, medidas_texto, quantidade, base, preco_unitario, total, com_aplicacao, fornecedor_nome, " +
        "adicionais:pedido_item_adicionais(descricao, total, incluso)), " +
        "parcelas:pedido_parcelas(id, ordem, descricao, valor, quando, vence_em_manual), " +
        "recebimentos:pedido_recebimentos(id, valor, meio, parcelas, recebido_em, observacao, cancelado_em, cancelado_motivo, autor:usuarios!pedido_recebimentos_registrado_por_fkey(nome)), " +
        "arquivos:pedido_arquivos(id, tipo, nome, tamanho, prova_aprovada, aprovada_em, criado_em, autor:usuarios!pedido_arquivos_enviado_por_fkey(nome)), " +
        "historico:pedido_historico(id, descricao, criado_em, ator:usuarios(nome)), " +
        "compras(id, fornecedor_nome, status, enviado_em, prometido_para, chegou_em, problema, itens:compra_itens(pedido_item_id, descricao, tipo))",
    )
    .eq("id", id)
    .maybeSingle<Bruto>();
  if (!data) return null;

  const { autor, arquivos, recebimentos, historico, ...p } = data;
  const resumo = resumoPagamento(Number(p.total), p.parcelas, recebimentos);
  const pedido: PedidoDetalhe = {
    ...p,
    criado_por_nome: autor?.nome ?? null,
    itens: [...p.itens].sort((a, b) => a.ordem - b.ordem),
    // Vencimento: entrada no dia da aprovação; restante na entrega (ou na data prevista); o dono pode combinar outro.
    parcelas: [...p.parcelas]
      .sort((a, b) => a.ordem - b.ordem)
      .map((x) => ({
        ...x,
        vence_em:
          x.vence_em_manual ??
          (x.quando === "aprovacao" ? hojeBahia(new Date(p.criado_em)) : p.entregue_em ? hojeBahia(new Date(p.entregue_em)) : p.data_prevista),
      })),
    recebimentos: recebimentos
      .map(({ autor: a, ...r }) => ({ ...r, registrado_por_nome: a?.nome ?? null }))
      .sort((a, b) => a.recebido_em.localeCompare(b.recebido_em)),
    arquivos: arquivos.map(({ autor: a, ...r }) => ({ ...r, enviado_por_nome: a?.nome ?? null })).sort((a, b) => b.criado_em.localeCompare(a.criado_em)),
    historico: historico.map(({ ator, ...h }) => ({ ...h, ator_nome: ator?.nome ?? null })).sort((a, b) => b.id - a.id),
    compras: [...p.compras].sort((a, b) => (a.status === "cancelado" ? 1 : 0) - (b.status === "cancelado" ? 1 : 0)),
    pago: resumo.pago,
    entrada_paga: resumo.entrada_paga,
  };
  if (usuario.perfil !== "dono") return pedido;

  const [{ data: custos }, { data: contas }, cat, { data: lucro }] = await Promise.all([
    supabase.from("pedido_item_custos").select("item_id, custo_total, custo_total_original, fornecedor_nome, produto_custo_id").eq("pedido_id", id),
    supabase.from("contas_pagar").select("compra_id, valor, situacao").in("compra_id", pedido.compras.map((c) => c.id)),
    carregarCatalogo(),
    criarClienteAdmin().rpc("lucro_pedido", { p_pedido: id }),
  ]);
  const opcoes: Record<string, { id: string; rotulo: string }[]> = {};
  for (const i of pedido.itens) {
    opcoes[i.id] = (cat.custo.custos[i.produto_id] ?? []).map((c) => ({
      id: c.id,
      rotulo: `${c.fornecedor_id ? (cat.custo.fornecedores[c.fornecedor_id]?.nome ?? "Fornecedor") : "Produção interna"} · ${c.custo === null ? "sem custo" : `R$ ${Number(c.custo).toFixed(2).replace(".", ",")}`}`,
    }));
  }
  return {
    ...pedido,
    custos: Object.fromEntries((custos ?? []).map((c) => [c.item_id, c])),
    contas: contas ?? [],
    opcoesFornecedor: opcoes,
    margem_minima_pct: Number(cat.config.margem_minima_pct),
    lucro: (lucro as LucroPedido | null) ?? null,
  };
}

export type ModelosMensagem = Record<TipoMensagem, string>;
