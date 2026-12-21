"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type Usuario, obterUsuario } from "@/lib/auth";
import { normalizarDecimal } from "@/lib/dinheiro";
import { carregarCatalogo, montarContexto } from "@/lib/orcamento/carregar";
import { dataBR, hojeBahia, telefoneWhatsApp } from "@/lib/orcamento/textos";
import { type ItemVendido, custoPedido, entradaVendida } from "@/lib/pedidos/custos";
import {
  EXTENSOES_ARQUIVO,
  type EtapaPedido,
  TAMANHO_MAXIMO,
  type TipoMensagem,
  dataHoraBR,
  extensao,
  preencherMensagem,
} from "@/lib/pedidos/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export type Resposta = { ok: true } | { ok: false; erro: string; confirmar?: boolean };

const BUCKET = "pedidos";
const SETE_DIAS = 7 * 24 * 60 * 60;
const uuid = z.uuid();

const MENSAGENS: Record<string, string> = {
  "40001": "Este pedido foi alterado por outra pessoa. Recarregue a página.",
  "42501": "Seu perfil não tem permissão para essa ação.",
  P0002: "Pedido não encontrado.",
};

function erroBanco(e: { code?: string; message: string }): { ok: false; erro: string; confirmar?: boolean } {
  // IX001/IX002: avisos que a pessoa confirma. 55000/23514/42501/22023: mensagens escritas por nós nas funções.
  if (e.code === "IX001" || e.code === "IX002") return { ok: false, erro: e.message, confirmar: true };
  if (["55000", "23514", "22023"].includes(e.code ?? "") || (e.code === "42501" && /dono/i.test(e.message))) return { ok: false, erro: e.message };
  return { ok: false, erro: MENSAGENS[e.code ?? ""] ?? "Não foi possível concluir. Tente novamente." };
}

async function equipe(): Promise<Usuario | null> {
  const u = await obterUsuario();
  return u && u.perfil !== "producao" ? u : null;
}

const SEM_PERMISSAO = { ok: false as const, erro: "Seu perfil não tem permissão para pedidos." };

function atualizar(id?: string) {
  revalidatePath("/pedidos", "layout");
  revalidatePath("/terceirizados");
  revalidatePath("/financeiro", "layout");
  if (id) revalidatePath(`/pedidos/${id}`);
}

async function rpc(funcao: string, args: Record<string, unknown>, pedidoId?: string): Promise<Resposta> {
  const { error } = await criarClienteAdmin().rpc(funcao, args);
  if (error) return erroBanco(error);
  atualizar(pedidoId);
  return { ok: true };
}

// ---------------------------------------------------------------- etapas e dados do pedido
const ETAPAS = ["aguardando_arte", "arte_em_aprovacao", "producao", "pronto", "instalacao", "entregue"] as const;

export async function mudarEtapa(id: string, etapa: EtapaPedido, confirmar = false): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(id).success || !(ETAPAS as readonly string[]).includes(etapa)) return { ok: false, erro: "Dados inválidos." };
  return rpc("mudar_etapa_pedido", { p_id: id, p_etapa: etapa, p_confirmar: confirmar, p_ator: u.id }, id);
}

const esquemaAtualizar = z
  .object({
    data_prevista: z.union([z.iso.date(), z.literal("")]),
    observacoes: z.string().trim().max(2000),
    tem_instalacao: z.boolean(),
    instalacao_em: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/), z.literal("")]),
    nota_numero: z.string().trim().max(60),
  })
  .partial();

export async function atualizarPedido(id: string, campos: z.input<typeof esquemaAtualizar>): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  const lido = esquemaAtualizar.safeParse(campos);
  if (!uuid.safeParse(id).success || !lido.success) return { ok: false, erro: "Dados inválidos." };
  const p: Record<string, unknown> = { ...lido.data };
  // Data e hora da instalação digitadas no horário da Bahia (UTC−3, sem horário de verão).
  if (typeof p.instalacao_em === "string" && p.instalacao_em) p.instalacao_em = `${p.instalacao_em}:00-03:00`;
  return rpc("atualizar_pedido", { p_id: id, p, p_ator: u.id }, id);
}

export async function cancelarPedido(id: string, motivo: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  const m = motivo.trim().slice(0, 300);
  if (!m) return { ok: false, erro: "Informe o motivo do cancelamento." };
  return rpc("cancelar_pedido", { p_id: id, p_motivo: m, p_ator: u.id }, id);
}

// ---------------------------------------------------------------- pagamentos
const esquemaRecebimento = z.object({
  valor: z.string().trim().min(1, "Informe o valor."),
  meio: z.enum(["pix", "dinheiro", "debito", "credito", "transferencia", "boleto", "outro"]),
  parcelas: z.coerce.number().int().min(1).max(12).default(1),
  recebido_em: z.iso.date("Informe a data."),
  observacao: z.string().trim().max(300),
});

