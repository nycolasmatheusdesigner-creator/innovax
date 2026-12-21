"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { normalizarDecimal } from "@/lib/dinheiro";
import { brl } from "@/lib/financeiro/textos";
import { dataBR, hojeBahia, telefoneWhatsApp } from "@/lib/orcamento/textos";
import { preencherMensagem } from "@/lib/pedidos/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export type Resposta = { ok: true } | { ok: false; erro: string };

const uuid = z.uuid();
const SO_DONO = { ok: false as const, erro: "Somente os donos mexem no financeiro." };
const INVALIDO = { ok: false as const, erro: "Confira os dados digitados." };
const MEIOS = ["pix", "dinheiro", "debito", "credito", "transferencia", "boleto", "outro"] as const;

async function dono() {
  const u = await obterUsuario();
  return u?.perfil === "dono" ? u : null;
}

function erroBanco(e: { code?: string; message: string }): { ok: false; erro: string } {
  if (["55000", "23514", "22023"].includes(e.code ?? "") || (e.code === "42501" && /dono/i.test(e.message))) return { ok: false, erro: e.message };
  if (e.code === "P0002") return { ok: false, erro: "Registro não encontrado. Atualize a página." };
  if (e.code === "23505") return { ok: false, erro: "Já existe um registro igual." };
  if (e.code === "42501") return { ok: false, erro: "Seu perfil não tem permissão para essa ação." };
  return { ok: false, erro: "Não foi possível concluir. Tente novamente." };
}

async function rpc(funcao: string, args: Record<string, unknown>): Promise<Resposta> {
  const { error } = await criarClienteAdmin().rpc(funcao, args);
  if (error) return erroBanco(error);
  revalidatePath("/financeiro", "layout");
  revalidatePath("/pedidos", "layout");
  revalidatePath("/terceirizados");
  revalidatePath("/painel");
  return { ok: true };
}

/** Dinheiro digitado ("1.234,56", "80") → "1234.56"; vazio → null; inválido → undefined. */
function dinheiro(v: string | undefined | null, { negativo = false } = {}): string | null | undefined {
  const t = (v ?? "").trim();
  if (!t) return null;
  const sinal = negativo && t.startsWith("-") ? "-" : "";
  const n = normalizarDecimal(sinal ? t.slice(1) : t, 2);
  if (n === null || Number(n) > 999_999_999) return undefined;
  return sinal + n;
}

const data = z.union([z.iso.date(), z.literal("")]);
const texto = (max: number) => z.string().trim().max(max);

// ---------------------------------------------------------------- despesas
const esquemaDespesa = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  descricao: texto(200).min(1, "Dê um nome para a despesa."),
  categoria_id: z.union([z.uuid(), z.literal("")]),
  nova_categoria: texto(60),
  tipo: z.enum(["operacional", "custo_pedido"]),
  valor: z.string(),
  competencia: z.string().regex(/^\d{4}-\d{2}$/),
  vence_em: data,
  forma_prevista: z.union([z.enum(MEIOS), z.literal("")]),
  observacao: texto(1000),
  pedido_numero: texto(20),
  repete: z.boolean(),
});

export async function salvarDespesa(campos: z.input<typeof esquemaDespesa>): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  const lido = esquemaDespesa.safeParse(campos);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? INVALIDO.erro };
  const d = lido.data;
  const valor = dinheiro(d.valor);
  if (valor === undefined) return { ok: false, erro: "Valor inválido." };
  let pedidoId: string | null = null;
  if (d.tipo === "custo_pedido") {
    const { data: p } = await criarClienteAdmin().from("pedidos").select("id").eq("numero", d.pedido_numero).maybeSingle();
    if (!p) return { ok: false, erro: `Pedido "${d.pedido_numero}" não encontrado. Use o número, ex.: 2026-0001.` };
    pedidoId = p.id;
  }
  return rpc("salvar_despesa", {
    p: { ...d, id: d.id || null, valor, competencia: `${d.competencia}-01`, pedido_id: pedidoId },
    p_ator: u.id,
  });
}

export async function cancelarDespesa(id: string, motivo: string): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  if (!uuid.safeParse(id).success) return INVALIDO;
  return rpc("cancelar_despesa", { p_id: id, p_motivo: motivo.trim().slice(0, 300), p_ator: u.id });
}

const esquemaPagamento = z.object({
  valor: z.string(),
  pago_em: z.iso.date(),
  forma: z.enum(MEIOS),
  observacao: texto(300),
  do_caixa: z.boolean().default(false),
});

export async function pagarDespesa(id: string, campos: z.input<typeof esquemaPagamento>): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  const lido = esquemaPagamento.safeParse(campos);
  const valor = dinheiro(campos.valor);
  if (!uuid.safeParse(id).success || !lido.success || !valor) return INVALIDO;
  const r = await rpc("pagar_despesa", { p_id: id, p: { ...lido.data, valor }, p_ator: u.id });
  if (r.ok && lido.data.do_caixa) revalidatePath("/atendimento", "layout");
  return r;
}

