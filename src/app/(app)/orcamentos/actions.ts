"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { normalizarDecimal } from "@/lib/dinheiro";
import {
  type ItemCalculado,
  type ItemEntrada,
  calcularItem,
  descontoPrecisaLiberacao,
  totalizar,
} from "@/lib/orcamento/calculo";
import { carregarCatalogo, montarContexto } from "@/lib/orcamento/carregar";
import { decimalParaInt, intParaDecimal } from "@/lib/orcamento/numeros";
import {
  type Condicao,
  type StatusOrcamento,
  hojeBahia,
  linhasPagamento,
  situacao,
  telefoneWhatsApp,
  textoMedidas,
  textoPrazo,
  textoWhatsApp,
  centavos,
} from "@/lib/orcamento/textos";
import { type ItemVendido, custoPedido, entradaVendida, medidasTexto } from "@/lib/pedidos/custos";
import type { FormaPagamentoPedido } from "@/lib/pedidos/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export type RespostaSalvar = { ok: true; id: string; numero: string; pendente: boolean } | { ok: false; erro: string };
export type RespostaAcao = { ok: true } | { ok: false; erro: string };

const medida = z.string().trim().max(20);
const FORMAS = ["na_casa", "material_minutos", "pronto"] as const;

const esquemaItem = z.object({
  id: z.uuid().nullable(),
  produto_id: z.uuid(),
  largura: medida,
  altura: medida,
  quantidade: z.number().int("Quantidade deve ser inteira.").min(1).max(100000),
  adicionais: z.array(z.object({ produto_id: z.uuid(), quantidade: z.string().trim().max(20) })).max(20),
  com_aplicacao: z.boolean(),
  so_area_peca: z.boolean(),
  custo_id: z.uuid().nullable(),
  aplicacao_custo_id: z.uuid().nullable(),
  forma_laser: z.enum(FORMAS).nullable(),
  minutos_corte: z.string().trim().max(12),
});

const esquema = z.object({
  id: z.uuid().nullable(),
  versao: z.number().int().nullable(),
  cliente_id: z.uuid("Selecione o cliente."),
  tabela_id: z.uuid("Selecione a tabela de preço."),
  itens: z.array(esquemaItem).min(1, "Adicione ao menos um item.").max(100, "Use no máximo 100 itens."),
  validade_dias: z.number().int().min(1, "Validade mínima de 1 dia.").max(365, "Validade máxima de 365 dias."),
  prazo_dias: z.number().int().min(0).max(365).nullable(),
  condicao: z.enum(["padrao", "metade", "cartao", "outra"]),
  condicao_texto: z.string().trim().max(500),
  observacoes: z.string().trim().max(2000),
  desconto: z.string().trim().max(20),
  desconto_motivo: z.string().trim().max(300),
  atualizar_precos: z.boolean(),
});

const MENSAGENS_BANCO: Record<string, string> = {
  "40001": "Este orçamento foi alterado por outra pessoa. Recarregue a página.",
  "42501": "Seu perfil não tem permissão para essa ação.",
  P0002: "Orçamento não encontrado.",
};

function erroBanco(erro: { code?: string; message: string }): { ok: false; erro: string } {
  // 55000/23514 são mensagens escritas por nós nas funções do banco (sem dados internos).
  if (erro.code === "55000" || erro.code === "23514") return { ok: false, erro: erro.message };
  return { ok: false, erro: MENSAGENS_BANCO[erro.code ?? ""] ?? "Não foi possível concluir. Tente novamente." };
}

function decimal(v: string, casas: number): string | null {
  if (v === "") return "";
  return normalizarDecimal(v, casas);
}

type ItemSalvo = {
  id: string;
  produto_id: string;
  preco_unitario: number;
  adicionais: { produto_id: string; preco_unitario: number }[];
  custos: { escolhas: Partial<ItemEntrada> } | null;
};

type OrcamentoSalvo = { tabela_preco_id: string; cliente_id: string; desconto: number; total: number; desconto_liberado_por: string | null };

const json = (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)));

