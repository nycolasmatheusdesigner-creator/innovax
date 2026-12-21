"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { hojeBahia, telefoneWhatsApp, textoBase } from "@/lib/orcamento/textos";
import { mensagemFornecedor as textoFornecedor, type StatusCompra } from "@/lib/pedidos/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export type Resposta = { ok: true } | { ok: false; erro: string };

const uuid = z.uuid();
const SETE_DIAS = 7 * 24 * 60 * 60;
const SEM_PERMISSAO = { ok: false as const, erro: "Seu perfil não tem permissão para terceirizados." };

async function equipe() {
  const u = await obterUsuario();
  return u && u.perfil !== "producao" ? u : null;
}

function erroBanco(e: { code?: string; message: string }): { ok: false; erro: string } {
  if (["55000", "23514", "22023"].includes(e.code ?? "") || (e.code === "42501" && /dono/i.test(e.message))) return { ok: false, erro: e.message };
  if (e.code === "P0002") return { ok: false, erro: "Pedido ao fornecedor não encontrado." };
  if (e.code === "42501") return { ok: false, erro: "Seu perfil não tem permissão para essa ação." };
  return { ok: false, erro: "Não foi possível concluir. Tente novamente." };
}

async function rpc(funcao: string, args: Record<string, unknown>): Promise<Resposta> {
  const { error } = await criarClienteAdmin().rpc(funcao, args);
  if (error) return erroBanco(error);
  revalidatePath("/terceirizados");
  revalidatePath("/pedidos", "layout");
  revalidatePath("/financeiro", "layout");
  return { ok: true };
}

export async function mudarStatusCompra(id: string, status: Exclude<StatusCompra, "a_enviar">, texto = ""): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(id).success || !["enviado", "chegou", "problema", "cancelado"].includes(status)) return { ok: false, erro: "Dados inválidos." };
  return rpc("mudar_status_compra", { p_id: id, p_status: status, p_texto: texto.trim().slice(0, 500), p_ator: u.id });
}

const esquemaCompra = z.object({ prometido_para: z.union([z.iso.date(), z.literal("")]), observacoes: z.string().trim().max(1000) }).partial();

export async function atualizarCompra(id: string, campos: z.input<typeof esquemaCompra>): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  const lido = esquemaCompra.safeParse(campos);
  if (!uuid.safeParse(id).success || !lido.success) return { ok: false, erro: "Dados inválidos." };
  return rpc("atualizar_compra", { p_id: id, p: lido.data, p_ator: u.id });
}

export type RespostaMensagem = { ok: true; url: string | null; texto: string } | { ok: false; erro: string };

type CompraMsg = {
  id: string;
  status: StatusCompra;
  fornecedor: { nome: string; whatsapp: string | null } | null;
  fornecedor_nome: string;
  pedido_id: string;
  pedido: { numero: string } | null;
  itens: { descricao: string; medidas: string | null; quantidade: number; base: number | null; unidade: string | null }[];
};

/** Mensagem ao fornecedor (medidas, quantidades e links das artes por 7 dias, sem valores). Marca como enviado. */
export async function mensagemFornecedor(id: string): Promise<RespostaMensagem> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(id).success) return { ok: false, erro: "Pedido ao fornecedor inválido." };
  const admin = criarClienteAdmin();
  const { data: c } = await admin
    .from("compras")
    .select("id, status, fornecedor_nome, pedido_id, fornecedor:fornecedores(nome, whatsapp), pedido:pedidos(numero), itens:compra_itens(descricao, medidas, quantidade, base, unidade)")
    .eq("id", id)
    .maybeSingle<CompraMsg>();
  if (!c) return { ok: false, erro: "Pedido ao fornecedor não encontrado." };
  if (c.status === "cancelado" || c.status === "chegou") return { ok: false, erro: `Este pedido ao fornecedor já está ${c.status === "chegou" ? "como “chegou”" : "cancelado"}.` };

  const { data: artes } = await admin
    .from("pedido_arquivos")
    .select("nome, caminho, prova_aprovada")
    .eq("pedido_id", c.pedido_id)
    .eq("tipo", "arte")
    .order("criado_em", { ascending: false });
  // Manda a prova aprovada; sem prova aprovada, manda todas as artes do pedido.
  const escolhidas = (artes ?? []).some((a) => a.prova_aprovada) ? (artes ?? []).filter((a) => a.prova_aprovada) : (artes ?? []);
  const links: { nome: string; url: string }[] = [];
  for (const a of escolhidas) {
    const { data } = await admin.storage.from("pedidos").createSignedUrl(a.caminho, SETE_DIAS);
    if (data) links.push({ nome: a.nome, url: data.signedUrl });
  }
  const validade = new Date(`${hojeBahia()}T12:00:00Z`);
  validade.setUTCDate(validade.getUTCDate() + 7);

  if (c.status === "a_enviar") {
    const r = await mudarStatusCompra(id, "enviado");
    if (!r.ok) return r;
  }

  const texto = textoFornecedor({
    fornecedor: c.fornecedor?.nome ?? c.fornecedor_nome,
    pedido: c.pedido?.numero ?? "",
    itens: c.itens.map((i) => ({
      descricao: i.descricao,
      medidas: i.medidas,
      quantidade: i.quantidade,
      base: i.base !== null && i.unidade && i.unidade !== "unidade" ? textoBase(i.base, i.unidade) : null,
    })),
    links,
    validadeLinks: links.length ? validade.toISOString().slice(0, 10) : null,
  });
  const telefone = telefoneWhatsApp(c.fornecedor?.whatsapp);
  return { ok: true, url: telefone ? `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}` : null, texto };
}

export async function marcarContaPaga(contaId: string, pagoEm: string, forma: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (u.perfil !== "dono") return { ok: false, erro: "Somente um dono pode marcar contas como pagas." };
  if (!uuid.safeParse(contaId).success || !z.iso.date().safeParse(pagoEm).success) return { ok: false, erro: "Informe a data do pagamento." };
  if (!["pix", "boleto", "transferencia", "dinheiro", "cartao", "a_combinar"].includes(forma)) return { ok: false, erro: "Forma de pagamento inválida." };
  return rpc("marcar_conta_paga", { p_id: contaId, p_pago_em: pagoEm, p_forma: forma, p_ator: u.id });
}

export async function reabrirConta(contaId: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (u.perfil !== "dono") return { ok: false, erro: "Somente um dono pode reabrir contas." };
  if (!uuid.safeParse(contaId).success) return { ok: false, erro: "Conta inválida." };
  return rpc("reabrir_conta", { p_id: contaId, p_ator: u.id });
}