export async function cancelarPagamentoDespesa(id: string, motivo: string): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  if (!uuid.safeParse(id).success) return INVALIDO;
  return rpc("cancelar_pagamento_despesa", { p_id: id, p_motivo: motivo.trim().slice(0, 300), p_ator: u.id });
}

const esquemaFixa = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  descricao: texto(200).min(1, "Dê um nome para a despesa."),
  categoria_id: z.union([z.uuid(), z.literal("")]),
  nova_categoria: texto(60),
  valor: z.string(),
  dia_vencimento: z.coerce.number().int().min(1, "Dia de 1 a 28.").max(28, "Dia de 1 a 28."),
  forma: z.union([z.enum(MEIOS), z.literal("")]),
  ativa: z.boolean(),
});

export async function salvarDespesaFixa(campos: z.input<typeof esquemaFixa>): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  const lido = esquemaFixa.safeParse(campos);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? INVALIDO.erro };
  const valor = dinheiro(lido.data.valor);
  if (valor === undefined) return { ok: false, erro: "Valor inválido." };
  return rpc("salvar_despesa_fixa", { p: { ...lido.data, id: lido.data.id || null, valor }, p_ator: u.id });
}

// ---------------------------------------------------------------- retiradas
const esquemaRetirada = z.object({ socio: texto(60).min(1), valor: z.string(), retirado_em: z.iso.date(), forma: z.enum(MEIOS), observacao: texto(300) });

export async function registrarRetirada(campos: z.input<typeof esquemaRetirada>): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  const lido = esquemaRetirada.safeParse(campos);
  const valor = dinheiro(campos.valor);
  if (!lido.success || !valor) return INVALIDO;
  return rpc("registrar_retirada", { p: { ...lido.data, valor }, p_ator: u.id });
}

export async function cancelarRetirada(id: string, motivo: string): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  if (!uuid.safeParse(id).success) return INVALIDO;
  return rpc("cancelar_retirada", { p_id: id, p_motivo: motivo.trim().slice(0, 300), p_ator: u.id });
}

// ---------------------------------------------------------------- conta do fornecedor e vencimentos
const esquemaAjuste = z.object({ frete: z.string(), ajuste: z.string(), ajuste_motivo: texto(300), vence_em: data });

export async function ajustarContaCompra(id: string, campos: z.input<typeof esquemaAjuste>): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  const lido = esquemaAjuste.safeParse(campos);
  const frete = dinheiro(campos.frete);
  const ajuste = dinheiro(campos.ajuste, { negativo: true });
  if (!uuid.safeParse(id).success || !lido.success || frete === undefined || ajuste === undefined) return INVALIDO;
  return rpc("ajustar_conta_compra", { p_id: id, p: { ...lido.data, frete: frete ?? "0", ajuste: ajuste ?? "0" }, p_ator: u.id });
}

export async function definirVencimento(parcelaId: string, vence: string): Promise<Resposta> {
  const u = await dono();
  if (!u) return SO_DONO;
  if (!uuid.safeParse(parcelaId).success || !data.safeParse(vence).success) return INVALIDO;
  return rpc("definir_vencimento_parcela", { p_parcela: parcelaId, p_data: vence || null, p_ator: u.id });
}

// ---------------------------------------------------------------- cobrança (equipe)
export type RespostaCobranca = { ok: true; url: string | null; texto: string } | { ok: false; erro: string };

export async function mensagemCobranca(parcelaId: string): Promise<RespostaCobranca> {
  const u = await obterUsuario();
  if (!u || u.perfil === "producao") return { ok: false, erro: "Seu perfil não tem acesso às cobranças." };
  if (!uuid.safeParse(parcelaId).success) return INVALIDO;
  const admin = criarClienteAdmin();
  const [{ data: linhas, error }, { data: conf }] = await Promise.all([
    admin.rpc("contas_receber", { p_ref: hojeBahia() }),
    admin.from("configuracoes").select("msg_cobranca").eq("id", 1).single(),
  ]);
  if (error) return erroBanco(error);
  const l = (linhas as { parcela_id: string; numero: string; cliente_nome: string; cliente_whatsapp: string | null; saldo: number; vence_em: string | null }[]).find(
    (x) => x.parcela_id === parcelaId,
  );
  if (!l) return { ok: false, erro: "Essa parcela já foi paga ou não existe mais." };
  const textoMsg = preencherMensagem(conf?.msg_cobranca ?? "", {
    cliente: l.cliente_nome,
    numero: l.numero,
    data: l.vence_em ? dataBR(l.vence_em) : "data a combinar",
    valor: brl(l.saldo),
  });
  const fone = telefoneWhatsApp(l.cliente_whatsapp);
  return { ok: true, url: fone ? `https://wa.me/${fone}?text=${encodeURIComponent(textoMsg)}` : null, texto: textoMsg };
}