function linhaItem(i: ItemCalculado, rateio: bigint) {
  return {
    produto_id: i.produto_id,
    descricao: i.descricao,
    unidade: i.unidade,
    largura_m: i.largura ? intParaDecimal(BigInt(i.largura), 4) : null,
    altura_m: i.altura ? intParaDecimal(BigInt(i.altura), 4) : null,
    quantidade: i.quantidade,
    base: intParaDecimal(i.base, 8),
    area_pecas: i.area_pecas === null ? null : intParaDecimal(i.area_pecas, 8),
    area_consumida: i.area_consumida === null ? null : intParaDecimal(i.area_consumida, 8),
    bobina_m: i.bobina === null ? null : intParaDecimal(BigInt(i.bobina), 4),
    faixas: i.faixas,
    cobrou_area_consumida: i.cobrou_area_consumida,
    com_aplicacao: i.com_aplicacao,
    preco_unitario: intParaDecimal(i.preco_unitario, 2),
    total_produto: intParaDecimal(i.total_produto, 2),
    total_adicionais: intParaDecimal(i.total_adicionais, 2),
    desconto_rateado: intParaDecimal(rateio, 2),
    adicionais: i.adicionais.map((a) => ({
      produto_id: a.produto_id,
      descricao: a.descricao,
      unidade: a.unidade,
      base: intParaDecimal(a.base, 8),
      preco_unitario: intParaDecimal(a.preco_unitario, 2),
      total: intParaDecimal(a.total, 2),
      incluso: a.incluso,
    })),
    custo: i.custo && {
      produto_custo_id: i.custo.produto_custo_id,
      fornecedor_nome: i.custo.fornecedor_nome,
      custo_unitario: i.custo.custo_unitario4 === null ? null : intParaDecimal(i.custo.custo_unitario4, 4),
      base_custo: intParaDecimal(i.custo.base_custo, 8),
      custo_produto: i.custo.custo_produto === null ? null : intParaDecimal(i.custo.custo_produto, 2),
      custo_adicionais: i.custo.custo_adicionais === null ? null : intParaDecimal(i.custo.custo_adicionais, 2),
      custo_total: i.custo.custo_total === null ? null : intParaDecimal(i.custo.custo_total, 2),
      forma_laser: i.custo.forma_laser,
      escolhas: i.custo.escolhas,
      detalhe: json({
        laser: i.custo.laser,
        adicionais: i.adicionais.map((a) => ({ produto_id: a.produto_id, custo: a.custo, fornecedor_nome: a.fornecedor_nome })),
      }),
    },
  };
}