export async function registrarRecebimento(id: string, dados: z.input<typeof esquemaRecebimento>): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  const lido = esquemaRecebimento.safeParse(dados);
  if (!uuid.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Revise os dados." };
  const valor = normalizarDecimal(lido.data.valor, 2);
  if (valor === null || Number(valor) <= 0) return { ok: false, erro: "Valor inválido." };
  return rpc("registrar_recebimento", { p_pedido: id, p: { ...lido.data, valor }, p_ator: u.id }, id);
}

export async function cancelarRecebimento(pedidoId: string, recebimentoId: string, motivo: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (u.perfil !== "dono") return { ok: false, erro: "Somente um dono pode cancelar um recebimento." };
  if (!uuid.safeParse(recebimentoId).success) return { ok: false, erro: "Recebimento inválido." };
  return rpc("cancelar_recebimento", { p_id: recebimentoId, p_motivo: motivo.trim().slice(0, 300), p_ator: u.id }, pedidoId);
}

// ---------------------------------------------------------------- artes e nota fiscal
export type RespostaUpload = { ok: true; caminho: string; token: string } | { ok: false; erro: string };

function nomeSeguro(nome: string) {
  const ext = extensao(nome);
  const base = nome
    .slice(0, nome.length - (ext ? ext.length + 1 : 0))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${base || "arquivo"}.${ext}`;
}

/** Link de envio direto para o Storage (o arquivo não passa pelo servidor do sistema). */
export async function prepararUpload(pedidoId: string, nome: string, tamanho: number): Promise<RespostaUpload> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(pedidoId).success) return { ok: false, erro: "Pedido inválido." };
  if (!EXTENSOES_ARQUIVO.includes(extensao(nome))) return { ok: false, erro: `Tipo de arquivo não aceito. Use: ${EXTENSOES_ARQUIVO.join(", ")}.` };
  if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > TAMANHO_MAXIMO) return { ok: false, erro: "O arquivo deve ter até 50 MB." };
  const admin = criarClienteAdmin();
  const { data: pedido } = await admin.from("pedidos").select("id, etapa").eq("id", pedidoId).maybeSingle();
  if (!pedido) return { ok: false, erro: "Pedido não encontrado." };
  const caminho = `${pedidoId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${nomeSeguro(nome)}`;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(caminho);
  if (error || !data) return { ok: false, erro: "Não foi possível preparar o envio. Tente novamente." };
  return { ok: true, caminho, token: data.token };
}

/** Depois do envio: confere o arquivo no Storage e registra no pedido. */
export async function confirmarUpload(pedidoId: string, caminho: string, nome: string, tipo: "arte" | "nota"): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(pedidoId).success || !caminho.startsWith(`${pedidoId}/`) || caminho.includes("..")) return { ok: false, erro: "Arquivo inválido." };
  const admin = criarClienteAdmin();
  const pasta = caminho.slice(0, caminho.lastIndexOf("/"));
  const arquivo = caminho.slice(caminho.lastIndexOf("/") + 1);
  const { data: lista } = await admin.storage.from(BUCKET).list(pasta, { search: arquivo, limit: 5 });
  const obj = lista?.find((o) => o.name === arquivo);
  if (!obj) return { ok: false, erro: "O envio do arquivo não terminou. Tente de novo." };
  const tamanho = Number(obj.metadata?.size ?? 0);
  if (tamanho > TAMANHO_MAXIMO) {
    await admin.storage.from(BUCKET).remove([caminho]);
    return { ok: false, erro: "O arquivo deve ter até 50 MB." };
  }
  const r = await rpc(
    "registrar_arquivo",
    { p_pedido: pedidoId, p: { tipo, caminho, nome: nome.slice(0, 255), tamanho, mime: obj.metadata?.mimetype ?? null }, p_ator: u.id },
    pedidoId,
  );
  if (!r.ok) await admin.storage.from(BUCKET).remove([caminho]);
  return r;
}

export type RespostaLink = { ok: true; url: string; validoAte: string } | { ok: false; erro: string };

/** Link assinado. "fornecedor" vale 7 dias; "baixar" força o download; "ver" abre por 10 minutos. */
export async function linkArquivo(arquivoId: string, modo: "ver" | "baixar" | "fornecedor"): Promise<RespostaLink> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(arquivoId).success) return { ok: false, erro: "Arquivo inválido." };
  const admin = criarClienteAdmin();
  const { data: a } = await admin.from("pedido_arquivos").select("caminho, nome").eq("id", arquivoId).maybeSingle();
  if (!a) return { ok: false, erro: "Arquivo não encontrado." };
  const segundos = modo === "fornecedor" ? SETE_DIAS : 600;
  const { data, error } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(a.caminho, segundos, modo === "ver" ? undefined : { download: a.nome });
  if (error || !data) return { ok: false, erro: "Não foi possível gerar o link." };
  return { ok: true, url: data.signedUrl, validoAte: new Date(Date.now() + segundos * 1000).toISOString() };
}

export async function aprovarProva(pedidoId: string, arquivoId: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(arquivoId).success) return { ok: false, erro: "Arquivo inválido." };
  return rpc("aprovar_prova", { p_arquivo: arquivoId, p_ator: u.id }, pedidoId);
}

export async function removerArquivo(pedidoId: string, arquivoId: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(arquivoId).success) return { ok: false, erro: "Arquivo inválido." };
  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("remover_arquivo", { p_arquivo: arquivoId, p_ator: u.id });
  if (error) return erroBanco(error);
  await admin.storage.from(BUCKET).remove([data as string]);
  atualizar(pedidoId);
  return { ok: true };
}

// ---------------------------------------------------------------- trocar fornecedor (dono)
type ItemTroca = ItemVendido & { id: string; pedido_id: string; pedido: { tabela_preco_id: string; etapa: string }; custos: { escolhas: Record<string, unknown> } | null };

export async function trocarFornecedor(itemId: string, custoId: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (u.perfil !== "dono") return { ok: false, erro: "Somente um dono pode trocar o fornecedor." };
  if (!uuid.safeParse(itemId).success || !uuid.safeParse(custoId).success) return { ok: false, erro: "Dados inválidos." };
  const admin = criarClienteAdmin();
  const { data: i } = await admin
    .from("pedido_itens")
    .select(
      "id, pedido_id, produto_id, unidade, largura_m, altura_m, quantidade, preco_unitario, com_aplicacao, pedido:pedidos(tabela_preco_id, etapa), " +
        "adicionais:pedido_item_adicionais(produto_id, unidade, base, preco_unitario, incluso), custos:pedido_item_custos(escolhas)",
    )
    .eq("id", itemId)
    .maybeSingle<ItemTroca>();
  if (!i) return { ok: false, erro: "Item não encontrado." };
  const cat = await carregarCatalogo();
  if (!(cat.custo.custos[i.produto_id] ?? []).some((c) => c.id === custoId)) return { ok: false, erro: "Fornecedor indisponível para este produto." };
  const ctx = montarContexto(cat, i.pedido.tabela_preco_id, true, [i.produto_id, ...i.adicionais.map((a) => a.produto_id)]);
  if (!ctx) return { ok: false, erro: "Tabela de preço não encontrada." };
  const escolhas = { ...((i.custos?.escolhas ?? {}) as object), custo_id: custoId, forma_laser: null };
  const c = custoPedido(ctx, entradaVendida(i, escolhas));
  return rpc(
    "trocar_fornecedor_item",
    { p_item: itemId, p: { fornecedor_id: c.fornecedor_id, fornecedor_nome: c.fornecedor_nome, custo: c.custo }, p_ator: u.id },
    i.pedido_id,
  );
}

// ---------------------------------------------------------------- WhatsApp do cliente
export type RespostaMensagem = { ok: true; url: string | null; texto: string } | { ok: false; erro: string };

const COLUNA_MENSAGEM: Record<TipoMensagem, string> = {
  arte: "msg_arte",
  pronto_retirada: "msg_pronto_retirada",
  pronto_instalacao: "msg_pronto_instalacao",
  instalacao: "msg_instalacao",
  entregue: "msg_entregue",
};

/** Monta a mensagem para o cliente (nada é enviado sozinho). Na arte, inclui o link do arquivo mais recente (7 dias). */
export async function mensagemCliente(pedidoId: string, tipo: TipoMensagem): Promise<RespostaMensagem> {
  const u = await equipe();
  if (!u) return SEM_PERMISSAO;
  if (!uuid.safeParse(pedidoId).success || !(tipo in COLUNA_MENSAGEM)) return { ok: false, erro: "Dados inválidos." };
  const admin = criarClienteAdmin();
  const [{ data: p }, { data: conf }] = await Promise.all([
    admin.from("pedidos").select("numero, cliente_nome, cliente_whatsapp, instalacao_em").eq("id", pedidoId).maybeSingle(),
    admin.from("configuracoes").select(COLUNA_MENSAGEM[tipo]).eq("id", 1).single<Record<string, string>>(),
  ]);
  if (!p || !conf) return { ok: false, erro: "Pedido não encontrado." };
  let texto = preencherMensagem(conf[COLUNA_MENSAGEM[tipo]], {
    cliente: p.cliente_nome,
    numero: p.numero,
    data: p.instalacao_em ? dataHoraBR(p.instalacao_em) : null,
  });
  if (tipo === "arte") {
    const { data: arte } = await admin
      .from("pedido_arquivos")
      .select("nome, caminho")
      .eq("pedido_id", pedidoId)
      .eq("tipo", "arte")
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (arte) {
      const { data: link } = await admin.storage.from(BUCKET).createSignedUrl(arte.caminho, SETE_DIAS);
      if (link) texto += `\n\n${arte.nome}: ${link.signedUrl}\n(link válido até ${dataBR(hojeMais(7))})`;
    }
  }
  const telefone = telefoneWhatsApp(p.cliente_whatsapp);
  return { ok: true, url: telefone ? `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}` : null, texto };
}

function hojeMais(dias: number) {
  const d = new Date(`${hojeBahia()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