export async function salvarOrcamento(entrada: string): Promise<RespostaSalvar> {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return { ok: false, erro: "Seu perfil não tem permissão para orçamentos." };
  const dono = usuario.perfil === "dono";

  let bruto: unknown;
  try {
    bruto = JSON.parse(entrada);
  } catch {
    return { ok: false, erro: "Dados do formulário inválidos." };
  }
  const lido = esquema.safeParse(bruto);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Revise os dados." };
  const d = lido.data;

  const admin = criarClienteAdmin();
  const cat = await carregarCatalogo();

  // Orçamento já salvo: preços travados e escolhas do dono vêm do banco, nunca do navegador.
  let salvo: OrcamentoSalvo | null = null;
  const itensSalvos = new Map<string, ItemSalvo>();
  if (d.id) {
    const { data, error } = await admin
      .from("orcamentos")
      .select(
        "tabela_preco_id, cliente_id, desconto, total, desconto_liberado_por, " +
          "itens:orcamento_itens(id, produto_id, preco_unitario, adicionais:orcamento_item_adicionais(produto_id, preco_unitario), custos:orcamento_item_custos(escolhas))",
      )
      .eq("id", d.id)
      .maybeSingle<OrcamentoSalvo & { itens: ItemSalvo[] }>();
    if (error || !data) return { ok: false, erro: "Orçamento não encontrado." };
    salvo = data;
    for (const i of data.itens) itensSalvos.set(i.id, i);
  }

  const cliente = cat.clientes.find((c) => c.id === d.cliente_id);
  if (!cliente || (!cliente.ativo && cliente.id !== salvo?.cliente_id)) return { ok: false, erro: "Cliente inativo ou inexistente." };
  const tabela = cat.tabelas.find((t) => t.id === d.tabela_id);
  if (!tabela || (!tabela.ativa && tabela.id !== salvo?.tabela_preco_id)) return { ok: false, erro: "Tabela de preço inativa. Escolha outra." };

  const referenciados = [...itensSalvos.values()].flatMap((i) => [i.produto_id, ...i.adicionais.map((a) => a.produto_id)]);
  const ctx = montarContexto(cat, d.tabela_id, true, referenciados)!;
  const manterPrecos = salvo !== null && !d.atualizar_precos && salvo.tabela_preco_id === d.tabela_id;

  const calculados: ItemCalculado[] = [];
  for (const [n, it] of d.itens.entries()) {
    const largura = decimal(it.largura, 4);
    const altura = decimal(it.altura, 4);
    if (largura === null || altura === null) return { ok: false, erro: `Item ${n + 1}: medida inválida.` };
    const anterior = it.id ? itensSalvos.get(it.id) : undefined;
    const mesmoProduto = anterior?.produto_id === it.produto_id;
    const escolhasSalvas = (mesmoProduto ? anterior?.custos?.escolhas : undefined) ?? {};
    const entradaItem: ItemEntrada = {
      produto_id: it.produto_id,
      largura,
      altura,
      quantidade: it.quantidade,
      adicionais: it.adicionais,
      com_aplicacao: it.com_aplicacao,
      so_area_peca: dono ? it.so_area_peca : Boolean(escolhasSalvas.so_area_peca),
      custo_id: dono ? it.custo_id : (escolhasSalvas.custo_id ?? null),
      aplicacao_custo_id: dono ? it.aplicacao_custo_id : (escolhasSalvas.aplicacao_custo_id ?? null),
      forma_laser: dono ? it.forma_laser : (escolhasSalvas.forma_laser ?? null),
      minutos_corte: dono ? (decimal(it.minutos_corte, 2) ?? "") : (escolhasSalvas.minutos_corte ?? ""),
      travado:
        manterPrecos && anterior && mesmoProduto
          ? {
              preco_unitario: Number(anterior.preco_unitario).toFixed(2),
              adicionais: Object.fromEntries(anterior.adicionais.map((a) => [a.produto_id, Number(a.preco_unitario).toFixed(2)])),
            }
          : null,
    };
    const r = calcularItem(ctx, entradaItem);
    if (!r.ok) return { ok: false, erro: `Item ${n + 1}: ${r.erro}` };
    calculados.push(r);
  }

  const descontoTexto = d.desconto === "" ? "0" : normalizarDecimal(d.desconto, 2);
  const desconto = decimalParaInt(descontoTexto, 2);
  if (desconto === null) return { ok: false, erro: "Desconto inválido." };
  const totais = totalizar(calculados, desconto, cat.config.margem_minima_pct);
  if (desconto > totais.subtotal) return { ok: false, erro: "O desconto não pode ser maior que o subtotal." };
  if (desconto > 0n && !d.desconto_motivo) return { ok: false, erro: "Informe o motivo do desconto." };
  if (d.condicao === "outra" && !d.condicao_texto) return { ok: false, erro: "Escreva a condição de pagamento." };

  let pendente = false;
  let liberadoPor: string | null = null;
  if (desconto > 0n) {
    if (dono) {
      liberadoPor = usuario.id;
    } else if (descontoPrecisaLiberacao(totais)) {
      const mesmaLiberacao =
        salvo?.desconto_liberado_por &&
        centavos(salvo.desconto) === totais.desconto &&
        centavos(salvo.total) === totais.total;
      if (mesmaLiberacao) liberadoPor = salvo!.desconto_liberado_por;
      else pendente = true;
    }
  }

  const p = {
    id: d.id,
    versao: d.versao,
    cliente_id: cliente.id,
    cliente_nome: cliente.nome,
    cliente_whatsapp: cliente.whatsapp,
    cliente_endereco: cliente.endereco,
    tabela_id: tabela.id,
    tabela_nome: tabela.nome,
    validade_dias: d.validade_dias,
    prazo_dias: d.prazo_dias,
    prazo_texto: textoPrazo(cat.config.prazo_padrao_texto, d.prazo_dias),
    condicao: d.condicao,
    condicao_texto: d.condicao === "outra" ? d.condicao_texto : null,
    observacoes: d.observacoes || null,
    subtotal: intParaDecimal(totais.subtotal, 2),
    desconto: intParaDecimal(totais.desconto, 2),
    desconto_motivo: desconto > 0n ? d.desconto_motivo : null,
    desconto_pendente: pendente,
    desconto_liberado_por: liberadoPor,
    itens: calculados.map((i, n) => linhaItem(i, totais.rateio[n])),
  };

  const { data, error } = await admin.rpc("salvar_orcamento", { p, p_ator: usuario.id });
  if (error) return erroBanco(error);

  revalidatePath("/orcamentos", "layout");
  const r = data as { id: string; numero: string };
  return { ok: true, id: r.id, numero: r.numero, pendente };
}

export async function mudarStatusOrcamento(
  id: string,
  acao: "enviar" | "recusar" | "cancelar" | "liberar_desconto",
): Promise<RespostaAcao> {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return { ok: false, erro: "Seu perfil não tem permissão para orçamentos." };
  if (!z.uuid().safeParse(id).success) return { ok: false, erro: "Orçamento inválido." };
  if (!["enviar", "recusar", "cancelar", "liberar_desconto"].includes(acao)) return { ok: false, erro: "Ação inválida." };
  const { error } = await criarClienteAdmin().rpc("mudar_status_orcamento", { p_id: id, p_acao: acao, p_ator: usuario.id });
  if (error) return erroBanco(error);
  revalidatePath("/orcamentos", "layout");
  return { ok: true };
}

export type RespostaAprovar = { ok: true; pedidoId: string; numero: string } | { ok: false; erro: string };

type ItemParaPedido = ItemVendido & { id: string; ordem: number; custos: { escolhas: Record<string, unknown> } | null };

/** "Cliente aprovou": aprova o orçamento e cria o pedido numa só gravação. Repetir devolve o mesmo pedido. */
export async function aprovarOrcamento(id: string, forma: FormaPagamentoPedido, aprovadoEm?: string): Promise<RespostaAprovar> {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return { ok: false, erro: "Seu perfil não tem permissão para orçamentos." };
  if (!z.uuid().safeParse(id).success) return { ok: false, erro: "Orçamento inválido." };
  if (!["metade", "cartao", "antecipado"].includes(forma)) return { ok: false, erro: "Escolha como o cliente vai pagar." };
  // Data real da aprovação (pedidos que já estavam em andamento): só o dono informa data anterior.
  const hoje = hojeBahia();
  const dataAprovacao = aprovadoEm || hoje;
  if (!z.iso.date().safeParse(dataAprovacao).success) return { ok: false, erro: "Data de aprovação inválida." };
  if (dataAprovacao > hoje) return { ok: false, erro: "A data em que o cliente aprovou não pode ser no futuro." };
  if (dataAprovacao < hoje && usuario.perfil !== "dono") return { ok: false, erro: "Só o dono pode lançar um pedido com data anterior a hoje." };

  const admin = criarClienteAdmin();
  const { data: o, error } = await admin
    .from("orcamentos")
    .select(
      "id, versao, tabela_preco_id, " +
        "itens:orcamento_itens(id, ordem, produto_id, unidade, largura_m, altura_m, quantidade, preco_unitario, com_aplicacao, " +
        "adicionais:orcamento_item_adicionais(produto_id, unidade, base, preco_unitario, incluso), custos:orcamento_item_custos(escolhas))",
    )
    .eq("id", id)
    .maybeSingle<{ id: string; versao: number; tabela_preco_id: string; itens: ItemParaPedido[] }>();
  if (error || !o) return { ok: false, erro: "Orçamento não encontrado." };

  const cat = await carregarCatalogo();
  const ids = o.itens.flatMap((i) => [i.produto_id, ...i.adicionais.map((a) => a.produto_id)]);
  const ctx = montarContexto(cat, o.tabela_preco_id, true, ids);
  const itens = [...o.itens]
    .sort((a, b) => a.ordem - b.ordem)
    .map((i) => {
      const c = ctx ? custoPedido(ctx, entradaVendida(i, (i.custos?.escolhas ?? {}) as never)) : null;
      return {
        orcamento_item_id: i.id,
        medidas_texto: medidasTexto(i),
        fornecedor_id: c?.fornecedor_id ?? null,
        fornecedor_nome: c?.fornecedor_nome ?? null,
        custo: c?.custo ?? { custo_total: null, linhas: [] },
      };
    });

  const { data, error: erroAprovar } = await admin.rpc("aprovar_orcamento", {
    p_id: id,
    p: { versao: o.versao, forma_pagamento: forma, aprovado_em: dataAprovacao, itens },
    p_ator: usuario.id,
  });
  if (erroAprovar) return erroBanco(erroAprovar);
  const r = data as { id: string; numero: string };
  revalidatePath("/orcamentos", "layout");
  revalidatePath("/pedidos", "layout");
  revalidatePath("/terceirizados");
  return { ok: true, pedidoId: r.id, numero: r.numero };
}

export type RespostaWhatsApp = { ok: true; url: string | null; texto: string } | { ok: false; erro: string };

/** Monta a mensagem comercial e marca o orçamento como enviado. Não envia nada sozinho. */
export async function prepararWhatsApp(id: string): Promise<RespostaWhatsApp> {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return { ok: false, erro: "Seu perfil não tem permissão para orçamentos." };
  if (!z.uuid().safeParse(id).success) return { ok: false, erro: "Orçamento inválido." };

  const supabase = await criarClienteServidor();
  const { data: o } = await supabase
    .from("orcamentos")
    .select(
      "id, numero, status, validade_ate, cliente_nome, cliente_whatsapp, subtotal, desconto, total, prazo_texto, condicao, condicao_texto, desconto_pendente, " +
        "itens:orcamento_itens(ordem, descricao, unidade, largura_m, altura_m, quantidade, total, adicionais:orcamento_item_adicionais(descricao, incluso))",
    )
    .eq("id", id)
    .maybeSingle<{
      id: string; numero: string; status: StatusOrcamento; validade_ate: string; cliente_nome: string; cliente_whatsapp: string | null;
      subtotal: number; desconto: number; total: number; prazo_texto: string; condicao: Condicao; condicao_texto: string | null; desconto_pendente: boolean;
      itens: { ordem: number; descricao: string; unidade: string; largura_m: number | null; altura_m: number | null; quantidade: number; total: number; adicionais: { descricao: string; incluso: boolean }[] }[];
    }>();
  if (!o) return { ok: false, erro: "Orçamento não encontrado." };
  if (o.desconto_pendente) return { ok: false, erro: "O desconto precisa de liberação do dono antes do envio." };
  const sit = situacao(o.status, o.validade_ate, hojeBahia());
  if (sit === "vencido") return { ok: false, erro: "Orçamento vencido. Salve de novo para renovar a validade." };
  if (sit === "recusado" || sit === "cancelado") return { ok: false, erro: `Orçamento ${sit}.` };

  if (o.status === "rascunho") {
    const r = await mudarStatusOrcamento(id, "enviar");
    if (!r.ok) return r;
  }

  const texto = textoWhatsApp({
    numero: o.numero,
    cliente: o.cliente_nome,
    itens: [...o.itens]
      .sort((a, b) => a.ordem - b.ordem)
      .map((i) => ({
        descricao: i.descricao,
        medidas: textoMedidas(i.unidade, i.largura_m, i.altura_m, i.quantidade),
        quantidade: i.quantidade,
        total: i.total,
        adicionais: i.adicionais.map((a) => (a.incluso ? `${a.descricao.toLocaleLowerCase("pt-BR")} inclusa` : a.descricao)),
      })),
    subtotal: o.subtotal,
    desconto: o.desconto,
    total: o.total,
    validade: o.validade_ate,
    prazo: o.prazo_texto,
    pagamento: linhasPagamento(o.condicao, o.condicao_texto, centavos(o.total)),
  });
  const telefone = telefoneWhatsApp(o.cliente_whatsapp);
  return { ok: true, url: telefone ? `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}` : null, texto };
}

const esquemaCliente = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(200),
  whatsapp: z.string().trim().max(30),
  tabela_preco_id: z.uuid("Selecione a tabela de preço."),
});

export type RespostaCliente =
  | { ok: true; cliente: { id: string; nome: string; whatsapp: string | null; tabela_preco_id: string } }
  | { ok: false; erro: string };

/** Cadastro rápido dentro do orçamento (nome, WhatsApp e tabela). Usa a sessão do usuário (RLS). */
export async function criarClienteRapido(dados: { nome: string; whatsapp: string; tabela_preco_id: string }): Promise<RespostaCliente> {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return { ok: false, erro: "Seu perfil não tem permissão para cadastrar clientes." };
  const lido = esquemaCliente.safeParse(dados);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Revise os dados." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("clientes")
    .insert({ nome: lido.data.nome, whatsapp: lido.data.whatsapp || null, tabela_preco_id: lido.data.tabela_preco_id })
    .select("id, nome, whatsapp, tabela_preco_id")
    .single();
  if (error) {
    if (error.code === "23514" && error.message.includes("inativa")) return { ok: false, erro: error.message };
    return { ok: false, erro: "Não foi possível cadastrar o cliente." };
  }
  revalidatePath("/cadastros/clientes");
  return { ok: true, cliente: data };
}
